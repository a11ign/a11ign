// no-token: fetch -- the exchange, the revoke and the run read are all made through an injected fake; nothing reaches GitHub or Octo STS.
/**
 * A11-877: `scripts/octo-sts-exchange.ts` ends in `token` or `not-checked`, and `scripts/ruleset-not-checked-reading.ts` turns the latter into the
 * reading whose miss the board raises on the second night. The three cases the ticket names (a refusal, an outage, a success) run through `main`.
 */
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { problemWithReading } from "./reading-contract-fixture.ts";

const sts = await import("../../../scripts/octo-sts-exchange.ts");
const night = await import("../../../scripts/ruleset-not-checked-reading.ts");

const REFUSAL_BODY = '{"code":7, "message":"token exchange failure (StatusUnprocessableEntity)", "details":[]}';
const TOKEN = "ghs_secretSecretSecret";
const CLAIMS = { sub: "repo:x:ref:refs/heads/main", ref: "refs/heads/main", job_workflow_ref: "x/nightly.yml@refs/heads/main", actor: "someone" };
const JWT = `head.${Buffer.from(JSON.stringify(CLAIMS)).toString("base64url")}.signature`;
const ARGV = ["--scope=a11ign", "--identity=nightly-ruleset-read-org"];

type Answer = Response | Error;
const answer = (status: number, body: string) => new Response(body, { status });
const success = () => answer(200, JSON.stringify({ token: TOKEN }));

const identity = () => answer(200, JSON.stringify({ value: JWT }));

