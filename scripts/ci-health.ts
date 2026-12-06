#!/usr/bin/env node
// @ts-check
// command: read CI health per repository against docs/ci-targets.json and, with --reading=<path>, write the board's weekly reading of it
//
// A TARGET NOBODY RE-READS IS DECORATION (chairman, 2026-10-03, #928, row #3212). The first reading was taken once, by
// hand; this makes the reading a schedule's work and puts the target beside the number. `.github/workflows/ci-health.yml`
// runs it weekly with the Actions job's own token, so the org's API pool is untouched.
//
// THE TABLE REACHES THE CHAIRMAN THROUGH THE BOARD, NOT THROUGH A GITHUB ISSUE (A11-548). #928 has been closed since 2026-09-12 and the
// chairman reads no GitHub issue, so a comment there reached nobody. `--reading=<path>` writes the week as a READING (version 1 of the
// contract in agent-org's `src/ticket-mode/readings/reading.ts`: name, period, cadenceDays, plain text, and the targets MISSED); the
// workflow publishes it as the `board-reading` artifact, and the agent-org board announces its text to the announcements channel once a
// week and raises a needs-attention item for a target missed two weeks running. Nothing here holds a chat token or posts anywhere.
//
// EVERY DEFINITION IS A PURE FUNCTION OVER A RUN LIST, so the test needs no network and a later reader gets the same
// number from the same runs. `main` only reads GitHub, hands the runs on, and posts what comes back.
//
// A PULL REQUEST IS A HEAD BRANCH, NOT `pull_requests[0]`. Measured 2026-10-03 on a11ign/a11ign: the runs endpoint left
// `pull_requests` EMPTY on 585 of 649 `pull_request` runs, so grouping by it would have dropped nine in ten. An event
// of `pull_request` has a pull request by construction, and its head branch (with the head repository, so two forks'
// `patch-1` are two) is the key the endpoint always fills.
//
// THE RUNS ENDPOINT IS CAPPED AT 1,000 RESULTS PER FILTERED SEARCH (docs.github.com, "List workflow runs"), and a week of
// a11ign's `ci.yml` is about 1,800. So the window is read one UTC day at a time, and a day that reports more than the
// cap is REFUSED rather than read short: a truncated list is a plausible number that is wrong.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { refuseUnknownFlags } from "@a11ign/screenreader-fleet/cli-flags";
import { toolExport } from "./agent-org-newest-tag.ts";
const { assertNoLeakInArgv, leakRefusalReason } = await toolExport("leak-patterns");

const REPO_ROOT = fileURLToPath(new URL("..", import.meta.url));
export const TARGETS_FILE = join(REPO_ROOT, "docs/ci-targets.json");
const MS_PER_SECOND = 1000;
const MS_PER_DAY = 86_400_000;
const WINDOW_DAYS = 7;
const PER_PAGE = 100;
const SEARCH_CAP = 1000;
const SHORT_SHA = 12;
const PERCENT = 100;
const MAX_GH_OUTPUT_BYTES = 67_108_864;

/** The roll-up job: it fails whenever any other job does, so counting it would put every red run under one name. */
export const AGGREGATE_JOB = "gate";
export const ROLL_UP_ONLY = "(only the roll-up `gate` failed)";
export const JOBS_NOT_READ = "(its jobs could not be read)";

export type Run = { id: number, event: string, conclusion: string | null, head_sha: string, head_branch: string, created_at: string, head_repository?: { full_name?: string } | null };
export type Target = { label: string, unit: "ratio" | "count" | "dollars", atLeast?: number, atMost?: number, below?: number, readBy?: string };
export type Targets = { workflow: string, repositories: string[], minimumPullRequests: number, targets: Record<string, Target> };
export type Verdict = "MET" | "MISSED" | "UNREAD";

// ---- the definitions: pure functions over a run list ---------------------------------------------------

/** A run that reached a verdict. A cancelled run did not: the author paid for it and learned nothing. @param {Run} run */
export const completed = (run: Run) => run.conclusion === "success" || run.conclusion === "failure";

