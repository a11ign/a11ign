// no-token: none -- the step runs behind a fake `gh` put first on PATH, with a made-up token, and pushes to a local bare repository; nothing reaches GitHub.
/**
 * A11-518: `.github/workflows/acceptance-sweep.yml` writes the acceptance file of every sweep pull request, and that file must declare a
 * command the acceptance job RUNS. It used to write one `test ! -e <path>` line per swept file; the job refuses a line whose first token is
 * `test`, so it executed nothing and no sweep pull request could merge (a11ign#5719).
 *
 * This runs THE STEP'S SHELL, taken out of the parsed workflow and never retyped here, in a throwaway git repository holding `.acceptance/`
 * files committed 30 days ago and one committed today, with a stub `gh` (no sweep pull request open; it records the POST) and the push
 * rewritten to a local bare repository. Then it runs the one command the written file declares, with the real script, and the script's
 * refusals one changed input at a time.
 *
 * The pin is hermetic on purpose: agent-org's classifier is not a declared export of the tool, the `ts` job does not install the tool, and
 * ADR 0045 forbids reaching its `src/`. So this pins the one command shape and the set the tool is known to refuse.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse as parseYaml } from "yaml";
import { sandboxGitEnv } from "./git-env.ts";
import { tempDir } from "./test-tmp.ts";
import { problemWith, sweptPaths } from "../../../scripts/acceptance-sweep-gone.ts";

const REPO = fileURLToPath(new URL("../../../", import.meta.url));
type Step = { name?: string; run?: string; env?: Record<string, string> };
const WORKFLOW = parseYaml(readFileSync(join(REPO, ".github/workflows/acceptance-sweep.yml"), "utf8")) as { jobs: Record<string, { steps: Step[] }> };
const SWEEP_STEP = Object.values(WORKFLOW.jobs).flatMap((job) => job.steps).find((step) => step.env?.MAX_AGE_DAYS !== undefined);

/**
 * agent-org's `UNVERIFIABLE_BUILTINS` (`src/acceptance-commands/command-classes-and-declarations.ts`): a line whose first token is one of
 * these is read as prose and refused, because its exit code says nothing about the claim. Restated here because the tool does not export it.
 */
const REFUSED_FIRST_TOKENS = new Set(["echo", "true", ":", "test", "time", "["]);

const EXECUTABLE = 0o755;
/** Well past the sweep's 14 days, so the cutoff cannot fall between the seed and the run. */
const OLD_AGE_DAYS = 30;
const DAY_MS = 86_400_000;
const OLD_DATE = new Date(Date.now() - OLD_AGE_DAYS * DAY_MS).toISOString();
const OLD_FILES = [".acceptance/agent~old-one-1.md", ".acceptance/agent~old-two-2.md"];
const YOUNG_FILE = ".acceptance/agent~young-3.md";
const REMOTE_REPO = "a11ign/a11ign";
const SCRIPTS = ["scripts/acceptance-sweep-gone.ts", "scripts/cli-flags.ts"];

/** Answers the open-pull-request read with nothing open, and copies the POST's body file where the test can read it. */
const GH = `#!/bin/bash
case "$*" in
  *"--method POST"*) for arg in "$@"; do case "$arg" in body=@*) cp "\${arg#body=@}" "$POSTED_BODY";; esac; done ;;
  *"pulls?state=open"*) ;;
  *) echo "unexpected gh call: $*" >&2; exit 1 ;;
esac
`;

type Sweep = { work: string; acceptancePath: string; acceptance: string; code: number | null; out: string; posted: string | null };

function git(cwd: string, args: string[], extra: Record<string, string> = {}): string {
  const result = spawnSync("git", args, { cwd, encoding: "utf8", env: sandboxGitEnv({ GIT_CONFIG_NOSYSTEM: "1", ...extra }) });
  assert.equal(result.status, 0, `git ${args.join(" ")}: ${result.stderr}`);
  return result.stdout;
}

function commitFile(work: string, path: string, date: string | null): void {
  writeFileSync(join(work, path), `# ${path}\n`);
  git(work, ["add", "--", path]);
  const dates: Record<string, string> = date ? { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } : {};
  git(work, ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "--quiet", "-m", path], dates);
}

/** A repository on `main` with two old `.acceptance/` files and one young one, and a bare remote standing in for GitHub. */
function seededRepository(root: string): { work: string; bare: string } {
  const work = join(root, "work");
  const bare = join(root, "remote.git");
  git(root, ["init", "--quiet", "--bare", bare]);
  git(root, ["init", "--quiet", "-b", "main", work]);
  mkdirSync(join(work, ".acceptance"));
  for (const path of OLD_FILES) commitFile(work, path, OLD_DATE);
  commitFile(work, YOUNG_FILE, null);
  return { work, bare };
}

