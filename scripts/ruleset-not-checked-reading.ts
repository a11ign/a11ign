#!/usr/bin/env node
// @ts-check
// command: write the board's reading of a night whose ruleset check got no token (--reading=<path>)
// TWO NIGHTS IN A ROW IS THE BOARD'S RULE, NOT OURS (A11-877). The board already raises a needs-attention item when a reading misses the same
// target in two consecutive periods, so this writes one miss for a night that was not checked and keeps no state. A night that WAS checked
// writes nothing: an "all good" would be announced every day, and the board drops the old item by itself.
import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { refuseUnknownFlags } from "./cli-flags.ts";
import { readingOf, writeReading } from "./ci-health.ts";
import { hintFor, type Fetch } from "./octo-sts-exchange.ts";

export const READING_NAME = "nightly-ruleset-read";
const MINUTE_MS = 60_000;
/** The nightly's cron is 06:17 UTC, and GitHub starts it up to about 20 hours late: the slot's date is the run's creation time less this. */
const SLOT_OFFSET_MS = (6 * 60 + 17) * MINUTE_MS;
const API_TIMEOUT_MS = 30_000;
/** The service's message can be a whole error page; the reading's text is capped at 3,500 characters. */
const MAX_MESSAGE = 2000;

export type World = { env: Record<string, string | undefined>; fetch: Fetch; now: () => Date; log: (line: string) => void };

/** The UTC date of the 06:17 slot the run created at `createdAt` belongs to. */
export const periodOf = (createdAt: Date) => new Date(createdAt.getTime() - SLOT_OFFSET_MS).toISOString().slice(0, "YYYY-MM-DD".length);

export function notCheckedReading({ cause, message, runUrl, createdAt }: { cause: string; message: string; runUrl: string; createdAt: Date }) {
  const short = message.length > MAX_MESSAGE ? `${message.slice(0, MAX_MESSAGE)} [cut]` : message;
  return readingOf({
    name: READING_NAME, title: "Nightly ruleset check", period: periodOf(createdAt), cadenceDays: 1,
    text: [`Not checked: ${cause}. No token came, so no ruleset was read.`, short, hintFor(message), runUrl].filter(Boolean).join("\n"),
    misses: [{ id: "ruleset-read", label: "Nightly ruleset check", value: `not checked: ${cause}`, target: "checked every night" }],
  });
}

/** When the run was created. A failed read falls back to the current time and says so: a reading with a near date beats no reading. */
async function createdAtOfRun({ env, fetch, now, log }: World): Promise<Date> {
  try {
    const response = await fetch(`https://api.github.com/repos/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}`, {
      headers: { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: "application/vnd.github+json" },
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    });
    const { created_at: createdAt } = (await response.json()) as { created_at?: string };
    const date = new Date(createdAt ?? "");
    if (!response.ok || Number.isNaN(date.getTime())) throw new Error(`HTTP ${response.status} without a created_at`);
    return date;
  } catch (error) {
    log(`::warning::ruleset-not-checked-reading: the run's creation time was not read (${error instanceof Error ? error.message : error}); using now.`);
    return now();
  }
}

export async function main(argv: string[], world: World): Promise<number> {
  const file = argv.find((arg) => arg.startsWith("--reading="))?.slice("--reading=".length);
  const { CAUSE: cause, MESSAGE: message, GITHUB_REPOSITORY: repository, GITHUB_RUN_ID: runId, GITHUB_SERVER_URL: server } = world.env;
  if (!file || !cause || !message || !repository || !runId || !server) {
    world.log("::error::ruleset-not-checked-reading needs --reading=<path> and $CAUSE, $MESSAGE, $GITHUB_REPOSITORY, $GITHUB_RUN_ID, $GITHUB_SERVER_URL");
    return 2;
  }
  const createdAt = await createdAtOfRun(world);
  writeReading(notCheckedReading({ cause, message, runUrl: `${server}/${repository}/actions/runs/${runId}`, createdAt }), file);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ? realpathSync(process.argv[1]) : "").href) {
  try {
    refuseUnknownFlags(["--reading="], { entry: import.meta.url, command: "node scripts/ruleset-not-checked-reading.ts" });
    process.exitCode = await main(process.argv.slice(2), { env: process.env, fetch, now: () => new Date(), log: console.log });
  } catch (cause) {
    console.error(cause instanceof Error ? cause.message : String(cause));
    process.exitCode = 1;
  }
}