/** @param {Run} a @param {Run} b */
const oldestFirst = (a: Run, b: Run) => a.created_at.localeCompare(b.created_at) || a.id - b.id;

/** @param {Run} run */
export const pullRequestKey = (run: Run) => `${run.head_repository?.full_name ?? ""}#${run.head_branch}`;

/**
 * The `pull_request` runs grouped by pull request, each group oldest first.
 * @param {Run[]} runs @returns {Run[][]}
 */
export function pullRequestGroups(runs: Run[]): Run[][] {
  /** @type {Map<string, Run[]>} */
  const groups: Map<string, Run[]> = new Map();
  for (const run of runs.filter((r) => r.event === "pull_request")) {
    const key = pullRequestKey(run);
    groups.set(key, [...(groups.get(key) ?? []), run]);
  }
  return [...groups.values()].map((group) => group.sort(oldestFirst));
}

/** @param {number} part @param {number} whole @returns {number | null} null, never 0, when there is nothing to divide by */
export const ratio = (part: number, whole: number): number | null => (whole === 0 ? null : part / whole);

/**
 * FIRST-RUN PASS RATE: of pull requests with at least one COMPLETED run, the share whose FIRST completed run was a
 * success. A cancelled run is not completed, so cancelled-then-green is a first-run pass and an only-cancelled pull
 * request is not in the denominator.
 * @param {Run[]} runs
 */
export function firstRunPassRate(runs: Run[]) {
  const firsts = pullRequestGroups(runs).map((group) => group.find(completed)).filter((run) => run !== undefined);
  const passed = firsts.filter((run) => run?.conclusion === "success").length;
  return { passed, counted: firsts.length, rate: ratio(passed, firsts.length) };
}

/**
 * MERGE-QUEUE FAILURE RATE: failed `merge_group` runs over those that completed. A `pull_request` run never enters it.
 * @param {Run[]} runs
 */
export function mergeQueueFailureRate(runs: Run[]) {
  const done = runs.filter((run) => run.event === "merge_group" && completed(run));
  const failed = done.filter((run) => run.conclusion === "failure").length;
  return { failed, completed: done.length, rate: ratio(failed, done.length) };
}

/**
 * CI RUNS PER PULL REQUEST, CANCELLED RUNS COUNTED (a cancelled run is one the author paid for). Also the chairman's
 * side figures: runs on a head an earlier run of the same pull request had already tested, and how many of those
 * were cancelled.
 * @param {Run[]} runs
 */
export function runsPerPullRequest(runs: Run[]) {
  const groups = pullRequestGroups(runs);
  const all = groups.flat();
  const repeats = groups.flatMap((group) => group.filter((run, i) => group.findIndex((r) => r.head_sha === run.head_sha) < i));
  return {
    runs: all.length,
    pullRequests: groups.length,
    perPullRequest: ratio(all.length, groups.length),
    cancelled: all.filter((run) => run.conclusion === "cancelled").length,
    failed: all.filter((run) => run.conclusion === "failure").length,
    alreadyTestedHead: repeats.length,
    alreadyTestedHeadCancelled: repeats.filter((run) => run.conclusion === "cancelled").length,
  };
}

/** A failed job's name as the table says it: a reusable workflow's `ts / run` is the caller's `ts`. @param {string} name */
const jobLabel = (name: string) => name.split(" / ")[0];

/**
 * WHICH JOB FAILED, per failed run. A run is counted ONCE, under the set of jobs that failed in it, so the
 * combinations sum to the failed-run count they are printed beside (a breakdown that does not add up is the figure
 * nobody checks). `byJob` answers the other question, how many runs each job failed in, and does NOT sum: a run can
 * fail several. `failedJobs: null` is a run whose jobs were not read, never an empty set.
 * @param {{ id: number, failedJobs: string[] | null }[]} failedRuns
 */
