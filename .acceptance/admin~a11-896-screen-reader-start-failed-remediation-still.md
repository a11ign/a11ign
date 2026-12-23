Closes: none — this pull request closes no GitHub issue row; it closes the Linear ticket A11-896.

The CLI's `screen-reader-start-failed` remediation names the start-failure texts that `screenreader-worker` 0.26.0 (guidepup 0.41.1) prints, gives a first action for each, and points at the runbook's error table.

Acceptance:

```bash
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/cli/src/fault-remediation.test.ts
bash -c 'grep -qx "## Debugging: error string → real cause" docs/nvda-worker-runbook.md'
```
