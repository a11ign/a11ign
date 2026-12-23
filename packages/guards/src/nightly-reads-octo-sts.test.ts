// no-token: gh -- reads this repository's own `nightly.yml` and `.github/chainguard/`, and calls nothing.
/**
 * A11-877: the exchange is `scripts/octo-sts-exchange.ts`, and a night with no token is "not checked" rather than red.
 *
 * #4195: `nightly.yml` mints an Octo STS token under a policy bound to that workflow on `main`. The one stored-token read it had left (the
 * settings table, which a `metadata: read` token cannot reach) was retired by `ceo`'s ruling B on #4486: the table is a hand-run read.
 *
 * A11-539 retired the `ready-audit` job, which minted the second token (policy `nightly-board-read`) to read the `ready` label on
 * GitHub-issue rows: ADR 0019 (agent-org) retires row mode, and ticket mode's tracker is Linear. Its assertions on the job went with it.
 * The policy file stays in `.github/chainguard/` (removing a trust policy is separate work), so it is still pinned to `main` below.
 *
 * Pinned against the workflow's parsed YAML (not its text, where a comment mentioning a token would count):
 *   1. exactly the one job that mints holds `id-token: write`, and no other job in the file does (the permission is the right to mint);
 *   2. the `nightly-board-read` policy in `.github/chainguard/`, which no job uses now, is still bound to `nightly.yml` as it is on `main`
 *      through `job_workflow_ref` AND `ref`, because a `workflow_dispatch` on a branch presents that branch's `sub`. The ruleset read's
 *      policy is an ORGANISATION policy in `a11ign/.github` (#4330), whose file this repository cannot read: its step is pinned to the
 *      org scope and the identity name, and #4330's Acceptance pins the file;
 *   3. the ruleset loop is read with the minted token, and nothing in the step exports any other token or reads the settings table;
 *   4. `secrets.A11IGN_BOT_TOKEN` is read nowhere in the workflow, so a stored read cannot come back unnoticed.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";

const REPO_ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const WORKFLOW = ".github/workflows/nightly.yml";
const BOARD_POLICY = ".github/chainguard/nightly-board-read.sts.yaml";
const RULESET_JOB = "mainRulesetBinds";
const GAP_STEP = /^Ask GitHub, once per code repository/;
const ORG_SCOPE = "a11ign";
const ORG_IDENTITY = "nightly-ruleset-read-org";

type Step = { id?: string; name?: string; uses?: string; run?: string; if?: string; with?: Record<string, string>; env?: Record<string, string> };
type Job = { permissions?: Record<string, string>; steps?: Step[] };
type Workflow = { jobs: Record<string, Job> };
type Policy = { issuer?: string; subject?: string; claim_pattern?: Record<string, string>; permissions?: Record<string, string> };

const read = (path: string) => readFileSync(`${REPO_ROOT}${path}`, "utf8");

/** Jobs holding `id-token: write`, by name. */
const minters = (workflow: Workflow) => Object.keys(workflow.jobs).filter((name) => workflow.jobs[name].permissions?.["id-token"] === "write");

/** Steps, by job, whose env or inputs contain a read of the stored token. */
function storedTokenReads(workflow: Workflow): { job: string; step: string }[] {
  return Object.entries(workflow.jobs).flatMap(([job, { steps = [] }]) =>
    steps.filter((s) => JSON.stringify([s.env, s.with]).includes("secrets.A11IGN_BOT_TOKEN")).map((s) => ({ job, step: s.name ?? "(unnamed)" })));
}

const EXCHANGE = `node scripts/octo-sts-exchange.ts --scope=${ORG_SCOPE} --identity=${ORG_IDENTITY}`;
const stepRunning = (steps: Step[], command: string) => steps.find((s) => s.run?.startsWith(command));

/** What is wrong with a policy as a binding of this workflow; empty means it is bound as intended. */
function bindingFaults(policy: Policy): string[] {
  const faults: string[] = [];
  if (policy.issuer !== "https://token.actions.githubusercontent.com") faults.push("issuer is not GitHub Actions'");
  if (!/^repo:a11ign@\d+\/a11ign@\d+:ref:refs\/heads\/main$/.test(policy.subject ?? "")) faults.push("subject is not the immutable-id form pinned to refs/heads/main");
  if (policy.claim_pattern?.job_workflow_ref !== "a11ign/a11ign/\\.github/workflows/nightly\\.yml@refs/heads/main") faults.push("job_workflow_ref is not nightly.yml@refs/heads/main");
  if (policy.claim_pattern?.ref !== "refs/heads/main") faults.push("ref is not refs/heads/main");
  return faults;
}

const workflow = parseYaml(read(WORKFLOW)) as Workflow;
const jobWith = (job: string, permissions: Record<string, string>): Workflow => ({ jobs: { [job]: { permissions } } });

