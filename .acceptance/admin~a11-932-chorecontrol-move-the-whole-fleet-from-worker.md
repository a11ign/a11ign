The core and the Action take `@a11ign/screenreader-worker` 0.30.7 (capture protocol 52), so that `a11ign/control` can pin the fleet to it: the fleet move's step 1 of 3 (A11-932).

Acceptance:
```bash
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/screenreader-worker-extraction.test.ts packages/evidence/src/conformance.test.ts packages/evidence/src/truncation.test.ts
node -e 'const w = JSON.parse(require("fs").readFileSync("node_modules/@a11ign/screenreader-worker/package.json", "utf8")); if (w.version !== "0.30.7") process.exit(1)'
pnpm run typecheck
```
