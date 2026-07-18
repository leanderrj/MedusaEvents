import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { TalerMerchantClient, TalerMerchantError } from "taler-merchant"

/**
 * Storefront polling endpoint: reports whether a Taler order has been paid.
 * Proxies the merchant backend server-side so the browser needs no CORS
 * exception and the access token stays private.
 *
 * Responses:
 * - 200 { order_status, taler_pay_uri?, already_paid_order_id? }
 * - 404 when the Taler order no longer exists (expired/cancelled/deleted) —
 *   the storefront shows its "session no longer available" state
 * - 502 when the merchant backend is unreachable or errors
 *
 * GET /store/taler/order-status?order_id=...&session_id=...
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const orderId = req.query.order_id as string | undefined
  if (!orderId) {
    res.status(400).json({ message: "order_id is required" })
    return
  }
  const sessionId = req.query.session_id as string | undefined

  const client = new TalerMerchantClient({
    baseUrl:
      process.env.TALER_MERCHANT_URL ??
      "https://backend.demo.taler.net/instances/sandbox",
    accessToken: process.env.TALER_MERCHANT_TOKEN ?? "sandbox",
  })

  try {
    const status = await client.getOrderStatus(orderId, { sessionId })
    res.json({
      order_status: status.order_status,
      taler_pay_uri:
        status.order_status === "unpaid" ? status.taler_pay_uri : undefined,
      already_paid_order_id:
        status.order_status === "unpaid"
          ? status.already_paid_order_id
          : undefined,
    })
  } catch (e) {
    if (e instanceof TalerMerchantError && e.status === 404) {
      res.status(404).json({ message: "Taler order not found" })
      return
    }
    res.status(502).json({ message: "Taler merchant backend unavailable" })
  }
}
