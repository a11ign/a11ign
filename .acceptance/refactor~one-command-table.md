`PROGRAMS` in `scripts/commands.ts` says what each program does, `docs/commands.md` is built from it, and `packages/guards/src/program-descriptions.test.ts` refuses a program it does not describe. No file says it in a `// command:` comment.

Acceptance:

```bash
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/program-descriptions.test.ts packages/guards/src/entry-points.test.ts
node scripts/generate-commands-doc.ts --check
bash -c 'set -euo pipefail; ! git grep -nE "^// command:" -- scripts packages'
```
