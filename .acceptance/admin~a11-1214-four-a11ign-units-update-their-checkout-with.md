The four a11ign units that still updated the primary checkout through `agent-org primary:update` now use `atomaut primary:update`, the launcher the agents host has. A new guard reads every `.service` in `.agent-org/units/`.

Acceptance:

```bash
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/unit-primary-update.test.ts
```
