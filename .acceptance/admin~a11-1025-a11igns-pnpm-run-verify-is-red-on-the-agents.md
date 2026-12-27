The `worktree:whose` test spawned `agent-org` from PATH. The agents host has only `atomaut`, so the spawn failed (`null !== 0`) and `pnpm run verify` was red. It now runs the tool's declared bin (`toolBin()`), as the other tool tests reach the tool.

The command below puts a decoy `agent-org` that exits 97 first on PATH, so a return to the bare name fails even where a real one is installed (CI).

Acceptance:

```bash
bash -c 'set -euo pipefail; D=$(mktemp -d); trap "rm -rf \"${D:?}\"" EXIT; printf "#!/bin/sh\nexit 97\n" > "$D/agent-org"; chmod +x "$D/agent-org"; PATH="$D:$PATH" pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/worktree-resolution.test.ts'
```
