// no-token: none -- the step runs behind a fake `gh` put first on PATH, with a made-up token; nothing reaches GitHub.
/**
 * `.github/workflows/dependency-pr-body.yml` writes the body `acceptance` and the `Closes` check read onto a Dependabot pull request.
 * This runs THE STEP'S SHELL, taken out of the parsed workflow and never retyped here, against a stub `gh` that serves a made-up file
 * list (with each file's `patch`, as the files API returns it) and records the one PATCH the step may make.
 *
 * A11-269: a GROUPED title ("deps: bump the pip-minor-and-patch group across 2 directories with 3 updates") names no package and no
 * version, and its files are pip requirement files, so the step used to write nothing and `acceptance` printed `ACCEPTANCE: MISSING`.
 * What has to hold for a group, as it already does for one update:
 *   1. a group of minor and patch pins over the requirements files gets the fixed fragment, naming each update;
 *   2. it is checked UPDATE BY UPDATE from the diff, so one major (a `0.x` minor counts) among minors writes nothing;
 *   3. a file outside the manifests, an owned path, or a diff it cannot read pin by pin writes nothing;
 *   4. the step checks nothing out and never reads the pull request's body.
 *
 * POSITIVE CONTROLS: each refusal below is the same pull request as the accepted group with ONE thing changed, and the single-package
 * cases that held before the group existed are run here too, so a step that writes nothing at all fails the first test.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";

const REPO = fileURLToPath(new URL("../../../", import.meta.url));
const WORKFLOW_TEXT = readFileSync(join(REPO, ".github/workflows/dependency-pr-body.yml"), "utf8");
type Step = { id?: string; name?: string; if?: string; uses?: string; run?: string; env?: Record<string, string> };
type Job = { if?: string; permissions?: Record<string, string>; steps: Step[] };
const WORKFLOW = parseYaml(WORKFLOW_TEXT) as { on: Record<string, unknown>; jobs: Record<string, Job> };
const STEPS = Object.values(WORKFLOW.jobs).flatMap((job) => job.steps);
const WRITER = STEPS.find((step) => step.env?.PR_TITLE !== undefined)?.run;

const GROUP_TITLE = "deps: bump the pip-minor-and-patch group across 2 directories with 3 updates";
const EXECUTABLE = 0o755;

type ChangedFile = { filename: string; patch?: string | null };

/** A hunk the way the files API prints it: header, context, then the `-` and `+` lines of each pin that moved. */
const patchOf = (...moves: [string, string][]) =>
  `@@ -1,4 +1,4 @@\n # comment\n${moves.map(([from, to]) => `-${from}\n+${to}`).join("\n")}\n pytest`;

const CI_FILE: ChangedFile = { filename: "requirements-ci.txt", patch: patchOf(["numpy==2.5.1", "numpy==2.5.4"]) };
const SCORER_FILE: ChangedFile = {
  filename: "packages/scorer/requirements.txt",
  patch: patchOf(["numpy==2.5.1", "numpy==2.5.4"], ["onnxruntime==1.28.0", "onnxruntime==1.28.2"], ["torch==2.13.0", "torch==2.13.1"]),
};
const GROUP_FILES = [CI_FILE, SCORER_FILE];

/** The stub answers the three reads the step makes and records the PATCH, whose body file it copies where the test can read it. */
const GH = `#!/bin/bash
case "$*" in
  *"--method PATCH"*) for arg in "$@"; do case "$arg" in body=@*) cp "\${arg#body=@}" "$WRITTEN_BODY";; esac; done
    echo "token=$GH_TOKEN" > "$WRITTEN_TOKEN" ;;
  *"/files"*) cat "$FILES_JSON" ;;
  *"owned-path-facts.json"*) printf '%s' "$OWNED" ;;
  *) echo "unexpected gh call: $*" >&2; exit 1 ;;
esac
`;

type Run = { code: number | null; out: string; body: string | null; token: string | null };

type StepFiles = { script: string; gh: string; files: Record<string, string>; env: (dir: string) => Record<string, string> };
type Collect<T> = (run: { code: number | null; out: string }, read: (name: string) => string | null) => T;

