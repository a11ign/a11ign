/**
 * `scripts/doc-checks/package-exports.ts` (A11-544): `packages/README.md`'s table of published packages is a claim about each package's `exports`
 * map. The `judge` row once named four of seven subpaths and nothing noticed.
 *
 * What is pinned:
 *   1. A subpath a package exports and its row lacks is reported (a); a subpath its row names and `exports` lacks is reported (b); a published package with no row
 *      is reported (c). Each has a counter-case that reports nothing, so "no disagreement" is never the only thing a test has seen.
 *   2. What is NOT reported: a private package, a row whose package left the workspace, `./package.json`, and a `.mjs` in a row's prose.
 *   3. The parser reads the published table only, and a row maps to a package by directory name or by manifest name.
 *   4. THE REAL TREE reports nothing, and the nightly report runs this check.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { check, publishedRows, subpathsExported, subpathsNamed } from "../../../scripts/doc-checks/package-exports.ts";
import { CHECKS, runChecks } from "../../../scripts/doc-cross-reference-report.ts";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

/** judge, evidence, scorer and cli: the published split the README table lists today. */
const PUBLISHED_PACKAGES = 4;

const HEADER = "| package | new scope | licence | contents |\n|---|---|---|---|";

/** A workspace in a temp dir: `packages` maps a directory to its manifest, `rows` are the published table's body. */
function withTree(packages: Record<string, object>, rows: string[], run: (root: string) => void): void {
  const root = mkdtempSync(join(tmpdir(), "package-exports-test-"));
  try {
    for (const [dir, manifest] of Object.entries(packages)) {
      mkdirSync(join(root, "packages", dir), { recursive: true });
      writeFileSync(join(root, "packages", dir, "package.json"), JSON.stringify(manifest));
    }
    writeFileSync(join(root, "packages/README.md"), `# packages\n\n${HEADER}\n${rows.join("\n")}\n\nprose\n`);
    run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const exportsOf = (...subpaths: string[]) => Object.fromEntries(subpaths.map((s) => [s, { default: "./dist/x.mjs" }]));
const row = (name: string, contents: string) => `| \`${name}\` | \`@a11ign/${name}\` | MIT | ${contents} |`;

test("a subpath the package exports and its row lacks is reported (a)", () => {
  withTree({ judge: { name: "@a11ign/judge", exports: exportsOf(".", "./rules", "./coverage") } },
    [row("judge", "`judge()` (`.`), the rules (`./rules`)")], (root) => {
      const { disagreements, examined } = check(root);
      assert.equal(examined, 1);
      assert.deepEqual(disagreements.map((d) => d.reference), ["./coverage"]);
      assert.match(disagreements[0].why, /exported by packages\/judge\/package\.json and not named in its row/);
    });
});

test("a row that names every subpath reports nothing", () => {
  withTree({ judge: { name: "@a11ign/judge", exports: exportsOf(".", "./rules") } },
    [row("judge", "`.`, `./rules`")], (root) => assert.deepEqual(check(root).disagreements, []));
});

test("a subpath the row names and exports lacks is reported (b)", () => {
  withTree({ judge: { name: "@a11ign/judge", exports: exportsOf(".") } },
    [row("judge", "`.` and `./gone`")], (root) => {
      const { disagreements } = check(root);
      assert.deepEqual(disagreements.map((d) => d.reference), ["./gone"]);
      assert.match(disagreements[0].why, /named in its row and not exported/);
    });
});

test("a published package with no row is reported (c)", () => {
  withTree({ judge: { name: "@a11ign/judge", exports: exportsOf(".") }, extra: { name: "@a11ign/extra", exports: exportsOf(".") } },
    [row("judge", "`.`")], (root) => {
      const { disagreements } = check(root);
      assert.deepEqual(disagreements.map((d) => d.reference), ["extra"]);
      assert.match(disagreements[0].why, /no row/);
    });
});

test("a private package and a row for a package not in the tree are ignored", () => {
  withTree({ guards: { name: "@a11ign/guards", private: true, exports: exportsOf(".", "./secret") },
      judge: { name: "@a11ign/judge", exports: exportsOf(".") } },
    [row("judge", "`.`"), row("nvda-worker", "`./left` the workspace")], (root) => {
      const result = check(root);
      assert.equal(result.examined, 1);
      assert.deepEqual(result.disagreements, []);
    });
});

test("./package.json is metadata and need not be named; a package with no exports map is not read", () => {
  withTree({ cli: { name: "a11ign", exports: exportsOf(".", "./package.json") }, bare: { name: "bare" } },
    [row("a11ign", "the CLI, `.` only")], (root) => {
      const result = check(root);
      assert.equal(result.examined, 1);
      assert.deepEqual(result.disagreements, []);
    });
});

test("a row maps to its package by directory name or by manifest name", () => {
  withTree({ cli: { name: "a11ign", exports: exportsOf(".", "./extra") } }, [row("a11ign", "`.`")], (root) =>
    assert.deepEqual(check(root).disagreements.map((d) => d.reference), ["./extra"]));
  withTree({ cli: { name: "a11ign", exports: exportsOf(".", "./extra") } }, [row("cli", "`.`")], (root) =>
    assert.deepEqual(check(root).disagreements.map((d) => d.reference), ["./extra"]));
});

test("subpathsNamed finds exactly the subpath spans, not `.mjs` or prose", () => {
  assert.deepEqual(subpathsNamed("ships `.mjs` verbatim, `.`, the verifiers (`./verify`), `./act-rules`, `judge()` and `./a/b`"),
    [".", "./verify", "./act-rules", "./a/b"]);
});

test("a string or conditions-only exports is the root subpath, and a wildcard subpath can be named", () => {
  assert.deepEqual(subpathsExported("./index.js"), ["."]);
  assert.deepEqual(subpathsExported({ import: "./a.mjs", default: "./a.cjs" }), ["."]);
  assert.deepEqual(subpathsExported({ ".": "./a.mjs", "./features/*": "./f/*.mjs" }), [".", "./features/*"]);
  assert.equal(subpathsExported(undefined), undefined);
  withTree({ str: { name: "@a11ign/str", exports: "./index.js" }, cond: { name: "@a11ign/cond", exports: { import: "./a.mjs", default: "./a.cjs" } },
      wild: { name: "@a11ign/wild", exports: { ".": "./a.mjs", "./features/*": "./f/*.mjs" } } },
    [row("str", "`.`"), row("cond", "`.`"), row("wild", "`.` and `./features/*`")], (root) => {
      const result = check(root);
      assert.equal(result.examined, 3);
      assert.deepEqual(result.disagreements, []);
    });
});

test("publishedRows reads the published table only, not the private one below it", () => {
  const source = `${HEADER}\n${row("judge", "`./rules`")}\n\nbetween\n\n${HEADER}\n${row("guards", "`./private`")}\n`;
  assert.deepEqual(publishedRows(source), [{ first: "judge", subpaths: ["./rules"] }]);
});

test("the real tree reports nothing, having read the published packages", () => {
  const { examined, disagreements } = check(REPO_ROOT);
  assert.ok(examined >= PUBLISHED_PACKAGES, `read ${examined} published packages`);
  assert.deepEqual(disagreements, []);
});

test("the nightly report runs this check", async () => {
  const entry = CHECKS.find((c) => c.name === "package-exports");
  assert.ok(entry, "package-exports is registered in CHECKS");
  const [outcome] = await runChecks(REPO_ROOT, [entry]);
  assert.ok("result" in outcome, "the check ran");
});
