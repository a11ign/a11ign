/**
 * THE READING CONTRACT, version 1, restated as a fixture (A11-548). The one place the shape is written is
 * `src/ticket-mode/readings/reading.ts` in agent-org, which this repository cannot import (ADR 0045: a repository uses another only through its
 * published package). So `ci-health.test.ts` and `token-cost.test.ts` check the reading each script writes against THIS copy, and a change to the
 * contract is a change to it. It refuses what the board would refuse: another schema, a name that is not lower-case words, a period that is not a
 * date, a cadence that is not a whole number of days, text that is empty, over 3,500 characters or holds a markdown table, and misses that are not
 * four words each or repeat an id.
 */
const MAX_NAME = 64;
const MAX_WORD = 300;
const MAX_TEXT = 3500;
const MAX_MISSES = 100;
const MAX_CADENCE_DAYS = 366;
const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PERIOD = /^\d{4}-\d{2}-\d{2}$/;
const TABLE_ROW = /^\s*\|.*\|\s*$/m;
const MISS_FIELDS = ["id", "label", "value", "target"];

type Fields = Record<string, unknown>;

const isWord = (value: unknown): boolean => typeof value === "string" && value.trim() !== "" && value.length <= MAX_WORD;

function problemWithHeader({ schema, name, title, period, cadenceDays }: Fields): string | null {
  if (schema !== 1) return "schema is not 1";
  if (typeof name !== "string" || name.length > MAX_NAME || !NAME.test(name)) return "name";
  if (title !== undefined && !isWord(title)) return "title";
  if (typeof period !== "string" || !PERIOD.test(period) || Number.isNaN(Date.parse(period))) return "period";
  return Number.isInteger(cadenceDays) && (cadenceDays as number) >= 1 && (cadenceDays as number) <= MAX_CADENCE_DAYS ? null : "cadenceDays";
}

function problemWithText(text: unknown): string | null {
  const plain = typeof text === "string" && text.trim() !== "" && text.length <= MAX_TEXT && !TABLE_ROW.test(text);
  return plain ? null : "text";
}

function problemWithMisses(misses: unknown): string | null {
  if (!Array.isArray(misses) || misses.length > MAX_MISSES) return "misses";
  const isMiss = (miss: unknown) => typeof miss === "object" && miss !== null && MISS_FIELDS.every((field) => isWord((miss as Fields)[field]));
  const ids = misses.map((miss) => (miss as Fields)?.id);
  return misses.every(isMiss) && new Set(ids).size === ids.length ? null : "a miss";
}

/** The first thing wrong with `value` as a reading of version 1, or null when it is one. */
export function problemWithReading(value: unknown): string | null {
  const fields = value as Fields;
  return problemWithHeader(fields) ?? problemWithText(fields.text) ?? problemWithMisses(fields.misses);
}
