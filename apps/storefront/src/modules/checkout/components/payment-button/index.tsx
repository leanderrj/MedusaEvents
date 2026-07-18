"use client"

import { isManual, isStripeLike, isTaler } from "@lib/constants"
import { placeOrder } from "@lib/data/cart"
import { HttpTypes } from "@medusajs/types"
import { Button } from "@modules/common/components/ui"
import { useElements, useStripe } from "@stripe/react-stripe-js"
import LocalizedClientLink from "@modules/common/components/localized-client-link"
import { QRCodeSVG } from "qrcode.react"
import React, { useEffect, useRef, useState } from "react"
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

/** Poll every 2s at first, then back off to 5s after 30s of waiting. */
const TALER_FAST_POLL_MS = 2_000
const TALER_SLOW_POLL_MS = 5_000
const TALER_SLOW_AFTER_MS = 30_000
/** Stop polling and show the "session expired" state after 15 minutes. */
const TALER_SESSION_WINDOW_MS = 15 * 60 * 1000
/** Give up after this many consecutive failed status requests. */
const TALER_MAX_CONSECUTIVE_FAILURES = 5

type TalerPhase =
  /** Pay button shown, not yet polling. */
  | "idle"
  /** QR code shown, polling the order-status proxy. */
  | "polling"
  /** Payment detected; placing the Medusa order. */
  | "placing"
  /** 15-minute window elapsed without a payment. */
  | "expired"
  /** The status proxy failed several times in a row. */
  | "unreachable"
  /** The proxy reports the Taler order as gone (expired/cancelled). */
  | "order-gone"
  /** The proxy reports the purchase was already paid under another order. */
  | "already-paid"

const talerLinkClasses =
  "text-base-regular underline text-ui-fg-base rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"

