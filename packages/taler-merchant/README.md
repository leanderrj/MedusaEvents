# taler-merchant

TypeScript client for the [GNU Taler](https://taler.net) merchant backend
private API: configuration/currency discovery, order creation, order status
with long-polling, refunds, deletion, and RFC 8959 `secret-token:` auth.
Zero runtime dependencies; Node ≥ 20 (uses global `fetch`).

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
```

## Status

POC-grade: the API surface above is exercised against the live Taler sandbox.
Planned under the grant: types generated from the Taler merchant OpenAPI
spec, completeness pass (instance management, webhook config, wire/transfer,
templates/OTP), TSDoc, dual ESM+CJS build. See `PLAN.md` Workstream A in the
repo root.

## License

AGPL-3.0-or-later.
