/**
 * Every fault code the worker can report must have remediation text here, or a stranger meeting
 * `(fault: screen-reader-mute)` learns nothing from it — see this file's own header for the incident.
 *
 * DISCOVERS the fault codes from `@a11ign/screenreader-worker/capture-faults`'s `FAULT`, BY PACKAGE NAME (#2613): a relative
 * `../../nvda-worker/src/` import was true in this tree and nowhere else, and the layer is to leave for its own repository.
 * `@a11ign/screenreader-worker` is still deliberately not a RUNTIME dependency of this package (see `fault-remediation.ts`'s header);
 * a TEST names it because the fault codes are an agreement between the two. The name reads the INSTALLED release, so a pin that
 * moves to a release with a new code fails here until the code has an entry. A code that needs its entry BEFORE the pin moves
 * is named in `AHEAD_OF_PIN`.
 *
 * PLUS the one JUDGE-layer fault code (#81), read the same way but from Python source text rather than
 * imported (this package cannot `import` Python) — `score.py`'s `FAULT = "..."` class attribute, pulled
 * out with a regex rather than hand-copied, so a renamed fault code fails this discovery instead of
 * silently leaving a stale string here.
 *
 * PLUS the two `CaptureDoubt` values (#398) — CLIENT-SIDE judgements about an otherwise-successful
 * capture, not a worker-reported fault, but they share this table's WHAT/TRY/WHERE shape (see
 * `fault-remediation.ts`'s header for why). `packages/cli` already depends on `@a11ign/evidence` (`cli.ts`
 * imports `captureDoubt` from it directly), so this COULD import the type — but `CaptureDoubt` is a
 * TypeScript union, gone at runtime, and there is no runtime list to import. Scraped from source text
 * instead, the identical technique `judgeLayerFaultCodes` already uses one line below for the same reason.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { FAULT } from "@a11ign/screenreader-worker/capture-faults";
import { AUTH_FAULTS } from "./auth/auth-faults.js";
import {
  FAULT_REMEDIATION, remediationFor, formatFaultMessage, formatDoubtMessage, formatEarlyContainmentNotice,
  type FaultRemediation,
} from "./fault-remediation.js";

const SCORE_PY_PATH = fileURLToPath(new URL("../../scorer/python/score.py", import.meta.url));
const VERIFY_TS_PATH = fileURLToPath(new URL("../../evidence/src/verify.ts", import.meta.url));

function judgeLayerFaultCodes(): string[] {
  const source = readFileSync(SCORE_PY_PATH, "utf8");
  const match = source.match(/FAULT\s*=\s*"([^"]+)"/);
  return match ? [match[1]] : [];
}

/** `export type CaptureDoubt = "wrong-content" | "contained";` -- the union members, by regex, per this
 *  file's own rule above: no runtime value survives compilation for `Object.values` to walk. */
function captureDoubtCodes(): string[] {
  const source = readFileSync(VERIFY_TS_PATH, "utf8");
  const match = source.match(/type CaptureDoubt = ([^;]+);/);
  return match ? [...match[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]) : [];
}

// A11-1121: released codes the installed worker does not have yet. A trial box runs a newer worker than the pin, so a person can
// meet them already. The change that pins a release holding one deletes it here; a test below fails until it does.
const AHEAD_OF_PIN = ["page-never-answered", "page-never-drew"];

// PLUS ADR 0038's thirteen named errors: client-side like the doubts, listed by `auth/auth-faults.ts` as a runtime array
// (so no scrape is needed), and read from there rather than re-typed, so a code added there without an entry fails.
const KNOWN_FAULTS: string[] = [...Object.values(FAULT), ...judgeLayerFaultCodes(), ...captureDoubtCodes(), ...AUTH_FAULTS,
  ...AHEAD_OF_PIN];

test("the discovery finds a non-trivial population -- vacuity guard for the walk itself", () => {
  assert.ok(KNOWN_FAULTS.length >= 5,
    `only found ${KNOWN_FAULTS.length} fault code(s) across capture-faults.mjs and score.py -- a `
    + "discovery is broken, not the fault list shrinking");
});

test("the CaptureDoubt scrape finds both known values -- vacuity guard for #398's addition", () => {
  const doubts = captureDoubtCodes();
  assert.deepEqual([...doubts].sort(), ["contained", "wrong-content"],
    `found ${JSON.stringify(doubts)} -- either verify.ts's CaptureDoubt union changed shape or the regex `
    + "broke; both are worth knowing about before trusting KNOWN_FAULTS");
});

