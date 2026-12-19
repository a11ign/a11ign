`.github/workflows/release.yml` calls `hey-proxie/toolchain`'s `release-per-merge.yml` at `7b8fe58…` (toolchain #92), whose `attest` job waits for the registry with `registry-tarball` instead of giving up after 150 s, so published releases are attested. Only the sha on the `uses:` line changes; the inputs and permissions are the same. The pin is held in a variable here because `renovate-config.test.ts` scans `.acceptance/*.md` for a literal `uses: …@<sha>` line.

Put the old sha back in `release.yml` and the first command below fails.

Acceptance:

```bash
bash -c 'set -euo pipefail; pin=7b8fe584676232fecce1c3c1e626105b04874b4e; grep -qxF "    uses: hey-proxie/toolchain/.github/workflows/release-per-merge.yml@$pin" .github/workflows/release.yml; ! grep -q f9ee32011360acdc62160adf8bd12fef7f50489e .github/workflows/release.yml'
bash -c 'set -euo pipefail; pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/release-publishes-to-next.test.ts packages/guards/src/renovate-config.test.ts packages/guards/src/layer-repository-protection.test.ts'
```