export function failedJobBreakdown(failedRuns: { id: number; failedJobs: string[] | null; }[]) {
  /** @type {Map<string, number>} */ const byCombination: Map<string, number> = new Map();
  /** @type {Map<string, number>} */ const byJob: Map<string, number> = new Map();
  const bump = (/** @type {Map<string, number>} */ map: Map<string, number>, /** @type {string} */ key: string) => map.set(key, (map.get(key) ?? 0) + 1);
  for (const { failedJobs } of failedRuns) {
    const names = [...new Set((failedJobs ?? []).map(jobLabel).filter((name) => name !== AGGREGATE_JOB))].sort();
    for (const name of names) bump(byJob, name);
    bump(byCombination, failedJobs === null ? JOBS_NOT_READ : names.join(" + ") || ROLL_UP_ONLY);
  }
  const ranked = (/** @type {Map<string, number>} */ map: Map<string, number>) =>
    [...map].map(([jobs, runs]) => ({ jobs, runs })).sort((a, b) => b.runs - a.runs || a.jobs.localeCompare(b.jobs));
  const combinations = ranked(byCombination);
  return { failedRuns: failedRuns.length, combinations, byJob: ranked(byJob), summed: combinations.reduce((n, c) => n + c.runs, 0) };
}

// ---- the verdict ---------------------------------------------------------------------------------------

/**
 * MET, MISSED or UNREAD, never blank. UNREAD when there is no value or too little behind it to be a rate.
 * @param {{ value: number | null, target: Target, enough: boolean }} input
 * @returns {Verdict}
 */
export function verdictOf({ value, target, enough }: { value: number | null; target: Target; enough: boolean; }): Verdict {
  if (value === null || !enough) return "UNREAD";
  if (target.atLeast !== undefined) return value >= target.atLeast ? "MET" : "MISSED";
  if (target.atMost !== undefined) return value <= target.atMost ? "MET" : "MISSED";
  if (target.below !== undefined) return value < target.below ? "MET" : "MISSED";
  throw new Error(`ci-health: target "${target.label}" names none of atLeast, atMost, below.`);
}

/** @param {number} n @param {Target["unit"]} unit */
function formatValue(n: number, unit: Target["unit"]) {
  if (unit === "ratio") return `${(n * PERCENT).toFixed(1)}%`;
  return unit === "dollars" ? `$${n.toFixed(2)}` : String(Number(n.toFixed(1)));
}

/** The target as the table words it, from the file's own fields. @param {Target} target */
export function targetText(target: Target) {
  if (target.atLeast !== undefined) return `at least ${formatValue(target.atLeast, target.unit)}`;
  if (target.atMost !== undefined) return `at most ${formatValue(target.atMost, target.unit)}`;
  return `under ${formatValue(target.below as number, target.unit)}`;
}

/** @param {unknown} parsed @returns {Targets} the file, refused when a target names no bound */
export function targetsFrom(parsed: unknown): Targets {
  const targets = parsed as Targets;
  for (const target of Object.values(targets.targets)) verdictOf({ value: 0, target, enough: true });
  return targets;
}

// ---- one repository's reading --------------------------------------------------------------------------

export type Row = { key: string, measure: string, target: string, reading: string, count: string, verdict: Verdict };

/** @param {{ key: string, target: Target, value: number | null, enough: boolean, count: string }} input @returns {Row} */
function rowOf({ key, target, value, enough, count }: { key: string; target: Target; value: number | null; enough: boolean; count: string; }): Row {
  return {
    key, measure: target.label, target: targetText(target),
    reading: value === null ? "no reading" : formatValue(value, target.unit),
    count, verdict: verdictOf({ value, target, enough }),
  };
}

/** The two targets another row measures, printed rather than left out so the table is the whole target set. @param {Target} target @returns {Row} */
const notReadHere = (key: string, target: Target): Row => ({
  key, measure: target.label, target: targetText(target), reading: "not read here",
  count: `read by ${target.readBy ?? "another row"}`, verdict: "UNREAD",
});

/**
 * One repository's table rows, breakdown and the counts every figure came from.
 * @param {{ repository: string, runs: Run[], failedRuns: { id: number, event: string, failedJobs: string[] | null }[], targets: Targets }} input
 */
