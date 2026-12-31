CI reads the board tool from `hey-proxie/atomaut`, its own home, and makes a git read that GitHub refuses again, twice at most (A11-933).

Acceptance:
```bash
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/agent-org-newest-tag-install.test.ts
rm -rf /tmp/a11ign-tool-home && node scripts/agent-org-newest-tag.ts --dest=/tmp/a11ign-tool-home/agent-org
```
