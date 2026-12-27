The role notes, the rules and `CONTRIBUTING.md` name none of the deleted commands listed in `role-files-name-live-commands.test.ts`, which fails on the notes as they were. One deleted program is not in that list: `ceo.md` still names `org-retro`, because whether the daily retrospective stays is the owner's decision.

Acceptance:

```bash
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/role-files-name-live-commands.test.ts packages/guards/src/role-files-no-standing-cron.test.ts packages/guards/src/engineer-declared-state.test.ts packages/guards/src/pm-brief-parked-rules.test.ts packages/guards/src/tracked-prose-leak-guard.test.ts
```
