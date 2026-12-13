// no-token: none -- reads three files of this repository and matches each policy's patterns against the OIDC claims of the runs it is for.
/**
 * THE OUTSIDE POLICIES MINT FOR ATOMAUT'S `main`, AND FOR NOTHING ELSE. `a11ign/agent-org` was transferred to `hey-proxie/atomaut` (the
 * repository id 1388747923 is unchanged; the owner's id in the `sub` is hey-proxie's, 365637711). Three of its workflows mint a11ign tokens
 * through policies that live here: `outside-arm` (auto-arm.yml's scheduled sweep), `outside-board` (board-outside.yml) and `outside-nightly`
 * (outside-nightly.yml). Each policy is PARSED and its patterns are matched, as Octo STS matches them, against the WHOLE claim (`fullMatch`,
 * Octo STS v0.11.2), for the runs it must mint for and the runs it must refuse: the repository's pre-transfer `sub`, a branch's copy of the
 * workflow, another workflow of the repository, another event, and the name-form `sub` GitHub never presents.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));

type Policy = { issuer: string; subject?: string; subject_pattern?: string; claim_pattern: Record<string, string>; permissions: Record<string, string> };
type Claims = { sub: string; job_workflow_ref: string; event_name: string; ref: string };

const fullMatch = (pattern: string, value: string) => new RegExp(`^(?:${pattern})$`).test(value);

/** Whether Octo STS would mint for these claims: `subject` is exact, `subject_pattern` and every claim pattern match the whole value. */
function mints(policy: Policy, claims: Claims): boolean {
  const subject = policy.subject === undefined ? fullMatch(policy.subject_pattern ?? "(?!)", claims.sub) : policy.subject === claims.sub;
  return subject && Object.entries(policy.claim_pattern).every(([name, pattern]) => fullMatch(pattern, claims[name as keyof Claims] ?? ""));
}

const ATOMAUT_SUB = "repo:hey-proxie@365637711/atomaut@1388747923";
const AGENT_ORG_SUB = "repo:a11ign@320310787/agent-org@1388747923";

const POLICIES = [
  { file: "outside-arm", workflow: "auto-arm.yml", events: ["schedule"], refusedEvents: ["workflow_dispatch", "push", "pull_request"] },
  { file: "outside-board", workflow: "board-outside.yml", events: ["schedule", "workflow_dispatch"], refusedEvents: ["push", "pull_request"] },
  { file: "outside-nightly", workflow: "outside-nightly.yml", events: ["schedule", "workflow_dispatch"], refusedEvents: ["push", "pull_request"] },
] as const;

const policyOf = (file: string) => parseYaml(readFileSync(`${ROOT}.github/chainguard/${file}.sts.yaml`, "utf8")) as Policy;
const onMain = (workflow: string, event: string, sub = ATOMAUT_SUB): Claims => ({
  sub: `${sub}:ref:refs/heads/main`, job_workflow_ref: `hey-proxie/atomaut/.github/workflows/${workflow}@refs/heads/main`, event_name: event, ref: "refs/heads/main",
});

for (const { file, workflow, events, refusedEvents } of POLICIES) {
  const policy = policyOf(file);

  test(`${file}: mints for main's copy of atomaut's ${workflow} on ${events.join(" and ")}`, () => {
    assert.equal(policy.issuer, "https://token.actions.githubusercontent.com");
    for (const event of events) assert.ok(mints(policy, onMain(workflow, event)), `${event} on main must mint`);
  });

  test(`${file}: refuses agent-org's pre-transfer sub, a branch's copy, another workflow, another event and the name-form sub`, () => {
    const refused: [string, Claims][] = [
      ["agent-org's pre-transfer sub", onMain(workflow, events[0], AGENT_ORG_SUB)],
      ["agent-org's pre-transfer workflow ref", { ...onMain(workflow, events[0]), job_workflow_ref: `a11ign/agent-org/.github/workflows/${workflow}@refs/heads/main` }],
      ["a branch's copy of the workflow", { ...onMain(workflow, events[0]), sub: `${ATOMAUT_SUB}:ref:refs/heads/x`, job_workflow_ref: `hey-proxie/atomaut/.github/workflows/${workflow}@refs/heads/x`, ref: "refs/heads/x" }],
      ["a pull request's copy of the workflow", { ...onMain(workflow, events[0]), sub: `${ATOMAUT_SUB}:pull_request`, job_workflow_ref: `hey-proxie/atomaut/.github/workflows/${workflow}@refs/pull/1/merge` }],
      ["another workflow of atomaut", { ...onMain(workflow, events[0]), job_workflow_ref: "hey-proxie/atomaut/.github/workflows/ci.yml@refs/heads/main" }],
      ["another repository of hey-proxie", onMain(workflow, events[0], "repo:hey-proxie@365637711/other@1")],
      ["the name-form sub", onMain(workflow, events[0], "repo:hey-proxie/atomaut")],
      ...refusedEvents.map((event): [string, Claims] => [`the ${event} event`, onMain(workflow, event)]),
    ];
    for (const [label, claims] of refused) assert.equal(mints(policy, claims), false, `${label} must not mint`);
  });
}

test("POSITIVE CONTROL for the matcher: a policy widened to any subject and any claim mints for what the real ones refuse", () => {
  const widened: Policy = { issuer: "https://token.actions.githubusercontent.com", subject_pattern: ".*", claim_pattern: { job_workflow_ref: ".*", event_name: ".*" }, permissions: {} };
  assert.ok(mints(widened, onMain("auto-arm.yml", "push", AGENT_ORG_SUB)), "the matcher must be able to say yes");
  assert.equal(mints({ ...widened, subject_pattern: undefined, subject: `${ATOMAUT_SUB}:ref:refs/heads/main` }, onMain("auto-arm.yml", "push", AGENT_ORG_SUB)), false, "an exact subject must be able to say no");
});
