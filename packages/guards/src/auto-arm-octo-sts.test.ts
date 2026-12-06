// no-token: none -- reads two files of this repository and matches the policy's patterns against claim values measured on #4191.
/**
 * #4198: `auto-arm.yml` ARMS WITH AN OCTO STS TOKEN, AND THE POLICY BEHIND IT HOLDS ONLY WHAT ARMING NEEDS. A11-536: AND ONLY `main`'s COPY MINTS.
 *
 * Two halves, each with the control that shows it can fail:
 *   - the POLICY (`.github/chainguard/auto-arm.sts.yaml`): grants pull-request write, contents write and workflows write (A11-203) and nothing else,
 *     and its patterns accept the `push` and `workflow_dispatch` claims of main's copy of this workflow and refuse the ones that are not, the
 *     `pull_request_target` claims included (GitHub never starts that trigger on a public repository since 2026-12-04, and the chairman left that on).
 *     Octo STS matches every pattern against the WHOLE claim (v0.11.2 README), which `fullMatch` reproduces.
 *   - the WORKFLOW: `sweep` and `arm-approved` each mint before they use, hold `id-token: write` and no other write, and no step falls back to
 *     `github.token`. The jobs' `if:` expressions are EVALUATED, event by event, so which events reach which job is read off the file and not off its text.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const read = (path: string) => readFileSync(`${ROOT}${path}`, "utf8");

type Policy = { issuer: string; subject_pattern: string; claim_pattern: Record<string, string>; permissions: Record<string, string> };
type Step = { id?: string; uses?: string; with?: Record<string, string>; env?: Record<string, string>; run?: string };
type Job = { permissions?: Record<string, string>; steps: Step[]; if?: string; concurrency?: { group: string; "cancel-in-progress": boolean } };

const fullMatch = (pattern: string, value: string) => new RegExp(`^(?:${pattern})$`).test(value);

const REPOSITORY_SUB = "repo:a11ign@320310787/a11ign@1280353940";
const WORKFLOW = "a11ign/a11ign/.github/workflows/auto-arm.yml";

/** Whether the policy would mint for a token with these claims; the claims are the ones #4191 read off real runs. */
function mints(policy: Policy, claims: { sub: string; job_workflow_ref: string; event_name: string }): boolean {
  return fullMatch(policy.subject_pattern, claims.sub)
    && Object.entries(policy.claim_pattern).every(([name, pattern]) => fullMatch(pattern, claims[name as keyof typeof claims] ?? ""));
}

const policyOf = (text: string) => parseYaml(text) as Policy;
const POLICY = policyOf(read(".github/chainguard/auto-arm.sts.yaml"));

test("#4198: the policy grants pull-request write, contents write and workflows write (A11-203), and nothing else", () => {
  assert.deepEqual(POLICY.permissions, { pull_requests: "write", contents: "write", workflows: "write" });
});

test("A11-536: the policy binds exactly the workflow ref and the event, and the event is push or workflow_dispatch", () => {
  assert.deepEqual(Object.keys(POLICY.claim_pattern).sort(), ["event_name", "job_workflow_ref"], "a deleted claim is a widened policy");
  assert.equal(POLICY.claim_pattern.event_name, "push|workflow_dispatch");
});

