The repository-settings table in `SECURITY.md` names `foresay`, and the text under it says nobody may ever create a repository under the former name.

Acceptance:

```bash
grep -qxF '| `foresay` | on | on | off | off | off |' SECURITY.md
grep -c '| on | on | off | off | off |' SECURITY.md | grep -qx 10
grep -qF 'Nobody may ever create a repository called `announcement-emulator`' SECURITY.md
bash -c '! git grep -I -e "a11ign/announcement-emulator" -e "^| .announcement-emulator. |" -- ":!.acceptance" ":!docs/adr/0047-*" ":!docs/capture-protocol-version-history.md"'
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/cli/src/action/support-statement.test.ts
```
