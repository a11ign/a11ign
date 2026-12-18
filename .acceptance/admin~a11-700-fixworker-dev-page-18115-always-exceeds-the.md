A11-700 step 2 of 2: the core resolves `@a11ign/screenreader-worker` 0.22.2, the release that carries the A11-700 runaway-interval cap and the `rendererMemory` timeline mark (worker PR #133), so control can trial it. `page-typed-into`, a fault code new since 0.20.1, gets its remediation entry.

Acceptance:

```bash
pnpm install --frozen-lockfile
grep -q '"version": "0.22.2"' node_modules/@a11ign/screenreader-worker/package.json
grep -rq 'rendererMemory' node_modules/@a11ign/screenreader-worker/dist/
grep -rqE 'CAPTURE_PROTOCOL_VERSION = 31' node_modules/@a11ign/screenreader-worker/dist/
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/screenreader-worker-extraction.test.ts packages/cli/src/fault-remediation.test.ts
pnpm run typecheck
```
