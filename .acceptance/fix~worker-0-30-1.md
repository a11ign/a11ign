The GitHub Action and the core run `@a11ign/screenreader-worker` 0.30.1, which gives the keyboard back to a page after a Tab walk that left it.

Acceptance:
```bash
pnpm install --frozen-lockfile
node -e 'const w = require("./package.json"); if (!JSON.stringify(w).includes("\"@a11ign/screenreader-worker\":\"0.30.1\"")) process.exit(1)'
node -e 'const w = JSON.parse(require("fs").readFileSync("node_modules/@a11ign/screenreader-worker/package.json", "utf8")); if (w.version !== "0.30.1") process.exit(1)'
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/screenreader-worker-extraction.test.ts packages/cli/src/fault-remediation.test.ts packages/cli/src/auth/leak-check.test.ts
```
