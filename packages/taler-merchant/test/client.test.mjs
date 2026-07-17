import { test } from "node:test"
import assert from "node:assert/strict"
import { TalerMerchantClient, TalerMerchantError } from "taler-merchant"

const BASE = "https://merchant.test/instances/x"

/** Mock fetch that records requests and replays queued responses. */
function mockFetch(...responses) {
  const calls = []
  const fetch = async (url, init) => {
    calls.push({ url: new URL(url), init })
    const next = responses.shift()
    if (!next) throw new Error("mock fetch: no response queued")
    return next
  }
  return { fetch, calls }
}

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  })

function client(mock, accessToken = "sekrit") {
  return new TalerMerchantClient({
    baseUrl: `${BASE}///`, // trailing slashes must be stripped
    accessToken,
    fetch: mock.fetch,
  })
}

test("auth: bare token gets the RFC 8959 secret-token: prefix", async () => {
  const mock = mockFetch(json({ orders: [] }))
  await client(mock).listOrders()
  assert.equal(
    mock.calls[0].init.headers["Authorization"],
    "Bearer secret-token:sekrit"
  )
})

test("auth: pre-prefixed token is not double-prefixed", async () => {
  const mock = mockFetch(json({ orders: [] }))
  await client(mock, "secret-token:sekrit").listOrders()
  assert.equal(
    mock.calls[0].init.headers["Authorization"],
    "Bearer secret-token:sekrit"
  )
})

test("getConfig hits /config without auth header", async () => {
  const mock = mockFetch(json({ currency: "KUDOS", version: "18:0:6" }))
  const config = await client(mock).getConfig()
  assert.equal(config.currency, "KUDOS")
  const call = mock.calls[0]
  assert.equal(call.url.href, `${BASE}/config`)
  assert.equal(call.init.headers["Authorization"], undefined)
})

test("createOrder posts JSON body to /private/orders", async () => {
  const mock = mockFetch(json({ order_id: "ord-1", token: "claim-tok" }))
  const req = { order: { amount: "KUDOS:45", summary: "Day ticket" } }
  const created = await client(mock).createOrder(req)
  assert.equal(created.order_id, "ord-1")
  const call = mock.calls[0]
  assert.equal(call.init.method, "POST")
  assert.equal(call.url.pathname.endsWith("/private/orders"), true)
  assert.equal(call.init.headers["Content-Type"], "application/json")
  assert.deepEqual(JSON.parse(call.init.body), req)
})

test("getOrderStatus builds long-poll query and encodes the order id", async () => {
  const mock = mockFetch(json({ order_status: "unpaid", taler_pay_uri: "taler://pay/x" }))
  await client(mock).getOrderStatus("ord/weird id", {
    timeoutMs: 30_500.9,
    sessionId: "sess-1",
  })
  const url = mock.calls[0].url
  assert.equal(url.pathname.endsWith("/private/orders/ord%2Fweird%20id"), true)
  assert.equal(url.searchParams.get("timeout_ms"), "30500")
  assert.equal(url.searchParams.get("session_id"), "sess-1")
})

test("getOrderStatus omits timeout_ms when not long-polling", async () => {
  const mock = mockFetch(json({ order_status: "paid" }))
  await client(mock).getOrderStatus("ord-1")
  assert.equal(mock.calls[0].url.searchParams.has("timeout_ms"), false)
})

test("refundOrder posts cumulative refund to the refund endpoint", async () => {
  const mock = mockFetch(json({ taler_refund_uri: "taler://refund/x", h_contract: "h" }))
  const res = await client(mock).refundOrder("ord-1", {
    refund: "KUDOS:5",
    reason: "damaged",
  })
  assert.equal(res.taler_refund_uri, "taler://refund/x")
  const call = mock.calls[0]
  assert.equal(call.init.method, "POST")
  assert.equal(call.url.pathname.endsWith("/private/orders/ord-1/refund"), true)
  assert.deepEqual(JSON.parse(call.init.body), { refund: "KUDOS:5", reason: "damaged" })
})

