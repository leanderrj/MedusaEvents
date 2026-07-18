import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { TalerMerchantClient } from "taler-merchant"

/**
 * Settlement v2 — per-vendor settlement report over orders.
 *
 * - Vendor attribution comes from product.metadata.vendor (see
 *   src/scripts/seed-event.ts); items whose product carries no vendor
 *   metadata are grouped under "unattributed".
 * - Refunds: Medusa v2 records refunds on payments
 *   (payment_collections.payments.refunds) as order-level amounts with no
 *   line-item linkage. When a Medusa *return* exists for the order, its
 *   return items do reference order line items, so we attribute the refund
 *   line-level (scaled to the actually refunded total). Otherwise the refund
 *   is attributed proportionally to each vendor's share of the order's item
 *   subtotal — flagged as `refund_attribution: "proportional"` per order and
 *   explained in the top-level `refund_attribution` note. Non-item amounts
 *   in a refund (e.g. shipping) are therefore distributed across vendors.
 * - Reconciliation: each order carries the Taler order id from its payment
 *   session; when the Taler merchant backend is reachable, the live order
 *   status (`wired`, `wire_details`, cumulative `refund_amount`) is attached
 *   so a vendor can trace order → Taler payment → bank credit. Lookups are
 *   optional and failure-tolerant: offline, the report still works and each
 *   order reports `taler: { available: false, error }`.
 *
 * GET /admin/vendor-settlement
 *   ?from=YYYY-MM-DD[THH:mm:ssZ]  filter: order created_at >= from
 *   ?to=YYYY-MM-DD[THH:mm:ssZ]    filter: order created_at <= to
 *                                 (a bare date means end-of-day inclusive)
 *   ?format=csv                   CSV instead of JSON (also via Accept:
 *                                 text/csv); one row per vendor
 *   ?format=csv&detail=orders     per-order detail CSV (one row per
 *                                 vendor × order)
 *   ?taler=0                      skip live Taler status lookups
 */

const TALER_LOOKUP_TIMEOUT_MS = 5_000

type TalerInfo = {
  available: boolean
  order_status?: string
  wired?: boolean
  refunded?: boolean
  refund_amount?: string
  wire_details?: unknown[]
  error?: string
}

type OrderRef = {
  order_id: string
  display_id: number
  created_at?: string
  taler_order_id?: string
  gross: number
  refunded: number
  net: number
  /**
   * How the order's refund was attributed to this vendor:
   * "none"         — no refund on the order
   * "line-level"   — a Medusa return identified the refunded line items
   * "proportional" — order-level refund split by vendor share of the
   *                  order's item subtotal
   */
  refund_attribution: "none" | "line-level" | "proportional"
  taler?: TalerInfo
}

type VendorRow = {
  vendor: string
  vendor_name: string
  currency_code: string
  order_count: number
  units: number
  gross: number
  refunded: number
  net: number
  orders: OrderRef[]
}

const round2 = (n: number) => Math.round(n * 100) / 100

/**
 * Split `total` across keys proportionally to `weights`, rounding each share
 * to 2 decimals and assigning the rounding drift to the largest share so the
 * shares always sum to round2(total).
 */
function splitProportionally(
  total: number,
  weights: Map<string, number>
): Map<string, number> {
  const shares = new Map<string, number>()
  const weightSum = [...weights.values()].reduce((a, b) => a + b, 0)
  if (weightSum <= 0 || total <= 0) {
    for (const key of weights.keys()) shares.set(key, 0)
    return shares
  }
  let allocated = 0
  let largestKey: string | undefined
  let largestWeight = -Infinity
  for (const [key, weight] of weights) {
    const share = round2((total * weight) / weightSum)
    shares.set(key, share)
    allocated = round2(allocated + share)
    if (weight > largestWeight) {
      largestWeight = weight
      largestKey = key
    }
  }
  const drift = round2(round2(total) - allocated)
  if (drift !== 0 && largestKey !== undefined) {
    shares.set(largestKey, round2((shares.get(largestKey) ?? 0) + drift))
  }
  return shares
}

