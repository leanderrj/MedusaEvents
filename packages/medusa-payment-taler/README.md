# medusa-payment-taler

[GNU Taler](https://taler.net) payment provider for MedusaJS v2, built on the
[`taler-merchant`](../taler-merchant) client. Creates Taler orders for Medusa
payment sessions, exposes the `taler://pay/` URI for QR/deep-link checkout,
maps payment and refund lifecycles, and keeps the merchant access token
server-side.

## Install & configure

Register the provider in `medusa-config.ts`:

```ts
modules: [
  {
    resolve: "@medusajs/medusa/payment",
    options: {
      providers: [
        {
          resolve: "medusa-payment-taler",
          id: "taler",
          options: {
            merchantUrl: process.env.TALER_MERCHANT_URL,
            accessToken: process.env.TALER_MERCHANT_TOKEN,
            // Sandbox only — maps store currency 1:1 onto KUDOS.
            // Leave unset in real deployments.
            talerCurrency: process.env.TALER_CURRENCY,
          },
        },
      ],
    },
  },
]
```

Then enable the "taler" provider on a region in Medusa Admin.

## Lifecycle mapping

| Medusa | Taler |
|--------|-------|
| `initiatePayment` | create order; session data gets order id, claim token, `taler_pay_uri` |
| `getPaymentStatus` / `authorizePayment` | `unpaid`/`claimed` → pending, `paid` → captured |
| `capturePayment` | no-op — a Taler payment implies capture |
| `refundPayment` | cumulative-total refund (increments summed onto the order's current `refund_amount`) |
| `cancelPayment` / `deletePayment` | delete unpaid order; paid/claimed orders kept for reconciliation |
| `updatePayment` | unpaid + amount change → cancel & recreate |
| webhooks | supported: payloads are untrusted wake-up signals, re-verified against the backend before acting; register with `ensureTalerWebhooks` (polling still works without) |

Reliability: session status only advances (unpaid → claimed → paid) — a
monotonic status rank discards duplicate, delayed, or out-of-order reads,
so replayed events can never regress a paid session or trigger a
cancel/recreate of a paid order.

## Status

POC-grade, verified end-to-end against the public Taler sandbox (order →
wallet payment → capture → partial refund), with a service-level test
matrix covering lifecycle, replay, and out-of-order events. Still open
under the grant: Medusa Admin configuration surface, multi-instance
support, packaged storefront checkout components, WCAG 2.1 AA audit. See
`PLAN.md` Workstream B in the repo root.

## License

AGPL-3.0-or-later.
