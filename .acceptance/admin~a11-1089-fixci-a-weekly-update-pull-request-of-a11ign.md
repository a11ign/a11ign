A Dependabot pull request whose `ci` run judged a description that `dependency-pr-body` had not written yet repairs itself: `dependabot-auto.yml`'s new `repeat`
job repeats the failed jobs of one out-of-date run at a time. `dependabot-repeat.test.ts` plays #5839's order against the workflows' own shell.

Acceptance:

```bash
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/dependabot-repeat.test.ts packages/guards/src/dependabot-config.test.ts
```
