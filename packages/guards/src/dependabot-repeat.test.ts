/**
 * A11-1089: A WEEKLY UPDATE PULL REQUEST GOES GREEN BY ITSELF ONCE ITS DESCRIPTION IS WRITTEN (#5839).
 *
 * The code run's `acceptance` read the description before `dependency-pr-body` had written it, and the meta runs' `gate`s copied that failure. `repeat`
 * (`dependabot-auto.yml`) repeats one out-of-date run at a time. These tests run ITS shell and `ci.yml`'s two `gate` steps, taken out of the parsed
 * workflows and never retyped, against a stub `gh` that answers from a small state file. The order of #5839 is played to the end: no step is a person's.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

interface Step { id?: string; name?: string; if?: string; uses?: string; run?: string; env?: Record<string, string | number> }
interface JobSpec { needs?: string | string[]; if?: string; permissions?: Record<string, string>; outputs?: Record<string, string>; steps?: Step[] }
const workflow = (file: string) => (parseYaml(readFileSync(join(REPO_ROOT, ".github/workflows", file), "utf8")) as { jobs: Record<string, JobSpec> }).jobs;
const auto = workflow("dependabot-auto.yml");
const ci = workflow("ci.yml");

const script = (jobs: Record<string, JobSpec>, job: string, pick: (step: Step) => boolean): string =>
  jobs[job]?.steps?.find(pick)?.run ?? assert.fail(`job ${job} has no step the test can find; the test would be reading nothing`);
const READ = script(auto, "repeat", (s) => s.id === "read");
const RERUN = script(auto, "repeat", (s) => s.id === "rerun");
const GATE_FIRST = script(ci, "gate", (s) => s.name === "Every job that ran, ran clean");
const AGREEMENT = script(ci, "gate", (s) => s.name?.startsWith("The other kind of run on this head agrees") === true);
const LIVE_BODY_STEP = "Read the PR's LIVE body (#3286) and the labels of the rows it closes (#4138)";

// ---------------------------------------------------------------------------------------------------------------------------------------
// The state a stub `gh` answers from.

interface StepState { name: string; conclusion: string; completed_at: string }
interface Job { name: string; status: string; conclusion: string | null; completed_at: string | null; steps: StepState[] }
interface Run { id: number; meta: boolean; status: string; conclusion: string | null; created_at: string; attempts: Job[][] }
interface State {
  now: number;
  pull: { user: { login: string }; state: string; base: { ref: string }; head: { repo: { full_name: string }; sha: string } };
  body: string;
  lastEditedAt: string | null;
  runs: Run[];
  reruns: number[];
  broken?: string;
}

const HEAD = "aa5be763";
const UNFINISHED = "Bumps a package from 1.0.0 to 1.0.1.";
const FINISHED = `${UNFINISHED}\n\nAcceptance:\n\`\`\`bash\ntrue\n\`\`\`\n`;

const FAKE_GH = `#!${process.execPath}
const fs = require("node:fs");
const file = process.env.STATE;
const state = JSON.parse(fs.readFileSync(file, "utf8"));
const args = process.argv.slice(2);
const print = (value) => process.stdout.write(JSON.stringify(value));
const fail = (why) => { process.stderr.write("fake gh: " + why + "\\n"); process.exit(1); };
if (state.broken && args.join(" ").includes(state.broken)) fail("HTTP 403 on " + state.broken);
if (args[0] === "run" && args[1] === "rerun") {
  state.reruns.push(Number(args[2]));
  const run = state.runs.find((r) => r.id === Number(args[2]));
  if (args.includes("--failed") === (run.conclusion === "cancelled") || run.status !== "completed") fail("cannot rerun " + args[2]);
  Object.assign(run, { status: "queued", conclusion: null });
  fs.writeFileSync(file, JSON.stringify(state));
  process.exit(0);
}
if (args[0] !== "api") fail("unexpected " + args.join(" "));
const path = args[1];
const jobs = path.match(/actions\\/runs\\/(\\d+)(?:\\/attempts\\/(\\d+))?\\/jobs/);
if (path === "graphql") print({ data: { repository: { pullRequest: { body: state.body, lastEditedAt: state.lastEditedAt } } } });
else if (jobs) {
  const run = state.runs.find((r) => r.id === Number(jobs[1]));
  print({ jobs: run.attempts[jobs[2] ? Number(jobs[2]) - 1 : run.attempts.length - 1] });
} else if (path.includes("/actions/workflows/ci.yml/runs?")) {
  print({ workflow_runs: state.runs.map((r) => ({ id: r.id, status: r.status, conclusion: r.conclusion, created_at: r.created_at, display_title: r.meta ? "Bump x [meta event, edited]" : "" })) });
} else if (/\\/pulls\\/\\d+$/.test(path)) print(state.pull);
else fail("unexpected path " + path);
`;

const scratch: string[] = [];
after(() => scratch.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const stamp = (seconds: number) => new Date(Date.UTC(2026, 11, 28, 6, 0, seconds)).toISOString().replace(".000Z", "Z");

/** A head, its stub and the two things the workflows do to it. `acceptance` is what a repeated or new `acceptance / run` concludes. */
class Head {
  readonly dir = mkdtempSync(join(tmpdir(), "dependabot-repeat-"));
  private readonly file = join(this.dir, "state.json");
  acceptance: (body: string) => string = (body) => (/^\s*Acceptance:/m.test(body) ? "success" : "failure");