test("#4195 POSITIVE CONTROLS: the checkers see a minter, a stored read and a mis-bound policy when they are there", () => {
  assert.deepEqual(minters(jobWith("a", { "id-token": "write" })), ["a"]);
  assert.deepEqual(minters(jobWith("a", { contents: "read" })), []);
  const stored: Workflow = { jobs: { j: { steps: [{ name: "s", env: { T: "${{ secrets.A11IGN_BOT_TOKEN }}" } }, { name: "t", env: { T: "${{ github.token }}" } }] } } };
  assert.deepEqual(storedTokenReads(stored), [{ job: "j", step: "s" }]);
  const good: Policy = parseYaml(read(BOARD_POLICY));
  assert.deepEqual(bindingFaults(good), []);
  assert.equal(bindingFaults({ ...good, subject: "repo:a11ign/a11ign:ref:refs/heads/main" }).length, 1, "the name form of the subject must be refused");
  assert.equal(bindingFaults({ ...good, claim_pattern: { ref: "refs/heads/main" } }).length, 1, "a policy without job_workflow_ref must be refused");
  assert.equal(bindingFaults({ ...good, claim_pattern: { job_workflow_ref: good.claim_pattern?.job_workflow_ref ?? "" } }).length, 1, "a policy without ref must be refused");
});

test("#4195: only the one job that mints holds id-token: write", () => {
  assert.deepEqual(minters(workflow), [RULESET_JOB]);
});

test("A11-539: the unused board-read policy stays bound to nightly.yml on main and asks for no write", () => {
  const policy = parseYaml(read(BOARD_POLICY)) as Policy;
  assert.deepEqual(bindingFaults(policy), []);
  assert.deepEqual(policy.permissions, { issues: "read", pull_requests: "read", organization_projects: "read" });
  const writes = Object.entries(policy.permissions ?? {}).filter(([, level]) => level !== "read");
  assert.deepEqual(writes, [], "the board read is a read");
});

test("A11-539: no job in the workflow mints the board-read identity, so the retired ready-audit job cannot come back unnoticed", () => {
  const identities = Object.keys(workflow.jobs).flatMap((job) => (workflow.jobs[job].steps ?? []).flatMap((s) => [s.with?.identity, /--identity=(\S+)/.exec(s.run ?? "")?.[1]]));
  assert.ok(identities.includes(ORG_IDENTITY), "positive control: the reader sees the identity the ruleset job does mint");
  assert.ok(!identities.includes("nightly-board-read"), "`ready-audit` is retired (A11-539); a job minting its identity needs its own reason");
  assert.equal(workflow.jobs["ready-audit"], undefined);
});

test("#4195: the ruleset step mints under the organisation policy and reads the loop with that token, not the stored one", () => {
  const steps = workflow.jobs[RULESET_JOB].steps ?? [];
  const mint = stepRunning(steps, "node scripts/octo-sts-exchange.ts --scope");
  assert.ok(mint, `${RULESET_JOB} has no exchange step`);
  assert.equal(mint.run, EXCHANGE, "an organisation policy is named by the org, not by a repository");
  assert.equal(mint.id, "octo");
  const read = steps.find((s) => GAP_STEP.test(s.name ?? ""));
  assert.ok(read, `${RULESET_JOB} has no step named like ${GAP_STEP}`);
  assert.ok(steps.indexOf(mint) < steps.indexOf(read), "the exchange must come before the read");
  assert.equal(read.env?.OCTO_TOKEN, `\${{ steps.${mint.id}.outputs.token }}`);
  assert.equal(read.if, "steps.octo.outputs.state == 'token'", "the read runs only with a token, and then a failed read is red");
  const run = read.run ?? "";
  assert.match(run, /CANNOT_TELL: the live ruleset read did not certify[^\n]*\n\s*exit 1/);
  assert.ok(!("continue-on-error" in read), "a failed read is still red");
  const loopAt = run.indexOf("A11Y_PROTECTION_REPO=");
  const asApp = run.indexOf('export GH_TOKEN="$OCTO_TOKEN"');
  assert.ok(asApp >= 0 && asApp < loopAt, "the protection loop must run with the minted token exported before it");
  assert.equal(run.match(/export GH_TOKEN=/g)?.length, 1, "the minted token is the only one this step exports");
  assert.ok(!/--include\s+\S*layer-repository-protection/.test(run), "the settings table is a hand-run read (#4486), not a step of this one");
});

test("A11-877: a night that was not checked writes the reading, publishes it only on schedule, and the token is revoked", () => {
  const steps = workflow.jobs[RULESET_JOB].steps ?? [];
  const reading = stepRunning(steps, "node scripts/ruleset-not-checked-reading.ts");
  assert.equal(reading?.if, "steps.octo.outputs.state == 'not-checked'");
  assert.equal(reading?.env?.CAUSE, "${{ steps.octo.outputs.cause }}");
  assert.equal(reading?.env?.MESSAGE, "${{ steps.octo.outputs.message }}");
  const silent = steps.find((s) => s.if === "steps.octo.outputs.state != 'token' && steps.octo.outputs.state != 'not-checked'");
  assert.match(silent?.run ?? "", /exit 1/, "an exchange that reports no state is red, not a green job that read nothing");
  const upload = steps.find((s) => s.with?.name === "board-reading");
  assert.equal(upload?.if, "steps.octo.outputs.state == 'not-checked' && github.event_name == 'schedule'");
  const revoke = stepRunning(steps, "node scripts/octo-sts-exchange.ts --revoke");
  assert.equal(revoke?.if, "always() && steps.octo.outputs.state == 'token'");
  assert.equal(revoke?.env?.OCTO_TOKEN, "${{ steps.octo.outputs.token }}");
});

test("#4486: no job reads the stored token, and the workflow says the settings table is a hand-run read", () => {
  assert.deepEqual(storedTokenReads(workflow), []);
  assert.match(read(WORKFLOW), /THE SETTINGS TABLE IS NOT READ HERE \(#4486/);
});
