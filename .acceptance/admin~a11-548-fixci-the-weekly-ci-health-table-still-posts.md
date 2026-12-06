Closes: none — this is ticket-mode work tracked in Linear (A11-548), with no GitHub issue row.

Step 2 of 2 of A11-548: the weekly CI-health table and the calls-and-dollars reading stop going to #928 (closed since 2026-09-12, read by nobody) and go to the agent-org board as readings. `scripts/ci-health.ts --reading=<path>` writes the week as a reading (version 1 of agent-org's `src/ticket-mode/readings/reading.ts`, restated as a fixture in `packages/guards/src/reading-contract-fixture.ts`); `.github/workflows/ci-health.yml` uploads it as the `board-reading` artifact with `contents: read` only; `scripts/token-cost.ts --post` hands its week to `agent-org reading:put`. `docs/ci-targets.json` has no `reportOn`, and no script comments on or edits an issue.

What the command proves: both scripts' readings validate against the contract's fixture and list only MISSED targets (never UNREAD), `token-cost` hands its reading to an injected `reading:put` runner and fails when it fails, the workflow uploads `board-reading` and holds no `issues: write` or `--post`, and the targets file has no `reportOn`. Every one of those fails on `main`, where `ci-health.ts --post` comments on #928 and the workflow grants `issues: write`.

Acceptance:
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/ci-health.test.ts packages/guards/src/token-cost.test.ts && ! grep -n '"reportOn"' docs/ci-targets.json && ! grep -nE 'issues: write|--post' .github/workflows/ci-health.yml && grep -n 'name: board-reading' .github/workflows/ci-health.yml