/** Runs `main` against a fake service that gives `answers` in turn (the last one repeats); returns what it left behind. */
async function runExchange(answers: (() => Answer)[], argv = ARGV, extraEnv: Record<string, string | undefined> = {}, idAnswer: () => Answer = identity) {
  const dir = mkdtempSync(join(tmpdir(), "octo-"));
  const env = {
    ACTIONS_ID_TOKEN_REQUEST_URL: "https://actions.invalid/token?v=1", ACTIONS_ID_TOKEN_REQUEST_TOKEN: "bearer",
    GITHUB_OUTPUT: join(dir, "output"), GITHUB_STEP_SUMMARY: join(dir, "summary"), ...extraEnv,
  };
  const calls: { url: string; init?: RequestInit }[] = [];
  const log: string[] = [];
  const waits: number[] = [];
  let exchanges = 0;
  const fetch = async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    if (url.startsWith("https://actions.invalid/")) return idAnswer() as Response;
    const next = answers[Math.min(exchanges++, answers.length - 1)]();
    if (next instanceof Error) throw next;
    return next;
  };
  const read = (name: string) => { try { return readFileSync(join(dir, name), "utf8"); } catch { return ""; } };
  try {
    const code = await sts.main(argv, { env, fetch, sleep: async (ms) => { waits.push(ms / 1000); }, log: (line) => log.push(line) });
    return { code, calls, log, waits, output: read("output"), summary: read("summary") };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("a refusal: five attempts, longer waits, not-checked with the whole message and the hint, and exit 0", async () => {
  const { code, waits, output, log, summary, calls } = await runExchange([() => answer(403, REFUSAL_BODY)]);
  assert.equal(code, 0);
  assert.deepEqual(waits, [30, 60, 120, 240]);
  assert.equal(output, `state=not-checked\ncause=refusal\nmessage=403 ${REFUSAL_BODY}\n`);
  assert.equal(log.filter((line) => line.includes(`(refusal): 403 ${REFUSAL_BODY}`)).length, 5);
  const warning = log.find((line) => line.startsWith("::warning "));
  assert.match(warning ?? "", /NOT CHECKED \(refusal\).*StatusUnprocessableEntity.*still exists in the organisation/);
  assert.match(summary, /NOT CHECKED: refusal[\s\S]*StatusUnprocessableEntity[\s\S]*still exists in the organisation/);
  assert.equal(calls.filter((call) => call.url.includes("audience=octo-sts.dev")).length, 5, "a fresh identity token each attempt");
  assert.equal(calls[1].url, "https://octo-sts.dev/sts/exchange?scope=a11ign&scopes=a11ign&identity=nightly-ruleset-read-org");
  assert.ok(calls[1].init?.signal, "each request is under the attempt's timeout");
});

test("an outage: a 503, a 429, a timeout, a network error, a non-JSON body, another code and a 200 without a token", async () => {
  const outages: (() => Answer)[] = [
    () => answer(503, '{"code":7}'), () => answer(429, '{"code":7}'), () => new DOMException("The operation timed out", "TimeoutError") as Error,
    () => new TypeError("fetch failed"), () => answer(403, "<html>\n::error::no\n</html>"), () => answer(403, '{"code":14}'), () => answer(200, '{"message":"x"}'),
  ];
  for (const [at, outage] of outages.entries()) {
    const { code, output, log } = await runExchange([outage]);
    assert.equal(code, 0, `case ${at}`);
    assert.match(output, /^state=not-checked\ncause=outage\nmessage=[^\n]+\n$/, `case ${at}`);
    assert.ok(log.every((line) => !line.includes("\n")), `case ${at}: a body cannot start a line of its own`);
  }
});

test("a 2xx that is not a usable token is never echoed, anywhere", async () => {
  for (const body of [JSON.stringify({ token: `${TOKEN}\n` }), JSON.stringify({ access_token: TOKEN }), `{"token":"${TOKEN}`]) {
    const { output, log, summary } = await runExchange([() => answer(200, body)]);
    assert.ok(![output, summary, ...log].join("\n").includes(TOKEN), body);
    assert.match(output, /cause=outage\nmessage=200 without a token\n/);
  }
  const said = await runExchange([() => answer(200, '{"message":"no such policy"}')]);
  assert.match(said.output, /message=200 without a token: no such policy\n/);
});

test("the log names the claims a policy matches on and the token's hash, never the identity token", async () => {
  const log = (await runExchange([success])).log.join("\n");
  assert.ok(log.includes(JSON.stringify({ sub: CLAIMS.sub, ref: CLAIMS.ref, job_workflow_ref: CLAIMS.job_workflow_ref })));
  assert.ok(!log.includes("someone") && !log.includes(JWT));
  assert.match(log, /token sha256: [0-9a-f]{64}/);
});

test("a huge answer is logged whole and handed on cut", async () => {
  const { output, log } = await runExchange([() => answer(503, "x".repeat(200_000))]);
  assert.ok(output.length < 2100 && output.includes(" [cut]\n"));
  assert.ok(log.some((line) => line.length > 200_000));
});

test("GitHub giving no identity token is an outage that says why, and Octo STS is never called", async () => {
  const cases: [() => Answer, string][] = [
    [() => answer(500, "oidc down"), "HTTP 500 oidc down"],
    [() => answer(200, '{"value":""}'), "HTTP 200 without a value"],
    [() => answer(200, '{"value":5}'), "HTTP 200 without a value"],
  ];
  for (const [idAnswer, said] of cases) {
    const { output, calls } = await runExchange([success], ARGV, {}, idAnswer);
    assert.equal(output, `state=not-checked\ncause=outage\nmessage=GitHub's identity token: ${said}\n`);
    assert.ok(!calls.some((call) => call.url.startsWith("https://octo-sts.dev/")));
  }
});

test("a token with a space in it is no token, and a message that is not GitHub's 422 gets no hint", async () => {
  const spaced = await runExchange([() => answer(200, '{"token":"two words"}')]);
  assert.match(spaced.output, /^state=not-checked\ncause=outage\n/);
  const plain = await runExchange([() => answer(403, '{"code":7,"message":"no policy"}')]);
  assert.ok(!plain.log.join("\n").includes("still exists") && !plain.summary.includes("still exists"));
});

test("run as a command: bad arguments and an unknown flag exit 2, a revoke with no token warns and exits 0", () => {
  const script = fileURLToPath(new URL("../../../scripts/octo-sts-exchange.ts", import.meta.url));
  const run = (...args: string[]) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8", env: { PATH: process.env.PATH } });
  assert.equal(run("--scope=a11ign").status, 2);
  assert.match(run("--scop=a11ign").stderr, /--scop/);
  assert.equal(run("--scop=a11ign").status, 2);
  const broken = run(...ARGV);
  assert.equal(broken.status, 1, "a job with no id-token permission is red");
  assert.match(broken.stderr, /id-token: write/);
  const revoke = run("--revoke");
  assert.equal(revoke.status, 0, revoke.stderr);
  assert.match(revoke.stdout, /^::warning::.*nothing to revoke/);
});

test("a revoke with no token asks GitHub nothing", async () => {
  const { code, calls } = await runExchange([success], ["--revoke"]);
  assert.equal(code, 0);
  assert.deepEqual(calls, []);
});

test("the reading is refused, with nothing fetched or written, when any one of its inputs is missing", async () => {
  const dir = mkdtempSync(join(tmpdir(), "octo-reading-"));
  const file = join(dir, "reading.json");
  const flags = [`--reading=${file}`];
  const missing: [string[], Record<string, string | undefined>][] = [[[], RUN_ENV]];
  for (const name of ["CAUSE", "MESSAGE", "GITHUB_REPOSITORY", "GITHUB_RUN_ID", "GITHUB_SERVER_URL"]) missing.push([flags, { ...RUN_ENV, [name]: "" }]);
  try {
    for (const [argv, env] of missing) {
      const world = { env, fetch: async () => assert.fail("nothing is fetched"), now: () => new Date(), log: () => {} };
      assert.equal(await night.main(argv, world), 2);
      assert.ok(!existsSync(file));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the reading script run as a command: no --reading exits 2, and so does an unknown flag, which it names", () => {
  const script = fileURLToPath(new URL("../../../scripts/ruleset-not-checked-reading.ts", import.meta.url));
  const run = (...args: string[]) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
  const bare = run();
  assert.equal(bare.status, 2, bare.stderr);
  assert.match(bare.stdout, /needs --reading=<path>/);
  const unknown = run("--readin=x");
  assert.equal(unknown.status, 2);
  assert.match(unknown.stderr, /--readin/);
});

test("the last attempt decides the cause", async () => {
  const { output } = await runExchange([() => answer(403, REFUSAL_BODY), () => answer(403, REFUSAL_BODY), () => answer(403, REFUSAL_BODY), () => answer(403, REFUSAL_BODY), () => answer(502, "bad gateway")]);
  assert.match(output, /cause=outage\nmessage=502 bad gateway\n/);
});

test("a success: at the first attempt, or after two failures; the token is masked first and printed nowhere else", async () => {
  for (const answers of [[success], [() => answer(503, "x"), () => answer(403, REFUSAL_BODY), success]]) {
    const { code, output, log, waits, summary } = await runExchange(answers);
    assert.equal(code, 0);
    assert.equal(output, `state=token\ntoken=${TOKEN}\n`);
    assert.deepEqual(waits, [30, 60].slice(0, answers.length - 1));
    assert.deepEqual(log.filter((line) => line.includes(TOKEN)), [`::add-mask::${TOKEN}`]);
    assert.ok(!log.some((line) => line.startsWith("::warning")) && summary === "");
  }
});

test("a broken job is not 'not checked': missing id-token variables throw, bad arguments exit 2", async () => {
  await assert.rejects(runExchange([success], ARGV, { ACTIONS_ID_TOKEN_REQUEST_URL: undefined }), /id-token: write/);
  await assert.rejects(runExchange([success], ARGV, { ACTIONS_ID_TOKEN_REQUEST_TOKEN: "" }), /id-token: write/);
  const bad = await runExchange([success], ["--scope=a11ign"]);
  assert.equal(bad.code, 2);
  assert.deepEqual(bad.calls, []);
});

test("the revoke deletes the installation token, and a failed one warns without failing the job", async () => {
  const revoked = await runExchange([() => new Response(null, { status: 204 })], ["--revoke"], { OCTO_TOKEN: TOKEN });
  assert.equal(revoked.code, 0);
  assert.equal(revoked.calls[0].url, "https://api.github.com/installation/token");
  assert.equal(revoked.calls[0].init?.method, "DELETE");
  assert.ok(!revoked.log.join("\n").includes(TOKEN));
  assert.deepEqual(revoked.log, ["octo-sts-exchange: the token was revoked."]);
  for (const failure of [() => answer(401, "no"), () => new TypeError("fetch failed")]) {
    const { code, log } = await runExchange([failure], ["--revoke"], { OCTO_TOKEN: TOKEN });
    assert.equal(code, 0);
    assert.match(log.join("\n"), /^::warning::/);
  }
});

const RUN_ENV = { CAUSE: "refusal", MESSAGE: `403 ${REFUSAL_BODY}`, GITHUB_REPOSITORY: "a11ign/a11ign", GITHUB_RUN_ID: "7", GITHUB_SERVER_URL: "https://github.com", GITHUB_TOKEN: "t" };

async function writtenReading(fetch: (url: string) => Promise<Response>) {
  const dir = mkdtempSync(join(tmpdir(), "octo-reading-"));
  const file = join(dir, "reading", "reading.json");
  try {
    const code = await night.main([`--reading=${file}`], { env: RUN_ENV, fetch, now: () => new Date("2026-12-23T08:00:00Z"), log: () => {} });
    assert.equal(code, 0);
    return JSON.parse(readFileSync(file, "utf8"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("the reading is one the board accepts, with one miss, the message, the hint and the run's link", async () => {
  const reading = await writtenReading(async () => answer(200, '{"created_at":"2026-12-15T01:40:00Z"}'));
  assert.equal(problemWithReading(reading), null);
  assert.equal(reading.name, "nightly-ruleset-read");
  assert.equal(reading.cadenceDays, 1);
  assert.equal(reading.period, "2026-12-14");
  assert.deepEqual(reading.misses, [{ id: "ruleset-read", label: "Nightly ruleset check", value: "not checked: refusal", target: "checked every night" }]);
  for (const part of ["refusal", REFUSAL_BODY, "still exists in the organisation", "https://github.com/a11ign/a11ign/actions/runs/7"]) assert.ok(reading.text.includes(part), part);
});

test("an unreadable run falls back to the current time, and a huge message still makes a reading", async () => {
  assert.equal((await writtenReading(async () => answer(403, "{}"))).period, "2026-12-23");
  const huge = night.notCheckedReading({ cause: "outage", message: "x".repeat(10_000), runUrl: "u", createdAt: new Date() });
  assert.equal(problemWithReading(huge), null);
});

test("two late nights, a calendar day apart in dates, get consecutive periods", () => {
  assert.equal(night.periodOf(new Date("2026-12-13T21:33:00Z")), "2026-12-13");
  assert.equal(night.periodOf(new Date("2026-12-15T01:40:00Z")), "2026-12-14");
  assert.equal(night.periodOf(new Date("2026-12-15T06:16:59Z")), "2026-12-14", "the slot turns at 06:17, not before");
  assert.equal(night.periodOf(new Date("2026-12-15T06:17:00Z")), "2026-12-15");
});
