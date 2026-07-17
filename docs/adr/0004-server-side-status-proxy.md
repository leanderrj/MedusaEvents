# ADR 0004: Server-side order-status proxy keeps the merchant token off the browser

- Status: Accepted
- Date: 2026-07-17 (written retroactively)

## Context

The storefront needs live Taler order status to advance checkout. Querying
the merchant backend's private API directly from the browser would expose the
instance access token and require a CORS exception on the merchant backend.

## Decision

The Medusa backend exposes `GET /store/taler/order-status` (see
`apps/backend/src/api/store/taler/order-status/route.ts`), which calls the
merchant private API server-side using the configured token and returns only
the fields the storefront needs. The browser never sees the token and needs
no CORS exception.

## Consequences

- The merchant access token stays server-side — a security property the M5
  release documentation will state explicitly.
- One extra hop per poll; acceptable, and removable later by switching the
  proxy to long-poll passthrough (`timeout_ms`).
- Taler's *public* order-status endpoint (claim-token based) could serve some
  of this in future; the proxy keeps that a server-side implementation detail.
