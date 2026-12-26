`.agent-org/host.json` names the installed release of atomaut as the host's tool, and no longer the checkout that stopped at v0.277.0.

Acceptance:
```bash
node -e 'const { tool } = JSON.parse(require("node:fs").readFileSync(".agent-org/host.json", "utf8")); if (tool !== "/home/agent/.atomaut/tool/current") { console.error(tool); process.exit(1); }'
pnpm install --frozen-lockfile
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/agent-org-src-reach.test.ts packages/guards/src/layer-edges.test.ts
```
