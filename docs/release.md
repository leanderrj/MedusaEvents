# Release process

Checklist for publishing `taler-merchant` and `medusa-payment-taler` to npm
(PLAN Workstream F). Publishing is a deliberate, human-triggered act — CI
never publishes automatically.

## Pre-flight (per package)

- [ ] `pnpm build && pnpm test` green; `pnpm smoke:sandbox` green against
      the public sandbox (taler-merchant)
- [ ] README current; CHANGELOG entry for the version
- [ ] `package.json`: version bumped (semver, see policy below), `license`
      correct for the component (`Apache-2.0` for `taler-merchant`,
      `AGPL-3.0-or-later` for `medusa-payment-taler`),
      `repository`/`homepage`/`bugs` fields set to the public repo URL
- [ ] LICENSE file present in the package (already in place)
- [ ] REUSE/SPDX check for licensing review; both licences are in scope

## Publish

Order matters: `medusa-payment-taler` depends on `taler-merchant`, so the
client goes first and must be resolvable on the registry before the provider
is published.

```bash
pnpm -F taler-merchant publish --access public --provenance
pnpm -F medusa-payment-taler publish --access public --provenance
```

**Use `pnpm publish`, not `npm publish`.** `medusa-payment-taler` declares
`"taler-merchant": "workspace:*"`. pnpm rewrites that to the concrete version
as it packs; npm does not understand the `workspace:` protocol and would push
a manifest that no consumer can install. After publishing, verify the
published manifest resolved correctly:

```bash
npm view medusa-payment-taler dependencies
```

`--provenance` requires publishing from CI with OIDC or an npm account with
provenance enabled; otherwise drop the flag and sign the release tag
instead (`git tag -s taler-merchant-vX.Y.Z`). Both packages set
`publishConfig.provenance`, so the flag is redundant when the environment
supports it and harmless when overridden.

`prepublishOnly` in each package runs a clean build and the test suite, so a
publish aborts on a stale `dist/` or a failing test.

## Semver policy

- `0.x`: minor = new API surface, patch = fixes. No breaking changes within
  a minor after `0.2`.
- `1.0`: when the client's type layer is OpenAPI-generated (A2) and the
  provider passed the dockerized integration suite (D).
- The Medusa peer range (`@medusajs/framework`) widens only after the
  integration suite passes against the new Medusa minor.

## After publishing

- [ ] Announce to the GNU Taler and Medusa communities (see PLAN F —
      outreach)
- [ ] Submit the provider to Medusa's integrations directory
- [ ] Update `docs/changelog.md` and the proposal's Website/wiki reference
