`scripts/token-cost.ts --post` hands its reading over through the installed tool's own `bin` (`toolBin()`), not a bare `agent-org` on PATH, which the
agents host no longer has. A tool that cannot be found fails the run before the long read. The weekly unit's `ExecStartPre` names `atomaut`.

Acceptance:

```bash
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/token-cost.test.ts
```
