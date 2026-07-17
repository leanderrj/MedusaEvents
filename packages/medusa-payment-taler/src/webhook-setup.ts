import type { TalerMerchantClient, WebhookAddDetails } from "taler-merchant"

export interface TalerWebhookSetupOptions {
  /**
   * Publicly reachable Medusa webhook endpoint for this provider, e.g.
   * https://shop.example.com/hooks/payment/taler_taler
   */
  url: string
  /**
   * Optional bearer token the merchant backend will send in the
   * Authorization header so the Medusa endpoint can reject spoofed calls.
   * (The provider re-verifies against the merchant backend either way.)
   */
  authToken?: string
}

const WEBHOOK_IDS = ["medusa-pay", "medusa-refund"] as const

/**
 * The provider only needs the Taler order id from a webhook: every event is
 * treated as a wake-up signal and re-verified against the merchant backend
 * before any Medusa state changes (see service.getWebhookActionAndData).
 */
function webhookDetails(
  webhookId: (typeof WEBHOOK_IDS)[number],
  eventType: "pay" | "refund",
  opts: TalerWebhookSetupOptions
): WebhookAddDetails {
  return {
    webhook_id: webhookId,
    event_type: eventType,
    url: opts.url,
    http_method: "POST",
    header_template: opts.authToken
      ? `Authorization: Bearer ${opts.authToken}\nContent-Type: application/json`
      : `Content-Type: application/json`,
    body_template: `{"event_type":"${eventType}","order_id":"{{order_id}}"}`,
  }
}

/**
 * Idempotently register the pay + refund webhooks on the merchant backend.
 * Safe to run at every backend boot.
 */
export async function ensureTalerWebhooks(
  client: TalerMerchantClient,
  opts: TalerWebhookSetupOptions
): Promise<void> {
  const existing = new Set(
    (await client.listWebhooks()).webhooks.map((w) => w.webhook_id)
  )
  for (const [id, event] of [
    ["medusa-pay", "pay"],
    ["medusa-refund", "refund"],
  ] as const) {
    const details = webhookDetails(id, event, opts)
    if (existing.has(id)) {
      const { webhook_id: _ignored, ...patch } = details
      await client.updateWebhook(id, patch)
    } else {
      await client.addWebhook(details)
    }
  }
}

/** Remove the webhooks registered by ensureTalerWebhooks. */
export async function removeTalerWebhooks(
  client: TalerMerchantClient
): Promise<void> {
  const existing = new Set(
    (await client.listWebhooks()).webhooks.map((w) => w.webhook_id)
  )
  for (const id of WEBHOOK_IDS) {
    if (existing.has(id)) {
      await client.deleteWebhook(id)
    }
  }
}
