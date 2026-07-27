# Changelog

All notable changes to `taler-merchant` are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
While the version is below 1.0.0, minor releases may contain breaking changes.

## [Unreleased]

## [0.1.0] - 2026-07-27

First public release. Proof-of-concept grade: the full surface below is
exercised against the live GNU Taler sandbox, but the API is not yet stable.

### Added

- `TalerMerchantClient` covering the merchant backend private API:
  configuration and currency discovery, order creation, order status with
  long-polling, order deletion, order forgetting, refunds, webhooks,
  templates, OTP devices, wire transfers, and bank accounts.
- RFC 8959 `secret-token:` bearer authentication, with the prefix added
  automatically when absent.
- Amount helpers `parseAmount`, `formatAmount`, and `amountToNumber` for the
  `CUR:x.y` format, with a maximum of 8 fractional digits.
- `TalerMerchantError` exposing the HTTP status and the parsed Taler error
  body.
- Injectable `fetch` for testing.
- Dual ESM and CJS builds with type declarations.
- Live smoke test against a real merchant backend (`pnpm smoke:sandbox`),
  defaulting to the public sandbox, creating uniquely-named resources and
  cleaning up after itself.

### Notes

- Zero runtime dependencies. Requires Node 20 or later for global `fetch`.
- The type layer is hand-written; no merchant-API OpenAPI specification is
  published upstream yet. Generated types are intended to slot in beneath the
  same client interface once one exists.

[Unreleased]: https://github.com/leanderrj/MedusaEvents/compare/taler-merchant-v0.1.0...HEAD
[0.1.0]: https://github.com/leanderrj/MedusaEvents/releases/tag/taler-merchant-v0.1.0
