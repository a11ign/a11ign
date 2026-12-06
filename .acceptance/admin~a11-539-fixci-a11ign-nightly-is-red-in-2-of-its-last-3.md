A11-539, step 1 of 2: the daily nightly goes red for harness reasons, and this step removes the two that live in this repository. The third (`closeRowsSweep`) is fixed in agent-org by step 2.

`coverage` checked out `main` at depth 1 with no tags. Three test files read git history and the `a11ign@<x.y.z>` tags by design and failed on that: `consumer-gate-pin-needed.test.ts`, `generate-consumer-gate.test.ts` and `docs-release-pin-currency.real-tree.test.ts`. The merged coverage totals passed their floor. The checkout now has `fetch-depth: 0`, as `nightly-only` has.

`ready-audit` is retired, with its reason left in `nightly.yml` where it stood. It audited the `ready` label on GitHub-issue rows, which ADR 0019 (agent-org) retires, and it exited 2 in the daily runs because three row-mode checks refused. Its Octo STS policy file stays (removing a trust policy is separate work). `nightly-reads-octo-sts.test.ts` no longer names the job: it pins that exactly one job (`mainRulesetBinds`) holds `id-token: write`, that the unused `nightly-board-read` policy is still bound to `main` and read-only, and that no job in the workflow mints it, so the job cannot return unnoticed.

Acceptance:

```bash
bash -c 'set -euo pipefail; grep -n "fetch-depth" .github/workflows/nightly.yml | grep -q "ref: main, fetch-depth: 0"; ! grep -nE "^  ready-audit:" .github/workflows/nightly.yml; grep -n "ready-audit. retired (A11-539)" .github/workflows/nightly.yml'
bash -c 'set -euo pipefail; pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/nightly-reads-octo-sts.test.ts packages/guards/src/nightly-only-path.test.ts packages/guards/src/no-stored-github-token-readers.test.ts'
bash -c 'set -euo pipefail; git fetch --tags --force origin >/dev/null 2>&1 || true; pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/consumer-gate-pin-needed.test.ts packages/guards/src/generate-consumer-gate.test.ts packages/guards/src/docs-release-pin-currency.real-tree.test.ts'
```
