"use client"

import { isManual, isStripeLike, isTaler } from "@lib/constants"
import { placeOrder } from "@lib/data/cart"
import { HttpTypes } from "@medusajs/types"
import { Button } from "@modules/common/components/ui"
import { useElements, useStripe } from "@stripe/react-stripe-js"
import { QRCodeSVG } from "qrcode.react"
import React, { useEffect, useState } from "react"
import ErrorMessage from "../error-message"

type PaymentButtonProps = {
  cart: HttpTypes.StoreCart
  "data-testid": string
}

const PaymentButton: React.FC<PaymentButtonProps> = ({
  cart,
  "data-testid": dataTestId,
}) => {
  const notReady =
    !cart ||
    !cart.shipping_address ||
    !cart.billing_address ||
    !cart.email ||
    (cart.shipping_methods?.length ?? 0) < 1

  const paymentSession = cart.payment_collection?.payment_sessions?.[0]

  switch (true) {
    case isStripeLike(paymentSession?.provider_id):
      return (
        <StripePaymentButton
          notReady={notReady}
          cart={cart}
          data-testid={dataTestId}
        />
      )
    case isManual(paymentSession?.provider_id):
      return (
        <ManualTestPaymentButton notReady={notReady} data-testid={dataTestId} />
      )
    case isTaler(paymentSession?.provider_id):
      return (
        <TalerPaymentButton
          notReady={notReady}
          cart={cart}
          data-testid={dataTestId}
        />
      )
    default:
      return <Button disabled>Select a payment method</Button>
  }
}

const StripePaymentButton = ({
  cart,
  notReady,
  "data-testid": dataTestId,
}: {
  cart: HttpTypes.StoreCart
  notReady: boolean
  "data-testid"?: string
}) => {
  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const onPaymentCompleted = async () => {
    await placeOrder()
      .catch((err) => {
        setErrorMessage(err.message)
      })
      .finally(() => {
        setSubmitting(false)
      })
  }

  const stripe = useStripe()
  const elements = useElements()
  const card = elements?.getElement("card")

  const session = cart.payment_collection?.payment_sessions?.find(
    (s) => s.status === "pending"
  )

  const disabled = !stripe || !elements ? true : false

  const handlePayment = async () => {
    setSubmitting(true)

    if (!stripe || !elements || !card || !cart) {
      setSubmitting(false)
      return
    }

    await stripe
      .confirmCardPayment(session?.data.client_secret as string, {
        payment_method: {
          card: card,
          billing_details: {
            name:
              cart.billing_address?.first_name +
              " " +
              cart.billing_address?.last_name,
            address: {
              city: cart.billing_address?.city ?? undefined,
              country: cart.billing_address?.country_code ?? undefined,
              line1: cart.billing_address?.address_1 ?? undefined,
              line2: cart.billing_address?.address_2 ?? undefined,
              postal_code: cart.billing_address?.postal_code ?? undefined,
              state: cart.billing_address?.province ?? undefined,
            },
            email: cart.email,
            phone: cart.billing_address?.phone ?? undefined,
          },
        },
      })
      .then(({ error, paymentIntent }) => {
        if (error) {
          const pi = error.payment_intent

          if (
            (pi && pi.status === "requires_capture") ||
            (pi && pi.status === "succeeded")
          ) {
            onPaymentCompleted()
          }

          setErrorMessage(error.message || null)
          return
        }

        if (
          (paymentIntent && paymentIntent.status === "requires_capture") ||
          paymentIntent.status === "succeeded"
        ) {
          return onPaymentCompleted()
        }

        return
      })
  }

  return (
    <>
      <Button
        disabled={disabled || notReady}
        onClick={handlePayment}
        size="large"
        isLoading={submitting}
        data-testid={dataTestId}
      >
        Place order
      </Button>
      <ErrorMessage
        error={errorMessage}
        data-testid="stripe-payment-error-message"
      />
    </>
  )
}

const ManualTestPaymentButton = ({ notReady }: { notReady: boolean }) => {
  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const onPaymentCompleted = async () => {
    await placeOrder()
      .catch((err) => {
        setErrorMessage(err.message)
      })
      .finally(() => {
        setSubmitting(false)
      })
  }

  const handlePayment = () => {
    setSubmitting(true)

    onPaymentCompleted()
  }

  return (
    <>
      <Button
        disabled={notReady}
        isLoading={submitting}
        onClick={handlePayment}
        size="large"
        data-testid="submit-order-button"
      >
        Place order
      </Button>
      <ErrorMessage
        error={errorMessage}
        data-testid="manual-payment-error-message"
      />
    </>
  )
}

const TalerPaymentButton = ({
  cart,
  notReady,
}: {
  cart: HttpTypes.StoreCart
  notReady: boolean
}) => {
  const [waiting, setWaiting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const session = cart.payment_collection?.payment_sessions?.find((s) =>
    isTaler(s.provider_id)
  )
  const payUri = session?.data?.taler_pay_uri as string | undefined
  const talerOrderId = session?.data?.taler_order_id as string | undefined

  useEffect(() => {
    if (!waiting || !talerOrderId) {
      return
    }
    let cancelled = false
    const backend =
      process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL || "http://localhost:9000"
    const key = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || ""

    const poll = async () => {
      while (!cancelled) {
        try {
          const res = await fetch(
            `${backend}/store/taler/order-status?order_id=${encodeURIComponent(
              talerOrderId
            )}`,
            { headers: { "x-publishable-api-key": key } }
          )
          const status = await res.json()
          if (status.order_status === "paid") {
            await placeOrder().catch((err) => {
              setErrorMessage(err.message)
              setWaiting(false)
            })
            return
          }
        } catch {
          // transient network error: keep polling
        }
        await new Promise((r) => setTimeout(r, 2000))
      }
    }
    poll()
    return () => {
      cancelled = true
    }
  }, [waiting, talerOrderId])

  if (!session || !payUri) {
    return <Button disabled>GNU Taler session unavailable</Button>
  }

  if (!waiting) {
    return (
      <Button
        disabled={notReady}
        onClick={() => setWaiting(true)}
        size="large"
        data-testid="submit-order-button"
      >
        Pay with GNU Taler
      </Button>
    )
  }

  return (
    <div className="flex flex-col items-center gap-4" data-testid="taler-payment">
      <p className="text-base-regular">
        Scan the QR code with your GNU Taler wallet, or open it on this device.
        The order completes automatically once the payment arrives.
      </p>
      <a href={payUri} aria-label="Open in GNU Taler wallet">
        <QRCodeSVG value={payUri} size={220} marginSize={2} />
      </a>
      <a
        href={payUri}
        className="text-small-regular underline break-all"
        data-testid="taler-pay-uri"
      >
        {payUri}
      </a>
      <span className="text-small-regular text-ui-fg-subtle" role="status">
        Waiting for payment…
      </span>
      <ErrorMessage
        error={errorMessage}
        data-testid="taler-payment-error-message"
      />
    </div>
  )
}

export default PaymentButton