/** Runs one step's shell in a throwaway directory, with the stub `gh` first on PATH and `files` beside it; `env` names them by the directory. */
function runStep<T>(step: StepFiles, collect: Collect<T>): T {
  const dir = mkdtempSync(join(tmpdir(), "dependency-pr-body-"));
  try {
    writeFileSync(join(dir, "gh"), step.gh);
    chmodSync(join(dir, "gh"), EXECUTABLE);
    for (const [name, text] of Object.entries(step.files)) writeFileSync(join(dir, name), text);
    writeFileSync(join(dir, "step.sh"), step.script);
    const result = spawnSync("bash", ["-e", join(dir, "step.sh")], { encoding: "utf8", env: { PATH: `${dir}:${process.env.PATH}`, ...step.env(dir) } });
    const read = (name: string) => (existsSync(join(dir, name)) ? readFileSync(join(dir, name), "utf8") : null);
    return collect({ code: result.status, out: `${result.stdout}${result.stderr}` }, read);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function runWriter(options: { title: string; files: ChangedFile[]; owned?: string[] }): Run {
  assert.ok(WRITER, "dependency-pr-body.yml has no step with PR_TITLE; this test would be running nothing");
  return runStep({
    script: WRITER, gh: GH, files: { "files.json": JSON.stringify(options.files) },
    env: (dir) => ({
      PR_TITLE: options.title, PR_NUMBER: "5725", REPO: "a11ign/a11ign", BASE_SHA: "base0000",
      GH_TOKEN: "read-token", EDIT_TOKEN: "edit-token", FILES_JSON: join(dir, "files.json"),
      OWNED: (options.owned ?? ["packages/screenreader-worker/package.json"]).join("\n"),
      WRITTEN_BODY: join(dir, "written.md"), WRITTEN_TOKEN: join(dir, "written-token"),
    }),
  }, (run, read) => ({ ...run, body: read("written.md"), token: read("written-token") }));
}

const writesNothing = (run: Run, reason: RegExp) => {
  assert.equal(run.code, 0, run.out);
  assert.equal(run.body, null, "nothing may be written");
  assert.match(run.out, reason);
};

test("a grouped pip title over the two requirements files gets the fixed fragment, naming each update", () => {
  const run = runWriter({ title: GROUP_TITLE, files: GROUP_FILES });
  assert.equal(run.code, 0, run.out);
  assert.ok(run.body, run.out);
  assert.match(run.body, /^Dependency update by dependabot\[bot\] \(ADR 0041\): bump the pip-minor-and-patch group: numpy 2\.5\.1 -> 2\.5\.4, onnxruntime 1\.28\.0 -> 1\.28\.2, torch 2\.13\.0 -> 2\.13\.1\.$/m);
  assert.equal(run.body.match(/^Acceptance:$/gm)?.length, 1, "exactly one Acceptance: section");
  assert.match(run.body, /^pnpm exec rstest run --config=scripts\/rstest\/rstest\.config\.ts --include packages\/guards\/src\/one-package-manager\.test\.ts$/m);
  assert.match(run.body, /^Closes: none -- dependency update by dependabot\[bot\] \(ADR 0041\)$/m);
  assert.equal(run.token, "token=edit-token\n", "the PATCH is made with the minted token, not the read one");
});

test("a group names an update once even when it moves in both directories", () => {
  const run = runWriter({ title: GROUP_TITLE, files: GROUP_FILES });
  assert.equal(run.body?.match(/numpy 2\.5\.1 -> 2\.5\.4/g)?.length, 1);
});

test("a group in one directory, with or without the ` in /dir` part, is read the same way", () => {
  for (const title of ["deps: bump the pip-minor-and-patch group with 1 update", "deps: Bump the pip-minor-and-patch group in /packages/scorer with 2 updates"]) {
    const run = runWriter({ title, files: [CI_FILE] });
    assert.match(run.body ?? run.out, /bump the pip-minor-and-patch group: numpy 2\.5\.1 -> 2\.5\.4\./, title);
  }
});

test("A11-421: a group over one directory, titled `across 1 directory` in the singular, is declared like the plural one", () => {
  const title = "deps: bump the pip-minor-and-patch group across 1 directory with 4 updates";
  const files = [{
    filename: "packages/scorer/requirements.txt",
    patch: patchOf(["huggingface-hub==2.3.0", "huggingface-hub==2.4.0"], ["onnxruntime==1.31.0", "onnxruntime==1.31.1"], ["torch==2.14.1", "torch==2.15.0"], ["transformers==5.20.2", "transformers==5.22.1"]),
  }];
  const run = runWriter({ title, files });
  assert.match(run.body ?? run.out, /^Dependency update by dependabot\[bot\] \(ADR 0041\): bump the pip-minor-and-patch group: huggingface-hub 2\.3\.0 -> 2\.4\.0, onnxruntime 1\.31\.0 -> 1\.31\.1, torch 2\.14\.1 -> 2\.15\.0, transformers 5\.20\.2 -> 5\.22\.1\.$/m);
  assert.equal(run.body?.match(/^Acceptance:$/gm)?.length, 1);
  assert.equal(run.token, "token=edit-token\n");
});

test("A11-421: a one-directory group holding a major writes nothing, and the log says the group holds a major", () => {
  const files = [{ filename: "packages/scorer/requirements.txt", patch: patchOf(["onnxruntime==1.31.0", "onnxruntime==1.31.1"], ["torch==2.14.1", "torch==3.0.0"]) }];
  writesNothing(runWriter({ title: "deps: bump the pip-minor-and-patch group across 1 directory with 2 updates", files }), /the group holds a major \(torch goes from 2\.14\.1 to 3\.0\.0, a major bump\)/);
});

/** a11ign/a11ign#5747's title: ONE update that Dependabot wrote inside a group, which matched neither shape before A11-517. */
const GROUP_SINGLE_TITLE = "deps: bump transformers from 5.23.0 to 5.24.0 in /packages/scorer in the pip-minor-and-patch group across 1 directory";
const transformersMove = (to: string): ChangedFile => ({ filename: "packages/scorer/requirements.txt", patch: patchOf(["transformers==5.23.0", `transformers==${to}`]) });

test("A11-517: one update inside a group is declared like a group, from the requirements diff", () => {
  const run = runWriter({ title: GROUP_SINGLE_TITLE, files: [transformersMove("5.24.0")] });
  assert.equal(run.code, 0, run.out);
  assert.match(run.body ?? run.out, /^Dependency update by dependabot\[bot\] \(ADR 0041\): bump the pip-minor-and-patch group: transformers 5\.23\.0 -> 5\.24\.0\.$/m);
  assert.equal(run.body?.match(/^Acceptance:$/gm)?.length, 1);
  assert.match(run.body ?? "", /^Closes: none -- dependency update by dependabot\[bot\] \(ADR 0041\)$/m);
  assert.equal(run.token, "token=edit-token\n");
});

test("A11-517: the same title in its other spellings (no directory, plural directories, `Bump`) is read the same way", () => {
  for (const title of [
    "deps: bump transformers from 5.23.0 to 5.24.0 in the pip-minor-and-patch group",
    "deps: Bump transformers from 5.23.0 to 5.24.0 in /packages/scorer in the pip-minor-and-patch group",
    "deps: bump transformers from 5.23.0 to 5.24.0 in the pip-minor-and-patch group across 2 directories",
  ]) {
    const run = runWriter({ title, files: [transformersMove("5.24.0")] });
    assert.match(run.body ?? run.out, /bump the pip-minor-and-patch group: transformers 5\.23\.0 -> 5\.24\.0\./, title);
  }
});

test("A11-517: the same title over a major move writes nothing, and the log says the group holds a major", () => {
  writesNothing(runWriter({ title: GROUP_SINGLE_TITLE, files: [transformersMove("6.0.0")] }), /the group holds a major \(transformers goes from 5\.23\.0 to 6\.0\.0, a major bump\)/);
});

test("A11-517: the diff decides, not the title: a minor title over a diff holding a major writes nothing", () => {
  const files = [{ filename: "packages/scorer/requirements.txt", patch: patchOf(["transformers==5.23.0", "transformers==5.24.0"], ["torch==2.14.1", "torch==3.0.0"]) }];
  writesNothing(runWriter({ title: GROUP_SINGLE_TITLE, files }), /the group holds a major \(torch goes from 2\.14\.1 to 3\.0\.0, a major bump\)/);
});

test("A11-517: the same title over a package.json or the lockfile writes nothing", () => {
  const manifest = { filename: "package.json", patch: '@@ -1 +1 @@\n-    "yaml": "^2.9.0"\n+    "yaml": "^2.9.1"' };
  writesNothing(runWriter({ title: GROUP_SINGLE_TITLE, files: [manifest] }), /the pip-minor-and-patch group touches something other than the pip requirement files/);
  writesNothing(runWriter({ title: GROUP_SINGLE_TITLE, files: [transformersMove("5.24.0"), { filename: "pnpm-lock.yaml", patch: null }] }), /something other than the pip requirement files/);
});

test("A11-517: the same title over an owned path writes nothing", () => {
  writesNothing(runWriter({ title: GROUP_SINGLE_TITLE, files: [transformersMove("5.24.0")], owned: ["packages/scorer/"] }), /touches an owned path \(packages\/scorer\/\)/);
});

test("A11-517: a title that only looks like one update inside a group is not auto-declared", () => {
  for (const title of [
    "deps: bump transformers from 5.23.0 to 5.24.0 in the pip group and more",
    "deps: bump transformers to 5.24.0 in the pip-minor-and-patch group",
    "chore: bump transformers from 5.23.0 to 5.24.0 in the pip-minor-and-patch group",
    "deps: bump transformers from 5.23.0 to 5.24.0 in /packages/scorer in the pip group across directories",
  ]) {
    writesNothing(runWriter({ title, files: [transformersMove("5.24.0")] }), /the title is not/);
  }
});

test("a pin name is read the way pip reads it: case and `_` `.` `-` do not make a second package", () => {
  const files = [{ filename: "requirements-ci.txt", patch: patchOf(["Foo_Bar==1.0.0", "foo.-bar==1.0.1"]) }];
  assert.match(runWriter({ title: GROUP_TITLE, files }).body ?? "", /: foo-bar 1\.0\.0 -> 1\.0\.1\.$/m);
});

test("one major among the minors writes nothing, and the log says the group holds a major", () => {
  const major = { ...SCORER_FILE, patch: patchOf(["numpy==2.5.1", "numpy==2.5.4"], ["torch==2.13.0", "torch==3.0.0"]) };
  writesNothing(runWriter({ title: GROUP_TITLE, files: [CI_FILE, major] }), /the group holds a major \(torch goes from 2\.13\.0 to 3\.0\.0, a major bump\)/);
});

test("a 0.x minor in a group counts as a major, and a 0.x patch does not", () => {
  const zeroMinor = [{ filename: "requirements-ci.txt", patch: patchOf(["safetensors==0.8.0", "safetensors==0.9.0"]) }];
  writesNothing(runWriter({ title: GROUP_TITLE, files: zeroMinor }), /the group holds a major \(safetensors goes from 0\.8\.0 to 0\.9\.0/);
  const zeroPatch = [{ filename: "requirements-ci.txt", patch: patchOf(["safetensors==0.8.0", "safetensors==0.8.1"]) }];
  assert.match(runWriter({ title: GROUP_TITLE, files: zeroPatch }).body ?? "", /safetensors 0\.8\.0 -> 0\.8\.1/);
});

test("a 0.0.x move is breaking under a caret range, as the changeset check holds it, so a group holding one writes nothing", () => {
  const zeroZero = [{ filename: "requirements-ci.txt", patch: patchOf(["foo==0.0.1", "foo==0.0.2"]) }];
  writesNothing(runWriter({ title: GROUP_TITLE, files: zeroZero }), /the group holds a major \(foo goes from 0\.0\.1 to 0\.0\.2/);
});

test("a downgrade, an added pin and a removed pin are not minor or patch bumps, so a group holding one writes nothing", () => {
  const downgrade = [{ filename: "requirements-ci.txt", patch: patchOf(["numpy==2.5.4", "numpy==2.5.1"]) }];
  writesNothing(runWriter({ title: GROUP_TITLE, files: downgrade }), /numpy goes from 2\.5\.4 to 2\.5\.1, a downgrade/);
  const added = [{ filename: "requirements-ci.txt", patch: "@@ -1 +1,2 @@\n numpy==2.5.1\n+scipy==1.0.0" }];
  writesNothing(runWriter({ title: GROUP_TITLE, files: added }), /no pinned version moves in the diff/);
  const removed = [{ filename: "requirements-ci.txt", patch: "@@ -1,2 +1 @@\n numpy==2.5.1\n-scipy==1.0.0" }];
  writesNothing(runWriter({ title: GROUP_TITLE, files: removed }), /scipy was added or removed, which is not a version bump/);
  const swapped = [{ filename: "requirements-ci.txt", patch: "@@ -1,2 +1,2 @@\n-scipy==1.0.0\n+numpy==2.5.4" }];
  writesNothing(runWriter({ title: GROUP_TITLE, files: swapped }), /(scipy|numpy) was added or removed, which is not a version bump/);
  const unmoved = [{ filename: "requirements-ci.txt", patch: patchOf(["numpy==2.5.1", "numpy==2.5.1"]) }];
  writesNothing(runWriter({ title: GROUP_TITLE, files: unmoved }), /numpy stays at 2\.5\.1/);
  const twice = [{ filename: "requirements-ci.txt", patch: patchOf(["numpy==2.5.1", "numpy==2.5.4"], ["numpy==2.5.1", "numpy==2.5.5"]) }];
  writesNothing(runWriter({ title: GROUP_TITLE, files: twice }), /numpy is pinned twice in requirements-ci\.txt/);
  const removedTwice = [{ filename: "requirements-ci.txt", patch: "@@ -1,2 +1 @@\n-numpy==2.5.1\n-numpy==2.5.1\n+numpy==2.5.4" }];
  writesNothing(runWriter({ title: GROUP_TITLE, files: removedTwice }), /numpy is pinned twice in requirements-ci\.txt/);
});

test("a group whose diff the step cannot read pin by pin writes nothing: no patch, a changed comment, a range, an unplain version", () => {
  const notAPin = /requirements-ci\.txt changes a line that is not a plain 'name==x\.y\.z' pin/;
  writesNothing(runWriter({ title: GROUP_TITLE, files: [{ filename: "requirements-ci.txt", patch: null }] }), /requirements-ci\.txt has no diff to read/);
  writesNothing(runWriter({ title: GROUP_TITLE, files: [{ filename: "requirements-ci.txt", patch: "@@ -1 +1 @@\n-# old note\n+# new note" }] }), notAPin);
  writesNothing(runWriter({ title: GROUP_TITLE, files: [{ filename: "requirements-ci.txt", patch: patchOf(["numpy>=2.5.1", "numpy>=2.5.4"]) }] }), notAPin);
  writesNothing(runWriter({ title: GROUP_TITLE, files: [{ filename: "requirements-ci.txt", patch: patchOf(["numpy==2.5.1", "numpy==2.5.4rc1"]) }] }), notAPin);
  writesNothing(runWriter({ title: GROUP_TITLE, files: [{ filename: "requirements-ci.txt", patch: patchOf(["pytest", "PYTEST"]) }] }), notAPin);
  writesNothing(runWriter({ title: GROUP_TITLE, files: [{ filename: "requirements-ci.txt", patch: patchOf() }] }), /no pinned version moves in the diff/);
});

test("a group that also touches a file outside the manifests writes nothing", () => {
  const stray = { filename: "packages/scorer/score.py", patch: "@@ -1 +1 @@\n-x\n+y" };
  writesNothing(runWriter({ title: GROUP_TITLE, files: [...GROUP_FILES, stray] }), /the pip-minor-and-patch group touches something other than the pip requirement files/);
  const workflow = { filename: ".github/workflows/ci.yml", patch: "@@ -1 +1 @@\n-x\n+y" };
  writesNothing(runWriter({ title: GROUP_TITLE, files: [...GROUP_FILES, workflow] }), /touches something other than the pip requirement files/);
});

test("a group that touches an owned path writes nothing", () => {
  writesNothing(
    runWriter({ title: GROUP_TITLE, files: GROUP_FILES, owned: ["packages/scorer/"] }),
    /the pip-minor-and-patch group touches an owned path \(packages\/scorer\/\)/,
  );
});

test("a group whose owned-path list cannot be read writes nothing (not being able to ask is not a pass)", () => {
  writesNothing(runWriter({ title: GROUP_TITLE, files: GROUP_FILES, owned: [] }), /owned-path list could not be read/);
});

test("a group that changes a package.json or the lockfile is not read pin by pin, so it writes nothing", () => {
  const manifest = { filename: "package.json", patch: '@@ -1 +1 @@\n-    "yaml": "^2.9.0"\n+    "yaml": "^2.9.1"' };
  writesNothing(runWriter({ title: "deps: bump the npm-minor-and-patch group with 1 update", files: [manifest] }), /something other than the pip requirement files/);
  writesNothing(runWriter({ title: GROUP_TITLE, files: [...GROUP_FILES, { filename: "pnpm-lock.yaml", patch: null }] }), /something other than the pip requirement files/);
});

test("a title that only looks like a group is not auto-declared", () => {
  for (const title of ["deps: bump the pip-minor-and-patch group", "deps: bump the pip group with updates", "chore: bump the pip group with 2 updates", "deps: bump the pip group across 2 directories with 3 updates and more"]) {
    writesNothing(runWriter({ title, files: GROUP_FILES }), /the title is not/);
  }
});

test("controls: one package in a manifest is still declared, as it was before groups, with the same body", () => {
  const json = { filename: "package.json", patch: null };
  const single = runWriter({ title: "deps: bump yaml from 2.9.0 to 2.9.1", files: [json, { filename: "pnpm-lock.yaml", patch: null }] });
  assert.match(single.body ?? single.out, /^Dependency update by dependabot\[bot\] \(ADR 0041\): bump yaml from 2\.9\.0 to 2\.9\.1\.$/m);
  assert.match(single.body ?? "", /^Closes: none -- dependency update by dependabot\[bot\] \(ADR 0041\)$/m);
  assert.equal(single.token, "token=edit-token\n");
});

test("a single-package title is not declared over a requirements file: nothing reads that diff, so only a group is", () => {
  const title = "deps: bump numpy from 2.5.1 to 2.5.4 in /";
  writesNothing(runWriter({ title, files: [CI_FILE] }), /touches something other than the manifests and the lockfile/);
  const smuggled = { filename: "requirements-ci.txt", patch: patchOf(["numpy==2.5.1", "numpy==9.0.0"]) };
  writesNothing(runWriter({ title, files: [smuggled] }), /touches something other than the manifests and the lockfile/);
});

test("controls: a single major, a single 0.x minor and a single stray file still write nothing", () => {
  writesNothing(runWriter({ title: "deps: bump yaml from 2.9.0 to 3.0.0", files: [{ filename: "package.json" }] }), /a major bump/);
  writesNothing(runWriter({ title: "deps: bump yaml from 0.8.0 to 0.9.0", files: [{ filename: "package.json" }] }), /a major bump/);
  const zeroPatch = runWriter({ title: "deps: bump yaml from 0.8.0 to 0.8.1", files: [{ filename: "package.json" }] });
  assert.match(zeroPatch.body ?? zeroPatch.out, /bump yaml from 0\.8\.0 to 0\.8\.1\./, "the control: a 0.x patch is declared");
  writesNothing(runWriter({ title: "deps: bump yaml from 2.9.0 to 2.9.1", files: [{ filename: "package.json" }, { filename: "src/index.ts" }] }), /touches something other than the manifests/);
});

test("the workflow checks nothing out and never reads the pull request's body", () => {
  assert.equal(STEPS.some((step) => /^actions\/checkout\b/.test(step.uses ?? "")), false, "no step uses actions/checkout");
  const code = WORKFLOW_TEXT.split("\n").filter((line) => !line.trimStart().startsWith("#")).join("\n");
  assert.doesNotMatch(code, /actions\/checkout|git (clone|fetch|checkout)/);
  assert.doesNotMatch(code, /pull_request\.body|PR_BODY|\.body\b(?!_file)/, "the body is replaced, never read");
  assert.doesNotMatch(code, /\$\{\{\s*github\.event\.pull_request\.title\s*\}\}[^\n]*\n[^\n]*run:/, "the title reaches the shell only as an environment variable");
  assert.equal(STEPS.find((step) => step.env?.PR_TITLE !== undefined)?.env?.PR_TITLE, "${{ steps.read.outputs.title }}", "the title is the re-read one, never the event's");
  assert.equal(STEPS.filter((step) => step.run?.includes("${{")).length, 0, "no `${{ }}` text inside a script");
});

// --- A11-536: `workflow_run` of `ci`, not `pull_request_target`, which GitHub no longer starts on a public repository -----------------

const POLICY = parseYaml(readFileSync(join(REPO, ".github/chainguard/dependency-pr-body.sts.yaml"), "utf8")) as {
  subject?: string; subject_pattern?: string; claim_pattern: Record<string, string>; permissions: Record<string, string>;
};
const [BODY_JOB] = Object.values(WORKFLOW.jobs);
const READ = STEPS.find((step) => step.id === "read");

test("A11-536: the workflow starts on `workflow_run` of `ci` when it is requested, and on nothing else", () => {
  assert.deepEqual(Object.keys(WORKFLOW.on), ["workflow_run"]);
  assert.deepEqual(WORKFLOW.on.workflow_run, { workflows: ["ci"], types: ["requested"] });
  const ci = parseYaml(readFileSync(join(REPO, ".github/workflows/ci.yml"), "utf8")) as { name: string };
  assert.equal(ci.name, "ci", "`workflows: [ci]` names ci.yml by its `name:`");
});

test("A11-536: the job runs only for a pull-request `ci` run of a `dependabot/` branch in this repository that dependabot[bot] started", () => {
  const condition = (BODY_JOB.if ?? "").replace(/\s+/g, " ");
  for (const clause of [
    "github.event.workflow_run.event == 'pull_request'",
    "github.actor == 'dependabot[bot]'",
    "github.event.workflow_run.head_repository.full_name == github.repository",
    "startsWith(github.event.workflow_run.head_branch, 'dependabot/')",
  ]) assert.ok(condition.includes(clause), `the job if: lacks ${clause}`);
  assert.doesNotMatch(condition, /\|\|/, "every clause must hold: no `||` may open a way round one");
});

test("A11-536: `read` takes only the number, the head commit and the run from the `ci` run; the writer takes its pull request from `read`", () => {
  assert.deepEqual(READ?.env, {
    REPO: "${{ github.repository }}",
    RUN_ID: "${{ github.event.workflow_run.id }}",
    PR_FROM_EVENT: "${{ github.event.workflow_run.pull_requests[0].number }}",
    HEAD_SHA: "${{ github.event.workflow_run.head_sha }}",
    GH_TOKEN: "${{ github.token }}",
  });
  assert.deepEqual(STEPS.find((step) => step.env?.PR_TITLE !== undefined)?.env, {
    PR_TITLE: "${{ steps.read.outputs.title }}",
    PR_NUMBER: "${{ steps.read.outputs.pr }}",
    REPO: "${{ github.repository }}",
    BASE_SHA: "${{ steps.read.outputs.base-sha }}",
    GH_TOKEN: "${{ github.token }}",
    EDIT_TOKEN: "${{ steps.octo-sts.outputs.token }}",
  });
});

test("A11-536: `read` runs first; the mint and the writer run only when `read` found the pull request", () => {
  assert.equal(STEPS[0]?.id, "read");
  const mint = STEPS.find((step) => /^octo-sts\/action@/.test(step.uses ?? ""));
  assert.equal(mint?.if, "steps.read.outputs.pr != ''");
  assert.equal(STEPS.find((step) => step.env?.PR_TITLE !== undefined)?.if, "steps.read.outputs.pr != ''");
  assert.deepEqual(BODY_JOB.permissions, { "id-token": "write", contents: "read", "pull-requests": "read" });
});

const DEPENDABOTS_PULL = {
  number: 5747, title: GROUP_SINGLE_TITLE, state: "open", user: { login: "dependabot[bot]" },
  base: { ref: "main", sha: "base5747" }, head: { sha: "head5747", repo: { full_name: "a11ign/a11ign" } },
};

/** The stub answers only the one read `read` makes, the pull request by number. */
const READ_GH = `#!/bin/bash
case "$*" in
  "api repos/a11ign/a11ign/pulls/5747") cat "$PULL_JSON" ;;
  *) echo "unexpected gh call: $*" >&2; exit 1 ;;
esac
`;

type ReadRun = { code: number | null; out: string; outputs: string };

function runRead(options: { pull?: object; prFromEvent?: string; headSha?: string }): ReadRun {
  assert.ok(READ?.run, "dependency-pr-body.yml has no step with id `read`; this test would be running nothing");
  return runStep({
    script: READ.run, gh: READ_GH, files: { "pull.json": JSON.stringify(options.pull ?? DEPENDABOTS_PULL), outputs: "" },
    env: (dir) => ({
      REPO: "a11ign/a11ign", RUN_ID: "900", PR_FROM_EVENT: options.prFromEvent ?? "5747", HEAD_SHA: options.headSha ?? "head5747",
      GH_TOKEN: "read-token", PULL_JSON: join(dir, "pull.json"), GITHUB_OUTPUT: join(dir, "outputs"),
    }),
  }, (run, read) => ({ ...run, outputs: read("outputs") ?? "" }));
}

/** `$GITHUB_OUTPUT` as the runner reads it: `name=value` lines, and `name<<delimiter` blocks. */
function parseOutputs(text: string): Record<string, string> {
  const outputs: Record<string, string> = {};
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const block = /^([\w-]+)<<(.+)$/.exec(lines[i]);
    if (block) {
      const end = lines.indexOf(block[2], i + 1);
      assert.ok(end > i, `the ${block[1]} value is never closed by its delimiter`);
      outputs[block[1]] = lines.slice(i + 1, end).join("\n");
      i = end;
    } else if (lines[i].includes("=")) {
      outputs[lines[i].slice(0, lines[i].indexOf("="))] = lines[i].slice(lines[i].indexOf("=") + 1);
    }
  }
  return outputs;
}

test("A11-536: `read` hands the writer the re-read title, number and base commit of a Dependabot pull request that is still open on main", () => {
  const run = runRead({});
  assert.equal(run.code, 0, run.out);
  assert.deepEqual(parseOutputs(run.outputs), { pr: "5747", "base-sha": "base5747", title: GROUP_SINGLE_TITLE });
});

test("A11-536: `read` writes no output, and says why, for each pull request it must not declare", () => {
  const refusals: [string, Parameters<typeof runRead>[0], RegExp][] = [
    ["no number", { prFromEvent: "" }, /ci run 900 names no pull request of this repository/],
    ["not Dependabot's", { pull: { ...DEPENDABOTS_PULL, user: { login: "someone" } } }, /#5747: its author is not dependabot\[bot\]/],
    ["closed", { pull: { ...DEPENDABOTS_PULL, state: "closed" } }, /#5747: it is not open/],
    ["base not main", { pull: { ...DEPENDABOTS_PULL, base: { ref: "stacked", sha: "base5747" } } }, /#5747: its base is not main/],
    ["a fork head", { pull: { ...DEPENDABOTS_PULL, head: { sha: "head5747", repo: { full_name: "someone/a11ign" } } } }, /#5747: its head is not in this repository/],
    ["a deleted fork head", { pull: { ...DEPENDABOTS_PULL, head: { sha: "head5747", repo: null } } }, /#5747: its head is not in this repository/],
    ["a stale head", { headSha: "older" }, /#5747: its head has moved on from the commit ci ran for/],
  ];
  for (const [what, options, reason] of refusals) {
    const run = runRead(options);
    assert.equal(run.code, 0, `${what}: ${run.out}`);
    assert.equal(run.outputs, "", `${what}: nothing may reach the outputs`);
    assert.match(run.out, /::notice::not auto-declared: /, what);
    assert.match(run.out, reason, what);
  }
});

test("A11-536: the policy mints only for main's copy of this file, on `workflow_run`, as dependabot[bot]", () => {
  assert.equal(POLICY.subject, "repo:a11ign@320310787/a11ign@1280353940:ref:refs/heads/main");
  assert.equal(POLICY.subject_pattern, undefined, "a subject pattern could admit another ref");
  assert.deepEqual(POLICY.claim_pattern, {
    job_workflow_ref: "a11ign/a11ign/\\.github/workflows/dependency-pr-body\\.yml@refs/heads/main",
    event_name: "workflow_run",
    actor_id: "49699333",
    actor: "dependabot\\[bot\\]",
  });
  assert.deepEqual(POLICY.permissions, { pull_requests: "write" });
  const eventPattern = new RegExp(`^(?:${POLICY.claim_pattern.event_name})$`);
  assert.ok(eventPattern.test("workflow_run"), "the control: the event the job runs on is admitted");
  for (const refused of ["pull_request_target", "pull_request", "workflow_dispatch"]) assert.doesNotMatch(refused, eventPattern);
});

// --- A11-789: a `github-actions-minor-and-patch` group is read from the workflow files' `uses:` pins ---------------------------------

const ACTIONS_TITLE = "deps: Bump github/codeql-action/upload-sarif from 4.39.5 to 4.39.6 in the github-actions-minor-and-patch group";
const ACTIONS_GROUP_TITLE = "deps: bump the github-actions-minor-and-patch group across 1 directory with 2 updates";
const SHA_OLD = "915412ff23e8b7659517e607487dbeae018f2934";
const SHA_NEW = "819595899d1cfe1cc8699600736abce75d59edb3";
const SHA_OTHER = "0123456789abcdef0123456789abcdef01234567";
const CODEQL = "github/codeql-action/upload-sarif";
const pin = (action: string, sha: string, version: string, lead = "      - ") => `${lead}uses: ${action}@${sha} # v${version}`;
const CODEQL_OLD = pin(CODEQL, SHA_OLD, "4.39.5");
const CODEQL_NEW = pin(CODEQL, SHA_NEW, "4.39.6");
const workflowFile = (filename: string, ...moves: [string, string][]): ChangedFile => ({ filename, patch: patchOf(...moves) });
const SCORECARD: ChangedFile = workflowFile(".github/workflows/scorecard.yml", [CODEQL_OLD, CODEQL_NEW]);
const ACTIONS_ACCEPTANCE = /^pnpm exec rstest run --config=scripts\/rstest\/rstest\.config\.ts --include packages\/guards\/src\/no-pull-request-target\.test\.ts$/m;

test("A11-789: #5795's real title and patch give exactly the body the pull request was meant to carry", () => {
  const run = runWriter({ title: ACTIONS_TITLE, files: [SCORECARD] });
  assert.equal(run.code, 0, run.out);
  assert.equal(run.body, [
    "Dependency update by dependabot[bot] (ADR 0041): bump the github-actions-minor-and-patch group: github/codeql-action/upload-sarif 4.39.5 -> 4.39.6.",
    "",
    "Acceptance:",
    "pnpm exec rstest run --config=scripts/rstest/rstest.config.ts --include packages/guards/src/no-pull-request-target.test.ts",
    "",
    "Closes: none -- dependency update by dependabot[bot] (ADR 0041)",
    "",
  ].join("\n"));
  assert.equal(run.token, "token=edit-token\n");
});

const CHECKOUT_OLD = pin("actions/checkout", SHA_OTHER, "6.0.1");
const CHECKOUT_NEW = pin("actions/checkout", SHA_NEW, "6.0.2");
const REPEATED: ChangedFile[] = [
  workflowFile(".github/workflows/ci.yml", [CHECKOUT_OLD, CHECKOUT_NEW], [CHECKOUT_OLD, CHECKOUT_NEW], [pin("octo-sts/action", SHA_OLD, "1.1.1", "        - "), pin("octo-sts/action", SHA_NEW, "1.1.2", "        - ")]),
  workflowFile(".github/workflows/release.yml", [CHECKOUT_OLD, CHECKOUT_NEW]),
];

test("A11-789: a plural group title over two workflow files names each update once, an action repeated in a file included", () => {
  const run = runWriter({ title: ACTIONS_GROUP_TITLE, files: REPEATED });
  assert.match(run.body ?? run.out, /: actions\/checkout 6\.0\.1 -> 6\.0\.2, octo-sts\/action 1\.1\.1 -> 1\.1\.2\.$/m);
  assert.equal(run.body?.match(/actions\/checkout 6\.0\.1/g)?.length, 1);
  assert.match(run.body ?? "", ACTIONS_ACCEPTANCE);
  assert.equal(run.body?.match(/^Acceptance:$/gm)?.length, 1);
});

test("A11-789: a pin without the `- ` and with several spaces before the `#` is read too", () => {
  const spaced = `        uses: octo-sts/action@${SHA_OLD}   # v1.1.1`;
  const moved = `        uses: octo-sts/action@${SHA_NEW}   # v1.1.2`;
  const run = runWriter({ title: ACTIONS_TITLE, files: [workflowFile(".github/workflows/a.yaml", [spaced, moved])] });
  assert.match(run.body ?? run.out, /: octo-sts\/action 1\.1\.1 -> 1\.1\.2\.$/m);
});

test("A11-789: pip groups and single npm bumps still get one-package-manager.test.ts", () => {
  const pip = runWriter({ title: GROUP_TITLE, files: GROUP_FILES });
  assert.match(pip.body ?? pip.out, /--include packages\/guards\/src\/one-package-manager\.test\.ts$/m);
  const npm = runWriter({ title: "deps: bump yaml from 2.9.0 to 2.9.1", files: [{ filename: "package.json" }] });
  assert.match(npm.body ?? npm.out, /--include packages\/guards\/src\/one-package-manager\.test\.ts$/m);
});

test("A11-789: each refusal is one change away from the accepted #5795 case", () => {
  const moved = (from: string, to: string): ChangedFile[] => [workflowFile(".github/workflows/scorecard.yml", [from, to])];
  const refusals: [string, ChangedFile[], RegExp][] = [
    ["a major", moved(CODEQL_OLD, pin(CODEQL, SHA_NEW, "5.0.0")), /the group holds a major \(github\/codeql-action\/upload-sarif goes from 4\.39\.5 to 5\.0\.0, a major bump\)/],
    ["a 0.x minor", moved(pin(CODEQL, SHA_OLD, "0.8.0"), pin(CODEQL, SHA_NEW, "0.9.0")), /the group holds a major \(.* goes from 0\.8\.0 to 0\.9\.0/],
    ["a downgrade", moved(CODEQL_NEW, CODEQL_OLD), /goes from 4\.39\.6 to 4\.39\.5, a downgrade/],
    ["a tag pin", moved(CODEQL_OLD, "      - uses: github/codeql-action/upload-sarif@v7"), /not a pinned 'uses:/],
    ["a sha with no version comment", moved(CODEQL_OLD, `      - uses: ${CODEQL}@${SHA_NEW}`), /not a pinned 'uses:/],
    ["a moved sha with an unmoved version", moved(CODEQL_OLD, pin(CODEQL, SHA_NEW, "4.39.5")), /stays at 4\.39\.5/],
    ["a moved version with an unmoved sha", moved(CODEQL_OLD, pin(CODEQL, SHA_OLD, "4.39.6")), /keeps its sha while its version moves/],
    ["a changed line that is not uses:", moved("      - run: echo old", "      - run: echo new"), /not a pinned 'uses:/],
    ["a missing patch", [{ filename: ".github/workflows/scorecard.yml", patch: null }], /scorecard\.yml has no diff to read/],
    ["an added action", [{ filename: ".github/workflows/scorecard.yml", patch: `@@ -1 +1,2 @@\n a\n+${CODEQL_NEW}` }], /no pinned version moves in the diff/],
    ["a removed action", [{ filename: ".github/workflows/scorecard.yml", patch: `@@ -1,2 +1 @@\n a\n-${CODEQL_OLD}` }], /was added or removed, which is not a version bump/],
  ];
  assert.ok(runWriter({ title: ACTIONS_TITLE, files: [SCORECARD] }).body, "the control: the accepted case writes a body");
  for (const [what, files, reason] of refusals) {
    const run = runWriter({ title: ACTIONS_TITLE, files });
    assert.equal(run.body, null, what);
    writesNothing(run, reason);
  }
});

test("A11-789: one action pinned to two different new shas in a file, or with unequal line counts, writes nothing", () => {
  const twoShas = workflowFile(".github/workflows/ci.yml", [CHECKOUT_OLD, CHECKOUT_NEW], [CHECKOUT_OLD, pin("actions/checkout", SHA_OLD, "6.0.2")]);
  writesNothing(runWriter({ title: ACTIONS_TITLE, files: [twoShas] }), /actions\/checkout is not pinned to one version in \.github\/workflows\/ci\.yml/);
  const unequal = { filename: ".github/workflows/ci.yml", patch: `@@ -1,2 +1,3 @@\n-${CHECKOUT_OLD}\n-${CHECKOUT_OLD}\n+${CHECKOUT_NEW}` };
  writesNothing(runWriter({ title: ACTIONS_TITLE, files: [unequal] }), /actions\/checkout has a different number of lines before and after/);
  const control = workflowFile(".github/workflows/ci.yml", [CHECKOUT_OLD, CHECKOUT_NEW], [CHECKOUT_OLD, CHECKOUT_NEW]);
  assert.match(runWriter({ title: ACTIONS_TITLE, files: [control] }).body ?? "", /actions\/checkout 6\.0\.1 -> 6\.0\.2\./);
});

test("A11-789: a workflow file mixed with a requirements file, action.yml, another file or an owned path writes nothing", () => {
  const refused = /something other than the pip requirement files, whose updates can be read one by one from the diff, or the workflow files/;
  writesNothing(runWriter({ title: ACTIONS_TITLE, files: [SCORECARD, CI_FILE] }), refused);
  writesNothing(runWriter({ title: ACTIONS_TITLE, files: [SCORECARD, { filename: "action.yml", patch: "@@ -1 +1 @@\n-a\n+b" }] }), refused);
  writesNothing(runWriter({ title: ACTIONS_TITLE, files: [SCORECARD, { filename: ".github/workflows/sub/x.yml", patch: "@@ -1 +1 @@\n-a\n+b" }] }), refused);
  writesNothing(runWriter({ title: ACTIONS_TITLE, files: [{ filename: "action.yml", patch: patchOf([CODEQL_OLD, CODEQL_NEW]) }] }), refused);
  writesNothing(runWriter({ title: ACTIONS_TITLE, files: [SCORECARD], owned: [".github/workflows/"] }), /touches an owned path \(\.github\/workflows\/\)/);
});

test("A11-789: a single-package title is not declared over a workflow file", () => {
  writesNothing(runWriter({ title: "deps: bump yaml from 2.9.0 to 2.9.1", files: [SCORECARD] }), /touches something other than the manifests and the lockfile/);
});
