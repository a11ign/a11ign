Closes: none — this pull request closes no GitHub issue row; it resolves code scanning and Dependabot alerts.

Resolves the open code scanning alerts that a change in the tree can fix: every `uses:` in `.github/workflows` is pinned to a full commit SHA (except the two steps `consumer-gate.yml` copies from README's Quickstart fence), `ci`, `trunk`, `release`, `action-smoke` and `consumer-gate` declare top-level token permissions, and the lockfile no longer holds the vulnerable `@xmldom/xmldom` 0.9.10 or `minimatch` 10.2.3.

`generate-consumer-gate.test.ts` checks the generated `consumer-gate.yml` against its generator, so pinning one without the other fails it.

Acceptance:

```bash
bash -c 'set -euo pipefail; pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/generate-consumer-gate.test.ts'
bash -c 'set -euo pipefail; ! grep -nE "^ *(- )?uses: [A-Za-z0-9_.-]+/[A-Za-z0-9_./-]+@v[0-9]" .github/workflows/*.yml | grep -vE "^\.github/workflows/consumer-gate\.yml:(6[0-9]|7[0-9]):"'
bash -c 'set -euo pipefail; for f in ci trunk release action-smoke consumer-gate; do grep -qE "^permissions:" .github/workflows/$f.yml || { echo "$f: no top-level permissions"; exit 1; }; done'
bash -c 'set -euo pipefail; ! grep -nE "^  .?(@xmldom/xmldom@0\.9\.([0-9]|1[01])[^0-9]|minimatch@(10\.|11\.0\.[0-7]:))" pnpm-lock.yaml'
```

Mutation: put `/actions\/checkout@v7/g` back in the `buildConsumerGateWorkflow` checkout-count assertion in `generate-consumer-gate.test.ts` and it fails (expected 2, received 1), because check-pin's checkout is now pinned by SHA.
