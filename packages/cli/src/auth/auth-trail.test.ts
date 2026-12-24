// THE SIGN-IN LOOP'S TRAIL (a11ign#5510, under a11ign#5495). The marks are fed the way the interpreter sends them, so no browser is driven.
//
// POSITIVE CONTROL: an `authLoop` lands in the file the variable names, with each screen, the alerts and controls it showed, the control
// pressed on it, and the outcome.
// NEGATIVE CONTROL: a value a mark carries never reaches the file, a variable that is unset or empty writes nothing, and the events that
// are not loops write nothing. A suite of only the first could not tell a trail that keeps values from one that drops them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { AUTH_TRAIL_ENV, authTrailMark } from "./auth-trail.ts";

const FAKE_USER = "trail-user@example.test";
const FAKE_SECRET = "trail-secret-not-real";

const LOOP = {
  phase: "login",
  index: 2,
  outcome: "signed-in",
  codes: [{ window: 56666666, typedAt: "2023-11-14T22:13:20.000Z", waitedMs: 0 }],
  branches: [
    { screen: "identifier-and-password", kind: "type", alerts: [], controls: [{ role: "textbox", name: "Email address" }, { role: "button", name: "Continue" }] },
    { screen: "one-time-code", kind: "type", alerts: [], controls: [{ role: "textbox", name: "Verification code" }, { role: "button", name: "Continue" }] },
    { screen: "passkey-nudge", kind: "skip", alerts: [], controls: [{ role: "button", name: "Not now" }] },
  ],
};

/** A fresh directory per test, so each test names a file no other test has written (the collector is per file, per process). */
function trailDir(): string {
  return mkdtempSync(join(tmpdir(), "auth-trail-"));
}

function readTrail(file: string): unknown {
  return JSON.parse(readFileSync(file, "utf8"));
}

