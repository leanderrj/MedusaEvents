import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

type VendorRow = {
  vendor: string
  vendor_name: string
  currency_code: string
  order_count: number
  units: number
  gross: number
  orders: {
    order_id: string
    display_id: number
    taler_order_id?: string
    amount: number
  }[]
}

/**
 * Per-vendor settlement report over completed orders. Vendor attribution
 * comes from product.metadata.vendor; the Taler order id on each payment
 * session is included as the reconciliation reference.
 *
 * GET /admin/vendor-settlement
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)

  const { data: orders } = await query.graph({
    entity: "order",
    fields: [
      "id",
      "display_id",
      "currency_code",
      "created_at",
      "items.unit_price",
      "items.detail.quantity",
      "items.product.metadata",
      "payment_collections.status",
      "payment_collections.payment_sessions.provider_id",
      "payment_collections.payment_sessions.data",
    ],
  })

  const byVendor = new Map<string, VendorRow>()

  for (const order of orders) {
    const talerSession = (order.payment_collections ?? [])
      .flatMap((pc: any) => pc?.payment_sessions ?? [])
      .find((s: any) => s?.provider_id === "pp_taler_taler")
    const talerOrderId = talerSession?.data?.taler_order_id as string | undefined

    for (const item of order.items ?? []) {
      const meta = (item?.product?.metadata ?? {}) as Record<string, string>
      const vendor = meta.vendor ?? "unattributed"
      const vendorName = meta.vendor_name ?? "Unattributed"
      const key = `${vendor}:${order.currency_code}`

      let row = byVendor.get(key)
      if (!row) {
        row = {
          vendor,
          vendor_name: vendorName,
          currency_code: order.currency_code,
          order_count: 0,
          units: 0,
          gross: 0,
          orders: [],
        }
        byVendor.set(key, row)
      }

      const quantity = Number(item?.detail?.quantity ?? 0)
      const amount = Number(item?.unit_price ?? 0) * quantity
      row.units += quantity
      row.gross += amount

      let ref = row.orders.find((o) => o.order_id === order.id)
      if (!ref) {
        ref = {
          order_id: order.id,
          display_id: order.display_id,
          taler_order_id: talerOrderId,
          amount: 0,
        }
        row.orders.push(ref)
        row.order_count += 1
      }
      ref.amount += amount
    }
  }

  res.json({
    generated_at: new Date().toISOString(),
    vendors: [...byVendor.values()].sort((a, b) =>
      a.vendor.localeCompare(b.vendor)
    ),
  })
}