test("#4198 (A11-536): the policy mints for the two runs of main's copy of this workflow and refuses the ones that are not its own", () => {
  const sub = (tail: string) => `${REPOSITORY_SUB}:${tail}`;
  const accepted = [
    ["push on main", { sub: sub("ref:refs/heads/main"), job_workflow_ref: `${WORKFLOW}@refs/heads/main`, event_name: "push" }],
    ["workflow_dispatch on main", { sub: sub("ref:refs/heads/main"), job_workflow_ref: `${WORKFLOW}@refs/heads/main`, event_name: "workflow_dispatch" }],
  ] as const;
  for (const [label, claims] of accepted) assert.ok(mints(POLICY, claims), `${label} must mint`);

  const refused = [
    ["another workflow in this repository", { sub: sub("ref:refs/heads/main"), job_workflow_ref: "a11ign/a11ign/.github/workflows/oidc-claims-probe.yml@refs/heads/main", event_name: "push" }],
    ["a dispatch on another branch", { sub: sub("ref:refs/heads/agent/x"), job_workflow_ref: `${WORKFLOW}@refs/heads/agent/x`, event_name: "workflow_dispatch" }],
    // THE GAP #4287's REVIEW CLOSED: a branch's own copy of the file must not mint, whatever its sub says.
    ["pull_request, the branch's copy of the file", { sub: sub("pull_request"), job_workflow_ref: `${WORKFLOW}@refs/pull/4226/merge`, event_name: "pull_request" }],
    // #4969: an approving review runs the branch's copy too, which is why `relay` mints nothing and hands the number to a dispatch on main.
    ["pull_request_review, the branch's copy of the file", { sub: sub("pull_request"), job_workflow_ref: `${WORKFLOW}@refs/pull/4226/merge`, event_name: "pull_request_review" }],
    // A11-536: `pull_request_target` ran `main`'s copy, and it was the one event this policy admitted besides the two above. GitHub no longer starts it.
    ["pull_request_target, main's copy (no longer admitted)", { sub: sub("pull_request"), job_workflow_ref: `${WORKFLOW}@refs/heads/main`, event_name: "pull_request_target" }],
    ["pull_request_target claims carrying a branch's workflow ref", { sub: sub("pull_request"), job_workflow_ref: `${WORKFLOW}@refs/pull/4226/merge`, event_name: "pull_request_target" }],
    // `event_name` is the ONLY claim that differs in the next three: `sub` and `job_workflow_ref` are exactly main's copy's. A policy with no `event_name` claim mints for all of them.
    ["main's copy on a schedule", { sub: sub("ref:refs/heads/main"), job_workflow_ref: `${WORKFLOW}@refs/heads/main`, event_name: "schedule" }],
    ["main's copy on a workflow_run", { sub: sub("ref:refs/heads/main"), job_workflow_ref: `${WORKFLOW}@refs/heads/main`, event_name: "workflow_run" }],
    ["main's copy on a pull_request_target that presented main's ref", { sub: sub("ref:refs/heads/main"), job_workflow_ref: `${WORKFLOW}@refs/heads/main`, event_name: "pull_request_target" }],
    ["a pull-request subject on main's copy, whatever the event", { sub: sub("pull_request"), job_workflow_ref: `${WORKFLOW}@refs/heads/main`, event_name: "push" }],
    ["another repository's id", { sub: "repo:a11ign@320310787/other@1:ref:refs/heads/main", job_workflow_ref: `${WORKFLOW}@refs/heads/main`, event_name: "push" }],
    ["the name-form subject, which never matches (#4191)", { sub: "repo:a11ign/a11ign:ref:refs/heads/main", job_workflow_ref: `${WORKFLOW}@refs/heads/main`, event_name: "push" }],
    ["a workflow file merely ending the same way", { sub: sub("ref:refs/heads/main"), job_workflow_ref: `${WORKFLOW}.evil@refs/heads/main`, event_name: "push" }],
    ["a workflow file whose dot is any character (the dots are escaped)", { sub: sub("ref:refs/heads/main"), job_workflow_ref: "a11ign/a11ign/xgithub/workflows/auto-arm.yml@refs/heads/main", event_name: "push" }],
  ] as const;
  for (const [label, claims] of refused) assert.ok(!mints(POLICY, claims), `${label} must NOT mint`);
});

test("#4198 POSITIVE CONTROL for the matcher: a policy widened to any subject mints for what the real one refuses", () => {
  const widened = { ...POLICY, subject_pattern: ".*" };
  const claims = { sub: "repo:evil@1/evil@2:ref:refs/heads/main", job_workflow_ref: `${WORKFLOW}@refs/heads/main`, event_name: "push" };
  assert.ok(mints(widened, claims), "the matcher must be able to say yes");
  assert.ok(!mints(POLICY, claims), "and the real policy says no");
});

