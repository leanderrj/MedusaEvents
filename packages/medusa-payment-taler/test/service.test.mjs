import { test } from "node:test"
import assert from "node:assert/strict"
import { TalerPaymentProviderService } from "../dist/index.js"

/**
 * Scripted merchant backend: routes requests by method+path, serves order
 * statuses from a queue so tests can replay duplicate, delayed, and
 * out-of-order events (PLAN C3).
 */
function mockBackend() {
  const state = {
    statusQueue: [], // shifted per GET order-status; last entry repeats
    log: [], // {method, path, body}
  }
  const fetch = async (url, init = {}) => {
    const u = new URL(url)
    const method = init.method ?? "GET"
    const body = init.body ? JSON.parse(init.body) : undefined
    state.log.push({ method, path: u.pathname, body })

    const respond = (payload, status = 200) =>
      new Response(JSON.stringify(payload), { status })

    if (method === "POST" && u.pathname.endsWith("/private/orders")) {
      return respond({ order_id: body.order.order_id ?? "ord-1", token: "tok" })
    }
    if (method === "GET" && /\/private\/orders\/[^/]+$/.test(u.pathname)) {
      const next =
        state.statusQueue.length > 1
          ? state.statusQueue.shift()
          : state.statusQueue[0]
      if (!next) throw new Error("mock backend: status queue empty")
      if (next.httpStatus) return respond(next, next.httpStatus)
      return respond(next)
    }
    if (method === "POST" && u.pathname.endsWith("/refund")) {
      return respond({ taler_refund_uri: "taler://refund/x" })
    }
    if (method === "DELETE") {
      return new Response(null, { status: 204 })
    }
    throw new Error(`mock backend: unhandled ${method} ${u.pathname}`)
  }
  return { state, fetch }
}

const unpaid = {
  order_status: "unpaid",
  taler_pay_uri: "taler://pay/x",
  order_status_url: "https://merchant.test/status",
}
const claimed = { order_status: "claimed", contract_terms: {} }
const paid = (over = {}) => ({
  order_status: "paid",
  contract_terms: { amount: "KUDOS:45" },
  refunded: false,
  refund_pending: false,
  wired: false,
  order_status_url: "https://merchant.test/status",
  ...over,
})

function service(backend) {
  return new TalerPaymentProviderService(
    {},
    {
      merchantUrl: "https://merchant.test/instances/x",
      accessToken: "tok",
      fetch: backend.fetch,
    }
  )
}

test("complete lifecycle: created → pending → paid/captured → refunded", async () => {
  const backend = mockBackend()
  const svc = service(backend)

  backend.state.statusQueue = [unpaid]
  const initiated = await svc.initiatePayment({
    amount: 45,
    currency_code: "kudos",
    data: {},
  })
  assert.equal(initiated.id, initiated.data.taler_order_id)
  assert.equal(initiated.data.taler_pay_uri, "taler://pay/x")

  backend.state.statusQueue = [unpaid]
  let res = await svc.getPaymentStatus({ data: initiated.data })
  assert.equal(res.status, "pending")

  backend.state.statusQueue = [paid()]
  res = await svc.authorizePayment({ data: res.data })
  assert.equal(res.status, "captured")
  assert.equal(res.data.order_status, "paid")

  // partial refund: backend reports no prior refunds → cumulative = 5
  backend.state.statusQueue = [paid()]
  res = await svc.refundPayment({ amount: 5, data: res.data })
  const refundCall = backend.state.log.findLast((c) => c.path.endsWith("/refund"))
  assert.equal(refundCall.body.refund, "KUDOS:5")
  assert.equal(res.data.taler_refund_uri, "taler://refund/x")

  // second refund: prior cumulative 5 + increment 2 → posts 7, not 2
  backend.state.statusQueue = [paid({ refunded: true, refund_amount: "KUDOS:5" })]
  await svc.refundPayment({ amount: 2, data: res.data })
  const refund2 = backend.state.log.findLast((c) => c.path.endsWith("/refund"))
  assert.equal(refund2.body.refund, "KUDOS:7")
})

