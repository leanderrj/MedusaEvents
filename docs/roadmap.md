# Roadmap

Tracks the NLnet NGI TALER proposal **"GNU Taler for MedusaJS commerce"**
(`~/Code/NLnetFoundation/proposals/ngi-taler-medusa-event-commerce.md`,
EUR 42,700 / 61 days). `PLAN.md` is the detailed workstream plan; this file is
the at-a-glance status. Completed work moves to `docs/changelog.md`.

## Milestones

| Milestone | Budget | Workstream (PLAN.md) | Status |
|-----------|--------|----------------------|--------|
| M1 — `taler-merchant` TypeScript client | EUR 7,700 | A | Core API surface working against live sandbox; unit tests done. Open: OpenAPI-generated types (A2), completeness pass (forgetOrder, instances, webhook config, wire/transfer, templates/OTP), TSDoc + dual build. |
| M2 — `medusa-payment-taler` provider | EUR 9,800 | B | Full payment lifecycle working live. Open: webhook handler (`getWebhookActionAndData`), Medusa Admin config surface, multi-instance support, packaged storefront components. |
| M3 — Refunds, reliability, accessibility | EUR 7,000 | C | Full + partial refunds proven; monotonic status rank guards against out-of-order reads. Open: scripted replay-sequence test matrix, refund read-back (`taler_refund_uri` to customer), refund windows, WCAG 2.1 AA audit. |
| M4 — Integration tests + event demo | EUR 11,900 | D + E | Demo working on public sandbox. Open: dockerized Taler stack (merchant + exchange + libeufin), wallet-CLI automation in CI, Medusa integration fixtures, settlement v2 (net-of-refunds, CSV, wire references), refund attribution per vendor, Admin settlement widget, demo walkthrough docs. |
| M5 — Release & handover | EUR 6,300 | F | Open: npm releases (AGPL-3.0-or-later), install/security/accessibility docs, community outreach, NGI Zero review hooks. |

## Next up (short list)

1. Scripted duplicate/delayed/out-of-order event test matrix over the
   status-rank guard (C3) — completes the proposal's hard reliability
   requirement.
2. OpenAPI-generated types under the existing client wrapper (A2).
3. Dockerized Taler backend compose stack to replace the public-sandbox
   dependency (D).
4. Settlement v2: net-of-refunds per vendor + date range + CSV (E).

## Out of scope

Operating an exchange, wallet, KYC system, hosted PSP or merchant service;
POS deliverables (BazaarPOS remains a reference implementation); vendor
payout money movement (settlement is reporting + reconciliation references).