const workflow = () => parseYaml(read(".github/workflows/auto-arm.yml")) as { on: Record<string, { types?: string[]; branches?: string[] } | null>; jobs: Record<string, Job> };
const jobs = () => workflow().jobs;
const MINTING_JOBS = ["sweep", "arm-approved"] as const;

test("#4198: sweep and arm-approved mint the token for this identity, before the step that uses it, and hold no other write", () => {
  for (const name of MINTING_JOBS) {
    const job = jobs()[name]!;
    const mint = job.steps.findIndex((s) => s.uses?.startsWith("octo-sts/action@"));
    assert.ok(mint >= 0, `${name} must mint with octo-sts/action`);
    assert.equal(job.steps[mint]!.with?.identity, "auto-arm", `${name} must ask for the auto-arm identity`);
    const user = job.steps.findIndex((s) => s.env?.GH_TOKEN?.includes(`steps.${job.steps[mint]!.id}.outputs.token`));
    assert.ok(user > mint, `${name}: the step that reads the token must come AFTER the one that mints it`);
    assert.deepEqual(job.permissions, { contents: "read", "id-token": "write" }, `${name}: the writes come from the minted token, not GITHUB_TOKEN`);
  }
});

test("#4198: no step falls back to github.token or reads a stored token, and `stalled` (read-only) is left alone", () => {
  for (const name of MINTING_JOBS) {
    for (const step of jobs()[name]!.steps) {
      assert.ok(!Object.values(step.env ?? {}).some((v) => /github\.token|secrets\./.test(v)), `${name}: ${step.run ?? step.uses} reads a stored or fallback token`);
    }
  }
  assert.equal(jobs().stalled!.steps.some((s) => s.env?.GH_TOKEN === "${{ github.token }}"), true, "stalled is the one job that keeps GITHUB_TOKEN");
});

/**
 * Evaluates the one shape of GitHub Actions expression these `if:`s use: `github.<path>` operands, single-quoted strings, `null`/`false`, `==`, `!=`,
 * `&&`, `||`, parentheses and `startsWith`. A missing path is `null`, and `==` coerces the way Actions does (null, '' and false are all 0), which
 * is why `github.event.inputs.pr == ''` is true on an event that has no inputs.
 */
function evaluate(expression: string, github: Record<string, unknown>): boolean {
  const operand = String.raw`(?:github(?:\.[A-Za-z_]+)+|'[^']*'|false|null)`;
  const pathOf = (name: string) => name.split(".").slice(1).reduce<unknown>((value, key) => (value as Record<string, unknown> | null | undefined)?.[key], github) ?? null;
  const js = expression
    .replace(/\s+/g, " ")
    .replace(new RegExp(`(${operand}) (==|!=) (${operand})`, "g"), (_whole, left: string, op: string, right: string) => `${op === "!=" ? "!" : ""}eq(${left}, ${right})`)
    .replace(/github(?:\.[A-Za-z_]+)+/g, (name) => `path(${JSON.stringify(name)})`);
  const coerce = (value: unknown) => (typeof value === "string" ? (value === "" ? 0 : Number(value)) : value === null ? 0 : Number(value));
  const eq = (a: unknown, b: unknown) => (typeof a === "string" && typeof b === "string" ? a.toLowerCase() === b.toLowerCase() : coerce(a) === coerce(b));
  const startsWith = (value: unknown, prefix: string) => typeof value === "string" && value.toLowerCase().startsWith(prefix.toLowerCase());
  return Boolean(new Function("path", "eq", "startsWith", `return (${js});`)(pathOf, eq, startsWith));
}

