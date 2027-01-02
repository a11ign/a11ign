/**
 * #4331: THE MERGE THAT STALES `consumer-gate.yml`'S PIN STARTS ITS REPAIR. Eleven rows were filed by hand for one fault, so these tests pin
 * the decision (`scripts/consumer-gate-pin-needed.ts`) and the two files that act on it (`consumer-gate-pin.yml` and its Octo STS policy).
 *
 * What is pinned, and the wrong answer each guards against:
 *   1. THE POSITIVE CONTROL IS A DERIVED POPULATION, not a list: every first-parent commit of this checkout's history that changed `action.yml`
 *      and carried a readable pin is taken from `git log`, and each must say REGENERATE (its own change cannot be in the pin it carries).
 *      A floor of 9 (the rows above) says the derivation found them; a decider that always answered "nothing to do" fails every one.
 *   2. A COMMIT THAT TOUCHED NEITHER FILE CHANGES NOTHING: over a window of recent history, the decision at such a commit equals the
 *      decision at its parent, and the window holds both answers somewhere in this suite (the fixture below is the REGENERATE side).
 *   3. THE WORKFLOW HAS NO STORED TOKEN, mints under a policy bound to `main`, and cannot be tricked by a branch: pinned by reading both files.
 *      The policy grants `workflows: write` (the repair is a write under `.github/workflows/`, #4374), so THE JOB HOLDING `id-token` RUNS NO
 *      REPOSITORY CODE: `regenerate` runs it and uploads one file, `repair` mints and writes, and only `repair` holds `id-token`.
 *   4. A RELEASE IS RE-DISPATCHED ONLY FOR THE STALE PIN: a run that failed elsewhere is not retried, a green one is not either.
 *   5. A STALE PIN IS EXCUSED ONLY WHILE ITS REPAIR IS OPEN AND ITSELF CURRENT.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";
import {
  pinDecision, decideAtCommit, releaseOwed, regenerationInFlight, REGENERATE, NOTHING_TO_DO, REGENERATION_BRANCH, CONSUMER_GATE_PATH,
} from "../../../scripts/consumer-gate-pin-needed.ts";
import { sandboxGitEnv, withGitSandbox, type GitSandbox } from "@hey-proxie/toolchain/lib/git-sandbox";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");


const ACTION_YML_COMMITS_FLOOR = 9;
const WINDOW = 300;
const WORKFLOW = readFileSync(join(REPO_ROOT, ".github/workflows/consumer-gate-pin.yml"), "utf8");
const POLICY = readFileSync(join(REPO_ROOT, ".github/chainguard/consumer-gate-pin-write.sts.yaml"), "utf8");

const gitIn = (cwd: string, args: string[]) => execFileSync("git", args, { cwd, env: sandboxGitEnv(), encoding: "utf8" });
const gate = (pin: string) => `jobs:\n  a11y:\n    steps:\n      - uses: a11ign/a11ign@${pin}\n`;

/** Commits `files` (path -> text) in one commit and returns its sha. */
function commitFiles(sandbox: GitSandbox, files: Record<string, string>): string {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(sandbox.dir, path)), { recursive: true });
    writeFileSync(join(sandbox.dir, path), text);
    sandbox.run(["add", path]);
  }
  sandbox.commit(`commit ${Object.keys(files).join(", ")}`);
  return sandbox.run(["rev-parse", "HEAD"]).trim();
}

/** A fixture history: action.yml v1 pinned, then v2 on top (the pin is now stale), then an unrelated commit. */
function staleFixture(sandbox: GitSandbox) {
  sandbox.run(["init", "-q", "-b", "main"]);
  const v1 = commitFiles(sandbox, { "action.yml": "v1\n" });
  const pinned = commitFiles(sandbox, { [CONSUMER_GATE_PATH]: gate(v1) });
  const v2 = commitFiles(sandbox, { "action.yml": "v2\n" });
  const unrelated = commitFiles(sandbox, { "docs/x.md": "x\n" });
  const repaired = commitFiles(sandbox, { [CONSUMER_GATE_PATH]: gate(v2) });
  return { v1, pinned, v2, unrelated, repaired };
}

test("pinDecision: a pin that predates action.yml says REGENERATE, a pin that contains it says nothing to do", () => {
  withGitSandbox((sandbox) => {
    const { v1, v2 } = staleFixture(sandbox);
    assert.equal(pinDecision({ pin: v1, head: v2, cwd: sandbox.dir }).action, REGENERATE, "the positive control");
    assert.equal(pinDecision({ pin: v2, head: v2, cwd: sandbox.dir }).action, NOTHING_TO_DO, "the clean counterpart");
  });
});

