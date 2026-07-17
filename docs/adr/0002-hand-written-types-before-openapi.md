# ADR 0002: Thin ergonomic client over (future) OpenAPI-generated types

- Status: Accepted
- Date: 2026-07-17 (written retroactively)

## Context

The proposal commits to generating protocol types from the GNU Taler merchant
OpenAPI specification (Milestone 1). The POC needed a working client before
the spec-generation toolchain was set up.

## Decision

`taler-merchant` keeps a small hand-ergonomic wrapper
(`TalerMerchantClient`) whose request/response types currently live in a
hand-written `src/types.ts`. In grant work A2, generated types replace
`types.ts` *underneath the same wrapper* — the public API shape survives, only
the type layer is swapped. A CI job will regenerate against a pinned spec
revision and diff to detect protocol drift.

## Consequences

- POC velocity now; single maintained protocol layer later.
- Hand-written types risk drift until A2 lands — mitigated by exercising every
  call against the live sandbox backend.
- Spec inconsistencies found during generation get reported upstream to Taler.
