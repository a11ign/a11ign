`a11ign/agent-org` was transferred to `hey-proxie/atomaut` (repository id 1388747923, unchanged). The OIDC `sub` carries the owner's immutable id, so the three policies its workflows mint a11ign tokens through (`outside-arm`, `outside-board`, `outside-nightly`) now name `repo:hey-proxie@365637711/atomaut@1388747923` and `hey-proxie/atomaut/.github/workflows/...` as `job_workflow_ref`. Nothing else in them moves: the permissions, the events and the binding to `main` are as they were. No policy names the old repository any more.

`packages/guards/src/outside-policies-octo-sts.test.ts` parses each of the three policies and matches its patterns, as Octo STS does (the whole claim), against the claims of the runs it is for: main's copy of atomaut's workflow mints on its events, and agent-org's pre-transfer `sub` and workflow ref, a branch's or a pull request's copy, another workflow, another hey-proxie repository, the name-form `sub` and another event are refused. A positive control shows the matcher can say yes. Put back agent-org's `sub` in `outside-board.sts.yaml` and two of its seven tests fail.

Acceptance:

```bash
bash -c 'set -euo pipefail; pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/outside-policies-octo-sts.test.ts'
bash -c 'set -euo pipefail; for f in outside-arm outside-board outside-nightly; do grep -qE "^subject(_pattern)?: repo:hey-proxie@365637711/atomaut@1388747923:ref:refs/heads/main$" .github/chainguard/$f.sts.yaml || { echo "$f: subject"; exit 1; }; grep -qE "^  job_workflow_ref: hey-proxie/atomaut/" .github/chainguard/$f.sts.yaml || { echo "$f: job_workflow_ref"; exit 1; }; done'
bash -c 'set -euo pipefail; ! grep -nE "^(subject|subject_pattern|  job_workflow_ref): .*agent-org" .github/chainguard/*.sts.yaml'
```