test("pinDecision: a pin that is not an ancestor of the commit is REGENERATE too (check-pin's first refusal), an unresolvable one throws", () => {
  withGitSandbox((sandbox) => {
    sandbox.run(["init", "-q", "-b", "main"]);
    const base = commitFiles(sandbox, { "action.yml": "v1\n" });
    sandbox.run(["switch", "-q", "-c", "side"]);
    const side = commitFiles(sandbox, { "other.txt": "side\n" });
    sandbox.run(["switch", "-q", "--detach", base]); // by commit, not by branch name: the fixture does not depend on what `init` calls its first branch
    const head = commitFiles(sandbox, { "other.txt": "main\n" });
    assert.equal(pinDecision({ pin: side, head, cwd: sandbox.dir }).action, REGENERATE);
    assert.match(pinDecision({ pin: side, head, cwd: sandbox.dir }).reason, /not an ancestor/);
    assert.equal(pinDecision({ pin: base, head, cwd: sandbox.dir }).action, NOTHING_TO_DO, "the clean counterpart: an ancestor, action.yml unchanged");
    assert.throws(() => pinDecision({ pin: "0123456789abcdef0123456789abcdef01234567", head, cwd: sandbox.dir }), /failed|could not compare/);
  });
});

test("decideAtCommit: the pin is the one THAT commit carries, so the answer follows the history through the repair", () => {
  withGitSandbox((sandbox) => {
    const { pinned, v2, unrelated, repaired } = staleFixture(sandbox);
    const answers = [pinned, v2, unrelated, repaired].map((commit) => decideAtCommit({ commit, cwd: sandbox.dir }).action);
    assert.deepEqual(answers, [NOTHING_TO_DO, REGENERATE, REGENERATE, NOTHING_TO_DO]);
  });
});

