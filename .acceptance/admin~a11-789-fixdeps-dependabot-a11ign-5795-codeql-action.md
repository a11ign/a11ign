`dependency-pr-body.yml` now declares a Dependabot group whose changed files are all `.github/workflows/*.yml`, reading each `uses: <action>@<sha> # vX.Y.Z` pin with the pip reader's version rules (major, `0.x` minor, `0.0.x`, downgrade, unmoved version, unmoved sha, added/removed action, unequal or inconsistent pins all write nothing). Its `Acceptance:` is `no-pull-request-target.test.ts`. Pip groups and single npm bumps are unchanged. This is why a11ign#5795 (codeql-action 4.39.5 -> 4.39.6) had `ACCEPTANCE: MISSING`.

Acceptance:

```bash
bash -c 'set -euo pipefail; pnpm exec rstest run --config=scripts/rstest/rstest.config.ts --include packages/guards/src/dependency-pr-body.test.ts --include packages/guards/src/dependency-pr-body-title.test.ts'
```
