`a11ign/toolchain` moved to `hey-proxie/toolchain` (HEY-190), so a11ign stops declaring it as one of its own repositories: it leaves `code` and `dora` in `.agent-org/project.json`, the `toolchain` clone key in `.agent-org/host.json`, `docs/code-repository-protection.json`, `docs/repository-access.json`, the DORA guard's expected list, the hard "nine" counts, and the SECURITY.md census (11 to 10). The `@a11ign/toolchain` package consumption is untouched.

Put the `a11ign/toolchain` entry back in `project.json` `code` and `dora-declaration.test.ts` fails on the expected-count and exemption checks.

Acceptance:

```bash
bash -c 'set -euo pipefail; ! grep -n "\"a11ign/toolchain\"" .agent-org/project.json docs/code-repository-protection.json docs/repository-access.json'
bash -c 'set -euo pipefail; ! grep -n "\"toolchain\"" .agent-org/host.json'
bash -c 'set -euo pipefail; node -e "const p=require(\"./.agent-org/project.json\"); if(p.code.length!==8||p.dora.length!==7) process.exit(1)"'
bash -c 'set -euo pipefail; pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/dora-declaration.test.ts packages/guards/src/layer-repository-protection.test.ts packages/guards/src/no-stored-github-token-readers.test.ts'
bash -c 'set -euo pipefail; test "$(grep -c "@a11ign/toolchain" package.json)" -gt 0'
```
