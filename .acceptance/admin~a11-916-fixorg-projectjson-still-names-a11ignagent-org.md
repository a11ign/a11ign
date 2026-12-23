A11-916 (https://linear.app/a11ign/issue/A11-916/fixorg-projectjson-still-names-a11ignagent-org-as-a-tracker-so-the): a11ign declares one tracker, its own.

What the change does: `.agent-org/project.json` drops the `agent-org` entry from `tracker`, because `a11ign/agent-org` moved to `hey-proxie/atomaut` and GitHub's search answers 422 for the old name. A guard now requires every `tracker` repository to be a declared `code` repository.

Acceptance:

```bash
node -e 'const t=require("./.agent-org/project.json").tracker.map((e)=>e.repo);if(t.join()!=="a11ign/a11ign")throw new Error("tracker is "+t)'
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/layer-repository-protection.test.ts packages/guards/src/dora-declaration.test.ts packages/guards/src/branch-protection.test.ts packages/guards/src/octo-sts-trusted-issuers.test.ts packages/guards/src/no-stored-github-token-readers.test.ts
pnpm run typecheck
```

**What the block shows:** the one tracker is `a11ign/a11ign`, and the guards that read `project.json` pass, including the new one.

**What it does not show:** `ready:audit`, which needs the installed tool and reads GitHub. Its reading from the branch is in the pull request body.
