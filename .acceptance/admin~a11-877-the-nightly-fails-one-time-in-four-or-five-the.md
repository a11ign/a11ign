The nightly's ruleset check says "not checked" when Octo STS gives no token, instead of going red (A11-877). `scripts/octo-sts-exchange.ts` replaces `octo-sts/action`: five attempts with waits of 30, 60, 120 and 240 seconds, the whole answer logged, ending in `token` or `not-checked` (`refusal` or `outage`). A night not checked is green with a warning and, on the schedule, publishes a board reading with one miss, which the board raises on the second night running.

The first line fails on the base, which has neither script. It runs the refusal, the outage and the success through the script's main function, and pins the workflow's step conditions. The second fails on the base, which mints through the action.

Acceptance:

```bash
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/octo-sts-exchange.test.ts packages/guards/src/nightly-reads-octo-sts.test.ts
bash -c '! grep -qE "uses: *octo-sts/action@" .github/workflows/nightly.yml'
```
