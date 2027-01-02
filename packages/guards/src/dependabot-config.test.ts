/**
 * A11-253 (under A11-251): `.github/dependabot.yml` IS THE OUTPUT OF `dependabot-config --write`, NOT A HAND-WRITTEN FILE.
 *
 * The check generates the file in memory from the `@hey-proxie/toolchain` this repository installs and compares it with the committed one; it asserts nothing about versions.
 * To fix a failure run `pnpm exec dependabot-config --write` and commit the result. The repository's own choices are in `.github/dependabot-extra.json`.
 * `dependency-updates-configured.test.ts` in a11ign/lab, which pinned the old hand-written file (`daily`, no group), is deleted with this change.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";
import { sandboxGitEnv } from "./git-env.ts";
import { checkDependabotConfig } from "@hey-proxie/toolchain/dependabot-config";

const REPO_ROOT = fileURLToPath(new URL("../../../", import.meta.url));
/** `git ls-files` of this repository is well under a megabyte; the node default (1 MiB) is the edge, so say 64 MiB. */
const BYTES_PER_MIB = 1_048_576;
const LS_FILES_BUFFER = 64 * BYTES_PER_MIB;
const AUTO = ".github/workflows/dependabot-auto.yml";

/**
 * A11-795 (the Owner's decision on #5799): the ONE place `dependabot-auto.yml` departs from the generator is its `concurrency:` block, a group per Dependabot branch that
 * cancels a superseded run. The generator's own block is a group per `ci` run id, never cancelled, and it has no option for this. `--write` restores it, and this test
 * is what says so. The override is read back below, and the file is compared with the generator's output with only that block put back.
 */
const OVERRIDE = {
  group: "dependabot-auto-${{ github.event.workflow_run.head_branch }}",
  cancel: true,
};
const GENERATED_CONCURRENCY = "# Each `ci` run's request and its completion are each their own group (the run id and the action) and are never cancelled, so a red `gate` is never left\n# uncommented because another run arrived. Two runs for one pull request do not race to a wrong approval: `approve` acts only while the pull request's head\n# is still the commit its `ci` run tested, and re-reads the commits after approving.\nconcurrency:\n  group: dependabot-auto-${{ github.event.workflow_run.id }}-${{ github.event.action }}\n  cancel-in-progress: false\n";

/** The committed workflow with its `concurrency:` block and the comment above it (up to the next top-level key) swapped for the generator's. */
function withGeneratedConcurrency(text: string): string {
  const block = /(?:^#.*\n)+concurrency:\n(?:[ \t]+.*\n)+/m;
  assert.match(text, block, "dependabot-auto.yml has a concurrency block");
  return text.replace(block, GENERATED_CONCURRENCY);
}

/**
 * A11-1089: the other departure is the `repeat` job, between its two markers, and `red` waiting for it. `dependabot-repeat.test.ts` runs them. Each piece is taken out
 * exactly once, so a change elsewhere, `red` included, is still compared with the generator's output.
 */
const REPEAT_JOB = /^ {2}# A11-1089 LOCAL OVERRIDE BEGIN[^\n]*\n[\s\S]*?^ {2}# A11-1089 LOCAL OVERRIDE END\n\n/m;
const REPEAT_LINES = [
  /^# LOCAL OVERRIDE \(A11-1089\):[^\n]*\n/m,
  /^ {4}needs: repeat\n/m,
  /^ {6}!cancelled\(\) && needs\.repeat\.outputs\.repeated == '' &&\n/m,
];

function withoutRepeat(text: string): string {
  return [REPEAT_JOB, ...REPEAT_LINES].reduce((rest, piece) => {
    assert.match(rest, piece, "dependabot-auto.yml carries the A11-1089 override");
    return rest.replace(piece, "");
  }, text);
}

/** The committed workflow with both overrides put back to what the generator writes. */
const asGenerated = (text: string): string => withoutRepeat(withGeneratedConcurrency(text));

/** What the generator reads of a file's CONTENT; every other tracked file counts by its path alone. */
const READ_AS_TEXT = new Set(["package.json", "pnpm-workspace.yaml", "lerna.json", "dependabot-extra.json"]);

/** A scratch copy of this repository's tracked tree: the real text of what the generator reads, empty files for the rest, and all of `.github/`. */
function scratchTree(): string {
  const scratch = mkdtempSync(join(tmpdir(), "dependabot-config-"));
  const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: REPO_ROOT, encoding: "utf8", env: sandboxGitEnv(), maxBuffer: LS_FILES_BUFFER }).split("\0").filter(Boolean);
  for (const path of tracked) {
    mkdirSync(dirname(join(scratch, path)), { recursive: true });
    if (path.startsWith(".github/") || READ_AS_TEXT.has(basename(path))) copyFileSync(join(REPO_ROOT, path), join(scratch, path));
    else writeFileSync(join(scratch, path), "");
  }
  return scratch;
}

test(".github/dependabot.yml and the policies are exactly what `dependabot-config --write` produces, and dependabot-auto.yml too bar its concurrency override (A11-795) and its `repeat` job (A11-1089)", () => {
  const scratch = scratchTree();
  try {
    writeFileSync(join(scratch, AUTO), asGenerated(readFileSync(join(REPO_ROOT, AUTO), "utf8")));
    const result = checkDependabotConfig({ root: scratch });
    assert.ok(result.ok, result.message);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});

test("A11-795: dependabot-auto.yml cancels a superseded run, one group per Dependabot branch", () => {
  const doc = parseYaml(readFileSync(join(REPO_ROOT, AUTO), "utf8")) as { concurrency?: { group?: string; "cancel-in-progress"?: unknown } };
  assert.equal(doc.concurrency?.group, OVERRIDE.group);
  assert.equal(doc.concurrency?.["cancel-in-progress"], OVERRIDE.cancel);
});

test("A11-795 POSITIVE CONTROL: the comparison sees a change outside the concurrency block", () => {
  const text = readFileSync(join(REPO_ROOT, AUTO), "utf8");
  assert.notEqual(withGeneratedConcurrency(text), text, "swapping the block changes the committed file");
  assert.notEqual(withGeneratedConcurrency(text.replace("name: dependabot-auto", "name: edited")), withGeneratedConcurrency(text));
});

test("A11-1089 POSITIVE CONTROL: the comparison sees a change to `red` outside the two lines that wait for `repeat`", () => {
  const text = readFileSync(join(REPO_ROOT, AUTO), "utf8");
  const edited = text.replace("github.event.workflow_run.event == 'merge_group'", "false");
  assert.notEqual(edited, text, "the edit lands in `red`");
  assert.notEqual(asGenerated(edited), asGenerated(text));
});
