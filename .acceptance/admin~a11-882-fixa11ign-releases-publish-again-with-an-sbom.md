Releases stopped for two reasons, both fixed here. The Action died at "Set up NVDA" on Node 24, because npm 11's `npx` cannot run pnpm's Windows shims, so it now runs its installer and scripts by path. `release / publish` refused an incomplete SBOM, so the published packages now name their siblings as `workspace:*`, which the release's existing `pnpm deploy --legacy --prod` copies into the deployed tree. The private root now declares its packages as `devDependencies`, so no SBOM lists what only this checkout installs. The EARL export also names `a11ign`'s own version again.

The `windows-2022` run of the Action is `action-smoke`; no command below can stand in for it.

Acceptance:

```bash
bash -c 'set -euo pipefail; pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/cli/src/action packages/cli/src/own-version.test.ts packages/guards/src/pnpm-workspace.test.ts packages/guards/src/declared-versions-match-lockfile.test.ts packages/guards/src/packed-manifests.test.ts packages/guards/src/consumer-gate-pin-needed.test.ts'
```

After the merge of pull request 5814: the smoke assertion that found no activated control says what it asked for and what it read.
The pin repair that consumer-gate-pin.yml opens says what fails on a stale pin, and its acceptance checks the committed pin.
