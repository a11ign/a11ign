The role notes and `CONTRIBUTING.md` no longer tell a reader to run `queue:table` or `hand-fix-ledger`, or say that `work:tick` wakes them: atomaut deleted all three, and its board does the waking.

Acceptance:

```bash
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/role-files-no-standing-cron.test.ts packages/guards/src/engineer-declared-state.test.ts packages/guards/src/pm-brief-parked-rules.test.ts packages/guards/src/tracked-prose-leak-guard.test.ts
bash -c 'set -euo pipefail; ! git grep -nE "queue:table|hand-fix-ledger|Hand-fix:" -- .agent-org/roles CONTRIBUTING.md'
bash -c 'set -euo pipefail; ! git grep -n "work:tick. runs" -- .agent-org/roles .claude'
```
