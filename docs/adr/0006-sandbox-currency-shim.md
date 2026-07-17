# ADR 0006: Explicit currency-override shim for the KUDOS sandbox

- Status: Accepted
- Date: 2026-07-17 (written retroactively)

## Context

The public Taler sandbox (`backend.demo.taler.net`) only speaks the demo
currency KUDOS, while the Medusa demo store prices in EUR. A Taler merchant
backend rejects orders in a currency it does not support.

## Decision

The provider takes an optional `talerCurrency` option
(`TALER_CURRENCY=KUDOS` in the demo). When set, Taler orders are created in
that currency with amounts mapped 1:1 from the Medusa currency. The shim is
explicit, documented, and *left unset in real deployments*, where the Medusa
currency (EUR/CHF) is used directly.

## Consequences

- The demo runs against free public infrastructure; no self-hosted exchange
  needed until the dockerized stack (Workstream D) lands.
- 1:1 mapping means sandbox amounts are notional, not exchange rates.
- Deployment docs (M5) must warn that the shim must be off in production;
  `validateOptions` is the enforcement point if we later hard-fail on
  mismatched currencies.
