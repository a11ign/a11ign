The role notes, the rules and `CONTRIBUTING.md` name no command atomaut has deleted. `role-files-name-live-commands.test.ts` refuses one, and fails on the notes as they were.

Acceptance:

```bash
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/role-files-name-live-commands.test.ts packages/guards/src/role-files-no-standing-cron.test.ts packages/guards/src/engineer-declared-state.test.ts packages/guards/src/pm-brief-parked-rules.test.ts packages/guards/src/tracked-prose-leak-guard.test.ts
```
