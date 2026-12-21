`dependabot-auto.yml` has listened for `pull_request_target` on a public repository, which GitHub refuses to start since 2026-12-04, so its last 77 runs ended `startup_failure`. This takes `@a11ign/toolchain` 0.17.4 (exact, in the root, `cli`, `judge` and `scorer` manifests; the lockfile moves only that package), regenerates the workflow with `dependabot-config --write`, which now runs on `workflow_run` of `ci`, and rewrites the two Octo STS policies to the `workflow_run` subject (`...:ref:refs/heads/main`) and event. No permission, actor or `job_workflow_ref` changed. Its `concurrency:` block is the one local override of the generator (the Owner's decision on #5799): a group per Dependabot branch with `cancel-in-progress: true`; `dependabot-config.test.ts` checks the rest of the file against the generator and reads the override back. So the `dependabot-config --check` command now reports that block as drift, and the guard test is the check. `no-pull-request-target.test.ts` drops its by-name exception for `dependabot-auto.yml`, so the guard covers every workflow.

Put `main`'s copy of `dependabot-auto.yml` back and `no-pull-request-target.test.ts` fails, naming `dependabot-auto.yml` as an offender.

Acceptance:

```bash
bash -c 'set -euo pipefail; grep -q "cancel-in-progress: true" .github/workflows/dependabot-auto.yml'
bash -c 'set -euo pipefail; ! grep -n "^  pull_request_target:" .github/workflows/dependabot-auto.yml'
bash -c 'set -euo pipefail; for f in package.json packages/cli/package.json packages/judge/package.json packages/scorer/package.json; do grep -q "\"@a11ign/toolchain\": \"0.17.4\"" $f; done'
bash -c 'set -euo pipefail; for t in dependabot-config no-pull-request-target toolchain-package boundary-report-job walk-scope-copy-matches-toolchain bootstrap-copies-match-toolchain bootstrap-copies-gate-match-toolchain bootstrap-copies-changed-match-toolchain; do node --test packages/guards/src/$t.test.ts; done'
```
