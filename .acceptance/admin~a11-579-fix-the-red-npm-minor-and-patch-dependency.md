This lands ten of the eleven updates of Dependabot's `npm-minor-and-patch` group (#5772, head `dfe2cc7f08d6`). The eleventh, `@a11ign/toolchain` 0.15.0 to 0.17.0, stays at 0.15.0: from 0.16.0, `dependabot-config --check` requires a regenerated `dependabot-auto.yml` and two rewritten Octo STS policies, which is A11-566.

The first command runs the test that failed on #5772. The second runs the Anthropic backend on the new SDK. The third checks every version this pull request lands, and that the toolchain did not move. It fails on `main`.

Acceptance:

```bash
bash -c 'set -euo pipefail; pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/dependabot-config.test.ts'
bash -c 'set -euo pipefail; pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/judge/src/anthropic-backend.test.ts'
bash -c 'set -euo pipefail; node -e "const fs=require(\"fs\"); const all=(f)=>{const m=JSON.parse(fs.readFileSync(f,\"utf8\")); return {...m.dependencies,...m.devDependencies,...m.optionalDependencies};}; const toolchain={\"@a11ign/toolchain\":\"0.15.0\"}; const playwright={\"@axe-core/playwright\":\"^4.14.1\",\"playwright\":\"^1.65.2\"}; const want={\"package.json\":{...toolchain,...playwright,\"@anthropic-ai/sdk\":\"^1.17.0\",\"@changesets/cli\":\"3.1.0\",\"@microsoft/api-extractor\":\"^7.60.2\",\"@rslib/core\":\"1.1.1\",\"@types/node\":\"^26.6.11\",\"eslint\":\"^10.16.0\",\"globals\":\"^17.15.0\",\"typescript-eslint\":\"^8.74.0\"},\"packages/cli/package.json\":{...toolchain,...playwright},\"packages/judge/package.json\":toolchain,\"packages/scorer/package.json\":toolchain}; for (const [f,deps] of Object.entries(want)) { const has=all(f); for (const [n,v] of Object.entries(deps)) { if (has[n]!==v) { console.error(f+\" declares \"+n+\" \"+has[n]+\", not \"+v); process.exit(1); } } } const lock=fs.readFileSync(\"pnpm-lock.yaml\",\"utf8\"); for (const k of [\"@anthropic-ai/sdk@1.17.0\",\"@rslib/core@1.1.1\",\"@axe-core/playwright@4.14.1\",\"playwright@1.65.2\"]) { if (!lock.includes(k)) { console.error(\"lockfile does not resolve \"+k); process.exit(1); } } if (lock.includes(\"@a11ign/toolchain@0.17\")) { console.error(\"lockfile resolves toolchain 0.17\"); process.exit(1); }"'
```

## After merge: the Dependabot pull request #5772

Owner: this ticket's (A11-579) worker run, which waits on the merge. It reads `gh pr view 5772 --repo a11ign/a11ign --json state --jq .state`. If that is `OPEN`, it runs `gh pr close 5772 --repo a11ign/a11ign` to mark it superseded. A pass reads `CLOSED`, whether Dependabot closed it or the run did.
