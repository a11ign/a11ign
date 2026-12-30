## What

Deletes the 2 `.acceptance/` files whose last commit is older than 14 days (ADR 0044 decision 4, #4570). Nothing reads one after its pull request closes.

## Swept

- .acceptance/admin~a11-638-docsa11ign-re-audit-probe-side-effectsmd-rows.md
- .acceptance/admin~a11-639-featforms-a-configured-form-can-name-a.md

## Acceptance

node scripts/acceptance-sweep-gone.ts --file=.acceptance/automation~acceptance-sweep-2026-12-30.md
