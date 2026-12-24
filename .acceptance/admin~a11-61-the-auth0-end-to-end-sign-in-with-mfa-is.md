The CLI types one-time codes only from even 30 s windows, never one window twice, lists each code's window and wait in the sign-in trail, and takes `@a11ign/screenreader-worker` 0.30.6, which types the odd windows (A11-61, step 3 of 4).

Acceptance:
```bash
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/cli/src/auth/totp.test.ts packages/cli/src/auth/interpreter.test.ts packages/cli/src/auth/auth-trail.test.ts packages/cli/src/auth/screen-loop.test.ts packages/cli/src/auth/leak-check.test.ts packages/cli/src/fault-remediation.test.ts packages/guards/src/screenreader-worker-extraction.test.ts
node -e 'const w = JSON.parse(require("fs").readFileSync("node_modules/@a11ign/screenreader-worker/package.json", "utf8")); if (w.version !== "0.30.6") process.exit(1)'
pnpm run typecheck
```
