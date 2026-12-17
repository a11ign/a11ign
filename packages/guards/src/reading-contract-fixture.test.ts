// no-token: Call -- a pure validator over objects; it reads no file, makes no call and holds no credential.
/**
 * `reading-contract-fixture.ts` restates version 1 of agent-org's reading contract, and the two scripts' tests check their readings against it.
 * A validator that is only ever shown good readings can lose any of its checks unseen, so this pins each one with the single field that breaks it,
 * and its edge (a period that is a date but not at the start, a cadence of exactly 1, a miss id that repeats).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { problemWithReading } from "./reading-contract-fixture.ts";

const MISS = { id: "a/b firstRunPassRate", label: "a/b: First-run pass rate", value: "72%", target: "at least 80%" };
const GOOD = { schema: 1, name: "ci-health", title: "CI health", period: "2026-11-30", cadenceDays: 7, text: "a line of plain text", misses: [MISS] };

const without = (field: string) => Object.fromEntries(Object.entries(GOOD).filter(([key]) => key !== field));

test("problemWithReading: a reading of the contract's shape has no problem (control for every case below)", () => {
  assert.equal(problemWithReading(GOOD), null);
  assert.equal(problemWithReading(without("title")), null); // the title is optional
  assert.equal(problemWithReading({ ...GOOD, misses: [] }), null); // a week with no miss is a reading
  assert.equal(problemWithReading({ ...GOOD, cadenceDays: 366 }), null); // a year is the longest
  assert.equal(problemWithReading({ ...GOOD, cadenceDays: 1 }), null); // one day is the shortest period
});

test("problemWithReading: each field that is wrong is named, and only that one", () => {
  const cases: [string, Record<string, unknown>, string][] = [
    ["another schema", { schema: 2 }, "schema is not 1"],
    ["no schema", { schema: undefined }, "schema is not 1"],
    ["a name with capitals", { name: "CI-health" }, "name"],
    ["a name with a trailing hyphen", { name: "ci-health-" }, "name"],
    ["a name that is not text", { name: 7 }, "name"],
    ["a name past 64 characters", { name: "a".repeat(65) }, "name"],
    ["an empty title", { title: "  " }, "title"],
    ["a title past 300 characters", { title: "t".repeat(301) }, "title"],
    ["a period that is not a date", { period: "next monday" }, "period"],
    ["a period with text before the date", { period: "on 2026-11-30" }, "period"],
    ["a period with text after the date", { period: "2026-11-30T00:00:00Z" }, "period"],
    ["a period that is not a number", { period: 20261130 }, "period"],
    ["a cadence of zero", { cadenceDays: 0 }, "cadenceDays"],
    ["a cadence past a year", { cadenceDays: 367 }, "cadenceDays"],
    ["more than 100 misses", { misses: Array.from({ length: 101 }, (_, i) => ({ ...MISS, id: `m${i}` })) }, "misses"],
    ["a cadence that is not whole", { cadenceDays: 1.5 }, "cadenceDays"],
    ["a cadence that is not a number", { cadenceDays: "7" }, "cadenceDays"],
    ["empty text", { text: " " }, "text"],
    ["text over 3,500 characters", { text: "x".repeat(3501) }, "text"],
    ["text with a markdown table row", { text: "first\n| a | b |\nlast" }, "text"],
    ["misses that are not a list", { misses: "none" }, "misses"],
    ["a miss with an empty word", { misses: [{ ...MISS, value: "" }] }, "a miss"],
    ["a miss with a missing word", { misses: [{ id: "x", label: "x", value: "x" }] }, "a miss"],
    ["a miss that is not an object", { misses: ["x"] }, "a miss"],
    ["a miss word past 300 characters", { misses: [{ ...MISS, label: "l".repeat(301) }] }, "a miss"],
    ["two misses with one id", { misses: [MISS, { ...MISS, label: "other" }] }, "a miss"],
  ];
  for (const [what, change, problem] of cases) assert.equal(problemWithReading({ ...GOOD, ...change }), problem, what);
});

test("problemWithReading: text of exactly 3,500 characters and two misses with two ids are within the contract (the edges)", () => {
  assert.equal(problemWithReading({ ...GOOD, text: "x".repeat(3500) }), null);
  assert.equal(problemWithReading({ ...GOOD, misses: [MISS, { ...MISS, id: "a/b other" }] }), null);
});

test("problemWithReading: a line that opens with a pipe but does not end with one is text, not a table row (the contract needs pipes at both ends)", () => {
  assert.equal(problemWithReading({ ...GOOD, text: "| a | b | and then more" }), null);
});
