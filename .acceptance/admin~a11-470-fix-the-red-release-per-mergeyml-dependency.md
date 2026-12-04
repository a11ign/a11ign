Closes: none — this pull request closes no GitHub issue row. It supersedes Dependabot's a11ign/a11ign#5748, which is closed pointing here once this merges.

Moves `release.yml`'s `release` job call to `a11ign/toolchain/.github/workflows/release-per-merge.yml` from `1aa1808e3b9696625a911fe41840311fb987eeba` to `86b985c3182f8a9ea5d5ab5602915b2c5ce4140a`. This is the same one-line change as Dependabot's open a11ign/a11ign#5748, which is red because `dependency-pr-body.yml` writes no body for a sha-pinned Actions bump and `merge-guard --ci-gate` refused its approval as not covering its rebased head (run 47414800521). `release-per-merge.yml` and `scripts/release-per-merge.ts` are byte-identical at `1aa1808e` and `86b985c3`; the range changes only the toolchain's own `release.yml` pin and its `pnpm-lock.yaml`.

The sha is held in `pin` so this file holds no `uses: a11ign/...@<sha>` line, which `renovate-config.test.ts` would read as an unmanaged a11ign pin.

What the command proves: the `release` call is pinned to the new full sha and still passes `kind: npm`, the only input the called workflow requires; and the guard that pins the call's shape (a full-sha pin, `dist-tag: next`) passes. It fails on `main`, where the pin is still `1aa1808e`.

Acceptance:
pin=86b985c3182f8a9ea5d5ab5602915b2c5ce4140a; grep -qxF "    uses: a11ign/toolchain/.github/workflows/release-per-merge.yml@$pin" .github/workflows/release.yml && grep -qx '      kind: npm' .github/workflows/release.yml && pnpm exec rstest run --config=scripts/rstest/rstest.config.ts --include packages/guards/src/release-publishes-to-next.test.ts
