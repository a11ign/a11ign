Closes: none — this is step 2 of 4 and closes no GitHub issue row; the ticket stays open until step 4.

Moves `release.yml`'s `release` job call to a11ign/toolchain's step-1 merge commit `f9ee32011360acdc62160adf8bd12fef7f50489e` (the called workflow now builds, checks, attaches and attests a CycloneDX SBOM per published package), grants the job `attestations: write` (a called workflow can keep or reduce a permission and never gain one), and passes `python-requirements: packages/scorer/requirements.txt` so the scorer's pinned Python requirements get their own SBOM.

The sha is held in `pin` so this file holds no `uses: a11ign/...@<sha>` line, which `renovate-config.test.ts` would read as an unmanaged a11ign pin.

What the command proves: the call is pinned to the new sha, the job grants `attestations: write`, the call names the scorer's requirements file, and the guard that parses the real file (`release-publishes-to-next.test.ts`, now with SBOM assertions) passes. It fails on `main`, where none of the three lines exist.

Acceptance:
pin=f9ee32011360acdc62160adf8bd12fef7f50489e; grep -qxF "    uses: a11ign/toolchain/.github/workflows/release-per-merge.yml@$pin" .github/workflows/release.yml && grep -qx '      attestations: write' .github/workflows/release.yml && grep -qx '      python-requirements: packages/scorer/requirements.txt' .github/workflows/release.yml && pnpm exec rstest run --config=scripts/rstest/rstest.config.ts --include packages/guards/src/release-publishes-to-next.test.ts