  constructor() {
    scratch.push(this.dir);
    mkdirSync(join(this.dir, "bin"));
    writeFileSync(join(this.dir, "bin/gh"), FAKE_GH);
    chmodSync(join(this.dir, "bin/gh"), 0o755);
    this.write({
      now: 0,
      pull: { user: { login: "dependabot[bot]" }, state: "open", base: { ref: "main" }, head: { repo: { full_name: "a11ign/a11ign" }, sha: HEAD } },
      body: UNFINISHED, lastEditedAt: null, runs: [], reruns: [],
    });
  }

  get state(): State { return JSON.parse(readFileSync(this.file, "utf8")) as State; }
  private write(state: State): void { writeFileSync(this.file, JSON.stringify(state)); }
  change(edit: (state: State) => void): void { const state = this.state; edit(state); this.write(state); }
  private tick(): string { this.change((s) => { s.now += 60; }); return stamp(this.state.now); }

  describe(body: string): void { const at = this.tick(); this.change((s) => { s.body = body; s.lastEditedAt = at; }); }

  private job(name: string, conclusion: string, steps: StepState[] = []): Job {
    return { name, status: "completed", conclusion, completed_at: this.tick(), steps };
  }

  private acceptanceJob(): Job {
    const readAt = this.tick();
    const conclusion = this.acceptance(this.state.body);
    return this.job("acceptance / run", conclusion, [{ name: LIVE_BODY_STEP, conclusion: "success", completed_at: readAt }]);
  }

  /** A `ci` run whose jobs but `gate` have finished; `gate` runs when the run is finished. `others` names a failure beside acceptance. */
  start(id: number, { meta = false, others = {} as Record<string, string> } = {}): number {
    const jobs = [this.acceptanceJob(), ...Object.entries({ ts: meta ? "skipped" : "success", ...others }).map(([name, c]) => this.job(name, c))];
    const gate: Job = { name: "gate", status: "in_progress", conclusion: null, completed_at: null, steps: [] };
    const created_at = this.tick();
    this.change((s) => { s.runs.push({ id, meta, status: "in_progress", conclusion: null, created_at, attempts: [[...jobs, gate]] }); });
    return id;
  }

  private bash(source: string, env: Record<string, string>): { code: number | null; out: string; output: string } {
    const output = join(this.dir, "github-output");
    writeFileSync(output, "");
    writeFileSync(join(this.dir, "step.sh"), source);
    const result = spawnSync("bash", ["-e", join(this.dir, "step.sh")], {
      encoding: "utf8",
      env: { PATH: `${join(this.dir, "bin")}:${process.env.PATH}`, STATE: this.file, GITHUB_OUTPUT: output, ...env },
    });
    return { code: result.status, out: `${result.stdout}${result.stderr}`, output: readFileSync(output, "utf8") };
  }

