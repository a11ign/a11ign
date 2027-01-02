/**
 * A11-1249: THE BOARD'S TOOL IS RUN AND NAMED AS IT IS TODAY. It was `agent-org` in `a11ign/agent-org`, and it is `atomaut` in
 * `hey-proxie/atomaut`: the host has no `agent-org` on PATH, and the old checkout of it is updated by nothing.
 *
 * TWO POPULATIONS. The `Exec` lines of the units, which must not run `agent-org` as a program or out of a checkout; and the files that
 * send a reader somewhere to work on the tool, which must not link its old home. An issue reference (`a11ign/agent-org#121`) is
 * history and is not a link to either.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const UNITS = ".agent-org/units";
const GUIDES = [
  "CLAUDE.md", "docs/README.md", ".agent-org/roles/ceo.md", ".agent-org/roles/engineer.md",
  ".agent-org/roles/product-manager.md", ".agent-org/roles/reviewer.md",
];

/** `agent-org` as a word of its own or a path segment: `.agent-org/`, the project's settings folder, is neither. */
const RUNS_OLD_NAME = /^Exec\w*=.*(?<=[\s/'"=+-])agent-org(?=$|[\s/'"])/;
const LINKS_OLD_HOME = /github\.com\/a11ign\/agent-org(?!\/(?:issues|pull)\/)/;

const read = (path: string) => readFileSync(join(REPO_ROOT, path), "utf8");
const linesMatching = (paths: readonly string[], pattern: RegExp) =>
  paths.flatMap((path) => read(path).split("\n").filter((line) => pattern.test(line)).map((line) => `${path}: ${line}`));

test("no unit runs the tool by its old name or out of a checkout of it", () => {
  const units = readdirSync(join(REPO_ROOT, UNITS)).filter((name) => name.endsWith(".service")).map((name) => `${UNITS}/${name}`);
  assert.ok(linesMatching(units, /^ExecStart(?:Pre)?=.*\batomaut primary:update\b/).length > 0, "control: the walk reads the units' Exec lines");
  assert.deepEqual(linesMatching(units, RUNS_OLD_NAME), []);
});

test("control: the unit pattern finds the old program and the old checkout, and not the settings folder", () => {
  assert.match("ExecStartPre=-%h/.local/bin/agent-org primary:update", RUNS_OLD_NAME);
  assert.match("ExecStart=/usr/bin/sh -c 'node %h/repos/agent-org/bin.ts row-file'", RUNS_OLD_NAME);
  assert.doesNotMatch("ExecStart=/usr/bin/node %h/repos/a11y-witness/.agent-org/x.ts", RUNS_OLD_NAME);
});

test("no guide links the tool's old home", () => {
  assert.match("[a11ign/agent-org](https://github.com/a11ign/agent-org) (chairman)", LINKS_OLD_HOME, "control: the link as the guides wrote it");
  assert.doesNotMatch("(a11ign/agent-org#121, https://github.com/a11ign/agent-org/issues/121)", LINKS_OLD_HOME);
  assert.deepEqual(linesMatching(GUIDES, LINKS_OLD_HOME), []);
});
