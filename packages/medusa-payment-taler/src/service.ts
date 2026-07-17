import { AbstractPaymentProvider, PaymentSessionStatus } from "@medusajs/framework/utils"
import {
  AuthorizePaymentInput,
  AuthorizePaymentOutput,
  CancelPaymentInput,
  CancelPaymentOutput,
  CapturePaymentInput,
  CapturePaymentOutput,
  DeletePaymentInput,
  DeletePaymentOutput,
  GetPaymentStatusInput,
  GetPaymentStatusOutput,
  InitiatePaymentInput,
  InitiatePaymentOutput,
  ProviderWebhookPayload,
  RefundPaymentInput,
  RefundPaymentOutput,
  RetrievePaymentInput,
  RetrievePaymentOutput,
  UpdatePaymentInput,
  UpdatePaymentOutput,
  WebhookActionResult,
} from "@medusajs/framework/types"
import {
  TalerMerchantClient,
  TalerMerchantError,
  amountToNumber,
  formatAmount,
  type CheckPaymentPaidResponse,
  type MerchantOrderStatus,
} from "taler-merchant"
import { isStatusRegression } from "./status-rank"

export interface TalerProviderOptions {
  /** Merchant backend instance base URL, e.g. https://backend.demo.taler.net/instances/sandbox */
  merchantUrl: string
  /** Instance access token (with or without the secret-token: prefix). */
  accessToken?: string
  /**
   * Currency to create Taler orders in, overriding the Medusa currency code.
   * Sandbox shim: the public demo backend only speaks KUDOS, so a demo store
   * priced in EUR maps 1:1 onto KUDOS. Leave unset in real deployments.
   */
  talerCurrency?: string
  /** Optional fulfillment message shown in the wallet after payment. */
  fulfillmentMessage?: string
  /** Injectable fetch for testing; defaults to global fetch. */
  fetch?: typeof globalThis.fetch
}

/** Medusa passes amounts as number | string | BigNumber-like objects. */
function toNumber(amount: unknown): number {
  if (typeof amount === "object" && amount !== null) {
    const v =
      (amount as { numeric_?: unknown }).numeric_ ??
      (amount as { value?: unknown }).value ??
      (amount as { numeric?: unknown }).numeric
    return Number(v)
  }
  return Number(amount)
}

type TalerSessionData = {
  taler_order_id: string
  taler_pay_uri?: string
  order_status_url?: string
  claim_token?: string
  taler_currency: string
  /** Last observed Taler order status; only ever advances (see status-rank). */
  order_status?: string
}

export class TalerPaymentProviderService extends AbstractPaymentProvider<TalerProviderOptions> {
  static identifier = "taler"

  protected client: TalerMerchantClient
  protected options: TalerProviderOptions

  constructor(cradle: Record<string, unknown>, options: TalerProviderOptions) {
    super(cradle, options)
    this.options = options
    this.client = new TalerMerchantClient({
      baseUrl: options.merchantUrl,
      accessToken: options.accessToken,
      fetch: options.fetch,
    })
  }

  static validateOptions(options: Record<string, unknown>) {
    if (!options.merchantUrl) {
      throw new Error("medusa-payment-taler requires the merchantUrl option")
    }
  }

  async initiatePayment(input: InitiatePaymentInput): Promise<InitiatePaymentOutput> {
    const currency = (this.options.talerCurrency ?? input.currency_code).toUpperCase()
    const summary =
      (input.data?.summary as string | undefined) ?? "Medusa order payment"

    const created = await this.client.createOrder({
      order: {
        amount: formatAmount(currency, toNumber(input.amount)),
        summary,
        fulfillment_message:
          this.options.fulfillmentMessage ?? "Thank you for your purchase!",
      },
    })

    // Immediately fetch status to expose the taler:// pay URI to the storefront.
    const status = await this.client.getOrderStatus(created.order_id)
    const data: TalerSessionData = {
      taler_order_id: created.order_id,
      claim_token: created.token,
      taler_currency: currency,
      taler_pay_uri:
        status.order_status === "unpaid" ? status.taler_pay_uri : undefined,
      order_status_url:
        "order_status_url" in status ? status.order_status_url : undefined,
    }

    return { id: created.order_id, data }
  }

  async getPaymentStatus(input: GetPaymentStatusInput): Promise<GetPaymentStatusOutput> {
    return this.refreshStatus(input.data as TalerSessionData)
  }

  async authorizePayment(input: AuthorizePaymentInput): Promise<AuthorizePaymentOutput> {
    return this.refreshStatus(input.data as TalerSessionData)
  }

  /**
   * Re-reads order status and merges it into the session data, discarding
   * regressions: a duplicate/delayed/out-of-order read (e.g. "unpaid"
   * arriving after "paid" was observed) must not move the session backwards.
   */
  protected async refreshStatus(data: TalerSessionData) {
    const status = await this.client.getOrderStatus(data.taler_order_id)
    if (isStatusRegression(data.order_status, status.order_status)) {
      return { status: this.mapStatusString(data.order_status), data }
    }
    return {
      status: this.mapStatus(status),
      data: { ...data, ...this.statusPatch(status) },
    }
  }

  /** Taler payment implies capture; nothing to do. */
  async capturePayment(input: CapturePaymentInput): Promise<CapturePaymentOutput> {
    return { data: input.data }
  }

