/**
 * Types for the GNU Taler merchant backend private API (subset).
 * Hand-written for the POC; the grant work generates these from the
 * merchant OpenAPI specification.
 */

/** Taler amount string, e.g. "KUDOS:1.5" or "EUR:24.95". */
export type AmountString = `${string}:${string}` | string

export interface MerchantConfig {
  currency: string
  currencies?: Record<
    string,
    {
      name: string
      currency: string
      num_fractional_input_digits: number
      num_fractional_normal_digits: number
      num_fractional_trailing_zero_digits: number
      alt_unit_names: Record<string, string>
    }
  >
  version?: string
  name?: string
}

export interface OrderCreateRequest {
  order: {
    amount: AmountString
    summary: string
    /** URL (or taler://fulfillment-success/...) shown after payment. */
    fulfillment_url?: string
    fulfillment_message?: string
    order_id?: string
    public_reorder_url?: string
    auto_refund?: { d_us: number }
    extra?: Record<string, unknown>
  }
  refund_delay?: { d_us: number }
  payment_target?: string
  create_token?: boolean
  session_id?: string
}

export interface OrderCreateResponse {
  order_id: string
  token?: string
  pay_deadline?: { t_s: number | "never" }
}

export type OrderStatusString = "unpaid" | "claimed" | "paid"

export interface CheckPaymentUnpaidResponse {
  order_status: "unpaid"
  taler_pay_uri: string
  order_status_url: string
  creation_time?: { t_s: number | "never" }
  summary?: string
  total_amount?: AmountString
  already_paid_order_id?: string
}

export interface CheckPaymentClaimedResponse {
  order_status: "claimed"
  contract_terms: Record<string, unknown>
  order_status_url?: string
}

export interface CheckPaymentPaidResponse {
  order_status: "paid"
  contract_terms: Record<string, unknown>
  refunded: boolean
  refund_pending: boolean
  wired: boolean
  deposit_total?: AmountString
  refund_amount?: AmountString
  refund_details?: {
    reason: string
    pending: boolean
    timestamp: { t_s: number | "never" }
    amount: AmountString
  }[]
  order_status_url: string
  last_payment?: { t_s: number | "never" }
  wire_details?: unknown[]
  wire_reports?: unknown[]
}

export type MerchantOrderStatus =
  | CheckPaymentUnpaidResponse
  | CheckPaymentClaimedResponse
  | CheckPaymentPaidResponse

export interface RefundRequest {
  refund: AmountString
  reason: string
}

export interface RefundResponse {
  taler_refund_uri?: string
  h_contract?: string
}

export interface OrderHistoryEntry {
  order_id: string
  row_id: number
  timestamp: { t_s: number | "never" }
  amount: AmountString
  summary: string
  refundable: boolean
  paid: boolean
}

export interface OrderHistory {
  orders: OrderHistoryEntry[]
}

// ---------------------------------------------------------------------------
// Completeness pass (PLAN A1): webhooks, templates, OTP devices, transfers,
// bank accounts, order forget. Field shapes follow the merchant API
// reference; the grant's A2 work replaces them with OpenAPI-generated types.
// ---------------------------------------------------------------------------

/** PATCH /private/orders/{id}/forget */
export interface ForgetRequest {
  /**
   * JSON paths (RFC 8259 dotted/star notation per the Taler spec, e.g.
   * "$.wire_fee" or "$.products[0].description") of the contract-terms
   * fields to forget. Only fields marked forgettable can be forgotten.
   */
  fields: string[]
}

/** Webhook trigger event. The backend currently emits "pay" and "refund". */
export type WebhookEventType = "pay" | "refund" | (string & {})

export interface WebhookAddDetails {
  webhook_id: string
  event_type: WebhookEventType
  url: string
  http_method: string
  /** Mustache template expanding to the HTTP headers of the notification. */
  header_template?: string
  /** Mustache template expanding to the body of the notification. */
  body_template?: string
}

export type WebhookPatchDetails = Omit<WebhookAddDetails, "webhook_id">

export interface WebhookEntry {
  webhook_id: string
  event_type: WebhookEventType
}

export interface WebhookSummaryResponse {
  webhooks: WebhookEntry[]
}

export type WebhookDetails = WebhookPatchDetails

export interface TemplateContractDetails {
  summary?: string
  currency?: string
  amount?: AmountString
  /** Minimum age required to pay for the contract. */
  minimum_age: number
  /** How long the wallet may take to pay an order created from the template. */
  pay_duration: { d_us: number | "forever" }
}

export interface TemplateAddDetails {
  template_id: string
  template_description: string
  /** OTP device used to confirm payments for this template. */
  otp_id?: string
  template_contract: TemplateContractDetails
  /** Fields the wallet user may edit (e.g. summary, amount). */
  editable_defaults?: Record<string, unknown>
}

export type TemplatePatchDetails = Omit<TemplateAddDetails, "template_id">

export interface TemplateEntry {
  template_id: string
  template_description: string
}

export interface TemplateSummaryResponse {
  templates: TemplateEntry[]
}

export interface TemplateDetails {
  template_description: string
  otp_id?: string
  template_contract: TemplateContractDetails
  editable_defaults?: Record<string, unknown>
}

/** Public POST /templates/{id}: create an order from a template. */
export interface UsingTemplateDetails {
  summary?: string
  amount?: AmountString
}

export type OtpAlgorithm =
  | "NONE"
  | "TOTP_WITHOUT_PRICE"
  | "TOTP_WITH_PRICE"
  | number

export interface OtpDeviceAddDetails {
  otp_device_id: string
  otp_device_description: string
  /** Base32-encoded key. */
  otp_key: string
  otp_algorithm: OtpAlgorithm
  otp_ctr?: number
}

export type OtpDevicePatchDetails = Omit<OtpDeviceAddDetails, "otp_device_id">

export interface OtpDeviceEntry {
  otp_device_id: string
  device_description: string
}

export interface OtpDeviceSummaryResponse {
  otp_devices: OtpDeviceEntry[]
}

/** POST /private/transfers: inform the backend about an incoming wire. */
export interface TransferInformation {
  credit_amount: AmountString
  /** Wire transfer identifier. */
  wtid: string
  payto_uri: string
  exchange_url: string
}

export interface TransferDetails {
  credit_amount: AmountString
  wtid: string
  payto_uri: string
  exchange_url: string
  transfer_serial_id: number
  execution_time?: { t_s: number | "never" }
  /** True once the merchant confirmed this against exchange records. */
  verified?: boolean
  confirmed?: boolean
  expected?: boolean
}

export interface TransferList {
  transfers: TransferDetails[]
}

export interface AccountAddDetails {
  payto_uri: string
  /** Facade URL for automatic credit-transfer import (e.g. libeufin). */
  credit_facade_url?: string
  credit_facade_credentials?: Record<string, unknown>
}

export interface AccountPatchDetails {
  credit_facade_url?: string
  credit_facade_credentials?: Record<string, unknown>
}

export interface BankAccountEntry {
  payto_uri: string
  /** Hash identifying the account; used as the resource id in URLs. */
  h_wire: string
  salt?: string
  credit_facade_url?: string
  active?: boolean
}

export interface AccountsSummaryResponse {
  accounts: BankAccountEntry[]
}
