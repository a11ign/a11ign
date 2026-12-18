`a11ign/toolchain` was transferred to `hey-proxie/toolchain` on 2026-12-18 (repository id 1405342348, unchanged). GitHub does not follow a repository redirect for a reusable workflow's `uses:`, so every call to `a11ign/toolchain/.github/workflows/...` stopped loading: CI ran no jobs and the required gate never reported. This repoints the calls to `hey-proxie/toolchain` at the same pinned SHAs (the history moved with the repository), and the guards that name the call follow it: `layer-repository-protection` (`TOOLCHAIN_REPO`, the per-merge call patterns), `release-publishes-to-next` (the full-sha pin), and `renovate-config`, whose pin population now counts a `hey-proxie/toolchain` pin as well as an `a11ign/` one, so `release.yml`'s exclusion still holds a pin.

Put `a11ign/toolchain` back in `release.yml` and `release-publishes-to-next.test.ts` fails on the full-sha pin.

Acceptance:

```bash
bash -c 'set -euo pipefail; pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/release-publishes-to-next.test.ts packages/guards/src/renovate-config.test.ts packages/guards/src/layer-repository-protection.test.ts'
bash -c 'set -euo pipefail; ! grep -rnE "uses: *a11ign/toolchain/" .github/workflows'
bash -c 'set -euo pipefail; grep -qE "uses: hey-proxie/toolchain/\.github/workflows/release-per-merge\.yml@[0-9a-f]{40}$" .github/workflows/release.yml'
```