const TalerPaymentButton = ({
  cart,
  notReady,
}: {
  cart: HttpTypes.StoreCart
  notReady: boolean
}) => {
  const [phase, setPhase] = useState<TalerPhase>("idle")
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [alreadyPaidOrderId, setAlreadyPaidOrderId] = useState<string | null>(
    null
  )
  const [placeAttempt, setPlaceAttempt] = useState(0)
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null)
  /** Set when the customer starts paying; the 15-minute expiry window is
   *  measured from here so a "Retry" after a network hiccup does not extend it. */
  const startedAtRef = useRef<number>(0)

  const session = cart.payment_collection?.payment_sessions?.find((s) =>
    isTaler(s.provider_id)
  )
  const payUri = session?.data?.taler_pay_uri as string | undefined
  const talerOrderId = session?.data?.taler_order_id as string | undefined

  // Status polling loop: immediate first request, fast interval for the first
  // 30 seconds, then a slower interval. Stops on payment, expiry, repeated
  // errors, or when the Taler order disappears.
  useEffect(() => {
    if (phase !== "polling" || !talerOrderId) {
      return
    }
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let consecutiveFailures = 0
    const backend =
      process.env.NEXT_PUBLIC_MEDUSA_BACKEND_URL || "http://localhost:9000"
    const key = process.env.NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY || ""

    const tick = async () => {
      if (cancelled) {
        return
      }
      if (Date.now() - startedAtRef.current > TALER_SESSION_WINDOW_MS) {
        setPhase("expired")
        return
      }
      try {
        const res = await fetch(
          `${backend}/store/taler/order-status?order_id=${encodeURIComponent(
            talerOrderId
          )}`,
          { headers: { "x-publishable-api-key": key }, cache: "no-store" }
        )
        if (res.status === 404 || res.status === 410) {
          if (!cancelled) {
            setPhase("order-gone")
          }
          return
        }
        if (!res.ok) {
          throw new Error(`Status request failed with HTTP ${res.status}`)
        }
        const status = await res.json()
        consecutiveFailures = 0
        if (status.order_status === "paid") {
          if (!cancelled) {
            setErrorMessage(null)
            setPhase("placing")
          }
          return
        }
        if (
          typeof status.already_paid_order_id === "string" &&
          status.already_paid_order_id.length > 0
        ) {
          if (!cancelled) {
            setAlreadyPaidOrderId(status.already_paid_order_id)
            setPhase("already-paid")
          }
          return
        }
      } catch {
        consecutiveFailures += 1
        if (consecutiveFailures >= TALER_MAX_CONSECUTIVE_FAILURES) {
          if (!cancelled) {
            setPhase("unreachable")
          }
          return
        }
      }
      if (!cancelled) {
        const interval =
          Date.now() - startedAtRef.current > TALER_SLOW_AFTER_MS
            ? TALER_SLOW_POLL_MS
            : TALER_FAST_POLL_MS
        timer = setTimeout(tick, interval)
      }
    }

    tick()
    return () => {
      cancelled = true
      if (timer) {
        clearTimeout(timer)
      }
    }
  }, [phase, talerOrderId])

  // Once the payment is detected, place the Medusa order. On success the
  // server action redirects to the order-confirmed page.
  useEffect(() => {
    if (phase !== "placing") {
      return
    }
    let active = true
    placeOrder().catch((err) => {
      if (active) {
        setErrorMessage(
          err?.message ??
            "Your payment arrived, but the order could not be completed."
        )
      }
    })
    return () => {
      active = false
    }
  }, [phase, placeAttempt])

  // Clear the transient "link copied" confirmation after a few seconds.
  useEffect(() => {
    if (!copyFeedback) {
      return
    }
    const timer = setTimeout(() => setCopyFeedback(null), 4000)
    return () => clearTimeout(timer)
  }, [copyFeedback])

  const handleStart = () => {
    setErrorMessage(null)
    setAlreadyPaidOrderId(null)
    startedAtRef.current = Date.now()
    setPhase("polling")
  }

  /** Resume polling without resetting the 15-minute window. */
  const handleResume = () => {
    setErrorMessage(null)
    setPhase("polling")
  }

  const handleCancel = () => {
    setErrorMessage(null)
    setPhase("idle")
  }

  const handleRetryPlaceOrder = () => {
    setErrorMessage(null)
    setPlaceAttempt((n) => n + 1)
  }

  const handleCopyPayUri = async () => {
    if (!payUri) {
      return
    }
    try {
      await navigator.clipboard.writeText(payUri)
      setCopyFeedback("Payment link copied to clipboard.")
    } catch {
      setCopyFeedback(
        "Copying failed. Select the payment link text and copy it manually."
      )
    }
  }

  if (!session || !payUri || !talerOrderId) {
    return (
      <div className="flex flex-col gap-2">
        <Button disabled size="large" data-testid="submit-order-button">
          Pay with GNU Taler
        </Button>
        <p className="text-small-regular text-ui-fg-subtle">
          The GNU Taler payment session could not be initialised. Refresh the
          page or choose a different payment method.
        </p>
      </div>
    )
  }

  if (phase === "idle") {
    return (
      <Button
        disabled={notReady}
        onClick={handleStart}
        size="large"
        data-testid="submit-order-button"
      >
        Pay with GNU Taler
      </Button>
    )
  }

  const statusMessage =
    phase === "polling"
      ? "Waiting for payment. Scan the QR code or open the payment link with your GNU Taler wallet."
      : phase === "placing"
        ? errorMessage
          ? "Payment received, but completing the order failed."
          : "Payment received. Completing your order…"
        : phase === "expired"
          ? "The payment session has expired."
          : phase === "unreachable"
            ? "The payment service is not responding."
            : phase === "order-gone"
              ? "This payment session is no longer available."
              : "A payment for this purchase was already completed."

  return (
    <div
      className="flex flex-col items-center gap-4 text-center"
      data-testid="taler-payment"
    >
      {phase === "polling" && (
        <>
          <p className="text-base-regular max-w-md">
            Scan this QR code with your GNU Taler wallet, or use the payment
            link below on this device. The order completes automatically once
            the payment arrives.
          </p>
          {/* The QR code is decorative for assistive technology: the payment
              link below is its text alternative. */}
          <div
            aria-hidden="true"
            className="rounded-lg border border-ui-border-base bg-white p-3"
          >
            <QRCodeSVG value={payUri} size={220} marginSize={2} />
          </div>
          <a href={payUri} className={talerLinkClasses} data-testid="taler-pay-uri">
            Open in GNU Taler wallet
          </a>
          <div className="w-full max-w-md">
            <p
              className="text-small-regular text-ui-fg-subtle"
              id="taler-pay-uri-label"
            >
              Payment link (text alternative to the QR code):
            </p>
            <p
              className="text-small-regular break-all"
              aria-labelledby="taler-pay-uri-label"
            >
              {payUri}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button variant="secondary" size="small" onClick={handleCopyPayUri}>
              Copy payment link
            </Button>
            <Button
              variant="secondary"
              size="small"
              onClick={handleCancel}
              data-testid="taler-cancel-button"
            >
              Cancel
            </Button>
          </div>
          <span role="status" className="text-small-regular text-ui-fg-subtle">
            {copyFeedback}
          </span>
        </>
      )}

      {phase === "placing" && errorMessage && (
        <Button onClick={handleRetryPlaceOrder} size="large">
          Try completing the order again
        </Button>
      )}

      {phase === "expired" && (
        <>
          <p className="text-base-regular max-w-md">
            No payment arrived within 15 minutes, so we stopped checking. No
            money has been taken. You can start again, or refresh the page and
            choose your payment method once more.
          </p>
          <Button onClick={handleStart} size="large">
            Start again
          </Button>
        </>
      )}

      {phase === "unreachable" && (
        <>
          <p className="text-base-regular max-w-md">
            We could not reach the payment service after several attempts. Your
            connection may be offline or the server may be temporarily down. If
            you already paid, your money is safe — retry to continue checking.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button onClick={handleResume} size="large">
              Retry
            </Button>
            <Button variant="secondary" size="large" onClick={handleCancel}>
              Back
            </Button>
          </div>
        </>
      )}

      {phase === "order-gone" && (
        <>
          <p className="text-base-regular max-w-md">
            This payment session was cancelled or has expired on the payment
            server, and no money has been taken. Refresh the page and choose
            your payment method again to restart checkout.
          </p>
          <Button variant="secondary" size="large" onClick={handleCancel}>
            Back
          </Button>
        </>
      )}

      {phase === "already-paid" && (
        <>
          <p className="text-base-regular max-w-md">
            A payment for this purchase was already completed
            {alreadyPaidOrderId ? (
              <> (Taler order {alreadyPaidOrderId})</>
            ) : null}
            . To avoid paying twice, do not scan the QR code again.
          </p>
          <LocalizedClientLink
            href="/account/orders"
            className={talerLinkClasses}
            data-testid="taler-existing-order-link"
          >
            View your existing orders
          </LocalizedClientLink>
        </>
      )}

      <p
        role="status"
        aria-live="polite"
        className="text-small-regular text-ui-fg-subtle"
        data-testid="taler-payment-status"
      >
        {statusMessage}
      </p>

      {errorMessage && (
        <p
          role="alert"
          className="text-small-regular text-ui-fg-error"
          data-testid="taler-payment-error-message"
        >
          {errorMessage}
        </p>
      )}
    </div>
  )
}

export default PaymentButton
