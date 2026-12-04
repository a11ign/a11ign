Closes A11-455

Moves `release.yml`'s `release` job call to `a11ign/toolchain/.github/workflows/release-per-merge.yml` from `f8bddcf9b62616c3b4749db8cefef1173f09cad1` to `1aa1808e3b9696625a911fe41840311fb987eeba`. This is the same one-line change as Dependabot's open a11ign/a11ign#5748, and it supersedes that pull request and the two it replaced (#5741 to `aeff9f16`, #5746 to `bcd610c1`). Each of them is red for the same reason: `dependency-pr-body.yml` writes no body for a sha-pinned Actions bump. `release-per-merge.yml` and `scripts/release-per-merge.ts` are byte-identical at `aeff9f16` and `1aa1808e`, so the comparison made for `aeff9f16` holds.

The sha is held in `pin` so this file holds no `uses: a11ign/...@<sha>` line, which `renovate-config.test.ts` would read as an unmanaged a11ign pin.

What the command proves: the `release` call is pinned to the new full sha and still passes `kind: npm`, the only input the called workflow requires; and the guard that pins the call's shape (a full-sha pin, `dist-tag: next`) passes. It fails on `main`, where the pin is still `f8bddcf9`.

Acceptance:
pin=1aa1808e3b9696625a911fe41840311fb987eeba; grep -qxF "    uses: a11ign/toolchain/.github/workflows/release-per-merge.yml@$pin" .github/workflows/release.yml && grep -qx '      kind: npm' .github/workflows/release.yml && pnpm exec rstest run --config=scripts/rstest/rstest.config.ts --include packages/guards/src/release-publishes-to-next.test.ts