test("A11-1121: a code listed ahead of the pin is absent from the installed worker", () => {
  assert.ok(AHEAD_OF_PIN.length > 0, "nothing is ahead of the pin: delete AHEAD_OF_PIN and this test");
  const installed: string[] = Object.values(FAULT);
  const arrived = AHEAD_OF_PIN.filter((code) => installed.includes(code));
  assert.deepEqual(arrived, [],
    `the installed worker now has ${arrived.join(", ")} -- delete from AHEAD_OF_PIN, FAULT already covers it`);
});

test("every declared fault code has a remediation entry with all three fields, non-empty", () => {
  const missing: string[] = [];
  for (const fault of KNOWN_FAULTS) {
    const remediation = FAULT_REMEDIATION[fault];
    if (!remediation) { missing.push(`${fault}: no entry at all`); continue; }
    for (const field of ["what", "tryThis", "whereToLook"] as const) {
      if (!remediation[field] || remediation[field].trim().length === 0) {
        missing.push(`${fault}: "${field}" is missing or empty`);
      }
    }
  }
  assert.deepEqual(missing, [],
    `a fault code shipped with no remediation, or an incomplete one -- a caller meeting it learns nothing:\n`
    + missing.map((m) => `  ${m}`).join("\n"));
});

test("no stale entry -- every remediation key is still a real, current fault code", () => {
  // The mirror of the test above: a code REMOVED from capture-faults.mjs but still listed here is a
  // remediation for a fault that can no longer occur, which just clutters the map -- and, more to the
  // point, a renamed fault would otherwise look "handled" here while its NEW name silently falls through
  // to the "no remediation recorded" fallback.
  const stale = Object.keys(FAULT_REMEDIATION).filter((key) => !KNOWN_FAULTS.includes(key));
  assert.deepEqual(stale, [], `these remediation entries name a fault code that no longer exists: ${stale.join(", ")}`);
});

