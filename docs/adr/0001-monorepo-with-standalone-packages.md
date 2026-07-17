# ADR 0001: pnpm monorepo with standalone-publishable packages

- Status: Accepted
- Date: 2026-07-17 (written retroactively for a decision made at repo creation)

## Context

The NLnet proposal deliverables are two *public packages* plus a demo. A
flattened `create-medusa-app` output would entangle the packages with the
demo app; separate repos per package would slow POC iteration.

## Decision

One turbo/pnpm-workspace monorepo. `packages/taler-merchant` and
`packages/medusa-payment-taler` are workspace members consumed by
`apps/backend` via `workspace:*` dependencies. `apps/backend` (Medusa v2) and
`apps/storefront` (Next.js starter) are demo apps, not deliverables.

## Consequences

- The packages stay standalone-publishable, matching the grant's "public
  packages" framing; extraction to their own repos at release time (M5) is
  mechanical.
- pnpm's strict `node_modules` layout forces the packages to declare their
  real dependency edges — no implicit hoisting from the apps.
- Demo apps carry Medusa-starter heritage (see `NOTICE`); the packages do not.
