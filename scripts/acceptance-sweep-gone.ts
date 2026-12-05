// @ts-check
// command: check that every file a sweep pull request lists under `## Swept` is gone from the checkout (acceptance-sweep.yml, A11-518)
/**
 * THE ACCEPTANCE COMMAND OF EVERY SWEEP PULL REQUEST (ADR 0044 decision 4, #4570; A11-518).
 *
 * `acceptance-sweep.yml` deletes the `.acceptance/` files whose last commit is older than 14 days and writes one acceptance file for that
 * pull request. Its claim is "these files are gone". It used to state that as one `test ! -e <path>` line per file, and the acceptance job
 * refuses a line whose first token is `test` (agent-org's `UNVERIFIABLE_BUILTINS`: the exit code of `test` says nothing about the claim), so
 * every line was refused, the job printed `ACCEPTANCE: EXECUTED NOTHING`, and no sweep pull request could merge (a11ign#5719).
 *
 * So the list is DATA, a bullet list under the file's own `## Swept` heading, and this is the ONE command the file declares. It fails,
 * naming the path, when the list cannot be read or names something it must not, and when a listed file still exists. A list that names
 * nothing proves nothing, so an empty one fails too.
 *
 * THE AGE OF WHAT REMAINS IS NOT CHECKED HERE, on purpose: the acceptance job checks out depth 1, so it has no history to read an age from,
 * and the cutoff moves between the sweep's run and this one. The age rule is the sweep's own.
 *
 * `node:` built-ins and `./cli-flags.ts` only, so plain `node` 24 runs it with no build.
 */
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { normalize } from "node:path";
import { pathToFileURL } from "node:url";
import { flagValue, refuseUnknownFlags } from "./cli-flags.ts";

const COMMAND = "node scripts/acceptance-sweep-gone.ts";
const SWEPT_HEADING = /^#{1,6}\s+Swept\s*$/;
const ANY_HEADING = /^#{1,6}\s/;
const BULLET = /^[-*]\s+(\S+)$/;
/** The same pattern the sweep checks every path against before it deletes it. */
const SWEEPABLE = /^\.acceptance\/[^/]+\.md$/;

export type SweptList = { ok: true; paths: string[] } | { ok: false; problem: string };

/**
 * The paths listed under the `## Swept` heading, up to the next heading. Every non-blank line there must be one bullet naming one path: a
 * line in any other shape is refused rather than skipped, because a skipped line is a file nobody checked.
 * @param {string} text the sweep pull request's acceptance file
 * @returns {SweptList}
 */
export function sweptPaths(text: string): SweptList {
  const lines = text.split("\n").map((line) => line.trim());
  const start = lines.findIndex((line) => SWEPT_HEADING.test(line));
  if (start === -1) return { ok: false, problem: "it has no `## Swept` section" };
  const paths: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (ANY_HEADING.test(line)) break;
    if (line === "") continue;
    const bullet = BULLET.exec(line);
    if (!bullet) return { ok: false, problem: `the \`## Swept\` line '${line}' is not one bullet naming one path` };
    paths.push(bullet[1]);
  }
  if (paths.length === 0) return { ok: false, problem: "its `## Swept` section lists no file, so it proves nothing" };
  return { ok: true, paths };
}

/**
 * What is wrong with one listed path, or `null`. A path outside `.acceptance/` is refused before it is looked for, and so is the file
 * itself, which the pull request ADDS and so is always there.
 * @param {{ path: string, file: string, exists: (path: string) => boolean }} input
 * @returns {string | null}
 */
export function problemWith({ path, file, exists }: { path: string; file: string; exists: (path: string) => boolean; }): string | null {
  if (!SWEEPABLE.test(path)) return `'${path}' is not a file directly under .acceptance/`;
  if (normalize(path) === normalize(file)) return `'${path}' is this acceptance file itself, which the pull request adds`;
  if (exists(path)) return `'${path}' still exists`;
  return null;
}

/**
 * Every problem with the acceptance file at `file`, read through `read` and checked through `exists`; empty when every listed file is gone.
 * @param {{ file: string, read: (path: string) => string, exists: (path: string) => boolean }} input
 * @returns {{ problems: string[], count: number }}
 */
export function sweptFileProblems({ file, read, exists }: { file: string; read: (path: string) => string; exists: (path: string) => boolean; }) {
  if (!exists(file)) return { problems: [`the acceptance file '${file}' does not exist`], count: 0 };
  const list = sweptPaths(read(file));
  if (!list.ok) return { problems: [`'${file}': ${list.problem}`], count: 0 };
  const problems = list.paths.map((path) => problemWith({ path, file, exists })).filter((problem) => problem !== null);
  return { problems, count: list.paths.length };
}

function main(argv: readonly string[]): number {
  const file = flagValue(argv, "file");
  if (!file) {
    process.stderr.write(`usage: ${COMMAND} --file=<the sweep pull request's .acceptance/ file>\n`);
    return 2;
  }
  const { problems, count } = sweptFileProblems({ file, read: (path) => readFileSync(path, "utf8"), exists: existsSync });
  if (problems.length > 0) {
    for (const problem of problems) process.stderr.write(`FAIL: ${problem}\n`);
    return 1;
  }
  process.stdout.write(`PASS: all ${count} files listed under ## Swept in ${file} are gone\n`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ? realpathSync(process.argv[1]) : "").href) {
  refuseUnknownFlags(["--file="], { entry: import.meta.url, command: COMMAND });
  process.exitCode = main(process.argv.slice(2));
}
