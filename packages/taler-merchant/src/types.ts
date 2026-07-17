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
