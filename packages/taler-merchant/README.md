# taler-merchant

TypeScript client for the [GNU Taler](https://taler.net) merchant backend
private API: configuration/currency discovery, order creation, order status
with long-polling, refunds, deletion, order forgetting, webhooks, templates,
OTP devices, wire transfers, bank accounts, and RFC 8959 `secret-token:`
auth. Zero runtime dependencies; Node ≥ 20 (uses global `fetch`); dual
ESM+CJS build.

Built for the NLnet NGI TALER project "GNU Taler for MedusaJS commerce" and
usable from any Node/TypeScript backend (Medusa, Fastify, plain Node).

## Usage

```ts
import { TalerMerchantClient, formatAmount } from "taler-merchant"

const client = new TalerMerchantClient({
  baseUrl: "https://backend.demo.taler.net/instances/sandbox",
  accessToken: "sandbox", // "secret-token:" prefix added automatically
})

const config = await client.getConfig() // currency discovery + liveness

const created = await client.createOrder({
  order: { amount: formatAmount("KUDOS", 24.95), summary: "Day ticket" },
})

// Long-poll up to 30s for the wallet to pay
const status = await client.getOrderStatus(created.order_id, {
  timeoutMs: 30_000,
})
if (status.order_status === "unpaid") {
  console.log("pay here:", status.taler_pay_uri)
}

// Refunds take the *cumulative* total, not the increment
await client.refundOrder(created.order_id, {
  refund: formatAmount("KUDOS", 5),
  reason: "damaged goods",
})
```

Errors surface as `TalerMerchantError` with the HTTP `status` and the Taler
error `body`. A custom `fetch` can be injected for testing.

Amount helpers: `parseAmount`, `formatAmount`, `amountToNumber`
(`CUR:x.y` format, 8 fractional digits max).

## Tests

```bash
pnpm build && pnpm test   # node --test with a mocked fetch, no network
pnpm smoke:sandbox        # live smoke test against a real merchant backend
```

The smoke test defaults to the public sandbox and exercises every endpoint
group (orders, webhooks, templates, OTP devices, transfers, accounts),
creating uniquely-named resources and cleaning up after itself. Point it at
your own backend with `TALER_MERCHANT_URL` / `TALER_MERCHANT_TOKEN`.

## Status

POC-grade but broad: the full surface above is exercised against the live
Taler sandbox. The type layer is hand-written — no merchant-API OpenAPI
spec is published upstream yet; generation slots in underneath the same
wrapper once it lands. See `docs/roadmap.md` in the repo root.

## License

Apache-2.0. This package is deliberately permissive so that other commerce
platforms, frameworks and merchant deployments can depend on it. The Medusa
payment provider and the demo applications in the same repository are
AGPL-3.0-or-later; see `NOTICE` and ADR 0008 in the repository root.