test("POSITIVE CONTROL: an authLoop is written with its screens, the controls pressed, and the outcome", () => {
  const dir = trailDir();
  try {
    const file = join(dir, "trail.json");
    // The documented name, spelled out: a caller sets this literal, so the test must not read it back from the constant it checks.
    authTrailMark({ A11Y_AUTH_TRAIL_FILE: file })("authLoop", LOOP);
    assert.deepEqual(readTrail(file), { loops: [LOOP] });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("POSITIVE CONTROL: the alert a screen showed is written under its branch, with the screen's controls beside it", () => {
  const dir = trailDir();
  try {
    const file = join(dir, "trail.json");
    const rejected = {
      ...LOOP,
      outcome: "signed-in-check-never-matched",
      branches: [{
        screen: "one-time-code",
        kind: "type",
        alerts: [{ role: "alert", name: "The code you entered is invalid" }],
        controls: [{ role: "alert", name: "The code you entered is invalid" }, { role: "textbox", name: "Verification code" }],
      }],
    };
    authTrailMark({ [AUTH_TRAIL_ENV]: file })("authLoop", rejected);
    assert.deepEqual(readTrail(file), { loops: [rejected] });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("NEGATIVE CONTROL: a branch whose screen showed no alert is written with an empty list, not left out", () => {
  const dir = trailDir();
  try {
    const file = join(dir, "trail.json");
    authTrailMark({ [AUTH_TRAIL_ENV]: file })("authLoop", LOOP);
    const [first] = (readTrail(file) as { loops: { branches: { alerts?: unknown }[] }[] }).loops[0].branches;
    assert.deepEqual(first.alerts, []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("NEGATIVE CONTROL: a value carried by a mark never reaches the file, whether top-level or on a branch, an alert or a control", () => {
  const dir = trailDir();
  try {
    const file = join(dir, "trail.json");
    const carrying = {
      ...LOOP,
      typed: FAKE_SECRET,
      branches: [
        {
          screen: "identifier-and-password",
          kind: "type",
          text: FAKE_USER,
          alerts: [],
          controls: [{ role: "textbox", name: "Email address", value: FAKE_USER }],
        },
        {
          screen: "one-time-code",
          kind: "type",
          text: FAKE_SECRET,
          alerts: [{ role: "alert", name: "Wrong code", value: FAKE_SECRET }],
          controls: [{ role: "textbox", name: "Verification code", value: FAKE_SECRET }],
        },
      ],
    };
    authTrailMark({ [AUTH_TRAIL_ENV]: file })("authLoop", carrying);
    const written = readFileSync(file, "utf8");
    for (const secret of [FAKE_USER, FAKE_SECRET]) assert.ok(!written.includes(secret), "the trail must not hold a typed value");
    assert.deepEqual(readTrail(file), {
      loops: [{
        ...LOOP,
        branches: [
          { screen: "identifier-and-password", kind: "type", alerts: [], controls: [{ role: "textbox", name: "Email address" }] },
          { screen: "one-time-code", kind: "type", alerts: [{ role: "alert", name: "Wrong code" }], controls: [{ role: "textbox", name: "Verification code" }] },
        ],
      }],
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("NEGATIVE CONTROL: no variable, or an empty one, writes no file", () => {
  const dir = trailDir();
  try {
    authTrailMark({})("authLoop", LOOP);
    authTrailMark({ [AUTH_TRAIL_ENV]: "" })("authLoop", LOOP);
    assert.deepEqual(readdirSync(dir), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("NEGATIVE CONTROL: the marks that are not loops write nothing", () => {
  const dir = trailDir();
  try {
    const file = join(dir, "trail.json");
    const mark = authTrailMark({ [AUTH_TRAIL_ENV]: file });
    mark("authStep", { phase: "login", index: 1, verb: "goto" });
    mark("authStateLoaded", { cookies: 3, localStorage: 0 });
    mark("authApplied", { steps: 4 });
    assert.deepEqual(readdirSync(dir), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("every loop of a run joins the one file, in the order the sign-ins ran (a scan signs in once per page)", () => {
  const dir = trailDir();
  try {
    const file = join(dir, "trail.json");
    const env = { [AUTH_TRAIL_ENV]: file };
    const second = { ...LOOP, phase: "flow", index: 5, outcome: "left-origin" };
    authTrailMark(env)("authLoop", LOOP);
    authTrailMark(env)("authLoop", second);
    assert.deepEqual(readTrail(file), { loops: [LOOP, second] });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("POSITIVE CONTROL: the count and the last reading seen are written beside the branch the loop acted on (#5689)", () => {
  const dir = trailDir();
  try {
    const file = join(dir, "trail.json");
    const looked = {
      ...LOOP,
      outcome: "signed-in-check-never-matched",
      branches: [{
        screen: "one-time-code",
        kind: "type",
        alerts: [],
        controls: [{ role: "textbox", name: "Verification code" }],
        reobserved: 4,
        lastSeen: { alerts: [{ role: "alert", name: "The code you entered is invalid" }], controls: [{ role: "textbox", name: "Verification code" }] },
      }],
    };
    authTrailMark({ [AUTH_TRAIL_ENV]: file })("authLoop", looked);
    assert.deepEqual(readTrail(file), { loops: [looked] });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("NEGATIVE CONTROL: a count of 0 is written as 0, and a lastSeen that carries a value is cut to role and name (#5689)", () => {
  const dir = trailDir();
  try {
    const file = join(dir, "trail.json");
    const carrying = {
      ...LOOP,
      branches: [
        { screen: "one-time-code", kind: "type", alerts: [], controls: [], reobserved: 0 },
        {
          screen: "one-time-code",
          kind: "type",
          alerts: [],
          controls: [],
          reobserved: 2,
          lastSeen: { alerts: [{ role: "alert", name: "Wrong code", value: FAKE_SECRET }], controls: [{ role: "textbox", name: "Verification code", value: FAKE_SECRET }] },
        },
      ],
    };
    authTrailMark({ [AUTH_TRAIL_ENV]: file })("authLoop", carrying);
    const written = readFileSync(file, "utf8");
    assert.ok(!written.includes(FAKE_SECRET), "the trail must not hold a typed value");
    const [never, seen] = (readTrail(file) as { loops: { branches: Record<string, unknown>[] }[] }).loops[0].branches;
    assert.equal(never.reobserved, 0, "a loop that did not look is written as 0, not left out");
    assert.equal(never.lastSeen, undefined, "no reading when the screen was never seen again");
    assert.deepEqual(seen.lastSeen, {
      alerts: [{ role: "alert", name: "Wrong code" }],
      controls: [{ role: "textbox", name: "Verification code" }],
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("NEGATIVE CONTROL: a message is written as its role, name and ancestor roles, and nothing else a mark carried on it (A11-25)", () => {
  const dir = trailDir();
  try {
    const file = join(dir, "trail.json");
    const message = { role: "StaticText", name: "The code you entered is invalid", within: ["generic"], value: FAKE_SECRET };
    const shown = { alerts: [], controls: [], messages: [message] };
    authTrailMark({ [AUTH_TRAIL_ENV]: file })("authLoop", {
      ...LOOP, branches: [{ screen: "one-time-code", kind: "observed", ...shown, reobserved: 1, lastSeen: shown }],
    });
    const written = { role: "StaticText", name: "The code you entered is invalid", within: ["generic"] };
    const [branch] = (readTrail(file) as { loops: { branches: Record<string, unknown>[] }[] }).loops[0].branches;
    assert.deepEqual(branch.messages, [written]);
    assert.deepEqual(branch.lastSeen, { alerts: [], controls: [], messages: [written] });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("each code is written as its window, time typed and wait, and nothing else the mark carried on it (A11-61)", () => {
  const dir = trailDir();
  try {
    const file = join(dir, "trail.json");
    const code = { window: 56666668, typedAt: "2023-11-14T22:14:00.000Z", waitedMs: 40_000 };
    authTrailMark({ [AUTH_TRAIL_ENV]: file })("authLoop", { ...LOOP, codes: [{ ...code, code: "123456" }] });
    assert.deepEqual((readTrail(file) as { loops: { codes: unknown }[] }).loops[0].codes, [code]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