test("duplicate paid events are idempotent no-ops", async () => {
  const backend = mockBackend()
  const svc = service(backend)
  let data = { taler_order_id: "ord-1", taler_currency: "KUDOS" }

  for (let i = 0; i < 3; i++) {
    backend.state.statusQueue = [paid()]
    const res = await svc.getPaymentStatus({ data })
    assert.equal(res.status, "captured")
    data = res.data
  }
})

test("delayed out-of-order reads never regress a paid session", async () => {
  const backend = mockBackend()
  const svc = service(backend)

  backend.state.statusQueue = [paid()]
  let res = await svc.getPaymentStatus({
    data: { taler_order_id: "ord-1", taler_currency: "KUDOS" },
  })
  assert.equal(res.status, "captured")

  for (const stale of [unpaid, claimed]) {
    backend.state.statusQueue = [stale]
    res = await svc.getPaymentStatus({ data: res.data })
    assert.equal(res.status, "captured", `stale ${stale.order_status} read regressed`)
    assert.equal(res.data.order_status, "paid")
  }
})

test("updatePayment ignores a stale unpaid read after paid (no cancel/recreate)", async () => {
  const backend = mockBackend()
  const svc = service(backend)

  backend.state.statusQueue = [paid()]
  const res = await svc.getPaymentStatus({
    data: { taler_order_id: "ord-1", taler_currency: "KUDOS" },
  })

  backend.state.statusQueue = [unpaid]
  const before = backend.state.log.length
  const updated = await svc.updatePayment({
    amount: 50,
    currency_code: "kudos",
    data: res.data,
  })
  assert.equal(updated.data.taler_order_id, "ord-1")
  const later = backend.state.log.slice(before)
  assert.equal(later.some((c) => c.method === "DELETE"), false, "deleted paid order")
  assert.equal(
    later.some((c) => c.method === "POST" && c.path.endsWith("/private/orders")),
    false,
    "recreated order on stale read"
  )
})

test("property: any interleaving of status reads advances monotonically", async () => {
  const rank = { pending: 0, captured: 1 }
  const events = [unpaid, claimed, paid(), unpaid, claimed, paid()]
  // a few deterministic shuffles of the event stream
  const orders = [
    [0, 1, 2, 3, 4, 5],
    [2, 0, 1, 3, 4, 5],
    [5, 4, 3, 2, 1, 0],
    [0, 2, 1, 5, 3, 4],
  ]
  for (const order of orders) {
    const backend = mockBackend()
    const svc = service(backend)
    let data = { taler_order_id: "ord-1", taler_currency: "KUDOS" }
    let prev = -1
    for (const i of order) {
      backend.state.statusQueue = [events[i]]
      const res = await svc.getPaymentStatus({ data })
      data = res.data
      assert.ok(
        rank[res.status] >= prev,
        `sequence ${order}: status ${res.status} regressed`
      )
      prev = rank[res.status]
    }
  }
})

test("webhook: paid order verifies against backend and captures", async () => {
  const backend = mockBackend()
  const svc = service(backend)
  backend.state.statusQueue = [paid()]

  const result = await svc.getWebhookActionAndData({
    data: { event_type: "pay", order_id: "ord-1" },
    rawData: JSON.stringify({ event_type: "pay", order_id: "ord-1" }),
    headers: {},
  })
  assert.equal(result.action, "captured")
  assert.equal(result.data.session_id, "ord-1")
  assert.equal(result.data.amount, 45)
})

test("webhook: unpaid, unknown-order, and garbage payloads are not_supported", async () => {
  const backend = mockBackend()
  const svc = service(backend)

  backend.state.statusQueue = [unpaid]
  let res = await svc.getWebhookActionAndData({
    data: {},
    rawData: JSON.stringify({ order_id: "ord-1" }),
    headers: {},
  })
  assert.equal(res.action, "not_supported")

  backend.state.statusQueue = [{ httpStatus: 404, code: 2005 }]
  res = await svc.getWebhookActionAndData({
    data: { order_id: "ghost" },
    rawData: "",
    headers: {},
  })
  assert.equal(res.action, "not_supported")

  res = await svc.getWebhookActionAndData({
    data: {},
    rawData: "not json",
    headers: {},
  })
  assert.equal(res.action, "not_supported")
})
