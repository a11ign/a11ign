Replaces Dependabot's `npm-minor-and-patch` group pull request (a11ign#5749, 14 updates, head `8ba589f7e147`), which a11ign's `gate` refuses by design, not for a failure: `dependency-pr-body.yml` declares only pip groups, so its body stays Dependabot's release notes (`ACCEPTANCE: MISSING`, `CLOSES: MISSING`), and `@a11ign/toolchain` 0.14.0 to 0.15.0 is a 0.x minor, which `scripts/dependency-changeset.ts` refuses with `Cleared-by: edit`. It supersedes #5740 and #5743, which the ticket's Decisions (2026-12-04) closed, and carries their two changesets.

- **The same updates, nothing else:** `package.json`, `packages/cli`, `packages/judge`, `packages/scorer` and `pnpm-lock.yaml` are #5749's own (`git checkout 8ba589f7e147 -- <those paths>` onto `origin/main`); `main` has not touched them since #5749's base.
- **The toolchain bump is owned by a changeset:** `.changeset/npm-minor-patch-group-toolchain-0-15.md` names `a11ign`, `@a11ign/judge` and `@a11ign/scorer` as patch, for toolchain 0.15.0 and the optional `@axe-core/playwright` ^4.14.0.
- **The playwright range is owned by a changeset:** `.changeset/npm-minor-patch-group-playwright-1-65.md` names `a11ign` as patch, for the optional `playwright` ^1.65.1.
- **No code needed to change:** `pnpm install --frozen-lockfile`, `tsc --noEmit`, `pnpm run build`, `pnpm run lint` and `pnpm run test:ts` pass on this tree.

## Work from closed pull requests

The ticket's Decisions closed #5740 and #5743 unmerged and kept both branches. Every commit and file of theirs is accounted for below: carried over (to where) or dropped (why).

**#5743** (branch `admin/a11-457-fix-the-red-npm-minor-and-patch-dependency`, kept), its one commit `39368ec832356466a0e580456279054e0c178a4a`:

| File | Where it went |
|---|---|
| `.changeset/npm-minor-patch-group-playwright-1-65.md` | Carried over to the same path, re-checked against playwright 1.65.1: the range is now `^1.64.1` to `^1.65.1`, and the tooling list has #5749's versions. |
| `.acceptance/admin~a11-457-fix-the-red-npm-minor-and-patch-dependency.md` | Dropped; its pattern is carried over into this file. An acceptance file is named for its branch, and it asserted #5742's versions (`playwright ^1.65.0`, `@anthropic-ai/sdk ^1.6.0`, `serve 14.2.7`), which #5749 supersedes, so it would fail here. |
| `package.json` | Superseded by #5749's file. Each version #5743 set is here at the same or a newer version: `@anthropic-ai/sdk` ^1.6.0 to ^1.12.0, `@rslib/core` 1.0.6 to 1.0.7, `serve` 14.2.7 to 14.2.8, `playwright` ^1.65.0 to ^1.65.1, `@rstest/*` 0.12.6 unchanged. |
| `packages/cli/package.json` | Superseded by #5749's file: `playwright` ^1.65.0 to ^1.65.1. |
| `pnpm-lock.yaml` | Superseded by #5749's lockfile, which resolves the versions above and passes `pnpm install --frozen-lockfile`. |

**#5740** (branch `admin/a11-425-fix-the-red-npm-minor-and-patch-dependency`, kept), its one commit `aeed89077a087f5b5f37f9e0e781746adb527b78`:

| File | Where it went |
|---|---|
| `.changeset/npm-minor-patch-group-toolchain-0-15.md` | Carried over to the same path; it now says `@rslib/core` 1.0.7 and states the `@axe-core/playwright` 4.14.0 Node floor. |
| `.acceptance/admin~a11-425-fix-the-red-npm-minor-and-patch-dependency.md` | Dropped, for the same reason as #5743's; its toolchain 0.15.0 and changeset-name checks are in the `Acceptance:` command below. |
| `package.json`, `packages/cli/package.json`, `packages/judge/package.json`, `packages/scorer/package.json`, `pnpm-lock.yaml` | Superseded by #5749's files, which carry each of #5740's 11 updates at the same or a newer version. |

## After merge: closing #5749

Owner: this ticket's (A11-457) worker run, which the board wakes when this pull request merges. It runs `gh pr view 5749 --repo a11ign/a11ign --json state` and, if the state is still `OPEN`, closes #5749 as superseded with `gh pr close 5749 --repo a11ign/a11ign --comment "Superseded by #5751, which carries the same 14 updates with its own changesets."`. Either `CLOSED` from the first command, or the close by that run, passes. This also covers Dependabot closing #5749 itself because `main` holds every version it proposed: the state then reads `CLOSED`, and no replacement is opened.

The command refuses if the frozen install no longer accepts the lockfile, if any manifest declares a version other than #5749's, if the lockfile does not resolve them, or if either changeset does not name its packages as patch.

Acceptance: bash -c 'pnpm install --frozen-lockfile --ignore-scripts >/dev/null && node -e "const fs=require(\"fs\"); const read=f=>JSON.parse(fs.readFileSync(f,\"utf8\")); const all=m=>({...m.dependencies,...m.devDependencies,...m.optionalDependencies}); const tc={\"@a11ign/toolchain\":\"0.15.0\"}; const want={\"package.json\":{...tc,\"@anthropic-ai/sdk\":\"^1.12.0\",\"@microsoft/api-extractor\":\"^7.60.1\",\"@rslib/core\":\"1.0.7\",\"@rstest/core\":\"0.12.6\",\"@rstest/coverage-v8\":\"0.12.6\",\"@types/node\":\"^26.6.6\",\"eslint\":\"^10.15.0\",\"globals\":\"^17.14.0\",\"serve\":\"14.2.8\",\"typescript-eslint\":\"^8.73.0\",\"@axe-core/playwright\":\"^4.14.0\",\"playwright\":\"^1.65.1\"},\"packages/cli/package.json\":{...tc,\"axe-core\":\"^4.14.1\",\"@axe-core/playwright\":\"^4.14.0\",\"playwright\":\"^1.65.1\"},\"packages/judge/package.json\":tc,\"packages/scorer/package.json\":tc}; for (const [f,deps] of Object.entries(want)) { const has=all(read(f)); for (const [n,v] of Object.entries(deps)) { if (has[n]!==v) { console.error(f+\" declares \"+n+\" \"+has[n]+\", not \"+v); process.exit(1); } } } const lock=fs.readFileSync(\"pnpm-lock.yaml\",\"utf8\"); for (const k of [\"@a11ign/toolchain@0.15.0\",\"@anthropic-ai/sdk@1.12.0\",\"@rslib/core@1.0.7\",\"@rstest/core@0.12.6\",\"serve@14.2.8\",\"axe-core@4.14.1\",\"@axe-core/playwright@4.14.0\",\"playwright@1.65.1\"]) { if (!lock.includes(k)) { console.error(\"lockfile does not resolve \"+k); process.exit(1); } } const need={\"npm-minor-patch-group-toolchain-0-15\":[\"a11ign\",\"@a11ign/judge\",\"@a11ign/scorer\"],\"npm-minor-patch-group-playwright-1-65\":[\"a11ign\"]}; for (const [c,names] of Object.entries(need)) { const t=fs.readFileSync(\".changeset/\"+c+\".md\",\"utf8\"); for (const n of names) { if (!t.includes(\"\\\"\"+n+\"\\\": patch\")) { console.error(c+\" does not name \"+n); process.exit(1); } } }"'
