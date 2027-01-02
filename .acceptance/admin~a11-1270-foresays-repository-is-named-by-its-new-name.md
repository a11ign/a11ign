The repository-settings table in `SECURITY.md` names `foresay`, and the text under it says nobody may ever create a repository under the former name.

Acceptance:

```bash
bash -c 'set -euo pipefail
row="| \`foresay\` | on | on | off | off | off |"
grep -qxF "$row" SECURITY.md
test "$(grep -c "| on | on | off | off | off |$" SECURITY.md)" = 10
grep -qF "Nobody may ever create a repository called \`announcement-emulator\`" SECURITY.md
test "$(git grep -I -l a11ign/announcement-emulator -- ":!.acceptance" | cut -c1-14 | tr "\n" " ")" = "docs/adr/0047- docs/capture-p "
! grep -q "^| \`announcement-emulator\` |" SECURITY.md'
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/cli/src/action/support-statement.test.ts
```
