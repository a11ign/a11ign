a11ign runs and names the board's tool as it is today (`atomaut`, hey-proxie/atomaut), a refused one-time code shown as plain text ends `totp-rejected`, the two CI steps that judge a pull request body read it live, and both NVDA pages say which guidepup gave `NVDA is not supported` in session 0.

Acceptance:

```bash
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/weekly-review.test.ts packages/guards/src/tool-present-name.test.ts packages/guards/src/agent-org-src-reach.test.ts packages/guards/src/stale-dist-diagnosis.test.ts packages/guards/src/ci-poll-retries-5xx.test.ts packages/cli/src/auth/screen-loop.test.ts
bash -c 'set -e; for f in docs/getting-started.md docs/local-worker-vm.md; do grep -q "older guidepup" "$f"; grep -qF "nvda-worker-runbook.md#nvdastart-failed-nvda-is-not-supported" "$f"; done'
```
