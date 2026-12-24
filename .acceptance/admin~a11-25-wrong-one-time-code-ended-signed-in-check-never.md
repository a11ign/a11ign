The sign-in trail (`auth-trail.json`) records the text that appears on a screen after the loop acts on it (`messages`), keeps typed values out, and `docs/login-outcomes-reading.md` says where the record now is.

Acceptance:
```bash
git grep -q "^## Next record needed" -- docs/login-outcomes-reading.md
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/cli/src/auth/interpreter.test.ts packages/cli/src/auth/auth-trail.test.ts packages/cli/src/auth/screen-loop.test.ts packages/cli/src/auth/leak-check.test.ts
```