/** A pull-request event of this repository, as the `github` context presents it; each case overrides what it is about. */
const pullRequestEvent = (over: { action?: string; draft?: boolean; head?: string; labelName?: string; baseChanged?: boolean; actor?: string } = {}) => ({
  event_name: "pull_request",
  actor: over.actor ?? "a-person",
  repository: "a11ign/a11ign",
  event: {
    action: over.action ?? "opened",
    pull_request: { draft: over.draft ?? false, base: { ref: "main" }, head: { repo: { full_name: over.head ?? "a11ign/a11ign" } }, number: 5757 },
    ...(over.labelName === undefined ? {} : { label: { name: over.labelName } }),
    ...(over.baseChanged ? { changes: { base: { ref: { from: "agent/x" } } } } : {}),
  },
});
const reviewEvent = (over: { state?: string; base?: string; head?: string; draft?: boolean } = {}) => ({
  event_name: "pull_request_review",
  actor: "a-reviewer",
  repository: "a11ign/a11ign",
  event: {
    action: "submitted",
    review: { state: over.state ?? "approved" },
    pull_request: { draft: over.draft ?? false, base: { ref: over.base ?? "main" }, head: { repo: { full_name: over.head ?? "a11ign/a11ign" } }, number: 5757 },
  },
});
const dispatchEvent = (pr: string | null) => ({ event_name: "workflow_dispatch", actor: "a-person", repository: "a11ign/a11ign", ref: "refs/heads/main", event: { inputs: pr === null ? {} : { pr } } });
const pushEvent = () => ({ event_name: "push", actor: "a-person", repository: "a11ign/a11ign", ref: "refs/heads/main", event: {} });
const workflowRunEvent = () => ({ event_name: "workflow_run", actor: "a-person", repository: "a11ign/a11ign", event: { action: "completed" } });

type Gated = Job & { if: string };
const gated = (name: string) => jobs()[name] as Gated;
const runs = (job: string, github: Record<string, unknown>) => evaluate(gated(job).if, github);

test("A11-536 POSITIVE CONTROL for the evaluator: it says yes and no, and reads Actions' null coercion", () => {
  assert.equal(evaluate("github.event_name == 'push' || github.event.inputs.pr == ''", pushEvent()), true);
  assert.equal(evaluate("github.event_name == 'x' && github.event.inputs.pr == ''", pushEvent()), false);
  assert.equal(evaluate("github.event.inputs.pr == ''", pullRequestEvent()), true, "an absent input is null, which equals ''");
  assert.equal(evaluate("github.event.changes.base != null", pullRequestEvent()), false);
  assert.equal(evaluate("github.event.changes.base != null", pullRequestEvent({ baseChanged: true })), true);
  assert.equal(evaluate("startsWith(github.event.label.name, 'hold:')", pullRequestEvent({ labelName: "hold:ceo" })), true);
  assert.equal(evaluate("startsWith(github.event.label.name, 'hold:')", pullRequestEvent({ labelName: "bug" })), false);
});

test("A11-536: the workflow no longer triggers on pull_request_target, and its pull_request trigger carries relay's events and the base filter", () => {
  const on = workflow().on;
  assert.ok(!("pull_request_target" in on), "GitHub never starts pull_request_target on a public repository; the minting jobs ride push and workflow_dispatch");
  assert.deepEqual(on.pull_request?.branches, ["main"]);
  assert.deepEqual(on.pull_request?.types, ["opened", "ready_for_review", "reopened", "synchronize", "auto_merge_enabled", "edited", "unlabeled"]);
  assert.deepEqual(on.pull_request_review?.types, ["submitted"]);
  assert.ok("push" in on && "workflow_dispatch" in on && "workflow_run" in on, "push (sweep, stalled), workflow_dispatch (arm-approved, sweep) and workflow_run (stalled) stay");
});

test("A11-536: there is no `arm` job any more -- arming before approval bought nothing, and the approving review relays", () => {
  assert.equal(jobs().arm, undefined, "`arm` ran only on pull_request_target; its job is deleted, as agent-org#2162 deleted agent-org's");
  assert.deepEqual(Object.keys(jobs()).sort(), ["arm-approved", "relay", "stalled", "sweep"]);
});

