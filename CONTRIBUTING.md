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
(`PLAN.md` Workstream D).

## Structure & decisions

- `packages/` are the publishable deliverables; `apps/` are demo apps.
- `docs/adr/` records architecture decisions — add an ADR when you change
  one; `docs/changelog.md` records completed work; `docs/roadmap.md` and
  `PLAN.md` track planned work.

## Licensing

Contributions are accepted under **AGPL-3.0-or-later** (see `LICENSE` and
ADR 0007). By submitting a change you license it under those terms.