test("decideAtCommit: a commit with no consumer-gate.yml, or one that pins nothing, is an error and never 'nothing to do'", () => {
  withGitSandbox((sandbox) => {
    sandbox.run(["init", "-q", "-b", "main"]);
    const bare = commitFiles(sandbox, { "action.yml": "v1\n" });
    assert.throws(() => decideAtCommit({ commit: bare, cwd: sandbox.dir }), /failed/);
    const pinless = commitFiles(sandbox, { [CONSUMER_GATE_PATH]: "jobs: {}\n" });
    assert.throws(() => decideAtCommit({ commit: pinless, cwd: sandbox.dir }), /no "uses:|pins no commit/);
  });
});

// --- 1. the derived positive control ------------------------------------------------------------------------------------------------

/** The first-parent commits of this checkout's history that changed `action.yml` and carry a pin THAT RESOLVES; the rest are counted, not hidden. */
function actionYmlCommits() {
  const commits = gitIn(REPO_ROOT, ["log", "--first-parent", "--format=%H", "HEAD", "--", "action.yml"]).split("\n").filter(Boolean);
  const readable: { commit: string; action: string }[] = [];
  const unreadable: string[] = [];
  for (const commit of commits) {
    try {
      readable.push({ commit, action: decideAtCommit({ commit, cwd: REPO_ROOT }).action });
    } catch {
      unreadable.push(commit); // the diagnostic is the count asserted below: a commit with no gate file or a pin git cannot resolve
    }
  }
  return { total: commits.length, readable, unreadable };
}

test("#4331 POSITIVE CONTROL (derived): every action.yml commit in this history says REGENERATE -- its own change cannot be in the pin it carries", () => {
  const { total, readable, unreadable } = actionYmlCommits();
  console.log(`  ${total} first-parent commits changed action.yml: ${readable.length} readable, ${unreadable.length} carried no readable pin`);
  assert.ok(readable.length >= ACTION_YML_COMMITS_FLOOR, `only ${readable.length} readable action.yml commits found, the floor is ${ACTION_YML_COMMITS_FLOOR}`);
  assert.deepEqual(readable.filter((r) => r.action !== REGENERATE), [], "an action.yml commit the decider would leave alone");
});

// --- 2. the derived negative control -------------------------------------------------------------------------------------------------

test("#4331: a commit that touched neither action.yml nor consumer-gate.yml decides as its parent did, over a window of recent history", () => {
  const window = gitIn(REPO_ROOT, ["log", "--first-parent", `-n${WINDOW}`, "--format=%H %P", "HEAD"]).split("\n").filter(Boolean)
    .map((line) => line.split(" ")).filter(([, parent]) => parent !== undefined);
  const decisions = new Map<string, string>();
  const at = (commit: string) => {
    if (!decisions.has(commit)) decisions.set(commit, decideAtCommit({ commit, cwd: REPO_ROOT }).action);
    return decisions.get(commit) as string;
  };
  const untouched = window.filter(([commit, parent]) => {
    const changed = gitIn(REPO_ROOT, ["diff", "--name-only", parent, commit, "--", "action.yml", CONSUMER_GATE_PATH]).trim();
    return changed === "";
  });
  assert.ok(untouched.length >= WINDOW / 2, `only ${untouched.length} of ${window.length} commits touched neither file: the window is too small to mean anything`);
  assert.deepEqual(untouched.filter(([commit, parent]) => at(commit) !== at(parent)), [], "a commit touching neither file changed the answer");
  assert.ok(untouched.some(([commit]) => at(commit) === NOTHING_TO_DO), "the window never says 'nothing to do', so the equality above is vacuous");
});

test("#4331: the REGENERATE side of the same property, in a fixture where an unrelated commit follows an action.yml change", () => {
  withGitSandbox((sandbox) => {
    const { v2, unrelated } = staleFixture(sandbox);
    assert.equal(decideAtCommit({ commit: v2, cwd: sandbox.dir }).action, REGENERATE);
    assert.equal(decideAtCommit({ commit: unrelated, cwd: sandbox.dir }).action, REGENERATE, "still stale, whatever the push touched");
  });
});

/**
 * The live-tree reading of `cwd`'s `head`, as `consumer-gate-pin.yml`'s push-to-main run sees it (#5225). A push to `main` has HEAD = base, so
 * a stale pin there reads REGENERATE at both the branch point and HEAD, and the reading must then be excused by the same condition the sibling
 * test in `generate-consumer-gate.test.ts` uses: a repair open on origin and carrying a pin current against the base. Without the excuse, the
 * merge that staled the pin reds `main` for the 24 minutes its repair takes, which is the race the repair exists to close.
 */
function liveTreeReading({ cwd, base, head }: { cwd: string; base: string; head: string }): { green: boolean; reason: string } {
  const branchPoint = gitIn(cwd, ["merge-base", head, base]).trim();
  const at = (commit: string) => decideAtCommit({ commit, cwd }).action;
  const current = at(branchPoint) === NOTHING_TO_DO || at(head) === NOTHING_TO_DO;
  if (current) return { green: true, reason: "the committed pin is current at the branch point or at HEAD" };
  const stale = `stale at the branch point (${at(branchPoint)}) and at HEAD (${at(head)})`;
  const repair = regenerationInFlight({ base, cwd });
  return repair.inFlight
    ? { green: true, reason: `${stale}, and the repair is open: ${repair.reason}` }
    : { green: false, reason: `${stale}, and no repair is on its way (${repair.reason}): regenerate consumer-gate.yml with node scripts/generate-consumer-gate.ts` };
}

test("#4331: the live tree -- the committed pin is current where this branch left main, so a dispatch on main today answers 'nothing to do'", () => {
  // Read at the BRANCH POINT, not at HEAD: a pull request that changes action.yml cannot carry a pin containing its own change (the header of
  // consumer-gate-pin-needed.ts, #558), so at HEAD it would answer REGENERATE and every such pull request would be red for the property it
  // exists to hand to the merge. On `main` itself the branch point is HEAD, so the reading there is unchanged.
  //
  // The other way round (#4373): when `main`'s own pin is stale, the branch point reads REGENERATE and the pull request that carries the repair
  // could never be green, which is the fault being repaired. So a branch whose HEAD reads current also passes. Stale at BOTH is still the failure
  // unless the repair is open (#5225, `liveTreeReading`): a branch that does not repair a stale `main`, or one that repairs it and then changes
  // action.yml again, is red.
  const reading = liveTreeReading({ cwd: REPO_ROOT, base: "origin/main", head: "HEAD" });
  assert.ok(reading.green, reading.reason);
});

// --- 3. the workflow and its policy --------------------------------------------------------------------------------------------------

type Step = { uses?: string; run?: string; if?: string; with?: Record<string, string>; env?: Record<string, string> };
type Job = { permissions?: Record<string, string>; if?: string; needs?: string[]; steps: Step[] };
const workflow = parseYaml(WORKFLOW) as { on: Record<string, { branches?: string[]; paths?: string[] } | null>; permissions: unknown; jobs: Record<string, Job> };
const policy = parseYaml(POLICY) as { subject: string; claim_pattern: Record<string, string>; permissions: Record<string, string> };

/** Octo STS matches a pattern against the WHOLE claim. */
const wholeMatch = (pattern: string, value: string) => new RegExp(`^(?:${pattern})$`).test(value);

test("#4331: the workflow runs on a push to main that touches action.yml or consumer-gate.yml, and on dispatch -- never on a pull request", () => {
  assert.deepEqual(Object.keys(workflow.on).sort(), ["push", "workflow_dispatch"]);
  assert.deepEqual(workflow.on.push?.branches, ["main"]);
  assert.deepEqual(workflow.on.push?.paths?.slice().sort(), [CONSUMER_GATE_PATH, "action.yml"].sort());
  assert.deepEqual(workflow.permissions, {}, "no workflow-level grant: each job declares its own");
});

test("#4331: NO STORED TOKEN -- the only secret-shaped value is the minted one, and the mint has no GITHUB_TOKEN fallback", () => {
  assert.doesNotMatch(WORKFLOW, /\$\{\{\s*secrets\./, "a stored secret");
  const repair = workflow.jobs.repair;
  const mint = repair.steps.find((step) => step.uses?.startsWith("octo-sts/action@"));
  assert.ok(mint, "the repair job mints through Octo STS");
  assert.equal(mint.with?.identity, "consumer-gate-pin-write");
  const writes = repair.steps.filter((step) => step.env?.GH_TOKEN !== undefined);
  assert.ok(writes.length > 0, "positive control: some step writes");
  for (const step of writes) assert.match(step.env?.GH_TOKEN ?? "", /steps\.octo-sts\.outputs\.token/, "a write that does not use the minted token");
});

test("#4331: id-token is held by the one job that mints, and only that job; the release jobs hold nothing that mints", () => {
  assert.equal(workflow.jobs.repair.permissions?.["id-token"], "write");
  for (const name of ["decide", "regenerate", "release", "dispatch-release"]) assert.equal(workflow.jobs[name].permissions?.["id-token"], undefined, `${name} holds id-token`);
  // HEY-680: the job that installs and runs code only reads; the dispatch is a job that holds `actions: write` and runs neither.
  assert.deepEqual(workflow.jobs.release.permissions, { contents: "read", actions: "read" });
  const dispatch = workflow.jobs["dispatch-release"];
  assert.deepEqual(dispatch.permissions, { actions: "write" });
  assert.deepEqual(dispatch.steps.map((s) => s.uses), [undefined], "one `run` step: no checkout, no action");
  assert.equal(dispatch.steps[0]?.run, 'gh workflow run release.yml --repo "$REPO" --ref main');
  assert.deepEqual(workflow.jobs.decide.permissions, { contents: "read" });
  assert.deepEqual(workflow.jobs.regenerate.permissions, { contents: "read" });
});

test("#4374: THE JOB HOLDING id-token RUNS NO REPOSITORY CODE: no checkout, no install, no node, no pnpm, no script of the repository", () => {
  const steps = workflow.jobs.repair.steps;
  const uses = steps.map((step) => step.uses ?? "").filter((u) => u !== "");
  assert.deepEqual(uses.map((u) => u.split("@")[0]), ["octo-sts/action", "actions/download-artifact"], "the minting job uses the mint and the artifact read, nothing else");
  // A heredoc body is text the job WRITES (the pull request's Acceptance names `pnpm exec rstest`), not a command it runs.
  const scripts = steps.map((step) => (step.run ?? "").replace(/<<EOF\n[\s\S]*?\n\s*EOF\n/g, "")).join("\n");
  assert.doesNotMatch(scripts, /\b(pnpm|npm|npx|node|tsx|yarn)\b|scripts\//, "a run step of the minting job reaches repository code or a package manager");
  assert.match(scripts, /gh api -X POST "repos\/\$REPO\/git\/commits"/, "positive control: the scan reads the step that writes");
  // The control the scan must not miss: the job that hands the file on DOES run them, and holds no id-token.
  const regenerateText = JSON.stringify(workflow.jobs.regenerate.steps);
  assert.match(regenerateText, /actions\/checkout/);
  assert.match(regenerateText, /pnpm install/);
  assert.match(regenerateText, /generate-consumer-gate\.ts/);
  assert.match(regenerateText, /actions\/upload-artifact/);
});

test("#4374: repair needs regenerate, takes its artifact by the name it was uploaded under, and still mints on a dispatch with nothing to do", () => {
  const upload = workflow.jobs.regenerate.steps.find((s) => s.uses?.startsWith("actions/upload-artifact@"));
  const download = workflow.jobs.repair.steps.find((s) => s.uses?.startsWith("actions/download-artifact@"));
  assert.ok(upload?.with?.name && download?.with?.name, "positive control: both halves of the hand-over exist");
  assert.equal(download.with.name, upload.with.name, "the artifact is uploaded under one name and downloaded under another");
  assert.equal(upload.with.path, CONSUMER_GATE_PATH, "the upload carries the one file the generator may change");
  assert.deepEqual(workflow.jobs.repair.needs, ["decide", "regenerate"]);
  const condition = workflow.jobs.repair.if ?? "";
  assert.match(condition, /needs\.regenerate\.result == 'success'/, "a failed regenerate must not mint");
  assert.match(condition, /workflow_dispatch.*needs\.regenerate\.result == 'skipped'/, "a dispatch with nothing to regenerate is the live reading of the authority");
  assert.equal(workflow.jobs.regenerate.if, "needs.decide.outputs.action == 'regenerate'");
  assert.equal(workflow.jobs.repair.steps.find((s) => s.uses?.startsWith("octo-sts/action@"))?.if, undefined, "the mint runs on every dispatch");
});

test("#4331: the regeneration runs the generator, refuses any change but consumer-gate.yml, and pushes the ONE branch the in-flight reading looks for", () => {
  const text = workflow.jobs.regenerate.steps.map((s) => s.run ?? "").join("\n");
  assert.match(text, /node scripts\/generate-consumer-gate\.ts/);
  assert.ok(text.includes('" != " M .github/workflows/consumer-gate.yml" ]'), "the only-consumer-gate.yml guard");
  const pushStep = workflow.jobs.repair.steps.find((s) => s.env?.BRANCH !== undefined);
  assert.equal(pushStep?.env?.BRANCH, REGENERATION_BRANCH, "the workflow and the in-flight reading name different branches");
  assert.match(pushStep?.run ?? "", /Closes: none -- /, "the pull request it opens declares Closes");
});

/**
 * #5212: why the pull request carries its own `.acceptance/` file. The reader reads the body only for an exempt author and `octo-sts[bot]` is not
 * one, so a body-only `Acceptance:` was `ACCEPTANCE: MISSING` on a11ign#5210. It counts only a file ADDED against `main` (`--diff-filter=A`), and
 * the previous repair's file stays on `main` until the sweep: a FIXED name is added once and never again, so the name must carry the commit.
 * Returns the first thing the script gets wrong, or null; the real script is read through it and so are five broken ones, so a reader that always
 * answers null (or always a fault) fails here.
 */
function acceptanceFileFault(script: string): string | null {
  const name = script.match(/acceptance_path="(\.acceptance\/[^"]+\.md)"/)?.[1];
  if (name === undefined) return "no acceptance_path under .acceptance/ is written";
  if (!name.includes("${PIN") || !name.startsWith(".acceptance/automation~consumer-gate-pin-")) return `the name '${name}' does not carry the commit, so it is added once and never again`;
  const tree = script.match(/'\{base_tree: [^']*\}'/)?.[0] ?? "";
  if (!/path: \$pin_path[^}]*\}, \{path: \$acceptance_path/.test(tree)) return "the acceptance file is not an entry of the same tree as consumer-gate.yml";
  if (!/'\{message: \$message, tree: \$tree, parents: \[\$parent\]\}'/.test(script) || !/--arg parent "\$PIN"/.test(script)) return "the commit is not one commit on this commit";
  const posts = (path: string) => script.split(`-X POST "repos/$REPO/git/${path}"`).length - 1;
  if (posts("trees") !== 1 || posts("commits") !== 1) return `${posts("trees")} trees and ${posts("commits")} commits are created, not one of each: the two files do not land together`;
  if (!/compare\/\$\{PIN\}\.\.\.\$\{BRANCH\}[\s\S]*?\[ "\$changed" = "\$acceptance_path \$FILE_PATH" \]/.test(script)) return "the branch is not checked to differ by those two paths alone";
  if (!/^\s*Acceptance file: \$\{acceptance_path\}$/m.test(script)) return "the pull request body does not point at the file";
  return null;
}

test("#5212: the repair writes its own .acceptance/ file, named for the commit, checks the branch differs by that file and consumer-gate.yml alone, and the body points at it", () => {
  const script = workflow.jobs.repair.steps.find((s) => s.env?.BRANCH !== undefined)?.run ?? "";
  assert.equal(acceptanceFileFault(script), null);
  assert.match(script, /cat > "\$acceptance_file" <<EOF\n\s*[^\n]*\n\n\s*Acceptance:\n\s*pnpm exec rstest run [^\n]*generate-consumer-gate\.test\.ts\n\s*bash -c '[^\n]*'\n\s*EOF/, "the file holds the Acceptance: command the body used to, then the check of the committed pin");
  const body = script.slice(script.indexOf('cat > "$body_file"'));
  assert.doesNotMatch(body, /^\s*Acceptance:$/m, "an Acceptance: block in the body is the deprecated fallback (ADR 0044), and a second source");
  assert.match(body, /Closes: none -- /, "the body keeps Closes");
});

test("the repair's acceptance reads the COMMITTED pin: it passes when action.yml is the pin's, and fails when action.yml changed since (the review of #5815)", () => {
  const script = workflow.jobs.repair.steps.find((s) => s.env?.BRANCH !== undefined)?.run ?? "";
  const written = script.match(/^\s*(bash -c '[^\n]*')$/m)?.[1];
  assert.ok(written, "the acceptance file has no check of the committed pin");
  // The heredoc is unquoted, so the shell that writes the file turns `\$` into `$`.
  const command = written.replaceAll("\\$", "$");
  withGitSandbox((sandbox) => {
    const { v1, v2 } = staleFixture(sandbox);
    const statusAtPin = (pin: string) => {
      commitFiles(sandbox, { [CONSUMER_GATE_PATH]: gate(pin) });
      return spawnSync("sh", ["-c", command], { cwd: sandbox.dir, env: sandboxGitEnv() }).status;
    };
    assert.equal(statusAtPin(v1), 1, "a stale pin");
    assert.equal(statusAtPin(v2), 0, "the pin of the commit that last changed action.yml");
  });
});

test("#5212: THE OLD WORKFLOW FAILS IT -- a repair that writes only consumer-gate.yml, one with a fixed name, and one that never checks the paths are each refused", () => {
  const script = workflow.jobs.repair.steps.find((s) => s.env?.BRANCH !== undefined)?.run ?? "";
  const withoutWrite = script.replace(/, \{path: \$acceptance_path, mode: "100644", type: "blob", content: \$acceptance_text\}/, "");
  const twoCommits = `${script}\n gh api -X POST "repos/$REPO/git/commits" --input -\n`;
  const fixedName = script.replace("consumer-gate-pin-${PIN:0:12}.md", "consumer-gate-pin.md");
  const unchecked = script.replace('[ "$changed" = "$acceptance_path $FILE_PATH" ]', "true");
  const oldBody = script.replace("Acceptance file: ${acceptance_path}", "Acceptance:");
  for (const [broken, variant] of [[withoutWrite, "no write"], [twoCommits, "a second commit"], [fixedName, "fixed name"], [unchecked, "no path check"], [oldBody, "body without the pointer"]] as const) {
    assert.notEqual(broken, script, `${variant}: the mutation did not apply, so it proves nothing`);
    assert.notEqual(acceptanceFileFault(broken), null, `${variant}: accepted`);
  }
});

test("#4374: what the minting job was handed is shape-checked before it is written, and the write is the contents API on the repair branch", () => {
  const script = workflow.jobs.repair.steps.find((s) => s.env?.BRANCH !== undefined)?.run ?? "";
  assert.match(script, /\[ -n "\$\{GH_TOKEN:-\}" \]/, "an empty token is refused");
  assert.match(script, /\[0-9a-f\]\{40\}/, "shas are shape-checked");
  assert.match(script, /find "\$HANDED" -type f \| wc -l\)" = 1/, "the artifact holds exactly one file");
  assert.match(script, /sed "s\/\$old\/\$PIN\/g" .* \| cmp - "\$HANDED\/consumer-gate\.yml"/, "the file is the one on this commit with only its pin moved");
  assert.match(script, /gh api -X PATCH "repos\/\$REPO\/git\/refs\/heads\/\$BRANCH" -f sha="\$commit" -F force=true/, "a newer repair replaces an older one");
  assert.match(script, /gh api -X POST "repos\/\$REPO\/git\/trees" --input -/, "the files are written as a tree on this commit's own tree");
  assert.match(script, /--arg parent "\$PIN"/, "whose commit has this commit as its one parent, so the branch is a single commit ahead");
  assert.doesNotMatch(script, /\bgit (push|commit|switch|add)\b/, "no repository checkout to commit in");
});

const RESOLVES_THE_TOOL = /agent-org-newest-tag\.ts --dest=/;
const REACHES_REPO_IDENTITY = /scripts\/(consumer-gate-pin-needed\.ts|generate-consumer-gate\.ts)/;

test("#4373: every job that runs a script reaching repo-identity.ts resolves the tool BEFORE it, under the same condition", () => {
  // Both scripts import repo-identity.ts, which loads the tool's `project-config` at import: on a runner no tool exists until the resolver has cloned
  // one. The first real run died in `decide` for want of it, because the tests above read this file as text and nothing ran it.
  const jobs = Object.entries(workflow.jobs).filter(([, job]) => job.steps.some((s) => REACHES_REPO_IDENTITY.test(s.run ?? "")));
  assert.deepEqual(jobs.map(([name]) => name).sort(), ["decide", "regenerate", "release"], "positive control: the population is the three jobs, not empty");
  for (const [name, job] of jobs) {
    const resolver = job.steps.findIndex((s) => RESOLVES_THE_TOOL.test(s.run ?? ""));
    const firstUse = job.steps.findIndex((s) => REACHES_REPO_IDENTITY.test(s.run ?? ""));
    assert.ok(resolver >= 0, `${name}: no step resolves the tool`);
    assert.ok(resolver < firstUse, `${name}: the tool is resolved at step ${resolver}, after the script at step ${firstUse}`);
    assert.equal(job.steps[resolver].if, job.steps[firstUse].if, `${name}: the resolver is skipped under a condition the script is not`);
  }
});

test("#4374: a write refused for the 'workflows' permission names the App installation, the one step outside this repository", () => {
  const script = workflow.jobs.repair.steps.find((s) => s.env?.BRANCH !== undefined)?.run ?? "";
  assert.match(script, /if ! response="\$\(write_branch 2>&1\)"; then/, "the response is captured, not left to a bare 403");
  assert.match(script, /::error::the write of \$\{BRANCH\} was refused;.*Octo STS App installation lacks the 'workflows' permission/, "and the error names where to look");
  assert.equal(policy.permissions.workflows, "write", "the policy asks for the permission the write needs");
});

test("#4331: the policy binds the token to this workflow as it is on main, and to a subject of main", () => {
  const ref = policy.claim_pattern.job_workflow_ref;
  const onMain = "a11ign/a11ign/.github/workflows/consumer-gate-pin.yml@refs/heads/main";
  assert.ok(wholeMatch(ref, onMain), "positive control: the workflow on main mints");
  for (const refused of [onMain.replace("refs/heads/main", "refs/pull/7/merge"), onMain.replace("refs/heads/main", "refs/heads/feature"),
    onMain.replace("consumer-gate-pin.yml", "auto-arm.yml"), onMain.replace("consumer-gate-pin.yml", "consumer-gate-pin.yml.evil")]) {
    assert.equal(wholeMatch(ref, refused), false, `${refused} would mint`);
  }
  assert.match(policy.subject, /^repo:a11ign@\d+\/a11ign@\d+:ref:refs\/heads\/main$/, "a subject of main, written with immutable ids");
  const events = policy.claim_pattern.event_name;
  assert.ok(wholeMatch(events, "push") && wholeMatch(events, "workflow_dispatch"), "positive control: both triggers mint");
  for (const refused of ["pull_request", "pull_request_target", "schedule"]) assert.equal(wholeMatch(events, refused), false, `${refused} would mint`);
  assert.deepEqual(Object.keys(policy.claim_pattern).sort(), ["event_name", "job_workflow_ref"]);
});

test("#4374: the policy grants contents, workflows and pull-request write on this repository, and nothing else", () => {
  assert.deepEqual(policy.permissions, { contents: "write", pull_requests: "write", workflows: "write" });
  assert.doesNotMatch(POLICY, /^repositories:/m, "a repository policy cannot name another repository");
});

// --- 4. the release owed after the repair -------------------------------------------------------------------------------------------

const run = (id: number, conclusion: string | null, failedJobs: string[] = []) => ({
  id, conclusion, jobs: [{ name: "guards", conclusion: "success" }, ...failedJobs.map((name) => ({ name, conclusion: "failure" }))],
});

test("releaseOwed: only a newest run that died in consumer-gate / check-pin is owed a release", () => {
  const stale = releaseOwed({ runs: [run(2, "failure", ["consumer-gate / check-pin"]), run(1, "success")] });
  assert.equal(stale.owed, true, "the positive control: the run #4315's merge started");
  assert.equal(releaseOwed({ runs: [run(2, "success"), run(1, "failure", ["consumer-gate / check-pin"])] }).owed, false, "a later run already had its chance");
  assert.equal(releaseOwed({ runs: [run(2, "failure", ["guards / lint"])] }).owed, false, "another cause is not fixed by a re-dispatch");
  assert.equal(releaseOwed({ runs: [run(2, null, ["consumer-gate / check-pin"]), run(1, "success")] }).owed, false, "an in-progress run is not the newest completed one");
  assert.equal(releaseOwed({ runs: [] }).owed, false);
});

/** What a stand-in `gh` answers: the runs `run list` gives, newest first, and the one run `run view` is asked for. */
type ListedRun = { databaseId: number; event: string; conclusion: string; jobs: { name: string; conclusion: string }[] };

/** Runs the workflow's own "Is a release owed" script against `listed`, with a `gh` that applies the script's own `--jq`, and returns the runs it hands on. */
function runsHandedOn(listed: ListedRun[]) {
  const dir = mkdtempSync(join(tmpdir(), "consumer-gate-pin-owed-"));
  writeFileSync(join(dir, "listed.json"), JSON.stringify(listed));
  writeFileSync(join(dir, "gh"), `#!/usr/bin/env bash
set -euo pipefail
limit=1000; what="$2"; id="$3"
while [ $# -gt 0 ]; do case "$1" in --limit=*) limit="\${1#--limit=}";; --jq) jq="$2"; shift;; esac; shift; done
if [ "$what" = list ]; then jq ".[:$limit]" "${dir}/listed.json" | jq -r "$jq"
else jq --argjson id "$id" '.[] | select(.databaseId == $id)' "${dir}/listed.json" | jq "$jq"; fi
`, { mode: 0o755 });
  writeFileSync(join(dir, "pnpm"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  const step = parseYaml(WORKFLOW).jobs.release.steps.find((candidate: { id?: string }) => candidate.id === "owed");
  execFileSync("bash", ["-c", step.run], { env: { PATH: `${dir}:${process.env.PATH}`, RUNNER_TEMP: dir }, encoding: "utf8" });
  return JSON.parse(readFileSync(join(dir, "release-runs.json"), "utf8"));
}

test("the runs a commit status started are passed over, so a release that died on the stale pin is still owed", () => {
  const died = { databaseId: 1, event: "push", conclusion: "failure", jobs: [{ name: "consumer-gate / check-pin", conclusion: "failure" }] };
  const byStatus = (databaseId: number, conclusion: string) => ({ databaseId, event: "status", conclusion, jobs: [{ name: "promotion-record", conclusion }] });
  assert.equal(releaseOwed({ runs: runsHandedOn([byStatus(3, "skipped"), byStatus(2, "success"), died]) }).owed, true, "2026-12-25: two status runs sat above the failure");
  const released = { databaseId: 4, event: "workflow_dispatch", conclusion: "success", jobs: [{ name: "release", conclusion: "success" }] };
  assert.equal(releaseOwed({ runs: runsHandedOn([byStatus(5, "skipped"), released, died]) }).owed, false, "a dispatched release already had its chance");
  assert.deepEqual(runsHandedOn([byStatus(3, "skipped")]), [], "no run that could have released leaves nothing owed");
});

// --- 5. the stale pin excused only while its repair is open and current -------------------------------------------------------------

function withRemote(fn: (sandbox: GitSandbox, remote: string) => void) {
  withGitSandbox((sandbox) => {
    const remote = mkdtempSync(join(tmpdir(), "consumer-gate-pin-remote-"));
    gitIn(remote, ["init", "--bare", "-q"]);
    sandbox.run(["remote", "add", "origin", remote]);
    fn(sandbox, remote);
  });
}

test("regenerationInFlight: no branch on origin is not in flight; a branch carrying a current pin is; a branch whose pin is itself stale is not", () => {
  withRemote((sandbox) => {
    const { pinned, repaired } = staleFixture(sandbox);
    const absent = regenerationInFlight({ base: repaired, cwd: sandbox.dir });
    assert.equal(absent.inFlight, false);
    assert.match(absent.reason, /no regeneration is open/);
    sandbox.run(["push", "-q", "origin", `${repaired}:refs/heads/${REGENERATION_BRANCH}`]);
    assert.equal(regenerationInFlight({ base: repaired, cwd: sandbox.dir }).inFlight, true, "the positive control");
    sandbox.run(["push", "-q", "--force", "origin", `${pinned}:refs/heads/${REGENERATION_BRANCH}`]);
    const stale = regenerationInFlight({ base: repaired, cwd: sandbox.dir });
    assert.equal(stale.inFlight, false, "a repair that is itself stale excuses nothing");
    assert.match(stale.reason, /itself stale/);
  });
});

test("regenerationInFlight: a remote it cannot reach throws -- not being able to ask is never 'no repair is open'", () => {
  withGitSandbox((sandbox) => {
    sandbox.run(["init", "-q", "-b", "main"]);
    const base = commitFiles(sandbox, { "action.yml": "v1\n" });
    sandbox.run(["remote", "add", "origin", join(tmpdir(), "consumer-gate-pin-no-such-remote")]);
    assert.throws(() => regenerationInFlight({ base, cwd: sandbox.dir }), /ls-remote.*failed/);
  });
});

test("#5225: a push to main with a stale pin and its repair open is green on the live-tree reading, and red without one", () => {
  withRemote((sandbox) => {
    const { pinned, unrelated, repaired } = staleFixture(sandbox);
    // HEAD = base on a push to main: the stale commit is the one the live-tree reading is taken at.
    const read = () => liveTreeReading({ cwd: sandbox.dir, base: unrelated, head: unrelated });
    assert.equal(decideAtCommit({ commit: unrelated, cwd: sandbox.dir }).action, REGENERATE,
      "the defect's shape: the commit alone reads REGENERATE, so the old test was red here");
    assert.equal(read().green, false, "the negative control: with no repair open, the push is red");
    sandbox.run(["push", "-q", "origin", `${repaired}:refs/heads/${REGENERATION_BRANCH}`]);
    assert.equal(read().green, true, `the positive control: ${read().reason}`);
    sandbox.run(["push", "-q", "--force", "origin", `${pinned}:refs/heads/${REGENERATION_BRANCH}`]);
    assert.equal(read().green, false, "a repair that is itself stale excuses nothing");
  });
});

test("#5225: a current pin is green on the live-tree reading with no repair at all, so the excuse is never needed for a current main", () => {
  withRemote((sandbox) => {
    const { repaired } = staleFixture(sandbox);
    assert.equal(liveTreeReading({ cwd: sandbox.dir, base: repaired, head: repaired }).green, true);
  });
});
