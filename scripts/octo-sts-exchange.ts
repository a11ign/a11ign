#!/usr/bin/env node
// @ts-check
// command: swap a workflow's identity for an Octo STS token, or say "not checked" (refusal or outage) when none comes; --revoke revokes it
// NO TOKEN IS A STATE OF ITS OWN, NOT A FAILURE (A11-877). `octo-sts/action` retried for about 17 seconds, could not hand its error to a later
// step, and left the job red when no token came, which read as a failed product check. This makes the same exchange, waits longer, and ends in
// `token` or `not-checked`; the latter carries the cause and the service's whole answer. A broken job (no `id-token` permission, bad arguments)
// still exits 1. Node built-ins and `cli-flags.ts` only, so it runs before anything is installed.
import { createHash } from "node:crypto";
import { appendFileSync, realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { refuseUnknownFlags } from "./cli-flags.ts";

const EXCHANGE_URL = "https://octo-sts.dev/sts/exchange";
const AUDIENCE = "octo-sts.dev";
const REVOKE_URL = "https://api.github.com/installation/token";
const MS_PER_SECOND = 1000;
/** The waits between attempts, in seconds: one fewer than the attempts, about 7.5 minutes in all. */
export const WAIT_SECONDS = [30, 60, 120, 240];
const ATTEMPT_TIMEOUT_MS = 30_000;
/** gRPC codes that mean "I will not": InvalidArgument, NotFound, PermissionDenied, FailedPrecondition, Unauthenticated. */
const REFUSAL_CODES = [3, 5, 7, 9, 16];
const HTTP_TOO_MANY = 429;
const HTTP_SERVER_ERROR = 500;
const HTTP_NO_CONTENT = 204;
/** The most of an answer handed to later steps: an environment variable past about 128 KB fails the step. The log keeps the whole of it. */
const MAX_MESSAGE = 2000;
/** The identity's claims a trust policy is matched against, so a refusal can be compared with the policy. */
const POLICY_CLAIMS = ["sub", "ref", "job_workflow_ref"];

export type Cause = "refusal" | "outage";
type Attempt = { token: string } | { cause: Cause; message: string };
export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
export type World = { env: Record<string, string | undefined>; fetch: Fetch; sleep: (ms: number) => Promise<void>; log: (line: string) => void };
type Request = { scope: string; identity: string; idTokenUrl: string; idTokenBearer: string };

/** What to check for GitHub's 422, whose own reason Octo STS keeps in its logs. */
export function hintFor(message: string): string {
  return message.includes("StatusUnprocessableEntity")
    ? "GitHub refused to issue the token. Check that every repository in the policy still exists in the organisation."
    : "";
}

/** One line: a body with line breaks could otherwise start a line the runner reads as a workflow command. */
const oneLine = (text: string) => text.replace(/\s*[\r\n]+\s*/g, " ").trim();
/** A workflow command's data: `%` is the runner's escape character. */
const escaped = (text: string) => oneLine(text).replaceAll("%", "%25");

export const cut = (message: string) => (message.length > MAX_MESSAGE ? `${message.slice(0, MAX_MESSAGE)} [cut]` : message);

function jsonOf(text: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null; // Not JSON is an answer of its own: the caller reads it as an outage and keeps the text.
  }
}

/** A refusal is the service saying no in its own words; everything else (busy, broken, unreadable, silent) is an outage. */
function causeOf(status: number, body: Record<string, unknown> | null): Cause {
  if (status === HTTP_TOO_MANY || status >= HTTP_SERVER_ERROR) return "outage";
  return REFUSAL_CODES.includes(body?.code as number) ? "refusal" : "outage";
}

/** Only the named claims, never the token itself. */
function claimsOf(jwt: string): string {
  const claims = jsonOf(Buffer.from(jwt.split(".")[1] ?? "", "base64url").toString("utf8"));
  return claims ? JSON.stringify(Object.fromEntries(POLICY_CLAIMS.map((name) => [name, claims[name]]))) : "unreadable";
}

/** GitHub's identity token for this run, fresh each attempt because one can expire during the waits. */
async function identityToken(request: Request, fetch: Fetch, signal: AbortSignal): Promise<{ value: string } | { problem: string }> {
  const response = await fetch(`${request.idTokenUrl}&audience=${AUDIENCE}`, { headers: { Authorization: `Bearer ${request.idTokenBearer}` }, signal });
  const text = await response.text();
  const value = response.ok ? jsonOf(text)?.value : undefined;
  if (typeof value === "string" && value !== "") return { value };
  // A 200 is not echoed: whatever it holds instead of `value` may still be a token.
  return { problem: `GitHub's identity token: HTTP ${response.status} ${response.ok ? "without a value" : oneLine(text)}` };
}

/**
 * What a failed answer says. A 2xx body is NEVER echoed beyond its `message`: it may hold a token under another name or in a broken shape,
 * which nothing has masked.
 */
function failureOf(response: Response, text: string): Attempt {
  const body = jsonOf(text);
  if (!response.ok) return { cause: causeOf(response.status, body), message: `${response.status} ${oneLine(text)}` };
  const said = typeof body?.message === "string" ? `: ${oneLine(body.message)}` : "";
  return { cause: "outage", message: `${response.status} without a token${said}` };
}