  async refundPayment(input: RefundPaymentInput): Promise<RefundPaymentOutput> {
    const data = input.data as TalerSessionData
    const status = await this.client.getOrderStatus(data.taler_order_id)
    if (status.order_status !== "paid") {
      throw new Error(
        `Cannot refund Taler order ${data.taler_order_id}: status is ${status.order_status}`
      )
    }

    // The merchant API takes the *cumulative* refund amount.
    const alreadyRefunded = status.refund_amount
      ? amountToNumber(status.refund_amount)
      : 0
    const cumulative = alreadyRefunded + toNumber(input.amount)

    const res = await this.client.refundOrder(data.taler_order_id, {
      refund: formatAmount(data.taler_currency, cumulative),
      reason:
        (input.data?.refund_reason as string | undefined) ??
        "Refund issued from Medusa",
    })

    return {
      data: {
        ...data,
        taler_refund_uri: res.taler_refund_uri,
        refunded_total: cumulative,
      },
    }
  }

  async cancelPayment(input: CancelPaymentInput): Promise<CancelPaymentOutput> {
    const data = input.data as TalerSessionData
    try {
      await this.client.deleteOrder(data.taler_order_id)
    } catch (e) {
      // Paid or claimed orders cannot be deleted; leave them for reconciliation.
      if (!(e instanceof TalerMerchantError && [404, 409].includes(e.status))) {
        throw e
      }
    }
    return { data: input.data }
  }

  async deletePayment(input: DeletePaymentInput): Promise<DeletePaymentOutput> {
    return this.cancelPayment(input)
  }

  async retrievePayment(input: RetrievePaymentInput): Promise<RetrievePaymentOutput> {
    const data = input.data as TalerSessionData
    const { data: patched } = await this.refreshStatus(data)
    return { data: patched }
  }

  async updatePayment(input: UpdatePaymentInput): Promise<UpdatePaymentOutput> {
    const data = input.data as TalerSessionData | undefined
    if (!data?.taler_order_id) {
      return this.initiatePayment(input)
    }
    const status = await this.client.getOrderStatus(data.taler_order_id)
    if (isStatusRegression(data.order_status, status.order_status)) {
      // Stale read (e.g. "unpaid" after "paid"): never cancel/recreate on it.
      return { data }
    }
    if (status.order_status === "unpaid") {
      // Amount may have changed; replace the unpaid order.
      await this.cancelPayment({ data })
      return this.initiatePayment(input)
    }
    return { data: { ...data, ...this.statusPatch(status) } }
  }

  /**
   * Handle a merchant-backend webhook (registered via ensureTalerWebhooks).
   * The payload is treated as an untrusted wake-up signal carrying only a
   * Taler order id: the authoritative status is always re-fetched from the
   * merchant backend before Medusa acts on it.
   */
  async getWebhookActionAndData(
    payload: ProviderWebhookPayload["payload"]
  ): Promise<WebhookActionResult> {
    const orderId = this.webhookOrderId(payload)
    if (!orderId) {
      return { action: "not_supported" }
    }

    let status: MerchantOrderStatus
    try {
      status = await this.client.getOrderStatus(orderId)
    } catch {
      // Unknown order or backend hiccup — ignore rather than corrupt state.
      return { action: "not_supported" }
    }

    if (status.order_status === "paid") {
      const paid = status as CheckPaymentPaidResponse
      const amount = paid.contract_terms?.["amount"]
      return {
        action: "captured",
        data: {
          session_id: orderId,
          amount:
            typeof amount === "string" ? amountToNumber(amount) : 0,
        },
      }
    }
    // Unpaid/claimed events carry no actionable Medusa transition; the
    // authorize-time re-check remains the source of truth.
    return { action: "not_supported" }
  }

  protected webhookOrderId(
    payload: ProviderWebhookPayload["payload"]
  ): string | undefined {
    const fromData = (payload.data as { order_id?: unknown } | undefined)
      ?.order_id
    if (typeof fromData === "string" && fromData) {
      return fromData
    }
    try {
      const raw = payload.rawData
      const text =
        typeof raw === "string"
          ? raw
          : raw instanceof Uint8Array
            ? new TextDecoder().decode(raw)
            : undefined
      if (!text) return undefined
      const parsed = JSON.parse(text) as { order_id?: unknown }
      return typeof parsed.order_id === "string" && parsed.order_id
        ? parsed.order_id
        : undefined
    } catch {
      return undefined
    }
  }

  protected mapStatus(status: MerchantOrderStatus): PaymentSessionStatus {
    return this.mapStatusString(status.order_status)
  }

  protected mapStatusString(orderStatus: string | undefined): PaymentSessionStatus {
    switch (orderStatus) {
      case "paid":
        return PaymentSessionStatus.CAPTURED
      case "claimed":
      case "unpaid":
        return PaymentSessionStatus.PENDING
      default:
        return PaymentSessionStatus.PENDING
    }
  }

  protected statusPatch(status: MerchantOrderStatus): Record<string, unknown> {
    const patch: Record<string, unknown> = { order_status: status.order_status }
    if (status.order_status === "unpaid") {
      patch.taler_pay_uri = status.taler_pay_uri
    }
    if (status.order_status === "paid") {
      const paid = status as CheckPaymentPaidResponse
      patch.refunded = paid.refunded
      patch.refund_amount = paid.refund_amount
      patch.wired = paid.wired
      // Refund read-back (PLAN C1): let the storefront/status proxy surface
      // whether a refund is waiting for wallet pickup and its details.
      patch.refund_pending = paid.refund_pending
      if (paid.refund_details) {
        patch.refund_details = paid.refund_details
      }
    }
    return patch
  }
}