function runSweep(): Sweep {
  assert.ok(SWEEP_STEP?.run, "acceptance-sweep.yml has no step with MAX_AGE_DAYS; this test would be running nothing");
  const root = tempDir("acceptance-sweep-");
  const { work, bare } = seededRepository(root);
  writeFileSync(join(root, "gh"), GH);
  chmodSync(join(root, "gh"), EXECUTABLE);
  writeFileSync(join(root, "step.sh"), SWEEP_STEP.run);
  const result = spawnSync("bash", ["-e", join(root, "step.sh")], {
    cwd: work,
    encoding: "utf8",
    env: sandboxGitEnv({
      PATH: `${root}:${process.env.PATH}`, GH_TOKEN: "made-up-token", REPO: REMOTE_REPO, MAX_AGE_DAYS: SWEEP_STEP.env?.MAX_AGE_DAYS ?? "",
      POSTED_BODY: join(root, "posted.md"), GIT_CONFIG_NOSYSTEM: "1",
      GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: `url.${bare}.insteadOf`, GIT_CONFIG_VALUE_0: `https://github.com/${REMOTE_REPO}.git`,
    }),
  });
  const out = `${result.stdout}${result.stderr}`;
  const added = git(work, ["diff", "--name-only", "--diff-filter=A", "main", "HEAD"]).trim();
  const posted = existsSync(join(root, "posted.md")) ? readFileSync(join(root, "posted.md"), "utf8") : null;
  return { work, acceptancePath: added, acceptance: added ? readFileSync(join(work, added), "utf8") : "", code: result.status, out, posted };
}

/** The lines of one `## <name>` section, up to the next heading. */
function section(text: string, name: string): string[] {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => line.trim() === `## ${name}`);
  if (start === -1) return [];
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^#{1,6}\s/.test(line));
  return (end === -1 ? rest : rest.slice(0, end)).filter((line) => line.trim() !== "");
}

function runLine(work: string, line: string): { code: number | null; out: string } {
  const result = spawnSync("bash", ["-c", line], { cwd: work, encoding: "utf8", env: sandboxGitEnv() });
  return { code: result.status, out: `${result.stdout}${result.stderr}` };
}

let sweep: Sweep | undefined;
function theSweep(): Sweep {
  if (!sweep) {
    sweep = runSweep();
    mkdirSync(join(sweep.work, "scripts"), { recursive: true });
    for (const script of SCRIPTS) copyFileSync(join(REPO, script), join(sweep.work, script));
  }
  return sweep;
}

test("the sweep lists exactly the old files under `## Swept` and declares the one command that checks them", () => {
  const { acceptancePath, acceptance, code, out, posted } = theSweep();
  assert.equal(code, 0, out);
  assert.match(acceptancePath, /^\.acceptance\/automation~acceptance-sweep-\d{4}-\d{2}-\d{2}\.md$/, out);
  assert.ok(posted?.includes(`Acceptance file: ${acceptancePath}`), `the pull request was not opened: ${out}`);
  assert.deepEqual(section(acceptance, "Swept"), OLD_FILES.map((path) => `- ${path}`));
  assert.deepEqual(section(acceptance, "Acceptance"), [`node scripts/acceptance-sweep-gone.ts --file=${acceptancePath}`]);
  assert.ok(acceptance.indexOf("## Swept") < acceptance.indexOf("## Acceptance"), "`## Swept` must come first, so no path is read as a command");
});

test("the command the sweep declares exits 0 in the swept checkout", () => {
  const { work, acceptance } = theSweep();
  const [line] = section(acceptance, "Acceptance");
  const run = runLine(work, line);
  assert.equal(run.code, 0, run.out);
  assert.match(run.out, /PASS: all 2 files/);
});

test("no line of the `## Acceptance` section starts with a token the acceptance job refuses", () => {
  const lines = section(theSweep().acceptance, "Acceptance");
  assert.ok(lines.length > 0, "control: the section must have lines, or this check proves nothing");
  const refused = lines.filter((line) => REFUSED_FIRST_TOKENS.has(line.trim().split(/\s+/)[0]));
  assert.deepEqual(refused, []);
});

test("the young file stays and is not listed", () => {
  const { work, acceptance } = theSweep();
  assert.ok(existsSync(join(work, YOUNG_FILE)));
  assert.ok(!acceptance.includes(YOUNG_FILE));
  for (const path of OLD_FILES) assert.ok(!existsSync(join(work, path)), `${path} should have been swept`);
});

