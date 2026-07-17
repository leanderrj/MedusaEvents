# ADR 0005: Refunds map Medusa increments onto Taler cumulative totals

- Status: Accepted
- Date: 2026-07-17 (written retroactively)

## Context

The Taler merchant refund API takes the *cumulative* refund amount for an
order ("refund up to X total"). Medusa's `refundPayment` passes the
*increment* being refunded now. Sending the increment as the cumulative value
would silently shrink or no-op earlier refunds.

## Decision

`refundPayment` reads the order's current `refund_amount` from the merchant
backend, adds Medusa's increment, and posts the new cumulative total
(`packages/medusa-payment-taler/src/service.ts`). Refunds are only attempted
against orders in status `paid`.

## Consequences

- Full and partial refunds work; verified live (€5 increment →
  `refund_amount: KUDOS:5`).
- Cumulative amounts only grow — replayed refund requests are naturally
  idempotent at the Taler side.
- A read-then-write race between two concurrent refunds could compute a stale
  cumulative total; multi-refund sequence hardening is Workstream C1/C2.
