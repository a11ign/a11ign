hey-proxie/atomaut renamed its package and CLI to `atomaut` (#2496, released v0.423.1). The CI steps clone the newest atomaut tag and reached it as `agent-org`: its bin (`toolBin`) and its declared exports (`tree-wide-guards.ts`, `toolExport`, `reusable-acceptance.yml`, two guards). Every merge-queue run failed ("declares no `agent-org` in its package.json `bin`", then "Cannot find module 'agent-org/tree-wide-guard'"). They now read `atomaut`. The `agent-org` command on PATH is unchanged.

Put `agent-org` back in `toolBin` or `tree-wide-guards.ts` and the guard sweep fails against the real tool, as it did on main.

Acceptance:

```bash
bash -c 'set -euo pipefail; ! git grep -n -E "resolve\((\"|'"'"'|\`)agent-org/" -- scripts packages .github'
bash -c 'set -euo pipefail; pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/tool-export-declared.test.ts packages/guards/src/acceptance-keeps-class-line.test.ts packages/guards/src/acceptance-supplies-row-labels.test.ts packages/guards/src/acceptance-hands-author-to-reader.test.ts packages/guards/src/agent-org-newest-tag-install.test.ts packages/guards/src/board-document-chrome-resolver.test.ts'
```
