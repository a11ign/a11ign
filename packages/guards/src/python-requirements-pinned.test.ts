// no-token: none -- reads this repository's two Python requirement files; no network, no GitHub.
/**
 * A11-541: THE TWO PYTHON REQUIREMENT FILES ARE EXACT PINS, AND THEY AGREE.
 *
 * `requirements-ci.txt` is the subset of `packages/scorer/requirements.txt` the pytest suite imports. This guard was
 * `python-ci-requirements.test.ts` in the lab package; it left with the lab (#3505), which cannot read this repository's files from
 * its own checkout, so nothing held the two files together and a bare `pytest` line sat unseen in both. It is rebuilt here.
 *
 *   1. EVERY REQUIREMENT LINE IS `name==version`. A bare name or a range fails, naming the line: a line with no exact version
 *      drifts with whatever the runner resolves, and Dependabot's pip group cannot see it. The scorer's own
 *      `test_every_versioned_line_is_an_exact_pin` skips a line that has no version, so it never saw the bare `pytest`.
 *   2. EVERY PACKAGE IN THE CI SUBSET IS IN THE SCORER FILE WITH THE SAME CONSTRAINT STRING, so CI proves the environment the lab runs.
 *   3. THE SUBSET STAYS A SUBSET: none of the lab's heavy packages, or CI pays for an encoder-sized install.
 *   4. A FILE THAT PARSES TO NOTHING FAILS, so the checks above cannot pass having compared nothing; a package named twice in one file
 *      fails, because the comparison in 2 would read only one of its lines.
 *   5. CI INSTALLS `requirements-ci.txt` AND RUNS THE SUITE WITH THE TWO FLAGS A STALE COMPILE MAKES NECESSARY. The lab copy asserted this
 *      too: 195 pytest files ran nowhere automated until 2026-09-05, and `spec_from_file_location` honours `__pycache__`.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const WORKFLOW_FILE = ".github/workflows/reusable-build-test.yml";
const CI_FILE = "requirements-ci.txt";
const FULL_FILE = "packages/scorer/requirements.txt";
const HEAVY_PACKAGES = ["torch", "transformers", "onnxruntime", "huggingface-hub"];
const EXACT_PIN = /^[A-Za-z0-9][A-Za-z0-9._-]*==[A-Za-z0-9][A-Za-z0-9.!+_-]*$/;

type Requirement = { line: string; name: string; constraint: string };

const read = (name: string) => readFileSync(fileURLToPath(new URL(`../../../${name}`, import.meta.url)), "utf8");

/** Every requirement line of a file, whole-line and trailing `# comments` and blanks dropped: `torch==2.15.0` → `{ name: "torch", constraint: "==2.15.0" }`. */
function parseRequirements(text: string): Requirement[] {
  return text.split("\n").map((raw) => raw.replace(/\s+#.*$/, "").trim()).filter((line) => line && !line.startsWith("#")).map((line) => {
    const at = line.search(/[<>=!~;\s]/);
    const name = (at === -1 ? line : line.slice(0, at)).toLowerCase();
    return { line, name, constraint: at === -1 ? "" : line.slice(at).trim() };
  });
}

/** The requirement lines that are not an exact `name==version` pin, as `<file>: "<line>"`. */
const unpinnedLines = (file: string, requirements: Requirement[]) =>
  requirements.filter((r) => !EXACT_PIN.test(r.line)).map((r) => `${file}: "${r.line}"`);

const ci = parseRequirements(read(CI_FILE));
const full = parseRequirements(read(FULL_FILE));
const constraintOf = (requirements: Requirement[], name: string) => requirements.find((r) => r.name === name)?.constraint;

test("each requirement file parses to requirements, so no check below passes having compared nothing", () => {
  assert.ok(ci.length >= 3, `expected ${CI_FILE} to name several packages, parsed ${ci.length}`);
  assert.ok(full.length >= 5, `expected ${FULL_FILE} to name several packages, parsed ${full.length}`);
});

const duplicatedNames = (requirements: Requirement[]) =>
  requirements.map((r) => r.name).filter((name, at, names) => names.indexOf(name) !== at);

test("no package is named twice in either file", () => {
  assert.deepEqual(duplicatedNames(ci), [], `${CI_FILE} names a package twice`);
  assert.deepEqual(duplicatedNames(full), [], `${FULL_FILE} names a package twice`);
  assert.deepEqual(duplicatedNames(parseRequirements("numpy==1\nNumPy==2\nscipy==3\n")), ["numpy"]);
});

test("every requirement line in both files is an exact name==version pin", () => {
  const unpinned = [...unpinnedLines(CI_FILE, ci), ...unpinnedLines(FULL_FILE, full)];
  assert.deepEqual(unpinned, [], `a line with no exact version drifts with the runner and is invisible to Dependabot's pip group:\n${unpinned.join("\n")}`);
});

test("the parser drops comments and blanks, and the exact-pin check reports a bare name and a range, and accepts an exact pin (the control)", () => {
  assert.deepEqual(parseRequirements("# only a comment\n\n"), []);
  assert.deepEqual(parseRequirements("numpy==2.5.5  # B2\n"), [{ line: "numpy==2.5.5", name: "numpy", constraint: "==2.5.5" }]);
  const fixture = parseRequirements("numpy==2.5.5\npytest\nsafetensors>=0.8\npytest-cov~=5.0\n");
  assert.deepEqual(unpinnedLines("fixture.txt", fixture), [
    'fixture.txt: "pytest"', 'fixture.txt: "safetensors>=0.8"', 'fixture.txt: "pytest-cov~=5.0"',
  ]);
  assert.deepEqual(unpinnedLines("fixture.txt", parseRequirements("pytest==9.2.0\n")), []);
});

test("every package in the CI subset is in the scorer file with the same constraint", () => {
  for (const { name, constraint } of ci) {
    assert.notEqual(constraintOf(full, name), undefined,
      `${CI_FILE} names "${name}" and ${FULL_FILE} does not, so CI would prove an environment the lab never has.`);
    assert.equal(constraintOf(full, name), constraint,
      `"${name}" is "${constraint}" for CI and "${constraintOf(full, name)}" for the lab: one fact spelled two ways.`);
  }
});

test("the CI subset names none of the lab's heavy packages", () => {
  const heavy = ci.map((r) => r.name).filter((name) => HEAVY_PACKAGES.includes(name));
  assert.deepEqual(heavy, [], `${CI_FILE} names ${heavy.join(", ")}: the tests do not import them, and each makes every CI run pay for an encoder-sized download.`);
});

test("CI installs requirements-ci.txt and runs pytest with the flags a stale compile makes necessary", () => {
  const workflow = read(WORKFLOW_FILE);
  assert.match(workflow, /setup-python/, `${WORKFLOW_FILE} must set up Python, or the pytest files run nowhere automated`);
  assert.match(workflow, /pip install -r requirements-ci\.txt/);
  assert.match(workflow, /pytest -p no:cacheprovider/, "`spec_from_file_location` honours __pycache__, and a stale compile has decided a mutation check wrongly here");
  assert.match(workflow, /PYTHONDONTWRITEBYTECODE=1/);
});
