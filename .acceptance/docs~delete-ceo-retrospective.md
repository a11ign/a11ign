`ceo.md` no longer asks for a daily retrospective whose program is deleted. `role-files-name-live-commands.test.ts` now refuses `org-retro`, `work:wake` and `spawn:cycles` in the notes, and fails on `ceo.md` as it was.

Acceptance:

```bash
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/role-files-name-live-commands.test.ts packages/guards/src/role-files-no-standing-cron.test.ts
```
