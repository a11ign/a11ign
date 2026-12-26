// @ts-check
/**
 * THE COMMAND CATALOGUE — A3, so a new command does not mean editing `package.json`.
 *
 * `package.json` was edited by 19 PRs for unrelated reasons: a changeset, a dependency bump and a new npm
 * script all land in one file, so two of them collide for no reason connected to either. B4 (no two open
 * PRs touch the same file) is impractical while that is true, which is why this row comes before it.
 *
 * A command declared here is invoked as `node scripts/run.ts <name>` and needs no `package.json` entry at
 * all. Versions and dependencies keep that file; commands leave it.
 *
 * ## WHY A DATA FILE RATHER THAN A DIRECTORY SCAN
 *
 * A scan would make every `scripts/*.mjs` a command, and 4 of the 28 without an npm entry today are
 * MODULES that are imported and never run (`board-data.mjs`, `board-markdown.mjs`, `git-env.ts`,
 * `repo-identity.ts`). "Runnable" is not the same as "a command somebody types", and only a person can
 * say which. The same reason `doc-checks/commands-documented.ts` keeps `INTERNAL` as a decision rather than
 * inferring it from a shape.
 */
export type Command = { argv: string[], internal?: string };

/**
 * SEEDED WITH COMMANDS THAT HAVE NO `package.json` ENTRY TODAY, deliberately.
 *
 * Moving a command that HAS an npm entry would mean deleting that entry, and `npm run <it>` would stop
 * working for every caller, playbook and document that names it -- a breaking change wearing a tidy-up's
 * clothes. These four are invoked by path today, so nothing changes for anyone: they gain a name and a
 * place, and lose nothing. They are also the four of the twenty-four path-invoked commands that are
 * already documented, so the guard below is satisfied by fact rather than by an exemption written to
 * make it pass.
 */
/** @type {Record<string, Command>} */
export const COMMANDS: Record<string, Command> = {
  "merge-guard": { argv: ["pnpm", "exec", "agent-org", "merge-guard"] },
  "auto-arm-sweep": { argv: ["pnpm", "exec", "agent-org", "auto-arm-sweep"] },
  "close-rows-for-merged-pr": { argv: ["pnpm", "exec", "agent-org", "close-rows-for-merged-pr"] },
  "reconstitution-drill": { argv: ["pnpm", "exec", "agent-org", "reconstitution-drill"] },
  // #478 (A6b): registered here rather than as a new `package.json` script, on purpose -- this file
  // exists so a new command does not mean editing that one. `docs/commands.md` is committed and
  // `program-descriptions.test.ts` checks it, so regenerating it after `PROGRAMS` changes is a command a person types.
  "docs-commands": { argv: ["node", "scripts/generate-commands-doc.ts"] },
  // #494: regenerates .github/workflows/consumer-gate.yml from README.md's own Quickstart fence, pinned
  // to the current HEAD sha. Run this as the last step before a release, the same discipline
  // docs-commands already established for a generated-and-tracked file.
  "consumer-gate": { argv: ["node", "scripts/generate-consumer-gate.ts"] },
};

/**
 * Every program this repository starts by its path, and what it does. `docs/commands.md` is built from it, and `program-descriptions.test.ts` refuses a
 * program that is not here.
 */