  /** The `gate` job of one run's latest attempt: `ci.yml`'s own two steps, with one poll. */
  private gate(run: Run): string {
    const jobs = run.attempts.at(-1) ?? [];
    const result = (need: string) => jobs.find((j) => j.name === need || j.name === `${need} / run`)?.conclusion ?? "skipped";
    const first = this.bash(GATE_FIRST.replace(/\$\{\{ needs\.([\w-]+)\.result \}\}/g, (_, need: string) => result(need)), {});
    if (first.code !== 0) return "failure";
    const agreement = this.bash(AGREEMENT, { REPO: "a11ign/a11ign", HEAD_SHA: HEAD, KIND: run.meta ? "meta" : "code", GITHUB_RUN_ID: String(run.id), ATTEMPTS: "1", POLL_SECONDS: "0" });
    return agreement.code === 0 ? "success" : "failure";
  }

  finish(id: number): void {
    const run = this.state.runs.find((r) => r.id === id) ?? assert.fail(`no run ${id}`);
    const conclusion = this.gate(run);
    const at = this.tick();
    this.change((s) => {
      const found = s.runs.find((r) => r.id === id) ?? assert.fail(`no run ${id}`);
      Object.assign(found.attempts.at(-1)?.find((j) => j.name === "gate") ?? assert.fail("no gate"), { status: "completed", conclusion, completed_at: at });
      Object.assign(found, { status: "completed", conclusion });
    });
  }

  /** What "Re-run failed jobs" does: a new attempt that keeps the passed jobs and runs the failed ones again, then `gate`. */
  complete(id: number): void {
    const last = this.state.runs.find((r) => r.id === id)?.attempts.at(-1) ?? assert.fail(`no run ${id}`);
    const jobs = last.map((j): Job => {
      if (j.name === "gate") return { ...j, status: "in_progress", conclusion: null, completed_at: null };
      if (j.conclusion !== "failure") return j;
      return j.name === "acceptance / run" ? this.acceptanceJob() : this.job(j.name, "failure");
    });
    this.change((s) => { s.runs.find((r) => r.id === id)?.attempts.push(jobs); });
    this.finish(id);
  }

  /** `dependabot-auto`'s `repeat` job for the completion of run `id`: the read step, and the rerun step when it chose a run. */
  deliver(id: number, meanwhile: (head: Head) => void = () => {}): { code: number | null; out: string; repeated: number | null } {
    const run = this.state.runs.find((r) => r.id === id) ?? assert.fail(`no run ${id}`);
    const read = this.bash(READ, {
      REPOSITORY: "a11ign/a11ign", RUN_ID: String(id), ATTEMPT: String(run.attempts.length), CONCLUSION: run.conclusion ?? "", HEAD_SHA: HEAD, PR_FROM_EVENT: "5839",
    });
    const chosen = /^run=(\d+)$/m.exec(read.output)?.[1];
    if (read.code !== 0 || chosen === undefined) return { code: read.code, out: read.out, repeated: null };
    const newest = /^newest=(\d*)$/m.exec(read.output)?.[1] ?? assert.fail("the read step names no newest run");
    const ended = /^ended=(\w*)$/m.exec(read.output)?.[1] ?? assert.fail("the read step does not say whether the run was ended");
    meanwhile(this);
    const rerun = this.bash(RERUN, { REPOSITORY: "a11ign/a11ign", STALE_ENDED: ended, STALE_RUN: chosen, NEWEST_RUN: newest, HEAD_SHA: HEAD, PR_NUMBER: "5839" });
    assert.equal(rerun.code, 0, rerun.out);
    if (!rerun.output.includes("repeated=")) return { code: read.code, out: rerun.out, repeated: null };
    assert.match(rerun.output, new RegExp(`^repeated=${chosen}$`, "m"), "the job tells `red` which run it repeated");
    return { code: read.code, out: read.out, repeated: Number(chosen) };
  }

