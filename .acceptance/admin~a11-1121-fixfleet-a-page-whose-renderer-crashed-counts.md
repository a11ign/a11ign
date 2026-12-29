The CLI's fault table explains `page-never-answered` and `page-never-drew` (A11-1121, step 2 of 3). The installed worker (0.30.7) has neither code, so the table's test lists them as ahead of the pin, and fails once the installed worker has one that is still listed.

Acceptance:

```bash
bash -c 'set -euo pipefail; pnpm run build'
bash -c 'set -euo pipefail; pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/cli/src/fault-remediation.test.ts'
```
