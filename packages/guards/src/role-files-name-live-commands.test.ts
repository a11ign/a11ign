/**
 * NO NOTE NAMES A COMMAND ATOMAUT HAS DELETED, of those in `DELETED_COMMANDS`.
 *
 * The role files said that `work:tick` wakes a session and that `queue:table` prints the hourly table after atomaut had deleted both, so a session that
 * obeyed its own brief would have run a command that does not exist. No program reads these notes, so their text is all there is to test. The commands live in another repository that this one does not install, so the list below is
 * written by hand: a pull request there that deletes a command adds it here with the change to the notes.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "../../..");
const NOTE_FOLDERS = [".agent-org/roles", ".claude/rules"];
const DELETED_COMMANDS = ["work:tick", "work:gate", "queue:table", "wakes:per-row", "board:settle", "headless-pilot", "hand-fix-ledger",
  "org-retro", "work:wake", "spawn:cycles"];

/** The deleted commands `text` names, each as a whole name: `queue:tables` and `my-work:tick` are other names. */
function deletedCommandsIn(text: string): string[] {
  return DELETED_COMMANDS.filter((command) => new RegExp(`(?<![\\w:-])${command}(?![\\w:-])`).test(text));
}

/** The path of every note a session reads, from the root: the Markdown files of `NOTE_FOLDERS`, nested ones included, and `CONTRIBUTING.md`. */
function notes(): string[] {
  const inFolders = NOTE_FOLDERS.flatMap((folder) => readdirSync(resolve(ROOT, folder), { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".md"))
    .map((file) => `${folder}/${file}`));
  return [...inFolders, "CONTRIBUTING.md"];
}

test("detector: the notes as they stood are refused, by the command each named", () => {
  assert.deepEqual(deletedCommandsIn("was answered by `work:tick`, which runs the gate with no model and wakes you"), ["work:tick"]);
  assert.deepEqual(deletedCommandsIn("**The hourly table is a script, not a habit.** `queue:table` prints trunk, open PRs"), ["queue:table"]);
  assert.deepEqual(deletedCommandsIn("WITH the last 24 hours' numbers already computed by `org-retro.mjs`"), ["org-retro"]);
  assert.deepEqual(deletedCommandsIn("and `node src/hand-fix-ledger.mjs`, run in the checkout, prints the count"), ["hand-fix-ledger"]);
});

test("detector: each deleted command is refused where a note tells a session to run it", () => {
  const note = `Run \`work:tick\`, \`work:gate\`, \`queue:table\`, \`wakes:per-row\`, \`board:settle\`, \`headless-pilot\` and \`hand-fix-ledger\`,
    then \`node src/org-retro.mjs\`, \`atomaut work:wake --row 12\` and \`atomaut spawn:cycles\`.`;
  assert.deepEqual(deletedCommandsIn(note), ["work:tick", "work:gate", "queue:table", "wakes:per-row", "board:settle", "headless-pilot", "hand-fix-ledger", "org-retro", "work:wake", "spawn:cycles"]);
});

test("detector: a command that still exists, or a longer name, is accepted", () => {
  assert.deepEqual(deletedCommandsIn("`agent-org prompt:session ceo`, `agent-org row-claim`, `queue:tables`, `my-work:tick`"), []);
});

test("the sweep reaches the role files, the rules and CONTRIBUTING.md", () => {
  const found = notes();
  for (const expected of [".agent-org/roles/ceo.md", ".agent-org/roles/engineer.md", ".claude/rules/org-routing-and-timers.md", "CONTRIBUTING.md"]) {
    assert.ok(found.includes(expected), expected);
  }
});

test("no note names a command of the deleted list", () => {
  const offenders = notes().flatMap((note) => deletedCommandsIn(readFileSync(resolve(ROOT, note), "utf8")).map((command) => `${note}: ${command}`));
  assert.deepEqual(offenders, []);
});