  /** Deliver the completion of `first`, then of every repeated run, until nothing is repeated. Returns what was repeated, in order. */
  walk(first: number): number[] {
    const repeated: number[] = [];
    for (let next = first; repeated.length < 10;) {
      const step = this.deliver(next);
      assert.equal(step.code, 0, step.out);
      if (step.repeated === null) return repeated;
      next = step.repeated;
      repeated.push(next);
      this.complete(next);
    }
    return assert.fail(`repeating did not end: ${repeated.join(", ")}`);
  }

  /** Each run's latest `gate`, by run id. */
  gates(): Record<number, string | null> {
    return Object.fromEntries(this.state.runs.map((r) => [r.id, r.attempts.at(-1)?.find((j) => j.name === "gate")?.conclusion ?? null]));
  }
}

const CODE = 100;
const META = 200;
const META_2 = 201;

/** #5839: the code run reads the unfinished description and goes red; the description is written; two meta runs copy the red. */
function order5839({ codeFails = {} as Record<string, string>, stillRed = false } = {}): Head {
  const head = new Head();
  head.start(CODE, { others: codeFails });
  head.describe(FINISHED);
  head.finish(CODE);
  for (const id of [META, META_2]) {
    head.start(id, { meta: true });
    head.finish(id);
  }
  assert.deepEqual(head.gates(), { [CODE]: "failure", [META]: "failure", [META_2]: "failure" }, "the order starts red, or it proves nothing");
  if (stillRed) head.acceptance = () => "failure";
  return head;
}

// ---------------------------------------------------------------------------------------------------------------------------------------
// The sequence.

test("#5839's order: the code run is repeated, then the meta runs one at a time, and every gate of the head ends green with no person acting", () => {
  const head = order5839();
  assert.deepEqual(head.walk(META_2), [CODE, META_2, META]);
  assert.deepEqual(head.gates(), { [CODE]: "success", [META]: "success", [META_2]: "success" });
});

test("the code run is repeated while a meta run is still going, and that meta run needs no repeat", () => {
  const head = new Head();
  head.start(CODE);
  head.describe(FINISHED);
  head.start(META, { meta: true });
  head.finish(CODE);
  assert.equal(head.deliver(CODE).repeated, CODE);
  head.complete(CODE);
  head.finish(META);
  assert.deepEqual(head.walk(META), []);
  assert.deepEqual(head.gates(), { [CODE]: "success", [META]: "success" });
});

test("a code run that stays red on the finished description is repeated once, and every meta gate stays red", () => {
  const head = order5839({ stillRed: true });
  // The meta runs' own acceptance passed: only the code run judged the unfinished description.
  assert.deepEqual(head.walk(META_2), [CODE]);
  assert.deepEqual(head.gates(), { [CODE]: "failure", [META]: "failure", [META_2]: "failure" });
  assert.deepEqual(head.walk(META), [], "and no later completion starts it again");
});

test("a code run with a failed `ts` is never repeated, and the meta gates stay red", () => {
  const head = order5839({ codeFails: { ts: "failure" } });
  for (const id of [CODE, META, META_2]) assert.deepEqual(head.walk(id), [], String(id));
  assert.deepEqual(head.gates(), { [CODE]: "failure", [META]: "failure", [META_2]: "failure" });
});

test("a completion that is never delivered: the next completion reads the head and still repeats the code run", () => {
  const head = order5839();
  assert.equal(head.deliver(META).repeated, CODE);
});

// ---------------------------------------------------------------------------------------------------------------------------------------
// Each condition beside its accepted twin.

/** A red code run on the unfinished description, with the description written after it: `repeat` takes it, unless `spoil` says why not. */
function staleCode(spoil: (head: Head) => void = () => {}): number | null {
  const head = new Head();
  head.start(CODE);
  head.finish(CODE);
  head.describe(FINISHED);
  spoil(head);
  return head.deliver(CODE).repeated;
}