test("#4198 (#4287 review, A11-536): the minting jobs never run the branch's copy of the file, and the action is pinned to its commit", () => {
  const branchsCopy = [pullRequestEvent(), pullRequestEvent({ action: "synchronize" }), pullRequestEvent({ draft: true }), reviewEvent(), reviewEvent({ state: "commented" })];
  for (const name of MINTING_JOBS) {
    for (const event of branchsCopy) assert.equal(runs(name, event), false, `${name} must not run on ${event.event_name} (${(event.event as { action: string }).action}): that is the branch's copy`);
    const uses = jobs()[name]!.steps.find((s) => s.uses?.startsWith("octo-sts/action@"))!.uses!;
    assert.match(uses, /^octo-sts\/action@[0-9a-f]{40}$/, `${name}: pin the commit, not the movable tag`);
  }
});

test("A11-536: sweep runs on a push to main and on a dispatch that names no pull request, and on nothing else", () => {
  assert.equal(runs("sweep", pushEvent()), true);
  assert.equal(runs("sweep", dispatchEvent("")), true, "a dispatch with an empty pr input is the manual kick");
  assert.equal(runs("sweep", dispatchEvent(null)), true, "and so is one with no input at all");
  assert.equal(runs("sweep", dispatchEvent("5757")), false, "a dispatch that names a pull request is arm-approved's");
  assert.equal(runs("sweep", workflowRunEvent()), false);
  assert.equal(runs("sweep", pullRequestEvent()), false);
  assert.equal(runs("sweep", reviewEvent()), false);
});

test("A11-536: stalled keeps pull_request, push, workflow_run and a pr-less dispatch, and gains neither a review, a retitle, a label nor a named dispatch", () => {
  for (const [label, event] of [
    ["opened", pullRequestEvent()], ["synchronize", pullRequestEvent({ action: "synchronize" })], ["auto_merge_enabled", pullRequestEvent({ action: "auto_merge_enabled" })],
    ["a push", pushEvent()], ["a workflow_run", workflowRunEvent()], ["a pr-less dispatch", dispatchEvent("")],
  ] as const) assert.equal(runs("stalled", event), true, `stalled must run on ${label}`);
  for (const [label, event] of [
    ["a review", reviewEvent()], ["edited", pullRequestEvent({ action: "edited" })], ["unlabeled", pullRequestEvent({ action: "unlabeled", labelName: "hold:ceo" })],
    ["a dispatch that names a pull request", dispatchEvent("5757")],
  ] as const) assert.equal(runs("stalled", event), false, `stalled must not run on ${label}`);
});

test("A11-536: relay hands over an approving review and a ready pull request, and does nothing for a draft, a fork, an arming or an edit that is not a base change", () => {
  const yes = [
    ["an approving review", reviewEvent()],
    ["an approving review of a draft", reviewEvent({ draft: true })],
    ["opened", pullRequestEvent()], ["ready_for_review", pullRequestEvent({ action: "ready_for_review" })], ["reopened", pullRequestEvent({ action: "reopened" })],
    ["synchronize", pullRequestEvent({ action: "synchronize" })],
    ["edited with a base change", pullRequestEvent({ action: "edited", baseChanged: true })],
    ["unlabeled for a hold: label", pullRequestEvent({ action: "unlabeled", labelName: "hold:ceo" })],
    ["a pull-request event Dependabot started (the plan's expression has no actor clause)", pullRequestEvent({ action: "synchronize", actor: "dependabot[bot]" })],
  ] as const;
  for (const [label, event] of yes) assert.equal(runs("relay", event), true, `relay must run on ${label}`);
  const no = [
    ["a CHANGES_REQUESTED review", reviewEvent({ state: "changes_requested" })],
    ["a COMMENTED review", reviewEvent({ state: "commented" })],
    ["an approving review of a pull request whose base is not main", reviewEvent({ base: "agent/x" })],
    ["an approving review of a fork's head", reviewEvent({ head: "someone/a11ign" })],
    ["a draft", pullRequestEvent({ draft: true })],
    ["a fork's pull request", pullRequestEvent({ head: "someone/a11ign" })],
    ["edited without a base change (a retitle)", pullRequestEvent({ action: "edited" })],
    ["unlabeled for a label that is not a hold", pullRequestEvent({ action: "unlabeled", labelName: "bug" })],
    ["auto_merge_enabled (being armed is no reason to arm)", pullRequestEvent({ action: "auto_merge_enabled" })],
    ["a push", pushEvent()], ["a workflow_dispatch", dispatchEvent("5757")], ["a workflow_run", workflowRunEvent()],
  ] as const;
  for (const [label, event] of no) assert.equal(runs("relay", event), false, `relay must NOT run on ${label}`);
});

