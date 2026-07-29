# Architecture Decision Records

| ADR | Decision |
|-----|----------|
| [0001](0001-monorepo-with-standalone-packages.md) | pnpm monorepo; `taler-merchant` and `medusa-payment-taler` stay standalone-publishable |
| [0002](0002-hand-written-types-before-openapi.md) | Thin ergonomic client wrapper; OpenAPI-generated types slot underneath in A2 |
| [0003](0003-polling-before-webhooks.md) | Poll for payment status now; webhooks layered on later with monotonic status rank |
| [0004](0004-server-side-status-proxy.md) | Storefront polls a backend proxy; merchant token never reaches the browser |
| [0005](0005-cumulative-refund-mapping.md) | Medusa refund increments translated to Taler cumulative totals |
| [0006](0006-sandbox-currency-shim.md) | Explicit `talerCurrency` override for the KUDOS sandbox; off in production |
| [0007](0007-agpl-licensing.md) | AGPL-3.0-or-later for repo and packages; Medusa starter MIT attribution in NOTICE (superseded in part by 0008) |
| [0008](0008-split-licensing-apache-client.md) | `taler-merchant` is Apache-2.0 so integrators can embed it; provider and demo stay AGPL-3.0-or-later |