test("formatFaultMessage includes all three remediation parts for a known fault", () => {
  const message = formatFaultMessage("wrong-page", "the browser is showing X, not Y");
  assert.match(message, /the browser is showing X, not Y/, "the raw worker message must survive");
  assert.match(message, /\(fault: wrong-page\)/, "the fault code itself must still be printed");
  const remediation = remediationFor("wrong-page")!;
  assert.match(message, new RegExp(remediation.what.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(message, new RegExp(remediation.tryThis.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(message, new RegExp(remediation.whereToLook.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
});

test("an UNKNOWN fault code says so explicitly, rather than silently omitting remediation", () => {
  const message = formatFaultMessage("some-future-fault-nobody-taught-this-file-yet", "it broke");
  assert.match(message, /it broke/);
  assert.match(message, /\(fault: some-future-fault-nobody-taught-this-file-yet\)/);
  assert.match(message, /no remediation is recorded/i);
});

test("hard-timeout gets the full WHAT/TRY/WHERE treatment, like any other known fault", () => {
  const message = formatFaultMessage("hard-timeout", "capture exceeded the hard timeout of 520000 ms "
    + "and was abandoned");
  assert.match(message, /hard timeout/i);
  assert.match(message, /\(fault: hard-timeout\)/);
  const remediation = remediationFor("hard-timeout")!;
  assert.match(message, new RegExp(remediation.what.slice(0, 40).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
});

test("foreign-window says another window was read, and does not claim every one of them was already minimised", () => {
  const entry = FAULT_REMEDIATION["foreign-window"];
  assert.ok(entry, "the fault has no entry");
  assert.match(entry.what, /Copilot/);
  // The CLI prints the worker's own message beside this text, and the message is where the window is named.
  assert.match(entry.what, /The worker's message names the window\.$/);
  // A takeover found after the evidence was read spoiled only some unknown part of it.
  assert.match(entry.what, /in whole or in part, that window's and not the page's/);
  assert.match(entry.tryThis, /Run the capture again/);
  // The worker refuses a takeover it finds after reading the page without minimising anything.
  assert.match(entry.tryThis, /as the page opens, but not one that takes over later/);
  // A11-910 (worker 0.30.2): a window of the browser's own is refused on arrival, neither minimised nor retaken.
  assert.match(entry.tryThis, /not a window of the browser's own [^.]*which it refuses at once/);
  assert.match(entry.whereToLook, /desktop/);
  assert.match(entry.whereToLook, /`foreignWindow` and `foreignWindowCheck` marks/);
  // The CLI prints only how many marks a failed capture recorded, so it must not send a person looking in its output.
  assert.match(entry.whereToLook, /this tool does not print them/);
});

test("screen-reader-start-failed names the texts a worker on guidepup 0.41.1 prints, and what to do for each", () => {
  const entry = FAULT_REMEDIATION["screen-reader-start-failed"];
  assert.ok(entry, "the fault has no entry");
  assert.match(entry.tryThis, /Retry the capture/);
  assert.match(entry.tryThis, /"NVDA is not installed" means [^.]*missing: run `npx @guidepup\/setup install nvda`/);
  assert.match(entry.tryThis, /"NVDA cannot be started" and "timed out" do not give the reason/);
  assert.match(entry.tryThis, /no other guidepup driver is running/);
  assert.match(entry.tryThis, /`nvda\.log` \(in the worker user's %TEMP%\); if repeated failures leave none, reinstall NVDA/);
  // The old comparison: a Windows worker on guidepup 0.41.1 prints neither text.
  assert.doesNotMatch(entry.tryThis, /NVDA is not supported|NVDA not installed/);
  assert.match(entry.whereToLook, /docs\/nvda-worker-runbook\.md, "Debugging: error string → real cause"/);
  assert.match(entry.whereToLook, /ask whoever operates that worker/);
});

test("worker 0.30.0 leaves a modal dialog open, so no text says Escape was tried on it or guesses at a cause", () => {
  assert.doesNotMatch(`${FAULT_REMEDIATION["contained"].what} ${FAULT_REMEDIATION["contained"].tryThis}`, /Escape/);
  assert.doesNotMatch(FAULT_REMEDIATION["own-nvda-no-script-done"].tryThis, /likely cause/);
  const guide = readFileSync(fileURLToPath(new URL("../../../docs/try-it.md", import.meta.url)), "utf8");
  assert.match(guide, /A modal dialog that is open as the page\s+loads is left open and read/);
});

test("#398: a CaptureDoubt gets the full WHAT/TRY/WHERE treatment, worded as a doubt not a failure", () => {
  const message = formatDoubtMessage("contained", "the screen reader reached almost none of this page");
  assert.match(message, /the screen reader reached almost none of this page/, "the detail must survive");
  assert.match(message, /\(contained\)/, "the doubt code itself must still be printed");
  assert.doesNotMatch(message, /worker's capture failed/i,
    "a doubt is about a SUCCESSFUL capture's content -- 'the worker's capture failed' would misdescribe "
    + "the 200 OK response this tool is doubting");
  const remediation = remediationFor("contained")!;
  assert.match(message, new RegExp(remediation.what.slice(0, 40).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(message, new RegExp(remediation.tryThis.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(message, new RegExp(remediation.whereToLook.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
});

test("#426: the early notice says WHEN it looked and that this is not the final result", () => {
  const message = formatEarlyContainmentNotice(8234);
  assert.match(message, /8\.2s/, "the observation time must survive, so 'a capture is not an instant' "
    + "does not become an unstated assumption");
  assert.match(message, /not the final result/i, "must not read like the same VERDICT formatDoubtMessage prints");
  assert.doesNotMatch(message, /worker's capture failed/i);
  // Gets the SAME remediation table entry as the finished "contained" doubt -- one WHAT/TRY/WHERE, not a
  // second copy that could drift from it.
  const remediation = remediationFor("contained")!;
  assert.match(message, new RegExp(remediation.tryThis.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
});

test("#426: the notice's OWN sentence is NOT consent-specific -- hubspot.com fired it from a different "
  + "mechanism entirely", () => {
  // The first draft named a consent overlay outright in this function's OWN authored sentence, and #426's
  // own fleet validation refuted it: hubspot fired the identical notice with no consent wall involved.
  // Scoped to the sentence THIS function writes, not the whole message -- `remediationTail("contained")`
  // is #398's pre-existing WHAT/TRY/WHERE table entry, shared with the finished-capture doubt, and
  // redesigning that table is a separate concern from this function's own wording.
  const message = formatEarlyContainmentNotice(45257);
  const ownSentence = message.split("\n")[0];
  assert.doesNotMatch(ownSentence, /consent/i);
  assert.doesNotMatch(ownSentence, /escape/i);
  assert.match(ownSentence, /reached almost none of this page/i);
});

test("#336: the progress argument reports how far a PARTIAL capture got, when the worker said", () => {
  const withProgress = formatFaultMessage("hard-timeout", "capture exceeded the hard timeout",
    { reachedPhase: "readingForm", markCount: 7 });
  assert.match(withProgress, /Got as far as: "readingForm"/);
  assert.match(withProgress, /7 progress mark\(s\) recorded before stopping/);

  const withoutProgress = formatFaultMessage("hard-timeout", "capture exceeded the hard timeout");
  assert.doesNotMatch(withoutProgress, /Got as far as/,
    "no progress was given, so none may be invented -- 'we could not read your page at all' and 'we "
    + "ran out of time partway through' are different findings");

  const phaseOnly = formatFaultMessage("hard-timeout", "capture exceeded the hard timeout",
    { reachedPhase: "navigated" });
  assert.match(phaseOnly, /Got as far as: "navigated"/);
  assert.doesNotMatch(phaseOnly, /progress mark\(s\)/,
    "a mark COUNT that was never supplied must not be fabricated as a number");
});

test("MUTATION: a fault code with no remediation entry is caught by name", () => {
  const withGap = { ...FAULT_REMEDIATION };
  delete withGap["wrong-page"];
  const missing = KNOWN_FAULTS.filter((f) => !withGap[f]);
  assert.deepEqual(missing, ["wrong-page"], "removing one entry must be caught, by exactly that name");
});

test("MUTATION: a remediation entry missing one field is caught by name, not just by the fault code", () => {
  const withGap: Record<string, FaultRemediation> =
    { ...FAULT_REMEDIATION, "wrong-page": { ...FAULT_REMEDIATION["wrong-page"], tryThis: "" } };
  const problems: string[] = [];
  for (const fault of KNOWN_FAULTS) {
    for (const field of ["what", "tryThis", "whereToLook"] as const) {
      if (!withGap[fault]?.[field]?.trim()) problems.push(`${fault}: "${field}"`);
    }
  }
  assert.deepEqual(problems, ['wrong-page: "tryThis"']);
});

test("auth-state-expired says what a person must check: the flow's expect: on EVERY page, sessionStorage and IndexedDB, and the form login", () => {
  const entry = FAULT_REMEDIATION["auth-state-expired"];
  assert.ok(entry, "the fault has no entry");
  assert.match(entry.what, /--auth-state/);
  assert.match(entry.what, /expect: was not met, or the page went to another origin/);
  assert.match(entry.tryThis, /expect: holds on EVERY page this run requests/);
  assert.match(entry.tryThis, /Sign out/, "it names the fix, not only the problem");
  assert.match(entry.tryThis, /sessionStorage/);
  assert.match(entry.tryThis, /IndexedDB/);
  assert.match(entry.tryThis, /--login-flow and a dedicated test account/);
  // Not the form login's advice: that one says a redirect off the origin is SSO the tool does not do.
  assert.ok(!/does not do/.test(entry.tryThis));
  assert.notEqual(entry.tryThis, FAULT_REMEDIATION["auth-login-failed"].tryThis);
});

test("auth-state-refused-by-rule-layer does not send a person to sign in again: the state is not expired, and the two remedies that work are named", () => {
  const entry = FAULT_REMEDIATION["auth-state-refused-by-rule-layer"];
  assert.ok(entry, "the fault has no entry");
  assert.match(entry.what, /worker's browser was signed in/);
  assert.match(entry.what, /not expired/);
  assert.match(entry.tryThis, /do not sign in again/);
  assert.match(entry.tryThis, /--no-axe/);
  assert.match(entry.tryThis, /--login-flow/);
  assert.notEqual(entry.tryThis, FAULT_REMEDIATION["auth-state-expired"].tryThis);
});

// The two cases in which the worker skips the retry are part of the sentence, so it is not read as "always".
const ALREADY_RETRIED =
  /worker has already tried once more on a new browser, unless too little of its time was left or it had retried several captures in a row\./;

test("page-never-answered names the retry already made, and leaves which of its causes to the worker's message", () => {
  const entry = FAULT_REMEDIATION["page-never-answered"];
  assert.ok(entry, "the fault has no entry");
  assert.match(entry.what, /renderer crashed, or it gave no reply, or the server had not answered/);
  assert.match(entry.what, /The worker's message says which\.$/);
  assert.match(entry.tryThis, ALREADY_RETRIED);
  assert.match(entry.tryThis, /Run the capture again/);
  assert.match(entry.tryThis, /server had not answered, check the URL from where the worker sits/);
  assert.match(entry.whereToLook, /worker's message/);
  // The code covers three causes and the crash is not proven on Edge, so no browser defect is named as the reason.
  assert.doesNotMatch(Object.values(entry).join(" "), /CHECK|sizes=|Chromium/);
});

test("page-never-drew names the retry already made and both ways a page is not there to read", () => {
  const entry = FAULT_REMEDIATION["page-never-drew"];
  assert.ok(entry, "the fault has no entry");
  assert.match(entry.what, /HTML was still coming when the load limit passed\), or the browser shows nothing/);
  assert.match(entry.tryThis, ALREADY_RETRIED);
  assert.match(entry.tryThis, /from where the worker sits and look for a response that never ends or a page that stays blank/);
  assert.match(entry.whereToLook, /page's own server/);
});
