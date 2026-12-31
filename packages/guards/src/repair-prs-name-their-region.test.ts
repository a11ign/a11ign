/**
 * THE PULL REQUESTS TWO WORKFLOWS OPEN NAME EVERY PATH THEY CHANGE (A11-933). Neither has a ticket whose Region holds its files, so the reviewer sends one
 * back that does not say why it touches them (a11ign#5850). The step's own lines that write the body are run by bash, with the values the step holds there.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "yaml";

const WORKFLOWS = resolve(import.meta.dirname, "../../../.github/workflows");

type Workflow = { jobs: Record<string, { steps?: { run?: string }[] }> };

/** The pull request body that `workflow` writes, with `setup` run before the lines that write it. */
function bodyWritten(workflow: string, setup: string): string {
  const { jobs } = parse(readFileSync(resolve(WORKFLOWS, workflow), "utf8")) as Workflow;
  const scripts = Object.values(jobs).flatMap((job) => job.steps ?? []).map((step) => step.run ?? "");
  const written = scripts.map((script) => /cat > "\$body_file" <<EOF\n[\s\S]*?\nEOF\n/.exec(script)?.[0]).filter((found) => found !== undefined);
  assert.equal(written.length, 1, `${workflow} writes one pull request body`);
  const ran = spawnSync("bash", ["-euo", "pipefail", "-c", `${setup}\nbody_file="$(mktemp)"\n${written[0]}cat "$body_file"; rm "$body_file"`], { encoding: "utf8" });
  assert.equal(ran.status, 0, ran.stderr);
  return ran.stdout;
}

const outsideRegion = (body: string): string[] => [...body.matchAll(/^Outside-Region: (\S+) — \S.*$/gm)].map((line) => line[1] as string);

test("the repair of consumer-gate.yml's pin names the file it rewrites", () => {
  const body = bodyWritten("consumer-gate-pin.yml", "PIN=abc FILE_PATH=.github/workflows/consumer-gate.yml acceptance_path=.acceptance/x.md");
  assert.deepEqual(outsideRegion(body), [".github/workflows/consumer-gate.yml"]);
});

test("the re-pin of the docs names every file it rewrites, each on a line of its own", () => {
  const body = bodyWritten("docs-pin-write.yml", "VERSION=1.2.3 COMMIT=abc acceptance_path=.acceptance/x.md\npaths=(README.md docs/a.md .github/workflows/consumer-gate.yml)");
  assert.deepEqual(outsideRegion(body), ["README.md", "docs/a.md", ".github/workflows/consumer-gate.yml"]);
  assert.match(body, /^Closes: none — /m, "the lines around it stay");
});