test("no repeat unless the description now has an `Acceptance:` line and was edited after acceptance read it", () => {
  assert.equal(staleCode(), CODE, "the control");
  assert.equal(staleCode((head) => head.describe(`${UNFINISHED}\n\nAcceptance, later.`)), null, "no `Acceptance:` line");
  assert.equal(staleCode((head) => head.change((s) => { s.lastEditedAt = stamp(0); })), null, "edited before the read");
  assert.equal(staleCode((head) => head.change((s) => { s.lastEditedAt = null; })), null, "never edited");
  const readAt = (head: Head) => head.state.runs[0].attempts[0][0].steps[0];
  assert.equal(staleCode((head) => head.change((s) => { s.lastEditedAt = readAt(head).completed_at; })), CODE, "an edit in the same second counts");
  assert.equal(staleCode((head) => head.change((s) => { s.runs[0].attempts[0][0].steps[0].conclusion = "skipped"; })), null, "it never read the description");
});

test("no repeat for a pull request that is not an open Dependabot one of this repository at the head `ci` ran for", () => {
  const spoiled: Record<string, (s: State) => void> = {
    author: (s) => { s.pull.user.login = "someone"; },
    state: (s) => { s.pull.state = "closed"; },
    base: (s) => { s.pull.base.ref = "other"; },
    repository: (s) => { s.pull.head.repo.full_name = "fork/a11ign"; },
    head: (s) => { s.pull.head.sha = "moved"; },
  };
  for (const [what, spoil] of Object.entries(spoiled)) assert.equal(staleCode((head) => head.change(spoil)), null, what);
  // The rerun step reads the head again, so the read step's own refusal is asserted by its reason.
  const moved = order5839();
  moved.change(spoiled.head);
  assert.match(moved.deliver(CODE).out, /the run is for a commit it has moved on from/);
});

test("a meta run waits while any ci run of the head is unfinished", () => {
  const staleMeta = (unfinished: boolean) => {
    const head = new Head();
    const judge = head.acceptance;
    head.acceptance = () => "success";
    head.start(CODE);
    head.finish(CODE);
    head.acceptance = judge;
    head.start(META, { meta: true });
    head.finish(META);
    head.describe(FINISHED);
    if (unfinished) head.start(META_2, { meta: true });
    return head.deliver(CODE).repeated;
  };
  assert.equal(staleMeta(false), META, "a stale meta run that itself failed acceptance is repeated");
  assert.equal(staleMeta(true), null);
});

test("a meta run whose gate copied a code run is repeated only when the code run turned green after that gate", () => {
  const head = order5839();
  head.complete(CODE);
  const codeGate = (s: State) => s.runs[0].attempts.at(-1)?.find((j) => j.name === "gate") ?? assert.fail("no gate");
  const greenAt = codeGate(head.state).completed_at;
  head.change((s) => { codeGate(s).completed_at = stamp(0); });
  assert.equal(head.deliver(CODE).repeated, null, "green before this gate completed: the gate did not copy what is there now");
  head.change((s) => { codeGate(s).completed_at = greenAt; });
  assert.equal(head.deliver(CODE).repeated, META_2);
});

/** A code run whose only failure is `gate`: a meta run failed its own checks, and a newer one then passed. */
function copiedCode(newer: "success" | "failure" | "unfinished"): number | null {
  const head = new Head();
  head.describe(FINISHED);
  head.start(CODE);
  head.acceptance = () => "failure";
  head.start(META, { meta: true });
  head.finish(META);
  head.finish(CODE);
  assert.deepEqual(head.gates(), { [CODE]: "failure", [META]: "failure" });
  head.acceptance = () => (newer === "failure" ? "failure" : "success");
  head.start(META_2, { meta: true });
  if (newer !== "unfinished") head.finish(META_2);
  return head.deliver(CODE).repeated;
}

