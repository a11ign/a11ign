## What

Deletes the 4 `.acceptance/` files whose last commit is older than 14 days (ADR 0044 decision 4, #4570). Nothing reads one after its pull request closes.

## Swept

- .acceptance/admin~a11-708-choreorg-toolchain-is-no-longer-an-a11ign.md
- .acceptance/admin~a11-723-chorerelease-take-toolchains-fixed-sbom-attest.md
- .acceptance/automation~acceptance-sweep-2026-12-19.md
- .acceptance/fix~toolchain-moved-to-hey-proxie.md

## Acceptance

node scripts/acceptance-sweep-gone.ts --file=.acceptance/automation~acceptance-sweep-2027-01-02.md
