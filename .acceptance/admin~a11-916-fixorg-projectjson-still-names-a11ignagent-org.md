A11-916 (https://linear.app/a11ign/issue/A11-916/fixorg-projectjson-still-names-a11ignagent-org-as-a-tracker-so-the): a11ign declares one tracker, its own.

What the change does: `.agent-org/project.json` drops the `agent-org` entry from `tracker`, because `a11ign/agent-org` moved to `hey-proxie/atomaut` and GitHub's search answers 422 for the old name. A guard now requires every `tracker` repository to be a declared `code` repository.

Acceptance:

```bash
node -e 'const t=require("./.agent-org/project.json").tracker.map((e)=>e.repo);if(t.join()!=="a11ign/a11ign")throw new Error("tracker is "+t)'
node -e 'const p=require("./.agent-org/project.json"),c=new Set(p.code.map((e)=>e.repo)),x=p.tracker.filter((e)=>!c.has(e.repo));if(x.length)throw new Error("tracker not in code: "+x.map((e)=>e.repo))'
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/dora-declaration.test.ts packages/guards/src/branch-protection.test.ts packages/guards/src/octo-sts-trusted-issuers.test.ts packages/guards/src/no-stored-github-token-readers.test.ts
pnpm run typecheck
```

**What the block shows:** the one tracker is `a11ign/a11ign`, every tracker is a declared `code` repository, and the guards in the block that read `project.json` pass.

**What it does not show:** `layer-repository-protection.test.ts`, which holds the new guard: this job has no token and refuses the file, so CI's test jobs run it. Nor `ready:audit`, which needs the installed tool and reads GitHub. Its reading from the branch is in the pull request body.
