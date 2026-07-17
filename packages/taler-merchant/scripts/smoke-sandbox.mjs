/**
 * Live smoke test against a real GNU Taler merchant backend.
 *
 *   TALER_MERCHANT_URL=... TALER_MERCHANT_TOKEN=... pnpm smoke:sandbox
 *
 * Defaults to the public sandbox instance. Exercises every endpoint group
 * of the client read-only where possible; write operations (order, webhook,
 * template) create uniquely-named resources and clean up after themselves.
 * Not part of `pnpm test` — network required.
 */
import { TalerMerchantClient, TalerMerchantError, formatAmount } from "../dist/esm/index.js"

const baseUrl =
  process.env.TALER_MERCHANT_URL ??
  "https://backend.demo.taler.net/instances/sandbox"
const accessToken = process.env.TALER_MERCHANT_TOKEN ?? "sandbox"

const client = new TalerMerchantClient({ baseUrl, accessToken })
const runId = `smoke-${Date.now().toString(36)}`
let failures = 0

async function step(name, fn, { optional = false } = {}) {
  try {
    const result = await fn()
    console.log(`ok       ${name}${result !== undefined ? ` — ${result}` : ""}`)
  } catch (e) {
    const detail =
      e instanceof TalerMerchantError
        ? `HTTP ${e.status} ${JSON.stringify(e.body ?? "")}`.slice(0, 200)
        : e.message
    if (optional) {
      console.log(`skipped  ${name} — ${detail}`)
    } else {
      failures++
      console.error(`FAIL     ${name} — ${detail}`)
    }
  }
}

console.log(`# taler-merchant smoke test against ${baseUrl}\n`)

let currency = "KUDOS"
await step("getConfig", async () => {
  const config = await client.getConfig()
  currency = config.currency
  return `currency ${config.currency}, version ${config.version ?? "?"}`
})

await step("checkAccess", async () => {
  const ok = await client.checkAccess()
  if (!ok) throw new Error("token rejected")
})

let orderId
await step("createOrder", async () => {
  const created = await client.createOrder({
    order: {
      amount: formatAmount(currency, 1),
      summary: `smoke test ${runId}`,
      order_id: `${runId}-order`,
    },
  })
  orderId = created.order_id
  return orderId
})

await step("createOrder idempotency (same order_id)", async () => {
  const again = await client.createOrder({
    order: {
      amount: formatAmount(currency, 1),
      summary: `smoke test ${runId}`,
      order_id: `${runId}-order`,
    },
  })
  if (again.order_id !== orderId) throw new Error("different order id")
})

await step("getOrderStatus", async () => {
  const status = await client.getOrderStatus(orderId)
  if (status.order_status !== "unpaid") throw new Error(status.order_status)
  if (!status.taler_pay_uri?.startsWith("taler")) throw new Error("no pay uri")
  return "unpaid, taler:// URI present"
})

await step("getOrderStatus long-poll (1s timeout)", async () => {
  await client.getOrderStatus(orderId, { timeoutMs: 1000 })
})

await step("listOrders", async () => {
  const history = await client.listOrders({ limit: "5" })
  return `${history.orders.length} orders`
})

await step("webhook add/list/get/update/delete", async () => {
  const webhookId = `${runId}-hook`
  await client.addWebhook({
    webhook_id: webhookId,
    event_type: "pay",
    url: "https://example.com/taler-webhook",
    http_method: "POST",
    body_template: "{{ }}",
  })
  const list = await client.listWebhooks()
  if (!list.webhooks.some((w) => w.webhook_id === webhookId)) {
    throw new Error("added webhook not listed")
  }
  await client.getWebhook(webhookId)
  await client.updateWebhook(webhookId, {
    event_type: "refund",
    url: "https://example.com/taler-webhook2",
    http_method: "POST",
  })
  await client.deleteWebhook(webhookId)
})

await step(
  "template add/get/use/delete",
  async () => {
    const templateId = `${runId}-tpl`
    await client.addTemplate({
      template_id: templateId,
      template_description: "smoke test template",
      template_contract: {
        summary: "smoke template order",
        amount: formatAmount(currency, 1),
        minimum_age: 0,
        pay_duration: { d_us: 15 * 60 * 1_000_000 },
      },
    })
    await client.getTemplate(templateId)
    const fromTemplate = await client.useTemplate(templateId, {})
    await client.deleteOrder(fromTemplate.order_id).catch(() => {})
    await client.deleteTemplate(templateId)
  },
  { optional: true } // some backends disable templates
)

await step("listOtpDevices", async () => {
  const list = await client.listOtpDevices()
  return `${list.otp_devices.length} devices`
})

await step("listTransfers", async () => {
  const list = await client.listTransfers({ limit: "5" })
  return `${list.transfers.length} transfers`
})

await step("listAccounts", async () => {
  const list = await client.listAccounts()
  return `${list.accounts.length} accounts`
})

await step(
  "forgetOrder (forgettable field)",
  async () => {
    await client.forgetOrder(orderId, { fields: ["$.fulfillment_message"] })
  },
  { optional: true } // only fields marked forgettable can be forgotten
)

await step("deleteOrder (cleanup)", async () => {
  await client.deleteOrder(orderId)
})

console.log(failures ? `\n${failures} step(s) FAILED` : "\nall steps passed")
process.exit(failures ? 1 : 0)