test("A11-536: relay holds one concurrency group per pull request, newest wins, and mints nothing", () => {
  const relay = gated("relay");
  assert.equal(relay.concurrency?.group, "auto-arm-relay-${{ github.event.pull_request.number }}");
  assert.equal(relay.concurrency?.["cancel-in-progress"], true);
  assert.deepEqual(relay.permissions, { actions: "write" }, "relay runs the branch's copy of the file: no id-token, no write beyond dispatching");
  assert.ok(!relay.steps.some((s) => s.uses?.startsWith("octo-sts/action@")), "relay must not mint: it runs on the branch's merge ref");
});

test("#4969: an approving review reaches arming only through `relay`, which mints nothing, and `arm-approved`, which runs as main's dispatch", () => {
  const relay = gated("relay");
  const handOff = relay.steps.map((s) => s.run ?? "").join("\n");
  assert.match(handOff, /gh workflow run auto-arm\.yml .*--ref main/, "the hand-off must name main's copy");
  // Before this lands `main` declares no `pr` input and the dispatch answers 422; that is no failure of the pull request, and the only one forgiven.
  assert.match(handOff, /\*"Unexpected inputs provided"\*\) .*exit 0 ;;/, "a main that does not declare the input yet is a notice, not a red check");
  assert.match(handOff, /esac\n\s*echo "\$out" >&2\n\s*exit 1/, "every OTHER refusal of the dispatch stays red");

  const armApproved = gated("arm-approved");
  assert.equal(runs("arm-approved", dispatchEvent("5757")), true);
  assert.equal(runs("arm-approved", dispatchEvent("")), false, "a dispatch that names no pull request is the sweep's");
  assert.equal(runs("arm-approved", { ...dispatchEvent("5757"), ref: "refs/heads/agent/x" }), false, "the policy pins main, and the job must say so before it fails a mint");
  assert.match(armApproved.if, /github\.ref == 'refs\/heads\/main'/);
});

test("#4969: arm-approved acts on the API's reviewDecision, never on the dispatch, and leaves a held, forked or CHANGES_REQUESTED PR untouched", () => {
  const run = jobs()["arm-approved"]!.steps.map((s) => s.run ?? "").join("\n");
  const ready = run.indexOf("gh pr ready");
  assert.ok(ready >= 0, "an approved draft must be marked ready");
  assert.ok(run.indexOf(".reviewDecision != \"APPROVED\"") >= 0 && run.indexOf(".reviewDecision != \"APPROVED\"") < ready, "reviewDecision is read before the PR is touched");
  assert.ok(run.indexOf("startswith($prefix)") >= 0 && run.indexOf("startswith($prefix)") < ready, "a hold label is read before the PR is touched");
  assert.ok(run.indexOf(".isCrossRepository") >= 0 && run.indexOf(".isCrossRepository") < ready, "a fork head is refused before the PR is touched");
  assert.ok(run.indexOf("agent-org arm-pr") > ready, "arming goes through the one predicate (`arm-pr`) and follows the ready flip");
  assert.equal(jobs()["arm-approved"]!.steps.find((s) => s.env?.HOLD_PREFIX !== undefined)?.env?.HOLD_PREFIX, "hold:");
});
