/** Every program of this repository is described in `PROGRAMS`, and `docs/commands.md` is what that table builds. */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { PROGRAMS } from "../../../scripts/commands.ts";
import { commandsPageDrift, npmScripts, undescribedPrograms, undocumentedNpmScripts } from "../../../scripts/doc-checks/commands-documented.ts";
import { commandScripts } from "../../../scripts/generate-commands-doc.ts";

const ROOT = fileURLToPath(new URL("../../..", import.meta.url));
/** Far fewer than the tree has: a count this low means the search looked in the wrong place. */
const FEWEST_PROGRAMS = 40;

test("every program in the tree is described in PROGRAMS", () => {
  assert.ok(commandScripts(ROOT).length > FEWEST_PROGRAMS, "the search found almost no programs");
  assert.deepEqual(undescribedPrograms(ROOT), [], "add each of these to `PROGRAMS` in scripts/commands.ts, then run `node scripts/run.ts docs-commands`");
});

test("a program nobody described is found, in a folder too, and a module is not", () => {
  const root = mkdtempSync(join(tmpdir(), "commands-"));
  try {
    mkdirSync(join(root, "scripts", "inner"), { recursive: true });
    writeFileSync(join(root, "scripts", "inner", "new.ts"), "if (import.meta.url === entry) main();\n");
    writeFileSync(join(root, "scripts", "module.ts"), "export const one = 1;\n");
    assert.deepEqual(undescribedPrograms(root), ["scripts/inner/new.ts"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("PROGRAMS names only files that exist, and says what each does in more than one word", () => {
  for (const [file, text] of Object.entries(PROGRAMS)) {
    assert.ok(existsSync(join(ROOT, file)), `${file} does not exist`);
    assert.match(text, /^\S.*\s\S+$/, `${file} has no description`);
  }
});

test("docs/commands.md is what PROGRAMS builds", () => {
  assert.deepEqual(commandsPageDrift(ROOT), [], "run `node scripts/run.ts docs-commands`");
});

test("every npm script is named in the documents, or declared internal with a reason", () => {
  assert.ok(npmScripts(ROOT).length > 0, "no npm script was read");
  assert.deepEqual(undocumentedNpmScripts(ROOT), [], "write about each of these in docs/npm-scripts.md, or add it to `INTERNAL` in scripts/doc-checks/commands-documented.ts");
});
