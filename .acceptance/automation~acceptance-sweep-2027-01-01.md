## What

Deletes the 2 `.acceptance/` files whose last commit is older than 14 days (ADR 0044 decision 4, #4570). Nothing reads one after its pull request closes.

## Swept

- .acceptance/admin~a11-696-chorefleet-re-gate-screenreader-worker-v0194.md
- .acceptance/admin~a11-696-chorefleet-re-gate-screenreader-worker-v0194~step-2.md

## Acceptance

node scripts/acceptance-sweep-gone.ts --file=.acceptance/automation~acceptance-sweep-2027-01-01.md