export const PROGRAMS: Readonly<Record<string, string>> = {
  "packages/guards/src/assert-glob-not-empty.ts": "refuse a test glob that resolves to zero files instead of passing silently",
  "packages/guards/src/changed-files.ts": "list the paths a range changed, with both sides of a rename",
  "packages/guards/src/changed-packages.ts": "list which packages/<name> directories a branch touched against origin/main",
  "packages/guards/src/isolation-gate.ts": "prove a published package installs and works standalone, by actually installing and running it",
  "packages/guards/src/layer-edges.ts": "list every reach across a layer package's boundary, by path (`--check` refuses them)",
  "packages/guards/src/mutant-survivors.ts": "choose mutants on a diff's changed lines by machine, run the named tests against each, and list the survivors",
  "packages/guards/src/mutate-diff.ts": "mutate the lines a pull request added, run the tests it changed, and report the survivors",
  "packages/guards/src/mutation-check.ts": "prove a guard actually bites: mutate a file, confirm its test fails, restore, confirm it passes",
  "packages/guards/src/piped-exit-status-guard.ts": "detect a piped command whose exit status was read from the wrong side of the pipe",
  "packages/guards/src/tree-wide-guards.ts": "list every test file that declares itself a tree-wide guard",
  "scripts/acceptance-sweep-gone.ts": "check that every file a sweep pull request lists under `## Swept` is gone from the checkout",
  "scripts/agent-org-newest-tag.ts": "resolve the newest stable release tag of agent-org and put that checkout where the CI steps below can run it",
  "scripts/auth-artifact-scan.ts": "prove no credential is in what a real run produced: exit 0 clean, 1 a leak, 2 could not examine",
  "scripts/auth-leak-check.ts": "prove a login's credential never reaches what a run writes, with a real capture and a fake credential: exit 0 clean, 1 a leak, 2 could not examine",
  "scripts/auth0-e2e-env.ts": "check the Auth0 tenant file by name, mode and seed shape, and set its five values as repository Actions secrets from stdin",
  "scripts/changeset-untracked-check.ts": "refuse, with the right message, a tree that carries an untracked changeset",
  "scripts/check-retired-heads.ts": "refuse a candidate whose scorer head set shrank without declaring what it retired",
  "scripts/check-schema-migration.ts": "refuse a release while a declared schema migration is still open",
  "scripts/check-transfer-urls.ts": "fetch every URL in the tree that names the product repository, and print each one that does not answer 200",
  "scripts/ci-changed.ts": "classify what a PR's diff touches, so CI's conditional jobs know whether to run",
  "scripts/ci-health.ts": "read CI health per repository against docs/ci-targets.json and, with --reading=<path>, write the board's weekly reading of it",
  "scripts/claude-hooks/refuse-unreadable-command.ts": "refuse a Bash command Claude Code's safety check cannot read, as its PreToolUse hook",
  "scripts/consumer-gate-pin-needed.ts": "decide whether `consumer-gate.yml`'s pin must be regenerated at a commit, and whether a release run is owed after the repair",
  "scripts/coverage-failure-classifier.ts": "turn a nightly coverage failure comment into a finding that names what failed",
  "scripts/coverage.ts": "measure the whole repository's coverage and gate on it, as `pnpm run coverage` does",
  "scripts/dependency-changeset.ts": "read what a dependency pull request owes the changelog from its manifests' diff, and compile it at version time",
  "scripts/doc-cross-reference-report.ts": "print the nightly doc cross-reference report -- every doc-to-doc and doc-to-tree check, as markdown",
  "scripts/fleet-env.ts": "print the fleet's workers as `A11Y_WORKERS`, or one URL a line with `--list`, from the inventory files the caller names",
  "scripts/generate-commands-doc.ts": "regenerate docs/commands.md from the descriptions in `scripts/commands.ts`",
  "scripts/generate-consumer-gate.ts": "regenerate .github/workflows/consumer-gate.yml from README.md's own documented workflow",
  "scripts/history-purge-rehearsal.ts": "rehearse deleting non-standard refs and rewriting git history ahead of the org transfer",
  "scripts/history-secret-scan.ts": "scan every blob reachable from every ref for internal addresses and secret-shaped strings",
  "scripts/install-git-hooks.ts": "point git at this repository's tracked hooks, as every install does through `prepare`",
  "scripts/known-gaps-index.ts": "regenerate docs/known-gaps.md's own index of open sections from its headings",
  "scripts/manifest-repository-check.ts": "refuse a publish whose manifests name a different repository than the run publishing them",
  "scripts/npm-token-liveness.ts": "say whether the first-publish npm token is still present after it should have been revoked",
  "scripts/octo-sts-exchange.ts": "swap a workflow's identity for an Octo STS token, or say \"not checked\" when none comes (`--revoke` revokes it)",
  "scripts/outsider/generate.ts": "regenerate scripts/outsider/outsider-job.yml from README.md's own Quickstart fence",
  "scripts/outsider/refresh-pin.ts": "decide whether the outside repository's `outsider-job.yml` must be rewritten for a promoted release",
  "scripts/outsider/verdict-job.ts": "read the outside repository's verdict on the release `latest` points at, and file one `regression` row per version that fails or gives none in time",
  "scripts/pnpm.ts": "run pnpm with the arguments given, for a package script's chain on a box with no `pnpm` on PATH",
  "scripts/prune-stale-workspace-scope.ts": "remove a stale workspace-scope's node_modules symlinks a rename left behind",
  "scripts/public-repo-login-workflow-check.ts": "refuse a workflow in this public repository that passes login secrets to an authenticated capture",
  "scripts/refuse-other-installers.ts": "refuse any installer that is not pnpm, as the root `preinstall`",
  "scripts/registry-consumer-gate.ts": "install the published a11ign into an empty directory and refuse what a consumer could not run",
  "scripts/release-gate-scope.ts": "warn which release:gate stages release:gate:ci does not run, and how many",
  "scripts/release-print-versions.ts": "print the version each published package's manifest now holds",
  "scripts/release-promote.ts": "decide which versions published to `next` become `latest`, and print the plan release.yml's `promote` job carries out",
  "scripts/release-publish-rehearsal.ts": "rehearse the release's pnpm-to-npm publish hand-off for every published package, publishing nothing",
  "scripts/release-reads-qualification.ts": "read the fleet part's `qualification` commit status for the release's sha, and say proceed, wait, rerun or regression",
  "scripts/release-tags-complete.ts": "print every published version of `a11ign` with no `a11ign@<version>` release tag, and exit 1 if there is one",
  "scripts/ruleset-not-checked-reading.ts": "write the board's reading of a night whose ruleset check got no token (--reading=<path>)",
  "scripts/run.ts": "run a command of `scripts/commands.ts` by name, or `--list` them",
  "scripts/selection-skipped.ts": "for a CI run id, whether `rstest --changed` skipped the test that failed it; for a merge time, the first-run pass rate 14 days either side",
  "scripts/spotlight-exclude.ts": "stop Spotlight indexing every git worktree on this machine",
  "scripts/stale-dist-diagnosis.ts": "augment a resolution failure naming a missing export or module with a stale-dist diagnosis",
  "scripts/token-cost.ts": "read calls and dollars per merged pull request from the host's session transcripts and, with --post, hand the week to the agent-org board as a reading",
  "scripts/verify.ts": "run what CI runs, and stamp this head when it passes, as `pnpm run verify` does",
  "scripts/weekly-review.ts": "file this ISO week's \"Weekly outsider review\" row, built from RELEASE.md and docs/try-it.md and naming the sessions that are ineligible to do it",
};
