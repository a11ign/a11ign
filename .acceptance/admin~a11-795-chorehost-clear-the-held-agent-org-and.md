`a11ign/agent-org` now redirects to hey-proxie/atomaut, whose tickets live on the HEY board, so a11ign stops declaring it as a code repository: it leaves `code` in `.agent-org/project.json`, the `agent-org` clone key in `.agent-org/host.json`, `docs/code-repository-protection.json` and `docs/repository-access.json`. The `tracker` and `dora` entries stay (ADR 0041 pins the `dora` table). The DORA guard's control now reads "at least seven", since seven `code` entries remain.

Put the `agent-org` entry back in `project.json` `code` and `dora-declaration.test.ts` and `layer-repository-protection.test.ts` fail on the key-set checks.

Acceptance:

```bash
bash -c 'set -euo pipefail; ! grep -n "\"a11ign/agent-org\"" docs/code-repository-protection.json docs/repository-access.json'
bash -c 'set -euo pipefail; node -e "const p=require(\"./.agent-org/project.json\"); if(p.code.some((c)=>c.key===\"agent-org\")||p.code.length!==7||p.dora.length!==7) process.exit(1)"'
bash -c 'set -euo pipefail; node -e "const h=require(\"./.agent-org/host.json\"); if(\"agent-org\" in h.clones||\"toolchain\" in h.clones||h.tool!==\"/home/agent/repos/agent-org\") process.exit(1)"'
bash -c 'set -euo pipefail; pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/dora-declaration.test.ts packages/guards/src/layer-repository-protection.test.ts packages/guards/src/no-stored-github-token-readers.test.ts packages/guards/src/octo-sts-trusted-issuers.test.ts packages/guards/src/branch-protection.test.ts'
```
