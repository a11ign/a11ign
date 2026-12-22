# ADR 0048: a package in another repository takes a contract package as a peer dependency

## Status

**Proposed, 2026-12-05.** A11-537, written by its plan (unattended planner) and copied here in step 2 of that plan. Step 1
(a11ign/screenreader-fleet#89) already applies it: `@a11ign/screenreader-fleet@0.14.0` declares `@a11ign/judge` as a peer, `^0.5.12`
(*measured*: `npm view @a11ign/screenreader-fleet@0.14.0 dependencies peerDependencies --json`, 2026-12-05). `ceo` reviews.

**Amended 2026-12-22 by [A11-776](https://linear.app/a11ign/issue/A11-776/fixscreenreader-fleet-a11ignjudge-should-not-be-a-required-peer).**
The fleet's judge peer is now optional, so the second Consequences bullet no longer says that a standalone fleet install gets judge. The
Decision is unchanged.

## Context

`@a11ign/evidence` and `@a11ign/judge` are contracts. Two installed copies are two contracts: a verdict signed by one is not the
other's (`scripts/registry-consumer-gate.ts`, `SINGLE_COPY`). The scorer is the judge's exact peer, so a second scorer is a second
model scoring verdicts.

Inside this monorepo, `a11ign`, `judge`, `scorer` and `evidence` pin each other exactly. That is safe, because they release together
from one sha. `@a11ign/screenreader-fleet` lives in its own repository and releases on its own cadence
([ADR 0041](./0041-every-repository-releases-itself-continuously.md)), yet it pinned `@a11ign/judge` exactly as a dependency. Each time
the two drifted, `npx a11ign` installed a second judge, and through it a second evidence.

On 2026-12-05 `a11ign@0.10.20` (`latest`) and `0.10.21` (`next`) pinned judge 0.5.12 and evidence 0.5.0, and reached the fleet through
`^0.11.0`, which on a 0.x minor resolves to 0.11.0 alone. That fleet brought judge 0.5.1 and evidence 0.3.2 (registry-consumer-gate run
47532079446). The newest fleet release then, 0.13.3, still pinned judge 0.5.8. A fresh install of `a11ign@0.10.21` held two evidence
contracts, two judges and two scorers (*measured*: `node scripts/registry-consumer-gate.ts --spec=0.10.21`, 2026-12-05).

## Decision

- An edge from a package in one repository to a contract package (`@a11ign/evidence`, `@a11ign/judge`, `@a11ign/scorer`) published
  from another repository is a `peerDependencies` entry. It takes a caret range whose floor is the version the package is tested
  against, and the same version is pinned exactly in `devDependencies` for its own tests.
- An edge inside one repository, where both ends are released from the same sha, stays an exact pin.

**Why.** A peer is installed once, beside the consumer's own copy. Drift inside the range therefore costs nothing. Drift outside it
makes npm refuse the install with `ERESOLVE`, which the pre-publish isolation install and the registry consumer gate both see. A plain
dependency, whether exact or a range, fails silently: npm installs a nested second copy and the install succeeds.

## Consequences

- A judge minor bump in `a11ign` (0.5 to 0.6) breaks the fleet's install until the fleet widens its peer range. That breakage is loud,
  and it comes before `latest` moves: since A11-537, `scripts/release-promote.ts` installs the exact `a11ign` candidate from the
  registry and holds the promotion when the registry consumer gate refuses it, judge, scorer and evidence duplicates included.
- From `@a11ign/screenreader-fleet@0.16.1` the judge peer is optional (`peerDependenciesMeta`), so the fleet installed on its own gets
  no judge. The control plane takes the fleet as a deployed layer, and it may hold no dependency but the two layers
  ([ADR 0012](./0012-control-plane-split.md), [ADR 0045](./0045-a-repository-uses-another-only-through-its-published-package.md)). A
  judge that is present still resolves to the consumer's single copy. A judge outside the range is still refused by npm (`ERESOLVE`);
  pnpm reports an unmet peer but completes the install. This does not yet free the control plane of judge: `control` still pins fleet
  0.11.0, which lists judge as a plain dependency.
- `a11ign/lab` and `control` still pin the fleet at 0.11.x. Each moves in its own ticket once `a11ign@latest` reaches fleet 0.14.

## Alternatives rejected

- **A caret range as a plain dependency.** It dedupes only while the range covers the root's version. On a 0.x minor bump it quietly
  installs two copies again, which is the failure this ADR exists to stop.
- **Keep exact pins and bump them on every release.** This is what failed. Nothing ties the fleet's release to the core's, and the
  fleet's last release before A11-537 (0.13.3, 2026-10-25) was six weeks old when the core moved on.
