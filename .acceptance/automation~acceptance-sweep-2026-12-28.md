## What

Deletes the 2 `.acceptance/` files whose last commit is older than 14 days (ADR 0044 decision 4, #4570). Nothing reads one after its pull request closes.

## Swept

- .acceptance/admin~a11-579-fix-the-red-npm-minor-and-patch-dependency.md
- .acceptance/outside-policies-trust-atomaut.md

## Acceptance

node scripts/acceptance-sweep-gone.ts --file=.acceptance/automation~acceptance-sweep-2026-12-28.md
