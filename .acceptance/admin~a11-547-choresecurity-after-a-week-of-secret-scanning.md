`SECURITY.md` has a new section, `## Repository security settings`, that records the settings of the 11 live public `a11ign` repositories and the reason for each. A table has one row per repository and one column per key that `gh api repos/a11ign/<repo> --jq .security_and_analysis` returns (`secret_scanning`, `secret_scanning_push_protection`, `dependabot_security_updates`, `secret_scanning_non_provider_patterns`, `secret_scanning_validity_checks`), each cell holding the state to be set. Dependabot vulnerability alerts, which that object does not return, have their own line. Each setting's reason follows the table.

The states are the ticket's decisions of 2026-12-05 and, for push protection, the plan's rule applied to the alert list of 2026-12-15, which read empty. This changes no repository setting and no code. Whether GitHub matches the table is the ticket's after-merge check, run by the chairman.

Acceptance:

```bash
bash -c 'set -euo pipefail; grep -qx "## Repository security settings" SECURITY.md; for r in a11ign a11ign.github.io announcement-emulator control documents eslint-plugin-clean-code .github lab screenreader-fleet screenreader-worker toolchain; do grep -qxF "| \`$r\` | on | on | off | off | off |" SECURITY.md || { echo "row: $r"; exit 1; }; done'
bash -c 'set -euo pipefail; grep -cE "^\| \`[^\`]+\` \| (on|off) \|" SECURITY.md | grep -qx 11'
bash -c 'set -euo pipefail; grep -qxF "| repository | \`secret_scanning\` | \`secret_scanning_push_protection\` | \`dependabot_security_updates\` | \`secret_scanning_non_provider_patterns\` | \`secret_scanning_validity_checks\` |" SECURITY.md; grep -qF "**Dependabot vulnerability alerts: on, on all 11.**" SECURITY.md'
bash -c 'set -euo pipefail; for s in "Secret scanning: on, alerts only" "Push protection: on" "Dependabot vulnerability alerts: on" "Dependabot security updates: off" "Non-provider patterns: off" "Validity checks: off"; do grep -qE "^- \\*\\*$s\\.\\*\\* .{40,}" SECURITY.md || { echo "reason: $s"; exit 1; }; done'
bash -c 'set -euo pipefail; pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/cli/src/action/support-statement.test.ts'
```
