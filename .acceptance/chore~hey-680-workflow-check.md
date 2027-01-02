Every job has a time limit, a red pull request run ends early, and `workflow-check` holds both (HEY-680). The toolchain moves to `@hey-proxie/toolchain` 0.25.1.

Acceptance:

```bash
pnpm exec workflow-check
pnpm exec rstest run --config=scripts/rstest/rstest.config.ts --include packages/guards/src/ci-agreement-step-cancelled.test.ts --include packages/guards/src/dependabot-repeat.test.ts --include packages/guards/src/dependabot-config.test.ts --include packages/guards/src/old-gate-checks-are-retired.test.ts --include packages/guards/src/renovate-config.test.ts
```