/** The declared command, run after `change` edits the checkout or the file, and every change undone afterwards. */
function commandAfter(change: (work: string, acceptancePath: string) => void): { code: number | null; out: string } {
  const { work, acceptancePath, acceptance } = theSweep();
  change(work, acceptancePath);
  try {
    return runLine(work, section(acceptance, "Acceptance")[0]);
  } finally {
    writeFileSync(join(work, acceptancePath), acceptance);
    rmSync(join(work, OLD_FILES[0]), { force: true });
  }
}

test("NEGATIVE: one swept file restored fails, naming it", () => {
  const run = commandAfter((work) => writeFileSync(join(work, OLD_FILES[0]), "back\n"));
  assert.equal(run.code, 1, run.out);
  assert.match(run.out, new RegExp(`'${OLD_FILES[0]}' still exists`));
});

test("NEGATIVE: an empty `## Swept` fails", () => {
  const run = commandAfter((work, file) => {
    const text = readFileSync(join(work, file), "utf8");
    writeFileSync(join(work, file), text.replace(/## Swept\n[\s\S]*?\n## Acceptance/, "## Swept\n\n## Acceptance"));
  });
  assert.equal(run.code, 1, run.out);
  assert.match(run.out, /lists no file/);
});

test("NEGATIVE: a listed path outside `.acceptance/` fails", () => {
  const run = commandAfter((work, file) => {
    const text = readFileSync(join(work, file), "utf8");
    writeFileSync(join(work, file), text.replace("## Swept\n\n", "## Swept\n\n- package.json\n"));
  });
  assert.equal(run.code, 1, run.out);
  assert.match(run.out, /'package\.json' is not a file directly under \.acceptance\//);
});

test("NEGATIVE: the acceptance file listing itself fails", () => {
  const run = commandAfter((work, file) => {
    const text = readFileSync(join(work, file), "utf8");
    writeFileSync(join(work, file), text.replace("## Swept\n\n", `## Swept\n\n- ${file}\n`));
  });
  assert.equal(run.code, 1, run.out);
  assert.match(run.out, /is this acceptance file itself/);
});

test("NEGATIVE: a missing acceptance file fails", () => {
  const run = runLine(theSweep().work, "node scripts/acceptance-sweep-gone.ts --file=.acceptance/no-such-file.md");
  assert.equal(run.code, 1, run.out);
  assert.match(run.out, /does not exist/);
});

// THE PARSER'S EDGES, called directly (the mutation reading on #5753 found them unpinned): each refusal below is the accepted list with
// ONE thing changed, and the first test is its positive control.
const ACCEPTED = "## What\n\nx\n\n## Swept\n\n- .acceptance/a.md\n* .acceptance/b.md\n\n## Acceptance\n\nnode x\n";

test("sweptPaths reads `-` and `*` bullets up to the next heading, and only under `## Swept`", () => {
  assert.deepEqual(sweptPaths(ACCEPTED), { ok: true, paths: [".acceptance/a.md", ".acceptance/b.md"] });
  assert.deepEqual(sweptPaths(ACCEPTED.replace("## Swept", "## Not Swept")), { ok: false, problem: "it has no `## Swept` section" });
  assert.deepEqual(sweptPaths(ACCEPTED.replace("## Swept", "## Swept files")), { ok: false, problem: "it has no `## Swept` section" });
  assert.deepEqual(sweptPaths(ACCEPTED.replace("## Swept", "see ## Swept")), { ok: false, problem: "it has no `## Swept` section" });
});

test("sweptPaths refuses a line under `## Swept` that is not one bullet naming one path, naming the line", () => {
  for (const line of ["- .acceptance/a.md extra", "x - .acceptance/a.md", ".acceptance/a.md", "text # not a heading"]) {
    const list = sweptPaths(ACCEPTED.replace("- .acceptance/a.md", line));
    assert.deepEqual(list, { ok: false, problem: `the \`## Swept\` line '${line}' is not one bullet naming one path` }, line);
  }
});

test("problemWith refuses a path that is not directly under `.acceptance/`, naming it", () => {
  const gone = () => false;
  assert.equal(problemWith({ path: ".acceptance/a.md", file: ".acceptance/self.md", exists: gone }), null, "control: a sweepable path that is gone");
  for (const path of ["x/.acceptance/a.md", ".acceptance/a.md.bak", ".acceptance/sub/a.md", ".acceptance/a.txt"]) {
    assert.equal(problemWith({ path, file: ".acceptance/self.md", exists: gone }), `'${path}' is not a file directly under .acceptance/`, path);
  }
  assert.equal(problemWith({ path: ".acceptance/self.md", file: "./.acceptance/self.md", exists: gone }),
    "'.acceptance/self.md' is this acceptance file itself, which the pull request adds");
});