function parseDateParam(
  value: string | undefined,
  endOfDay: boolean
): { date?: Date; error?: string } {
  if (!value) return {}
  let iso = value
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    iso = endOfDay ? `${value}T23:59:59.999Z` : `${value}T00:00:00.000Z`
  }
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return { error: `Invalid date: "${value}" (expected ISO date)` }
  }
  return { date }
}

function csvEscape(value: unknown): string {
  const s = value === undefined || value === null ? "" : String(value)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

function toCsv(rows: unknown[][]): string {
  return rows.map((r) => r.map(csvEscape).join(",")).join("\n") + "\n"
}

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)

  // --- Date-range filter (order creation date) -----------------------------
  const fromParam = req.query.from as string | undefined
  const toParam = req.query.to as string | undefined
  const from = parseDateParam(fromParam, false)
  const to = parseDateParam(toParam, true)
  if (from.error || to.error) {
    res.status(400).json({ message: from.error ?? to.error })
    return
  }
  const createdAt: Record<string, Date> = {}
  if (from.date) createdAt.$gte = from.date
  if (to.date) createdAt.$lte = to.date

  const { data: orders } = await query.graph({
    entity: "order",
    fields: [
      "id",
      "display_id",
      "currency_code",
      "created_at",
      "items.id",
      "items.unit_price",
      "items.detail.quantity",
      "items.product.metadata",
      "payment_collections.status",
      "payment_collections.payment_sessions.provider_id",
      "payment_collections.payment_sessions.data",
      "payment_collections.payments.refunds.amount",
    ],
    ...(Object.keys(createdAt).length ? { filters: { created_at: createdAt } } : {}),
  })

  // --- Returns (for line-level refund attribution when available) ----------
  // Medusa's payment refunds carry no line-item linkage; returns do. Fetched
  // separately and failure-tolerant so the core report never depends on it.
  const returnsByOrder = new Map<
    string,
    { item_id: string; quantity: number }[]
  >()
  try {
    const { data: returns } = await query.graph({
      entity: "return",
      fields: ["id", "order_id", "items.item_id", "items.quantity"],
    })
    for (const ret of returns ?? []) {
      if (!ret?.order_id) continue
      const list = returnsByOrder.get(ret.order_id) ?? []
      for (const ri of ret.items ?? []) {
        if (!ri?.item_id) continue
        list.push({ item_id: ri.item_id, quantity: Number(ri.quantity ?? 0) })
      }
      if (list.length) returnsByOrder.set(ret.order_id, list)
    }
  } catch {
    // No return data available — order-level refunds fall back to
    // proportional attribution below.
  }

  // --- Optional live Taler status lookups ----------------------------------
  const talerParam = req.query.taler as string | undefined
  const talerEnabled =
    talerParam !== "0" && talerParam !== "false" && !!process.env.TALER_MERCHANT_URL
  const talerByOrderId = new Map<string, TalerInfo>()

  const orderTalerIds = new Map<string, string>()
  for (const order of orders) {
    const session = (order.payment_collections ?? [])
      .flatMap((pc: any) => pc?.payment_sessions ?? [])
      .find((s: any) => s?.provider_id === "pp_taler_taler")
    const talerOrderId = session?.data?.taler_order_id as string | undefined
    if (talerOrderId) orderTalerIds.set(order.id, talerOrderId)
  }

  if (talerEnabled && orderTalerIds.size) {
    // Bound each lookup so an unreachable merchant backend cannot stall the
    // report; individual failures degrade to { available: false }.
    const guardedFetch: typeof globalThis.fetch = (input, init) =>
      globalThis.fetch(input, {
        ...init,
        signal: init?.signal
          ? AbortSignal.any([init.signal, AbortSignal.timeout(TALER_LOOKUP_TIMEOUT_MS)])
          : AbortSignal.timeout(TALER_LOOKUP_TIMEOUT_MS),
      })
    const client = new TalerMerchantClient({
      baseUrl: process.env.TALER_MERCHANT_URL!,
      accessToken: process.env.TALER_MERCHANT_TOKEN,
      fetch: guardedFetch,
    })
    const uniqueIds = [...new Set(orderTalerIds.values())]
    await Promise.all(
      uniqueIds.map(async (id) => {
        try {
          const status = await client.getOrderStatus(id)
          const info: TalerInfo = {
            available: true,
            order_status: status.order_status,
          }
          if (status.order_status === "paid") {
            info.wired = status.wired
            info.refunded = status.refunded
            info.refund_amount = status.refund_amount
            info.wire_details = status.wire_details
          }
          talerByOrderId.set(id, info)
        } catch (e) {
          talerByOrderId.set(id, {
            available: false,
            error: e instanceof Error ? e.message : String(e),
          })
        }
      })
    )
  }

  // --- Aggregate per vendor ------------------------------------------------
  const byVendor = new Map<string, VendorRow>()

  for (const order of orders) {
    const talerOrderId = orderTalerIds.get(order.id)

    // Vendor slice of this order: gross per vendor + item→vendor lookup.
    const vendorGross = new Map<string, number>()
    const vendorUnits = new Map<string, number>()
    const vendorMeta = new Map<string, { name: string }>()
    const itemVendor = new Map<string, string>()
    const itemUnitPrice = new Map<string, number>()

    for (const item of order.items ?? []) {
      const meta = (item?.product?.metadata ?? {}) as Record<string, string>
      const vendor = meta.vendor ?? "unattributed"
      const vendorName = meta.vendor_name ?? "Unattributed"
      const quantity = Number(item?.detail?.quantity ?? 0)
      const unitPrice = Number(item?.unit_price ?? 0)
      vendorMeta.set(vendor, { name: vendorName })
      vendorGross.set(vendor, (vendorGross.get(vendor) ?? 0) + unitPrice * quantity)
      vendorUnits.set(vendor, (vendorUnits.get(vendor) ?? 0) + quantity)
      if (item?.id) {
        itemVendor.set(item.id, vendor)
        itemUnitPrice.set(item.id, unitPrice)
      }
    }
    if (!vendorGross.size) continue

    // Order-level refund total: sum of Medusa payment refunds.
    const refundTotal = (order.payment_collections ?? [])
      .flatMap((pc: any) => pc?.payments ?? [])
      .flatMap((p: any) => p?.refunds ?? [])
      .reduce((sum: number, r: any) => sum + Number(r?.amount ?? 0), 0)

    // Refund attribution: line-level via return items when possible,
    // otherwise proportional to each vendor's share of the item subtotal.
    let attribution: OrderRef["refund_attribution"] = "none"
    let refundShares = new Map<string, number>()
    if (refundTotal > 0) {
      const returnItems = returnsByOrder.get(order.id) ?? []
      const returnedValueByVendor = new Map<string, number>()
      for (const ri of returnItems) {
        const vendor = itemVendor.get(ri.item_id)
        if (!vendor) continue
        const value = (itemUnitPrice.get(ri.item_id) ?? 0) * ri.quantity
        returnedValueByVendor.set(
          vendor,
          (returnedValueByVendor.get(vendor) ?? 0) + value
        )
      }
      const returnedValue = [...returnedValueByVendor.values()].reduce(
        (a, b) => a + b,
        0
      )
      if (returnedValue > 0) {
        // Line-level: scale the returned item values to the actually
        // refunded total (they can differ by shipping or partial-value
        // refunds).
        attribution = "line-level"
        refundShares = splitProportionally(refundTotal, returnedValueByVendor)
      } else {
        attribution = "proportional"
        refundShares = splitProportionally(refundTotal, vendorGross)
      }
    }

    for (const [vendor, gross] of vendorGross) {
      const key = `${vendor}:${order.currency_code}`
      let row = byVendor.get(key)
      if (!row) {
        row = {
          vendor,
          vendor_name: vendorMeta.get(vendor)?.name ?? "Unattributed",
          currency_code: order.currency_code,
          order_count: 0,
          units: 0,
          gross: 0,
          refunded: 0,
          net: 0,
          orders: [],
        }
        byVendor.set(key, row)
      }
      const refunded = refundShares.get(vendor) ?? 0
      row.order_count += 1
      row.units += vendorUnits.get(vendor) ?? 0
      row.gross = round2(row.gross + gross)
      row.refunded = round2(row.refunded + refunded)
      row.net = round2(row.gross - row.refunded)
      row.orders.push({
        order_id: order.id,
        display_id: Number(order.display_id ?? 0),
        created_at: order.created_at
          ? new Date(order.created_at).toISOString()
          : undefined,
        taler_order_id: talerOrderId,
        gross: round2(gross),
        refunded,
        net: round2(gross - refunded),
        refund_attribution: attribution,
        taler: talerOrderId
          ? talerByOrderId.get(talerOrderId) ??
            (talerEnabled ? undefined : { available: false, error: "lookups disabled" })
          : undefined,
      })
    }
  }

  const vendors = [...byVendor.values()].sort((a, b) =>
    a.vendor.localeCompare(b.vendor)
  )

  // --- Rendering -----------------------------------------------------------
  const wantsCsv =
    req.query.format === "csv" || (req.headers.accept ?? "").includes("text/csv")

  if (wantsCsv) {
    const detail = req.query.detail === "orders"
    let csv: string
    if (detail) {
      csv = toCsv([
        [
          "vendor",
          "vendor_name",
          "currency_code",
          "order_id",
          "display_id",
          "created_at",
          "taler_order_id",
          "gross",
          "refunded",
          "net",
          "refund_attribution",
          "taler_order_status",
          "taler_wired",
        ],
        ...vendors.flatMap((v) =>
          v.orders.map((o) => [
            v.vendor,
            v.vendor_name,
            v.currency_code,
            o.order_id,
            o.display_id,
            o.created_at ?? "",
            o.taler_order_id ?? "",
            o.gross.toFixed(2),
            o.refunded.toFixed(2),
            o.net.toFixed(2),
            o.refund_attribution,
            o.taler?.order_status ?? "",
            o.taler?.wired === undefined ? "" : String(o.taler.wired),
          ])
        ),
      ])
    } else {
      csv = toCsv([
        [
          "vendor",
          "vendor_name",
          "currency_code",
          "order_count",
          "units",
          "gross",
          "refunded",
          "net",
        ],
        ...vendors.map((v) => [
          v.vendor,
          v.vendor_name,
          v.currency_code,
          v.order_count,
          v.units,
          v.gross.toFixed(2),
          v.refunded.toFixed(2),
          v.net.toFixed(2),
        ]),
      ])
    }
    res
      .status(200)
      .setHeader("Content-Type", "text/csv; charset=utf-8")
      .setHeader(
        "Content-Disposition",
        `attachment; filename="vendor-settlement${detail ? "-orders" : ""}.csv"`
      )
      .send(csv)
    return
  }

  res.json({
    generated_at: new Date().toISOString(),
    filters: {
      from: from.date?.toISOString() ?? null,
      to: to.date?.toISOString() ?? null,
    },
    // Documented for report consumers: Medusa records refunds at the
    // payment (order) level. Where a Medusa return identifies the refunded
    // line items we attribute line-level; otherwise proportionally to each
    // vendor's share of the order's item subtotal (see per-order
    // refund_attribution).
    refund_attribution:
      "line-level where Medusa return items identify refunded lines; otherwise proportional to vendor share of the order item subtotal",
    taler_lookups: talerEnabled ? "enabled" : "disabled",
    vendors,
  })
}
