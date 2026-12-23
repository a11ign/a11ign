// A11-882: THE ACTION STOPPED AT "Set up NVDA" the day its default Node moved to 24, and no release has shipped past it since.
//
// npm 11 (Node 24) hands `cmd.exe` the bin name `npx` resolves in QUOTES. A batch file found on PATH by a quoted name reads `%~dp0`
// as the working directory, and pnpm's `.cmd` shim finds its script from `%~dp0`: `Cannot find module 'D:\a\a11ign\@guidepup\setup\bin\guidepup'`,
// one directory above the checkout. So no step may reach a bin through a shim. This Linux runner cannot run the shim, so what is read is
// the SHIPPED `action.yml`: the real proof is `action-smoke`, on `windows-2022`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { parse } from "yaml";

const ROOT = resolve(import.meta.dirname ?? new URL(".", import.meta.url).pathname, "../../../..");

interface Step { name?: string; run?: string }
const steps = (parse(readFileSync(join(ROOT, "action.yml"), "utf8")) as { runs: { steps: Step[] } }).runs.steps;

/** A step's script without its comment lines, which may name what the step must not run. */
const commands = (run: string): string[] => run.split("\n").filter((line) => !line.trim().startsWith("#"));
const allCommands = steps.flatMap((step) => commands(step.run ?? "").map((line) => ({ step: step.name ?? "(unnamed)", line })));

const THROUGH_A_SHIM = /(^|[\s;&|(])(npx|npm exec|pnpm exec)\s/;

test("action.yml: no step reaches a package bin through npx, npm exec or pnpm exec", () => {
  assert.deepEqual(allCommands.filter(({ line }) => THROUGH_A_SHIM.test(line)), []);
});

test("CONTROL: the shim pattern finds each way a step could reach a bin through one", () => {
  // The positive control for the emptiness above, over the shapes the Action used on the day it broke.
  for (const line of ["npx @guidepup/setup setup", '  [ -n "$A" ] || npx tsx a.ts', "pnpm exec tsx a.ts", "x && npm exec tsx"]) assert.match(`${line} `, THROUGH_A_SHIM);
});

test("action.yml: every script a step runs out of node_modules by path is there after the frozen install", () => {
  const paths = allCommands.flatMap(({ line }) => [...line.matchAll(/\bnode (node_modules\/\S+)/g)].map((match) => match[1]));
  // The positive control: a pattern that matched nothing would leave the loop below with nothing to fail on.
  assert.ok(paths.length >= 2, `only ${paths.length} node_modules scripts read from action.yml`);
  for (const path of paths) assert.ok(existsSync(join(ROOT, path)), `${path} does not exist`);
});

test("action.yml: the tsx loader each TypeScript step imports resolves from the checkout", () => {
  assert.ok(allCommands.some(({ line }) => line.includes("node --import tsx ")), "no step imports tsx -- the read broke");
  assert.doesNotThrow(() => createRequire(join(ROOT, "package.json")).resolve("tsx"));
});

/**
 * Run the "Set up NVDA" script under `pwsh` with a stub `node` that fails `failing`, and say what the step exited with and what it ran.
 * The last line is what GitHub appends to a `shell: pwsh` script, which is why only the last command's status survives without a check.
 */
function setUpNvda(failing: string): { status: number | null; ran: string[] } {
  const work = mkdtempSync(join(tmpdir(), "set-up-nvda-"));
  const log = join(work, "ran");
  writeFileSync(join(work, "node"), `#!/bin/sh\necho "$2" >> "${log}"\n[ "$2" != "${failing}" ]\n`);
  chmodSync(join(work, "node"), 0o755);
  const script = `${steps.find((step) => step.name === "Set up NVDA")?.run}\nif ((Test-Path -LiteralPath variable:\\LASTEXITCODE)) { exit $LASTEXITCODE }`;
  const { status } = spawnSync("pwsh", ["-NoProfile", "-NonInteractive", "-Command", script], { env: { ...process.env, PATH: `${work}:${process.env.PATH}` } });
  const ran = existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : [];
  rmSync(work, { recursive: true, force: true });
  return { status, ran };
}

test("action.yml: a failed NVDA `setup` stops the step before `install` can report success over it", () => {
  assert.deepEqual(setUpNvda("setup"), { status: 1, ran: ["setup"] });
});

test("action.yml: a good NVDA `setup` goes on to `install`, and a failed `install` fails the step", () => {
  assert.deepEqual(setUpNvda("nothing"), { status: 0, ran: ["setup", "install"] });
  assert.deepEqual(setUpNvda("install"), { status: 1, ran: ["setup", "install"] });
});
