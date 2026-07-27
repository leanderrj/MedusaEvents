# Changelog

All notable changes to `medusa-payment-taler` are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
While the version is below 1.0.0, minor releases may contain breaking changes.

## [Unreleased]

## [0.1.0] - 2026-07-27

First public release. Proof-of-concept grade, verified end-to-end against the
public GNU Taler sandbox: order creation, wallet payment, capture, and partial
refund.

### Added

- GNU Taler payment provider for MedusaJS v2, built on `taler-merchant`.
- Payment lifecycle mapping: `initiatePayment` creates a Taler order and
  exposes the `taler://pay/` URI for QR and deep-link checkout;
  `getPaymentStatus` and `authorizePayment` map `unpaid`/`claimed` to pending
  and `paid` to captured; `capturePayment` is a no-op because a completed
  Taler payment implies capture.
- Refund mapping that translates Medusa's increments onto Taler's cumulative
  refund totals by reading the order's current refunded amount first.
- `cancelPayment` and `deletePayment` delete unpaid orders while retaining
  paid and claimed orders for reconciliation.
- `updatePayment` recreates an order when an unpaid amount changes, and keeps
  the existing order (and the customer's pay URI) when it does not.
- Monotonic status ranking so duplicate, delayed, and out-of-order reads
  cannot regress a paid session or trigger a cancel and recreate of a paid
  order.
- Optional webhook registration via `ensureTalerWebhooks`. Webhook payloads
  are treated as untrusted wake-up signals and re-verified against the merchant
  backend; polling continues to work without them.
- Service-level test matrix covering lifecycle, replay, and out-of-order
  events.

### Known limitations

- Concurrent refunds on a single order are not serialised by the provider.
- Inbound webhook calls are not signature-verified, which is why their
  payloads carry no authority.
- Medusa Admin configuration surface and multi-instance support are not yet
  implemented.

[Unreleased]: https://github.com/leanderrj/MedusaEvents/compare/medusa-payment-taler-v0.1.0...HEAD
[0.1.0]: https://github.com/leanderrj/MedusaEvents/releases/tag/medusa-payment-taler-v0.1.0
