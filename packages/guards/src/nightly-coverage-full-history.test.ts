// no-token: gh -- reads this repository's own `nightly.yml` and calls nothing.
/**
 * A11-539: `nightly.yml`'s `coverage` job runs the whole suite, and three of its test files read git history and the `a11ign@<x.y.z>` tags by
 * design (`consumer-gate-pin-needed.test.ts`, `generate-consumer-gate.test.ts`, `docs-release-pin-currency.real-tree.test.ts`). On the default
 * depth-1, no-tags checkout all three failed in the daily runs of 2026-12-04 and 12-05 while the merged coverage totals passed their floor.
 *
 * Pinned against the workflow's parsed YAML (not its text, where a comment naming `fetch-depth: 0` would count): every `actions/checkout` step
 * of the `coverage` job fetches the whole history. `docs-release-pin-currency.real-tree.test.ts` names this as its own fix.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";

const REPO_ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const COVERAGE_JOB = "coverage";

type Step = { uses?: string; with?: Record<string, unknown> };
type Workflow = { jobs: Record<string, { steps?: Step[] }> };

const checkouts = (workflow: Workflow, job: string): Step[] =>
  (workflow.jobs[job]?.steps ?? []).filter((step) => step.uses?.startsWith("actions/checkout@"));

/** The checkout steps of a job that do not fetch the whole history: an absent `fetch-depth` is depth 1. */
const shallowCheckouts = (workflow: Workflow, job: string): Step[] =>
  checkouts(workflow, job).filter((step) => String(step.with?.["fetch-depth"]) !== "0");

const jobWith = (...checkoutInputs: Record<string, unknown>[]): Workflow => ({
  jobs: { [COVERAGE_JOB]: { steps: checkoutInputs.map((withInputs) => ({ uses: "actions/checkout@v7", with: withInputs })) } },
});

test("A11-539 POSITIVE CONTROLS: the checker sees a shallow checkout, whatever way it is shallow", () => {
  assert.equal(shallowCheckouts(jobWith({ ref: "main" }), COVERAGE_JOB).length, 1, "an absent fetch-depth is depth 1");
  assert.equal(shallowCheckouts(jobWith({ ref: "main", "fetch-depth": 1 }), COVERAGE_JOB).length, 1);
  assert.equal(shallowCheckouts(jobWith({ ref: "main", "fetch-depth": 0 }), COVERAGE_JOB).length, 0);
  assert.equal(checkouts(jobWith({ ref: "main" }), COVERAGE_JOB).length, 1, "and it sees a checkout at all");
});

test("A11-539: the coverage job has a checkout, and every one of them fetches the whole history", () => {
  const workflow = parseYaml(readFileSync(`${REPO_ROOT}.github/workflows/nightly.yml`, "utf8")) as Workflow;
  assert.ok(checkouts(workflow, COVERAGE_JOB).length > 0, `${COVERAGE_JOB} has no actions/checkout step`);
  assert.deepEqual(shallowCheckouts(workflow, COVERAGE_JOB), [], "a depth-1 checkout fails the three history tests the suite runs");
});
