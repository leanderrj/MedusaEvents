# Security notes

Security-relevant properties of the Taler ↔ Medusa integration
(PLAN Workstream F deliverable; input for the NGI Zero security review).

## Merchant access token

- The instance access token grants full control of the merchant backend
  instance (orders, refunds, webhooks, accounts). It lives **only** in the
  Medusa backend environment (`TALER_MERCHANT_TOKEN`); the provider and the
  status proxy use it server-side.
- The storefront polls `GET /store/taler/order-status` on the Medusa
  backend, which proxies to the merchant private API. The browser never
  sees the token and needs no CORS exception on the merchant backend
  (ADR 0004).
- The client normalizes tokens to RFC 8959 `secret-token:` form and sends
  them only as `Authorization: Bearer` headers — never in URLs or logs.

## Webhooks are untrusted input

Webhook payloads can be spoofed by anyone who can reach the endpoint. The
provider therefore treats them as **wake-up signals only**: it extracts an
order id, re-fetches the authoritative status from the merchant backend
over the authenticated channel, and only then returns an action to Medusa.
A spoofed webhook can at worst cause a harmless status re-check.
`ensureTalerWebhooks` can additionally set a bearer token header for the
Medusa endpoint to reject unsolicited calls early.

## State integrity

- Payment sessions only advance (unpaid → claimed → paid); duplicate,
  delayed, or out-of-order status reads are discarded (status-rank guard),
  so replayed events cannot flip a paid order back or trigger
  cancel/recreate of a paid Taler order.
- Refunds are cumulative on the Taler side; replayed refund requests are
  naturally idempotent, and refunds are only attempted against `paid`
  orders.

## What Taler does and doesn't reveal (merchant/GDPR angle)

- Customers are **anonymous to the merchant**: a Taler payment reveals no
  card number, account, name, or address to the shop. The merchant learns
  only that a valid payment for the contract occurred.
- Merchant income is **transparent and auditable**: deposits are tied to
  contract hashes and wire transfers (`wired`, `wire_details`), which is
  what the settlement report uses for reconciliation.
- The Medusa order still contains whatever personal data the shop collects
  (shipping address, email). Taler reduces payment-data exposure; it does
  not change the shop's GDPR duties for order data. The client supports
  `forgetOrder` for erasing forgettable contract fields after retention
  windows.

## Sandbox caveats

The public sandbox (`backend.demo.taler.net`) uses a shared, well-known
token — treat it as public infrastructure, never put real data there. The
KUDOS currency shim (ADR 0006) must be off in production.