test("a code run whose only failure is `gate` is repeated when the newest meta run has passed since, and not otherwise", () => {
  assert.equal(copiedCode("success"), CODE);
  assert.equal(copiedCode("unfinished"), CODE, "its jobs but `gate` have passed, which is all a code run's gate reads");
  assert.equal(copiedCode("failure"), null);
});

test("a run that failed on its own leaves every other run alone, so `red` comments it", () => {
  const head = new Head();
  head.start(CODE);
  head.finish(CODE);
  head.start(META, { meta: true, others: { deliberateRefusals: "failure" } });
  head.describe(FINISHED);
  head.finish(META);
  const own = head.deliver(META);
  assert.equal(own.repeated, null, "a hold on the meta run, beside a stale code run");
  assert.match(own.out, /failed on its own/);
  assert.equal(head.deliver(CODE).repeated, CODE, "the control: the same head, delivered for the stale run");
});

test("a cancelled run is not a verdict: the newest code run that was not cancelled is read", () => {
  assert.equal(staleCode((head) => {
    head.start(101);
    head.change((s) => { Object.assign(s.runs[1], { status: "completed", conclusion: "cancelled" }); });
  }), CODE);
});

/** What `end-<job>` leaves behind: the run concludes `cancelled`, with the failed job, a job cut short and a red `gate`. */
function endRun(head: Head, id: number): void {
  head.change((s) => {
    const run = s.runs.find((r) => r.id === id) ?? assert.fail(`no run ${id}`);
    run.conclusion = "cancelled";
    run.attempts[0].push({ name: "ts / run", status: "completed", conclusion: "cancelled", completed_at: stamp(1), steps: [] });
    run.attempts[0].push({ name: "end-acceptance", status: "completed", conclusion: "cancelled", completed_at: stamp(1), steps: [] });
  });
}

test("HEY-680: a code run that its own red acceptance ended is repeated whole, and a superseded one is not", () => {
  const head = new Head();
  head.start(CODE, { others: { ts: "skipped" } });
  head.finish(CODE);
  endRun(head, CODE);
  head.describe(FINISHED);
  const step = head.deliver(CODE);
  assert.equal(step.repeated, CODE, step.out);
  assert.deepEqual(head.state.reruns, [CODE], "the stub refuses `--failed` on a cancelled run, so this was a whole rerun");

  assert.equal(staleCode((h) => {
    endRun(h, CODE);
    h.change((s) => { const gate = s.runs[0].attempts[0].find((j) => j.name === "gate") ?? assert.fail("no gate"); gate.conclusion = "cancelled"; });
  }), null, "the control: a cancelled run whose `gate` is not red holds no verdict");
});

test("a failed read exits non-zero and repeats nothing", () => {
  for (const broken of ["/pulls/", "graphql", "/actions/workflows/", "/attempts/", "/actions/runs/100/jobs"]) {
    const head = order5839();
    head.change((s) => { s.broken = broken; });
    const step = head.deliver(CODE);
    assert.notEqual(step.code, 0, `${broken}: ${step.out}`);
    assert.deepEqual(head.state.reruns, [], broken);
  }
});

test("an older meta run is not repeated over a newer one that failed on its own: its gate would report green over the hold", () => {
  const held = (others: Record<string, string>) => {
    const head = new Head();
    const judge = head.acceptance;
    head.acceptance = () => "success";
    head.start(CODE);
    head.finish(CODE);
    head.acceptance = judge;
    head.start(META, { meta: true });
    head.finish(META);
    head.describe(FINISHED);
    head.start(META_2, { meta: true, others });
    head.finish(META_2);
    return head.deliver(CODE).repeated;
  };
  assert.equal(held({}), META, "the control: the newer meta run passed");
  assert.equal(held({ deliberateRefusals: "failure" }), null);
});

