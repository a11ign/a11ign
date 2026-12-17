A11-643 (https://linear.app/a11ign/issue/A11-643/featworker-the-fleet-reads-pages-at-1920x1080-the-most-common-desktop): the core resolves `@a11ign/screenreader-worker` 0.15.0, the first release with the maximised 1920x1080 capture window, so control can put its `core.commit` on it.

What the change does: `package.json`'s range and `pnpm.overrides` pin, and `pnpm-lock.yaml`, move the worker from 0.14.0 to 0.15.0.

Acceptance:

```bash
pnpm install --frozen-lockfile
# the released worker the lockfile resolves is the one with the 1920x1080 maximised window
grep -rqF -- '"--start-maximized"' node_modules/@a11ign/screenreader-worker/dist/
grep -A3 -F 'const CAPTURE_WINDOW = {' node_modules/@a11ign/screenreader-worker/dist/src_capture-core_ts.mjs | grep -qF 'width: 1920'
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/screenreader-worker-extraction.test.ts packages/guards/src/worker-fleet-delete.test.ts
pnpm run typecheck
```

**What the block shows:** the core installs 0.15.0 with an integrity under every importer that declares the worker, and that release asks Edge for a maximised 1920x1080 window.

**What it does not show:** a capture. The fleet's viewport is read after control's pin moves; a hosted runner's screen is not changed by this.
