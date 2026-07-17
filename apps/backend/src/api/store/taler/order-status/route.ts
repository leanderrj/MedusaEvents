import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { TalerMerchantClient } from "taler-merchant"

/**
 * Storefront polling endpoint: reports whether a Taler order has been paid.
 * Proxies the merchant backend server-side so the browser needs no CORS
 * exception and the access token stays private.
 *
 * GET /store/taler/order-status?order_id=...
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const orderId = req.query.order_id as string | undefined
  if (!orderId) {
    res.status(400).json({ message: "order_id is required" })
    return
  }

  const client = new TalerMerchantClient({
    baseUrl:
      process.env.TALER_MERCHANT_URL ??
      "https://backend.demo.taler.net/instances/sandbox",
    accessToken: process.env.TALER_MERCHANT_TOKEN ?? "sandbox",
  })

  const status = await client.getOrderStatus(orderId)
  res.json({
    order_status: status.order_status,
    taler_pay_uri:
      status.order_status === "unpaid" ? status.taler_pay_uri : undefined,
  })
}
