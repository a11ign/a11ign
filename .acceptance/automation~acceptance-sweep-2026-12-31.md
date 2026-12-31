## What

Deletes the 4 `.acceptance/` files whose last commit is older than 14 days (ADR 0044 decision 4, #4570). Nothing reads one after its pull request closes.

## Swept

- .acceptance/admin~a11-643-featworker-the-fleet-reads-pages-at-1920x1080.md
- .acceptance/admin~a11-673-chorefleet-gate-screenreader-worker-0190-on.md
- .acceptance/admin~a11-677-fixci-publish-the-weekly-ci-health-table-as-a.md
- .acceptance/fix~code-scanning-alerts.md

## Acceptance

node scripts/acceptance-sweep-gone.ts --file=.acceptance/automation~acceptance-sweep-2026-12-31.md
