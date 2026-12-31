The core takes `@a11ign/screenreader-worker` 0.46.0 (capture protocol 68), so that `a11ign/control` can pin the fleet to it. The Action and the registry gate stay on guidepup's NVDA, and the CLI explains the four new worker errors, and the published types name the worker's new fields (A11-933).

Acceptance:
```bash
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/screenreader-worker-extraction.test.ts packages/cli/src/fault-remediation.test.ts packages/cli/src/auth/leak-check.test.ts packages/evidence/src
node -e 'const w = JSON.parse(require("fs").readFileSync("node_modules/@a11ign/screenreader-worker/package.json", "utf8")); if (w.version !== "0.46.0") process.exit(1)'
pnpm run typecheck
```
