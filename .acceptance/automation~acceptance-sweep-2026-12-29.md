## What

Deletes the 4 `.acceptance/` files whose last commit is older than 14 days (ADR 0044 decision 4, #4570). Nothing reads one after its pull request closes.

## Swept

- .acceptance/admin~a11-547-choresecurity-after-a-week-of-secret-scanning.md
- .acceptance/admin~a11-589-fixscreenreader-worker-a-fleet-capture-can.md
- .acceptance/admin~a11-593-docsa11ign-record-capture-protocol-25.md
- .acceptance/admin~a11-616-docsa11ign-securitymd-says-a-disclosure-can-be.md

## Acceptance

node scripts/acceptance-sweep-gone.ts --file=.acceptance/automation~acceptance-sweep-2026-12-29.md