async function exchange(request: Request, { fetch, log }: World): Promise<Attempt> {
  const signal = AbortSignal.timeout(ATTEMPT_TIMEOUT_MS);
  const identity = await identityToken(request, fetch, signal);
  if ("problem" in identity) return { cause: "outage", message: identity.problem };
  log(`octo-sts-exchange: identity claims: ${oneLine(claimsOf(identity.value))}`);
  // `scopes` repeats `scope` because `octo-sts/action` sends both.
  const query = new URLSearchParams({ scope: request.scope, scopes: request.scope, identity: request.identity });
  const response = await fetch(`${EXCHANGE_URL}?${query}`, { headers: { Authorization: `Bearer ${identity.value}` }, signal });
  const text = await response.text();
  const body = jsonOf(text);
  if (response.ok && typeof body?.token === "string" && /^\S+$/.test(body.token)) return { token: body.token };
  return failureOf(response, text);
}

/** A timeout or a network error is an outage, and says which. */
async function attempt(request: Request, world: World): Promise<Attempt> {
  try {
    return await exchange(request, world);
  } catch (error) {
    const reason = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
    return { cause: "outage", message: oneLine(reason) };
  }
}

/** The first token, or the LAST attempt's answer: it decides the cause. Every failure is retried, a refusal too: one is not proof. */
async function exchangeWithRetries(request: Request, world: World): Promise<Attempt> {
  const attempts = WAIT_SECONDS.length + 1;
  for (let number = 1; ; number += 1) {
    const result = await attempt(request, world);
    if ("token" in result) return result;
    world.log(`octo-sts-exchange: attempt ${number} of ${attempts} (${result.cause}): ${result.message}`);
    if (number === attempts) return result;
    await world.sleep(WAIT_SECONDS[number - 1] * MS_PER_SECOND);
  }
}

function requiredEnv(env: World["env"], name: string): string {
  const value = env[name];
  if (!value) throw new Error(`octo-sts-exchange: $${name} is unset. Does the job have \`id-token: write\`, and is this an Actions step?`);
  return value;
}

/** Masked BEFORE it is written anywhere. */
function handOver(token: string, outputFile: string, world: World) {
  world.log(`::add-mask::${token}`);
  // The hash finds this token in GitHub's audit log without showing it.
  world.log(`octo-sts-exchange: token sha256: ${createHash("sha256").update(token).digest("hex")}`);
  appendFileSync(outputFile, `state=token\ntoken=${token}\n`);
}

function reportNotChecked({ cause, message: whole }: { cause: Cause; message: string }, outputFile: string, world: World) {
  const hint = hintFor(whole);
  const message = cut(whole);
  appendFileSync(outputFile, `state=not-checked\ncause=${cause}\nmessage=${message}\n`);
  world.log(`::warning title=Ruleset NOT CHECKED (${cause})::${escaped(`No token came, so nothing was read. ${message} ${hint}`)}`);
  const summary = world.env.GITHUB_STEP_SUMMARY;
  if (summary) appendFileSync(summary, `## Ruleset NOT CHECKED: ${cause}\n\nNo token came, so nothing was read. This is not a pass.\n\n    ${message}\n\n${hint}\n`);
}

const flag = (argv: string[], name: string) => argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(`--${name}=`.length);

/** Revoke as the action's post step did. A failure warns: the token expires by itself within the hour. */
async function revoke({ env, fetch, log }: World): Promise<number> {
  const token = env.OCTO_TOKEN;
  if (!token) {
    log("::warning::octo-sts-exchange: no token in $OCTO_TOKEN, so there is nothing to revoke.");
    return 0;
  }
  try {
    const response = await fetch(REVOKE_URL, {
      method: "DELETE", headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
      signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
    });
    log(response.status === HTTP_NO_CONTENT ? "octo-sts-exchange: the token was revoked." : `::warning::octo-sts-exchange: the revoke answered ${response.status}.`);
  } catch (error) {
    log(`::warning::octo-sts-exchange: the revoke failed: ${escaped(error instanceof Error ? error.message : String(error))}`);
  }
  return 0;
}

/** @returns the exit code: 0 for `token` and for `not-checked`, 2 for bad arguments; a broken job throws. */
export async function main(argv: string[], world: World): Promise<number> {
  if (argv.includes("--revoke")) return revoke(world);
  const scope = flag(argv, "scope");
  const identity = flag(argv, "identity");
  if (!scope || !identity) {
    world.log("::error::usage: octo-sts-exchange.ts --scope=<org> --identity=<policy>, or --revoke");
    return 2;
  }
  const idTokenUrl = requiredEnv(world.env, "ACTIONS_ID_TOKEN_REQUEST_URL");
  const idTokenBearer = requiredEnv(world.env, "ACTIONS_ID_TOKEN_REQUEST_TOKEN");
  const outputFile = requiredEnv(world.env, "GITHUB_OUTPUT");
  const result = await exchangeWithRetries({ scope, identity, idTokenUrl, idTokenBearer }, world);
  if ("token" in result) handOver(result.token, outputFile, world);
  else reportNotChecked(result, outputFile, world);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ? realpathSync(process.argv[1]) : "").href) {
  try {
    refuseUnknownFlags(["--scope=", "--identity=", "--revoke"], { entry: import.meta.url, command: "node scripts/octo-sts-exchange.ts" });
    const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
    process.exitCode = await main(process.argv.slice(2), { env: process.env, fetch, sleep, log: console.log });
  } catch (cause) {
    console.error(cause instanceof Error ? cause.message : String(cause));
    process.exitCode = 1;
  }
}