export function readRepository({ repository, runs, failedRuns, targets }: { repository: string; runs: Run[]; failedRuns: { id: number; event: string; failedJobs: string[] | null; }[]; targets: Targets; }) {
  const t = targets.targets;
  const first = firstRunPassRate(runs);
  const queue = mergeQueueFailureRate(runs);
  const per = runsPerPullRequest(runs);
  const enoughPullRequests = per.pullRequests >= targets.minimumPullRequests;
  const enoughQueueRuns = queue.completed >= targets.minimumPullRequests;
  const rows = [
    rowOf({ key: "firstRunPassRate", target: t.firstRunPassRate, value: first.rate, enough: enoughPullRequests,
      count: `${first.passed} of ${first.counted} pull requests with a completed run passed first (${per.pullRequests} pull requests in the window)` }),
    rowOf({ key: "mergeQueueFailureRate", target: t.mergeQueueFailureRate, value: queue.rate, enough: enoughQueueRuns,
      count: `${queue.failed} of ${queue.completed} completed merge_group runs failed` }),
    rowOf({ key: "ciRunsPerPullRequest", target: t.ciRunsPerPullRequest, value: per.perPullRequest, enough: enoughPullRequests,
      count: `${per.runs} pull_request runs over ${per.pullRequests} pull requests (${per.cancelled} cancelled, ${per.failed} failed)` }),
    notReadHere("callsPerMergedPullRequest", t.callsPerMergedPullRequest),
    notReadHere("dollarsPerMergedPullRequest", t.dollarsPerMergedPullRequest),
  ];
  const ofEvent = (/** @type {string} */ event: string) => failedJobBreakdown(failedRuns.filter((run) => run.event === event));
  return { repository, rows, per, queueCompleted: queue.completed, minimum: targets.minimumPullRequests,
    breakdowns: { pull_request: ofEvent("pull_request"), merge_group: ofEvent("merge_group") } };
}

// ---- the comment ---------------------------------------------------------------------------------------

/** @param {{ date: string }} week */
export const commentHeading = ({ date }: { date: string; }) => `## CI health, week of ${date}`;

/** @param {Row} row */
const rowLine = (row: Row) => `| ${row.measure} | ${row.target} | ${row.reading} | ${row.count} | **${row.verdict}** |`;

/** @param {ReturnType<typeof failedJobBreakdown>} breakdown @param {string} event */
function breakdownLines(breakdown: ReturnType<typeof failedJobBreakdown>, event: string) {
  if (breakdown.failedRuns === 0) return [`Failed \`${event}\` runs: 0.`];
  return [
    `Failed \`${event}\` runs by failed job (the roll-up \`${AGGREGATE_JOB}\` left out; a run is counted once, under the set that failed in it):`,
    "", "| Failed job(s) | Runs |", "|---|---|",
    ...breakdown.combinations.map((c) => `| ${c.jobs} | ${c.runs} |`),
    `| **Total** | **${breakdown.summed}** (of ${breakdown.failedRuns} failed runs) |`, "",
    `Runs each job failed in (a run can fail several, so this does not sum): ${breakdown.byJob.map((j) => `${j.jobs} ${j.runs}`).join(", ") || "none"}.`,
  ];
}

/** @param {ReturnType<typeof readRepository>} reading */
function repositorySection(reading: ReturnType<typeof readRepository>) {
  const { per } = reading;
  return [
    `### ${reading.repository}`, "",
    "| Measure | Target | Reading | Count it came from | Verdict |", "|---|---|---|---|---|",
    ...reading.rows.map(rowLine), "",
    `Runs on a head an earlier run of the same pull request had already tested: ${per.alreadyTestedHead} of ${per.runs}, ${per.alreadyTestedHeadCancelled} of them cancelled.`,
    ...(per.pullRequests < reading.minimum ? [`UNREAD above: ${per.pullRequests} pull requests is under the ${reading.minimum} a rate needs.`] : []),
    "", ...breakdownLines(reading.breakdowns.pull_request, "pull_request"),
    "", ...breakdownLines(reading.breakdowns.merge_group, "merge_group"), "",
  ].join("\n");
}

/**
 * THE COMMENT: a reading is a moment, so it names its window, the commit of this script and the rate-limit header it saw.
 * @param {{ date: string, window: { since: string, until: string }, commit: string, rateLimit: string,
 *   readings: ReturnType<typeof readRepository>[] }} input
 */
