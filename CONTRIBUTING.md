# Contributing

MedusaEvents is the working POC for the NLnet NGI TALER proposal
"GNU Taler for MedusaJS commerce". Issues and patches are welcome.

## Setup

Prerequisites: Node ≥ 20 (developed on 25.x), pnpm, local PostgreSQL with a
`medusa_events` database. Then:

```bash
pnpm install
pnpm -F taler-merchant build
pnpm -F medusa-payment-taler build
```

Run instructions (backend port 7481, storefront 7482, Taler sandbox config)
are in `README.md`.

## Tests

```bash
pnpm -F taler-merchant test   # unit tests, node --test, no network
```

Integration tests against a dockerized Taler backend are planned work
(see `docs/roadmap.md`, milestone M4).

## Structure & decisions

- `packages/` are the publishable deliverables; `apps/` are demo apps.
- `docs/adr/` records architecture decisions — add an ADR when you change
  one; `docs/changelog.md` records completed work; `docs/roadmap.md` tracks
  planned work.

## Licensing

This repository is licensed per component (see `NOTICE`, ADR 0007 and
ADR 0008):

- `packages/taler-merchant` is **Apache-2.0**, because it is meant to be
  embedded as a dependency by other projects.
- Everything else, including `packages/medusa-payment-taler` and the demo
  applications, is **AGPL-3.0-or-later**.

Contributions are accepted under the licence of the component they touch. By
submitting a change you license it under those terms.
