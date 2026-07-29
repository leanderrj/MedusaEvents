# ADR 0008: Apache-2.0 for `taler-merchant`, AGPL for the applications

- Status: Accepted
- Date: 2026-07-29
- Supersedes ADR 0007 in part (the root `LICENSE`, the provider and the demo
  apps are unchanged; only `taler-merchant` moves)

## Context

ADR 0007 put everything under AGPL-3.0-or-later and recorded the risk plainly:
"An AGPL Medusa plugin may deter some commercial adopters versus MIT. If
ecosystem adoption stalls on this, relicensing outward stays possible while
the applicant is sole copyright holder."

That risk turned out to be sharper for the client than for the provider, and
for a different reason than adoption sentiment. The NGI TALER proposal argues
that the existing funded Node/TypeScript integrations (the Nuxt/Vue payment
module, the Fastify plugin, the be-BOP provider) should adopt `taler-merchant`
instead of each maintaining its own copy of the protocol layer. Those are
libraries and applications that would import it server-side, so AGPL would
extend network-service source obligations to their combined works. Several of
them cannot accept that. The licence would have blocked the reuse the project
exists to enable.

NLnet, asked at the 2026-07-29 office hour whether licence choice affects how
they assess reusability as a building block: "The particular license is your
decision, but we and our partners can provide advice on this. In some
ecosystems the choice of license make impact the reusability of your project."
Any OSI-approved licence is acceptable to them, so this is a project decision.

## Decision

Licence by the role each output plays.

- `packages/taler-merchant`, plus the merchant API specification contribution,
  the generated types and the conformance fixtures: **Apache-2.0**. These are
  meant to be embedded in other people's systems. Apache rather than MIT for
  the explicit patent grant, which is appropriate in payment code.
- Root `LICENSE`, `packages/medusa-payment-taler` and the demo applications:
  **AGPL-3.0-or-later**, unchanged. These are end applications, not
  dependencies, so copyleft costs no adopter anything.

Contributions are accepted under the licence of the component they touch.

## Consequences

- The client can be adopted by the projects the proposal names as
  beneficiaries. Without this, the consolidation argument does not hold.
- The repository now carries two licences, so `NOTICE` states which applies
  where, and any statement about "the repository's licence" has to be
  specific. External references to the repo were updated accordingly.
- The direction is one-way. Apache to AGPL would not be possible later without
  every contributor's agreement, whereas today the applicant is still sole
  copyright holder. Accepted deliberately: the client is more valuable reusable
  than protected.
- REUSE and licensing review now check two licences instead of one.