export function renderComment({ date, window, commit, rateLimit, readings }: {
        date: string; window: { since: string; until: string; }; commit: string; rateLimit: string;
        readings: ReturnType<typeof readRepository>[];
    }) {
  return [
    commentHeading({ date }), "",
    `Window: runs of \`ci.yml\` created from ${window.since} to ${window.until} (UTC, end exclusive). Script: \`scripts/ci-health.ts\` at \`${commit}\`. Rate limit seen: ${rateLimit}.`,
    "Definitions and targets: `docs/ci-targets.json`. A reading is a moment, and every figure is beside the count it came from.", "",
    ...readings.map(repositorySection),
  ].join("\n");
}

// ---- the reading the board announces ---------------------------------------------------------------------

/** The reading's name, title and cadence: the board keys its announcement and its run of misses by the name, and heads the message `<title>, week of <period>`. */
export const READING_NAME = "ci-health";
export const READING_TITLE = "CI health";
export const READING_CADENCE_DAYS = WINDOW_DAYS;
const READING_SCHEMA = 1;

/** What a reading is made of, besides the fields every reading shares. */
export type ReadingBody = { name: string, title: string, period: string, cadenceDays: number, text: string, misses: { id: string, label: string, value: string, target: string }[] };

/** THE ONE PLACE A READING IS ASSEMBLED, for this script and for `token-cost.ts`: version 1 of the contract, whose `schema` is not the caller's to say. @param {ReadingBody} body */
export const readingOf = (body: ReadingBody) => ({ schema: READING_SCHEMA, ...body });

/**
 * A reading as the text that leaves this repository, after the leak check the old comment's body had: it is an artifact the board reads, or a file `agent-org reading:put` copies.
 * @param {unknown} reading @returns {string}
 */
export function readingJson(reading: unknown): string {
  const text = `${JSON.stringify(reading, null, 2)}\n`;
  const leak = leakRefusalReason(text);
  if (leak) throw new Error(leak);
  return text;
}

/** One target's line of the reading: the label, the value, the target and the verdict, which a chat shows as it is (no table). @param {Row} row */
const readingLine = (row: Row) => `${row.measure}: ${row.reading} (target ${row.target}) ${row.verdict}`;

/**
 * THE READING'S TEXT: plain text, one line per repository per target, then the window and the commit. A chat shows a markdown table's pipes as
 * pipes, so `renderComment`'s table is not sent; the board adds the title and the closing line, so neither is written here.
 * @param {{ window: { since: string, until: string }, commit: string, readings: ReturnType<typeof readRepository>[] }} input
 */
export function renderReadingText({ window, commit, readings }: { window: { since: string; until: string; }; commit: string; readings: ReturnType<typeof readRepository>[]; }) {
  return [
    `Runs of ci.yml created from ${window.since} to ${window.until} (UTC, end exclusive), read by scripts/ci-health.ts at ${commit}.`,
    ...readings.flatMap((reading) => ["", reading.repository, ...reading.rows.map(readingLine)]),
  ].join("\n");
}

/**
 * The targets MISSED in this reading, and only those: an UNREAD target (too little behind it, or read by another row) is not a miss, and must not
 * start or continue a run of two. `id` names the target for good, so the board finds the same target in two weeks.
 * @param {ReturnType<typeof readRepository>[]} readings
 */
export function missesOf(readings: ReturnType<typeof readRepository>[]) {
  return readings.flatMap((reading) => reading.rows.filter((row) => row.verdict === "MISSED").map((row) => ({
    id: `${reading.repository} ${row.key}`, label: `${reading.repository}: ${row.measure}`, value: row.reading, target: row.target,
  })));
}

/**
 * THE READING, version 1 of agent-org's contract: the period is the window's first UTC day, so a second slot of the same Monday is the same period and the board announces it once.
 * @param {{ date: string, window: { since: string, until: string }, commit: string, readings: ReturnType<typeof readRepository>[] }} input
 */
