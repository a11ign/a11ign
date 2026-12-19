## What

Deletes the 7 `.acceptance/` files whose last commit is older than 14 days (ADR 0044 decision 4, #4570). Nothing reads one after its pull request closes.

## Swept

- .acceptance/admin~a11-455-fix-the-red-release-per-mergeyml-dependency.md
- .acceptance/admin~a11-457-land-the-npm-minor-and-patch-group-5749.md
- .acceptance/admin~a11-470-fix-the-red-release-per-mergeyml-dependency.md
- .acceptance/admin~a11-517-fixa11ign-dependency-pr-bodyyml-declares-a.md
- .acceptance/admin~a11-518-fixa11ign-the-acceptance-sweeps-pr-declares-an.md
- .acceptance/agent~the-screen-loop-s-5704.md
- .acceptance/automation~docs-pin-write-1292aea00e06.md

## Acceptance

node scripts/acceptance-sweep-gone.ts --file=.acceptance/automation~acceptance-sweep-2026-12-19.md