test("deleteOrder tolerates 204 with no body", async () => {
  const mock = mockFetch(new Response(null, { status: 204 }))
  await client(mock).deleteOrder("ord-1")
  assert.equal(mock.calls[0].init.method, "DELETE")
})

test("non-2xx surfaces TalerMerchantError with status and parsed body", async () => {
  const talerError = { code: 2000, hint: "order unknown" }
  const mock = mockFetch(json(talerError, 404))
  const err = await client(mock)
    .getOrderStatus("nope")
    .then(
      () => assert.fail("expected rejection"),
      (e) => e
    )
  assert.equal(err instanceof TalerMerchantError, true)
  assert.equal(err.status, 404)
  assert.deepEqual(err.body, talerError)
})

test("non-JSON error body falls back to text", async () => {
  const mock = mockFetch(new Response("gateway timeout", { status: 504 }))
  const err = await client(mock)
    .getConfig()
    .then(
      () => assert.fail("expected rejection"),
      (e) => e
    )
  assert.equal(err.status, 504)
  assert.equal(err.body, "gateway timeout")
})

test("forgetOrder PATCHes the forget endpoint with field paths", async () => {
  const mock = mockFetch(new Response(null, { status: 200 }))
  await client(mock).forgetOrder("ord-1", { fields: ["$.fulfillment_message"] })
  const call = mock.calls[0]
  assert.equal(call.init.method, "PATCH")
  assert.equal(call.url.pathname.endsWith("/private/orders/ord-1/forget"), true)
  assert.deepEqual(JSON.parse(call.init.body), { fields: ["$.fulfillment_message"] })
})

test("webhook CRUD uses /private/webhooks with the right methods", async () => {
  const details = {
    webhook_id: "hook-1",
    event_type: "pay",
    url: "https://example.com/hook",
    http_method: "POST",
  }
  let mock = mockFetch(new Response(null, { status: 204 }))
  await client(mock).addWebhook(details)
  assert.equal(mock.calls[0].init.method, "POST")
  assert.equal(mock.calls[0].url.pathname.endsWith("/private/webhooks"), true)
  assert.deepEqual(JSON.parse(mock.calls[0].init.body), details)

  mock = mockFetch(new Response(null, { status: 204 }))
  await client(mock).updateWebhook("hook-1", { ...details, webhook_id: undefined })
  assert.equal(mock.calls[0].init.method, "PATCH")
  assert.equal(mock.calls[0].url.pathname.endsWith("/private/webhooks/hook-1"), true)

  mock = mockFetch(new Response(null, { status: 204 }))
  await client(mock).deleteWebhook("hook-1")
  assert.equal(mock.calls[0].init.method, "DELETE")
})

test("useTemplate hits the public endpoint without auth", async () => {
  const mock = mockFetch(json({ order_id: "tpl-ord-1" }))
  const created = await client(mock).useTemplate("tpl-1", { summary: "coffee" })
  assert.equal(created.order_id, "tpl-ord-1")
  const call = mock.calls[0]
  assert.equal(call.url.pathname.endsWith("/templates/tpl-1"), true)
  assert.equal(call.url.pathname.includes("/private/"), false)
  assert.equal(call.init.headers["Authorization"], undefined)
})

test("listTransfers passes filters through as query params", async () => {
  const mock = mockFetch(json({ transfers: [] }))
  await client(mock).listTransfers({ verified: "yes", limit: "5" })
  const url = mock.calls[0].url
  assert.equal(url.pathname.endsWith("/private/transfers"), true)
  assert.equal(url.searchParams.get("verified"), "yes")
  assert.equal(url.searchParams.get("limit"), "5")
})

test("checkAccess: 200 → true, 401/403 → false, other errors rethrow", async () => {
  assert.equal(await client(mockFetch(json({ orders: [] }))).checkAccess(), true)
  assert.equal(await client(mockFetch(json({}, 401))).checkAccess(), false)
  assert.equal(await client(mockFetch(json({}, 403))).checkAccess(), false)
  await assert.rejects(
    () => client(mockFetch(json({}, 500))).checkAccess(),
    (e) => e instanceof TalerMerchantError && e.status === 500
  )
})