export function renderReading({ date, window, commit, readings }: { date: string; window: { since: string; until: string; }; commit: string; readings: ReturnType<typeof readRepository>[]; }) {
  return readingOf({
    name: READING_NAME, title: READING_TITLE, period: date, cadenceDays: READING_CADENCE_DAYS,
    text: renderReadingText({ window, commit, readings }), misses: missesOf(readings),
  });
}

// ---- the window ----------------------------------------------------------------------------------------

/** @param {Date} date @returns {string} `YYYY-MM-DD` */
const dayOf = (date: Date): string => date.toISOString().slice(0, "YYYY-MM-DD".length);

/**
 * The seven whole UTC days before `now`'s day, which is what makes a Monday run read Monday to Sunday and a re-run the same week.
 * @param {Date} now @returns {{ since: string, until: string }}
 */
export function weeklyWindow(now: Date): { since: string; until: string; } {
  const until = new Date(`${dayOf(now)}T00:00:00Z`);
  return { since: `${dayOf(new Date(until.getTime() - WINDOW_DAYS * MS_PER_DAY))}T00:00:00Z`, until: until.toISOString().replace(".000", "") };
}

/**
 * One `created=<start>..<end>` filter per UTC day the window touches, because one filter returns at most 1,000 runs.
 * @param {{ since: string, until: string }} window @returns {string[]}
 */
export function daySlices({ since, until }: { since: string; until: string; }): string[] {
  const slices = [];
  for (let day = new Date(since); day < new Date(until); day = new Date(day.getTime() + MS_PER_DAY)) {
    const last = new Date(day.getTime() + MS_PER_DAY - MS_PER_SECOND);
    slices.push(`${day.toISOString().replace(".000", "")}..${last.toISOString().replace(".000", "")}`);
  }
  return slices;
}

/** The slices read whole days, so the window's exact edges are applied here. @param {Run[]} runs @param {{ since: string, until: string }} window */
export const inWindow = (runs: Run[], { since, until }: { since: string; until: string; }) =>
  runs.filter((run) => run.created_at >= since && run.created_at < until);

/** The fields of a GitHub API body this script reads: the workflow-runs list and a run's jobs. */
export type ApiBody = { total_count: number, workflow_runs: Run[], jobs: { conclusion: string | null, name: string }[] };

/** @param {string} text a `gh api -i` response @returns {{ headers: Map<string, string>, body: unknown }} the body is whatever JSON GitHub sent; `ghGet` names its shape */
export function parseInclude(text: string): { headers: Map<string, string>; body: unknown; } {
  const split = text.search(/\r?\n\r?\n/);
  const head = text.slice(0, split).split(/\r?\n/).slice(1);
  const headers = new Map(head.map((line) => [line.slice(0, line.indexOf(":")).toLowerCase(), line.slice(line.indexOf(":") + 1).trim()]));
  return { headers, body: JSON.parse(text.slice(split).trim() || "null") };
}

// ---- reading GitHub and writing the reading ------------------------------------------------------------

/** @type {string} the last rate-limit header any call saw: the lowest remaining, since each call can only lower it */
let rateLimitSeen: string = "no call made";

/** @param {string[]} args @returns {string} */
const gh = (args: string[]): string => {
  assertNoLeakInArgv("gh", args); // #1053: a body this script sends is checked where it is spawned, as every tracker writer's is
  return execFileSync("gh", args, { encoding: "utf8", cwd: REPO_ROOT, maxBuffer: MAX_GH_OUTPUT_BYTES });
};

/** One real call, so the rate-limit header is read off it (`gh api rate_limit` is a broken gauge, gh-api-budget.md). The caller names the body's shape. @param {string} path */
function ghGet<Body = ApiBody>(path: string): Body {
  const { headers, body } = parseInclude(gh(["api", "-i", path]));
  rateLimitSeen = `X-Ratelimit-Remaining ${headers.get("x-ratelimit-remaining")} of ${headers.get("x-ratelimit-limit")}, resource ${headers.get("x-ratelimit-resource")}, as of the last read`;
  return body as Body;
}

