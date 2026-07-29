# ADR 0007: AGPL-3.0-or-later for the repo and both packages

> Superseded in part on 2026-07-29: `taler-merchant` moved to Apache-2.0 so it
> can be embedded as a dependency. See ADR 0008. Everything else below still
> holds.

- Status: Superseded in part by [ADR 0008](0008-split-licensing-apache-client.md)
- Date: 2026-07-17

## Context

Three sources disagreed: the earlier Bazaar funding drafts argued the Medusa
plugin "should be MIT to match the Medusa ecosystem"; both `package.json`
files and the internal plan (tracking the active proposal) declared
AGPL-3.0-or-later; and the repo root carried a stale MIT `LICENSE`
("Copyright (c) 2022 Medusa") left over from `create-medusa-app`.

## Decision

Everything in this repo is **AGPL-3.0-or-later**: root `LICENSE`, both
packages (each with its own `LICENSE` file matching its `package.json`).
The Medusa starter's MIT attribution for the derived demo apps moves to
`NOTICE`. The superseded MIT framing in the Bazaar funding drafts is covered
by their "superseded" banners; the active proposal only requires free/open
licensing, which AGPL satisfies, and NLnet/NGI has a strong copyleft
tradition.

## Consequences

- Copyleft protects the grant outputs from proprietary capture; REUSE/NGI
  Zero licensing review (Workstream F) has one license to check.
- An AGPL Medusa plugin may deter some commercial adopters versus MIT. If
  ecosystem adoption stalls on this, relicensing *outward* (AGPL → MIT) stays
  possible while the applicant is sole copyright holder — the reverse would
  not be.
- Contributions are accepted under AGPL-3.0-or-later (see CONTRIBUTING.md).
