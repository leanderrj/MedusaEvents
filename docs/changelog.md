# Changelog

Completed work, newest first. Planned work lives in `docs/roadmap.md`.

## 2026-07-29

### Licensing

- Split the licensing by component: `packages/taler-merchant` is now
  **Apache-2.0**, while the root `LICENSE`, `packages/medusa-payment-taler` and
  the demo applications stay **AGPL-3.0-or-later**. The client is intended as a
  shared dependency for other projects' servers, and AGPL would have extended
  network-service source obligations to anything importing it, blocking the
  reuse the project exists to enable. Apache rather than MIT for the explicit
  patent grant. Recorded in ADR 0008, which supersedes ADR 0007 in part.
- Updated `NOTICE`, `CONTRIBUTING.md`, `packages/taler-merchant/README.md`,
  `docs/release.md` and `docs/roadmap.md` to match.

## 2026-07-17

### Repository & documentation

- Initialized the git repository (the POC previously lived outside version
  control) and committed the working tree as the baseline.
- Added `docs/` with this changelog, `docs/roadmap.md`, and
  `docs/adr/` (ADRs 0001–0007) capturing the architecture decisions that were
  previously only implicit in the internal plan.
- Resolved the licensing conflict: the repo and both packages are
  **AGPL-3.0-or-later** (see ADR 0007). Replaced the stale MIT
  `LICENSE` left over from `create-medusa-app` with the AGPL-3.0 text; the
  Medusa starter MIT attribution moved to `NOTICE`. Each package now carries
  its own `LICENSE` file matching its `package.json` declaration.
- Fixed stale internal references to the proposal source and to superseded
  earlier drafts.
- Added `CONTRIBUTING.md` and per-package READMEs for `taler-merchant` and
  `medusa-payment-taler`.

### `medusa-payment-taler` package

- Monotonic status rank (`src/status-rank.ts`): duplicate, delayed, or
  out-of-order Taler status reads can no longer move a payment session
  backwards, and `updatePayment` no longer cancel-recreates an order on a
  stale "unpaid" read arriving after "paid" (proposal M3 requirement, PLAN
  Workstream C2). Covered by unit tests; `pnpm -F medusa-payment-taler test`.

### `taler-merchant` package

- Added a unit test suite (`node --test`, mocked fetch — no new
  dependencies): amount parsing/formatting edge cases, RFC 8959 token
  normalization, request/query construction, long-poll parameters, refund and
  delete paths, error-channel behavior, `checkAccess()` 401/403 handling.
- Added a `test` script; CI workflow runs build + tests on push
  (`.github/workflows/ci.yml`).

## 2026-07-17 (earlier) — POC verified end-to-end

Full loop exercised against live infrastructure (public Taler sandbox
`backend.demo.taler.net`, instance `sandbox`, currency KUDOS):

- `taler-merchant` client: config discovery, order create, long-poll status,
  refunds, delete, RFC 8959 auth — all against the real sandbox.
- `medusa-payment-taler` registered as `pp_taler_taler` on a Medusa v2.17
  backend; storefront cart → Taler order (`KUDOS:45`) → paid with the real
  GNU Taler wallet CLI → Medusa order #1 captured.
- Partial refund (€5) from Medusa admin → Taler order shows
  `refunded: true, refund_amount: KUDOS:5`.
- Multi-vendor event seed (3 vendors, 6 products) and per-vendor settlement
  report (`GET /admin/vendor-settlement`) with Taler order ids as
  reconciliation references.
- Storefront checkout: GNU Taler method with QR + `taler://` deep link,
  status polling via server-side proxy, automatic order placement on payment.
