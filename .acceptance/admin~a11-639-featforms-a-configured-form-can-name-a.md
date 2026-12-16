A11-639, step 2 of 2 (step 1 is `a11ign/screenreader-worker#116`, released in worker 0.14.4): a `forms` config can name `open:`, the button that shows a form, and the CLI sends it in `formState`. `--plan` and an authenticated run's pressed list name it, and a capture that does not report the press gets a warning, because an older worker ignores the key. A config without `open:` sends the request it always sent.

`open-check.test.ts` runs the real CLI against a loopback worker for the wire shape and the warning. `config.test.ts` also parses every forms config that the Action guide and ADR 0024 show.

Acceptance:

```bash
bash -c 'set -euo pipefail; node scripts/pnpm.ts -r run build; pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/cli/src/forms/config.test.ts packages/cli/src/forms/coverage.test.ts packages/cli/src/forms/open-check.test.ts packages/cli/src/auth/resolve.test.ts packages/cli/src/auth/pressed-list.test.ts; pnpm run test:ts; pnpm run typecheck; pnpm run lint'
```
