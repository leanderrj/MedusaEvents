# ADR 0003: Poll for payment status now; webhooks are a milestone deliverable

- Status: Accepted
- Date: 2026-07-17 (written retroactively)

## Context

Medusa learns about a Taler payment either by polling the merchant backend's
order-status endpoint or by receiving merchant webhooks. Webhook delivery
requires publicly reachable URLs and replay-safe handling — the exact subject
of proposal Milestone 3.

## Decision

The POC polls: the storefront polls a backend proxy route every 2s, and the
provider re-checks order status at `authorizePayment` time (the authoritative
check — an order only completes when Taler reports `paid`). The provider's
`getWebhookActionAndData` returns `not_supported` for now. Webhook support is
deliberate later work (Workstream B/C), layered on the same status-mapping
code with a monotonic status rank so polls and webhooks can interleave safely.

## Consequences

- Works everywhere (localhost, sandbox) with zero delivery infrastructure.
- Authorize-time re-check stays the single source of truth even after
  webhooks land; webhooks become a latency optimization, not a correctness
  dependency.
- Until long-polling replaces the 2s interval, status latency ≈ poll interval.
