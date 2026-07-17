# Installing GNU Taler payments in a Medusa project

Quickstart for adding `medusa-payment-taler` to a fresh MedusaJS v2 project.
(For running *this* demo repo, see the root `README.md`.)

## 1. Install

```bash
npm install medusa-payment-taler taler-merchant
```

(Until the packages are on npm, consume them from this repo via workspace or
`file:` dependencies.)

## 2. Register the provider

In `medusa-config.ts`:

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
            // Sandbox-only currency shim — leave unset in production
            // (see docs/adr/0006-sandbox-currency-shim.md)
            talerCurrency: process.env.TALER_CURRENCY,
          },
        },
      ],
    },
  },
]
```

Environment:

```bash
# your self-hosted taler-merchant backend (or an instance URL)
TALER_MERCHANT_URL=https://merchant.example.com/instances/myshop
TALER_MERCHANT_TOKEN=secret-token:...
```

Then enable the **taler** provider on a region in Medusa Admin
(Settings → Regions → Payment Providers) and restart the backend.

## 3. Storefront

The wallet needs the `taler://pay/` URI from the payment session data
(`taler_pay_uri`). Render it as a QR code plus a same-device link, and poll
order status through a **server-side proxy** so the merchant token never
reaches the browser (see `apps/backend/src/api/store/taler/order-status/`
and `docs/adr/0004-server-side-status-proxy.md` for the reference
implementation, and `apps/storefront` for reference checkout components).

## 4. Webhooks (optional, recommended for production)

Polling works out of the box. To get push notifications, register the
provider's webhooks on the merchant backend at boot:

```ts
import { TalerMerchantClient } from "taler-merchant"
import { ensureTalerWebhooks } from "medusa-payment-taler"

await ensureTalerWebhooks(
  new TalerMerchantClient({ baseUrl: merchantUrl, accessToken }),
  { url: "https://shop.example.com/hooks/payment/taler_taler" }
)
```

Webhook payloads are treated as untrusted wake-up signals: the provider
always re-verifies order status against the merchant backend before
changing Medusa state.

## 5. Verify

- `getConfig()` against your merchant backend returns your currency.
- A test checkout shows the QR; paying with a Taler wallet completes the
  Medusa order and marks the payment captured.
- A partial refund from Medusa Admin appears on the Taler order
  (`refund_amount`), and the wallet can pick it up.

## Merchant backend

You need a running [taler-merchant backend](https://docs.taler.net/taler-merchant-manual.html)
with an instance + access token. For local development this repo ships a
docker stack under `docker/` (see `docker/README.md`); for experiments the
public sandbox `https://backend.demo.taler.net/instances/sandbox` (token
`sandbox`, currency KUDOS) works with the currency shim.