test("a `gate` that failed although the other kind had already passed failed on its own: nothing is repeated, so `red` handles it", () => {
  const delivered = (gateCompletedAt: (codeGreenAt: string) => string) => {
    const head = new Head();
    head.describe(FINISHED);
    head.start(CODE);
    head.finish(CODE);
    head.start(META, { meta: true, others: { deliberateRefusals: "failure" } });
    head.finish(META);
    head.start(META_2, { meta: true });
    head.finish(META_2);
    head.change((s) => {
      const gate = s.runs[2].attempts[0].find((j) => j.name === "gate") ?? assert.fail("no gate");
      Object.assign(gate, { conclusion: "failure", completed_at: gateCompletedAt(s.runs[0].attempts[0].at(-1)?.completed_at ?? "") });
      s.runs[2].conclusion = "failure";
    });
    return head.deliver(META_2).out;
  };
  assert.match(delivered(() => stamp(100_000)), /run 201 failed on its own/);
  assert.match(delivered((greenAt) => greenAt), /run 201 failed on its own/, "the same second is not `since`");
  assert.doesNotMatch(delivered(() => stamp(0)), /run 201 failed on its own/, "the control: the code run passed only after this gate");
});

test("nothing is repeated when a newer ci run or a new head arrives between the read and the rerun", () => {
  const raced = (meanwhile: (head: Head) => void) => {
    const head = order5839();
    const step = head.deliver(CODE, meanwhile);
    return { repeated: step.repeated, reruns: head.state.reruns };
  };
  assert.deepEqual(raced(() => {}), { repeated: CODE, reruns: [CODE] }, "the control");
  assert.deepEqual(raced((head) => head.start(202, { meta: true })), { repeated: null, reruns: [] });
  assert.deepEqual(raced((head) => head.change((s) => { s.pull.head.sha = "moved"; })), { repeated: null, reruns: [] });
});

// ---------------------------------------------------------------------------------------------------------------------------------------
// The wiring.

test("`repeat` runs for every completed ci run of a Dependabot branch of this repository, checks nothing out, and mints only for a chosen run", () => {
  const job = auto.repeat;
  assert.equal(
    job.if?.replace(/\s+/g, " "),
    "github.event_name == 'workflow_run' && github.event.action == 'completed' && github.event.workflow_run.event == 'pull_request' && " +
      "startsWith(github.event.workflow_run.head_branch, 'dependabot/') && github.event.workflow_run.head_repository.full_name == github.repository",
  );
  assert.deepEqual(job.permissions, { actions: "read", "pull-requests": "read", "id-token": "write" });
  assert.deepEqual(job.outputs, { repeated: "${{ steps.rerun.outputs.repeated }}" });
  const uses = (job.steps ?? []).flatMap((s) => s.uses?.split("@")[0] ?? []);
  assert.deepEqual(uses, ["octo-sts/action"]);
  for (const step of job.steps?.filter((s) => s.id !== "read") ?? []) assert.equal(step.if, "steps.read.outputs.run", step.name);
  const rerun = job.steps?.find((s) => s.id === "rerun");
  assert.equal(rerun?.env?.GH_TOKEN, "${{ steps.guard-token.outputs.token }}", "a run repeated with github.token may start no workflow_run");
  assert.equal(job.steps?.find((s) => s.id === "read")?.env?.GH_TOKEN, "${{ github.token }}");
  for (const step of job.steps ?? []) assert.doesNotMatch(step.run ?? "", /\$\{\{/, "nothing from the event is script text");
});

test("`red` waits for `repeat`, still runs when `repeat` was skipped or failed, and stays quiet about a repeated run", () => {
  assert.equal(auto.red.needs, "repeat");
  assert.match(auto.red.if?.replace(/\s+/g, " ") ?? "", /^!cancelled\(\) && needs\.repeat\.outputs\.repeated == '' && github\.event_name == 'workflow_run' /);
});

test("the step whose completion time `repeat` reads is still named as it reads it", () => {
  const acceptance = workflow("reusable-acceptance.yml").run;
  assert.ok(acceptance.steps?.some((s) => s.name === LIVE_BODY_STEP));
});