/** @param {string} repository @param {string} workflow @param {string} slice @returns {Run[]} */
function readSlice(repository: string, workflow: string, slice: string): Run[] {
  const base = `repos/${repository}/actions/workflows/${workflow}/runs?per_page=${PER_PAGE}&created=${slice}`;
  /** @type {Run[]} */ const runs: Run[] = [];
  for (let page = 1; ; page += 1) {
    const body = ghGet(`${base}&page=${page}`);
    if (body.total_count > SEARCH_CAP) throw new Error(`ci-health: ${repository} ${slice} holds ${body.total_count} runs, over the ${SEARCH_CAP} the endpoint returns; refusing a short list.`);
    runs.push(...body.workflow_runs);
    if (page * PER_PAGE >= body.total_count) return runs;
  }
}

/** @param {string} repository @param {string} workflow @param {{ since: string, until: string }} window @returns {Run[]} */
function readRuns(repository: string, workflow: string, window: { since: string; until: string; }): Run[] {
  const byId = new Map(daySlices(window).flatMap((slice) => readSlice(repository, workflow, slice)).map((run) => [run.id, run]));
  return inWindow([...byId.values()], window);
}

/** The jobs that failed in one run, or null when they could not be read, which is not the same as none. @param {string} repository @param {number} id */
function readFailedJobs(repository: string, id: number) {
  try {
    const body = ghGet(`repos/${repository}/actions/runs/${id}/jobs?per_page=${PER_PAGE}`);
    return body.jobs.filter((job) => job.conclusion === "failure").map((job) => job.name);
  } catch (error) {
    process.stderr.write(`ci-health: jobs of run ${id} unread: ${error instanceof Error ? error.message : error}\n`);
    return null;
  }
}

/** @param {string} repository @param {Targets} targets @param {{ since: string, until: string }} window */
function readOne(repository: string, targets: Targets, window: { since: string; until: string; }) {
  const runs = readRuns(repository, targets.workflow, window);
  const failedRuns = runs.filter((run) => run.conclusion === "failure")
    .map((run) => ({ id: run.id, event: run.event, failedJobs: readFailedJobs(repository, run.id) }));
  return readRepository({ repository, runs, failedRuns, targets });
}

/** The commit this script ran at: the run's own. A local run has none and says so, rather than guessing from a checkout. */
const scriptCommit = () => process.env.GITHUB_SHA?.slice(0, SHORT_SHA) ?? "unknown (GITHUB_SHA unset, a local run)";

/** Write the reading to `file`, its folder made. @param {unknown} reading @param {string} file */
export function writeReading(reading: unknown, file: string) {
  const text = readingJson(reading);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

/** @param {string} flag @returns {string | undefined} `--flag=value` from argv */
const flagValue = (flag: string): string | undefined => process.argv.slice(2).find((arg) => arg.startsWith(`${flag}=`))?.slice(flag.length + 1);

/** @returns {{ since: string, until: string }} the week before today, unless `--since=DATE` and `--until=ISO-UTC` say otherwise (a reconciliation reads an arbitrary window) */
function windowFromArgv(): { since: string; until: string; } {
  const week = weeklyWindow(new Date());
  const since = flagValue("--since");
  return { since: since ? `${since}T00:00:00Z` : week.since, until: flagValue("--until") ?? week.until };
}

function main() {
  refuseUnknownFlags(["--since=", "--until=", "--reading="], { entry: import.meta.url, command: "node scripts/ci-health.ts" });
  const targets = targetsFrom(JSON.parse(readFileSync(TARGETS_FILE, "utf8")));
  const window = windowFromArgv();
  const readings = targets.repositories.map((repository) => readOne(repository, targets, window));
  const date = window.since.slice(0, "YYYY-MM-DD".length);
  const commit = scriptCommit();
  process.stdout.write(`${renderComment({ date, window, commit, rateLimit: rateLimitSeen, readings })}\n`);
  const file = flagValue("--reading");
  if (file === undefined) return;
  writeReading(renderReading({ date, window, commit, readings }), file);
  process.stdout.write(`ci-health: wrote the reading for the week of ${date} to ${file}.\n`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ? realpathSync(process.argv[1]) : "").href) {
  main();
}
