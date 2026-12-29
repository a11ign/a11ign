/**
 * The conformance-requirement statements, tested for the property that matters: **no requirement may
 * read as a pass.**
 *
 * The danger this guards is not a wrongly worded sentence, it is a missing one. A report that lists
 * findings and stops invites "no findings, so the page is fine" — and for the five requirements in WCAG
 * §5.2 that conclusion is wrong even when every criterion we checked really did pass, because we did not
 * check the whole page (2), the whole process (3), or the whole set of criteria (1).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { documentIdentity } from "./document-identity.js";

import {
  conformanceScope,
  notAConformanceClaim,
  NON_INTERFERENCE_CRITERIA,
  sweepOutcomes,
  truncatedSweeps, sweepCoverage, censusCountsDistinctNames, censusFromDiagnostics, censusElementCounts,
  activationBudgetFromDiagnostics, type ConformanceScopeInput,
  censusTargetMismatchReason, examinationState } from "./conformance.js";

const CLEAN = {
  assessedCriteria: ["1.1.1", "1.3.1", "2.4.4", "2.4.6", "3.3.1", "4.1.2", "4.1.3", "2.1.2"],
  sweeps: [
    { type: "heading", stop: "exhausted" as const },
    { type: "link", stop: "repeat" as const },
  ],
  screenReader: "NVDA 2026.1.1",
  browser: "Edge 141.0.3537.85",
  ruleLayerRan: true,
};

test("all five requirements are always returned, in order", () => {
  // A requirement omitted because it was awkward to compute is exactly the silent gap this prevents.
  const scope = conformanceScope(CLEAN);
  assert.deepEqual(scope.map((r) => r.number), [1, 2, 3, 4, 5]);
});

test("every requirement states a LIMIT, even on the cleanest possible run", () => {
  // The load-bearing invariant. If this ever passes with an empty limitation, some requirement has
  // become a blanket pass and the report can be read as certification.
  for (const requirement of conformanceScope(CLEAN)) {
    assert.ok(requirement.establishes.trim().length > 0,
      `requirement ${requirement.number} must say what it established`);
    assert.ok(requirement.limitation.trim().length > 20,
      `requirement ${requirement.number} (${requirement.name}) must state what it did NOT establish`);
  }
});

test("no conformance LEVEL is ever claimed", () => {
  // "No findings" plus a level reads as certification, which is the most damaging thing this tool
  // could output. Asserted as an absence across the whole scope, not just requirement 1.
  const text = conformanceScope(CLEAN).map((r) => `${r.establishes} ${r.limitation}`).join(" ");
  assert.doesNotMatch(text, /\bconforms\b|\bis conformant\b|\bpasses (WCAG|Level)\b/i);
  assert.match(conformanceScope(CLEAN)[0].limitation, /No conformance level is claimed/i);
});

test("requirement 1 counts the criteria it did NOT assess, and calls them unchecked, when no rule layer ran", () => {
  // Nothing else examined the other 47, so "NOT assessed ... unchecked" is exactly true here.
  const [level] = conformanceScope({ ...CLEAN, ruleLayerRan: false });
  assert.match(level.establishes, /8 of 55/);
  assert.match(level.limitation, /47 criteria were NOT assessed/);
  assert.match(level.limitation, /unchecked, not clean/i);
});

test("requirement 1 says its count is the screen-reader layer's REACH, not this run's examined total (W40, #3296)", () => {
  // Measured on run 37134253796: the PR comment said 30 referred + 25 not covered, while this requirement said
  // "Assessed N of 55 ... NOT assessed". N is what the screen-reader layer and scorer CAN judge; the other 10
  // referred criteria were covered by axe-core alone. The sentence must say which count it is, and must not call
  // criteria "unchecked" that the rule layer did check.
  const [level] = conformanceScope(CLEAN);
  assert.match(level.establishes, /screen-reader layer and scorer can return a finding for 8 of 55/);
  assert.match(level.establishes, /not a count of what this run examined/i);
  assert.match(level.establishes, /rule layer \(axe-core\) ran/);
  assert.match(level.establishes, /per-criterion outcomes/);
  assert.match(level.limitation, /47 criteria are outside the screen-reader layer's reach/);
  assert.match(level.limitation, /neither layer covered .* unchecked, not clean/i);
  assert.doesNotMatch(level.limitation, /were NOT assessed/,
    "with the rule layer run, 'NOT assessed' would contradict the criteria axe-core did examine");
});

test("requirement 1 states the examined figure when the rule layer's covered criteria are supplied (#3307)", () => {
  // 8 screen-reader-reach criteria, and axe-core covering two of them (1.1.1, 4.1.2: already counted) and three
  // outside it (1.4.3, 1.4.11, 2.4.2). Examined is the UNION -- 8 + 3 -- and an overlap must not count twice.
  const [level] = conformanceScope({ ...CLEAN, ruleLayerCovered: ["1.1.1", "4.1.2", "1.4.3", "1.4.11", "2.4.2"] });
  assert.match(level.establishes, /examined 11 of 55/);
  assert.match(level.establishes, /8 by the screen-reader layer and scorer/);
  assert.match(level.establishes, /3 further by the rule layer \(axe-core\) alone/);
  assert.match(level.limitation, /44 criteria were examined by neither layer and are unchecked, not clean/);
  assert.doesNotMatch(level.establishes, /not a count of what this run examined/,
    "the figure IS this run's examined count now, so the disclaimer must go");
});

test("requirement 1 counts only WCAG A/AA criteria the rule layer covered, and an empty coverage still states a figure", () => {
  const [none] = conformanceScope({ ...CLEAN, ruleLayerCovered: [] });
  assert.match(none.establishes, /examined 8 of 55 WCAG 2.2 A\/AA success criteria: 8 by the screen-reader layer and scorer \(their reach\) and 0 further/);
  const [foreign] = conformanceScope({ ...CLEAN, ruleLayerCovered: ["9.9.9"] });
  assert.match(foreign.establishes, /examined 8 of 55/, "a key outside WCAG 2.2 A/AA is not a criterion of the 55");
});

test("requirement 1 keeps the no-rule-layer wording even when covered criteria are passed", () => {
  const [level] = conformanceScope({ ...CLEAN, ruleLayerRan: false, ruleLayerCovered: ["1.4.3"] });
  assert.match(level.establishes, /Assessed 8 of 55/);
});

test("a truncated sweep makes requirement 2 report INCOMPLETE examination", () => {
  // The case Requirement 2 exists for: we stopped, the page did not. Reporting that as full-page
  // coverage would be a false claim, and an absence of findings past the cap proves nothing.
  const [, fullPages] = conformanceScope({
    ...CLEAN,
    sweeps: [{ type: "heading", stop: "exhausted" }, { type: "link", stop: "cap" }],
  });
  assert.match(fullPages.limitation, /INCOMPLETE/);
  assert.match(fullPages.limitation, /link \(cap -- hit its own step limit before reaching the end of the page\)/);
  assert.match(fullPages.limitation, /not evidence they are correct/);
});

// Round 4 of #40's own jargon rounds (#1791/#1851/#1855) -- #1855's own blind read named two more bare
// terms it could not resolve from the report alone: a sweep-stop code like `deadline`/`channelReset`/
// `focusModeStuck`, and the Support line's unscaled cosine number. This is the first: every non-ran-out
// stop reason must read as a sentence a stranger can act on, not just a code they have to look up.
test("#1873: every truncated-sweep stop code is glossed in plain language, not left bare", () => {
  const glossed: Record<string, RegExp> = {
    cap: /cap -- hit its own step limit before reaching the end of the page/,
    deadline: /deadline -- the capture's overall time budget ran out mid-sweep/,
    error: /error -- a round trip to the screen reader failed/,
    silent: /silent -- no new speech arrived after retries, cause unknown/,
    channelReset: /channelReset -- the screen reader's speech log was rebuilt mid-sweep/,
    focusModeStuck: /focusModeStuck -- the page trapped keyboard focus/,
    budget: /budget -- used all the steps planned for this page before running out of elements/,
    met: /met -- read down from the top after an earlier step limit, and stopped on reaching the part already read/,
    browseModeNotEstablished: /browseModeNotEstablished -- the screen reader could not be confirmed to be in browse mode, so the sweep stopped without pressing its next key/,
    placeLost: /placeLost -- after a cancelled key press, the sweep could not get back to its place in the page, so it stopped/,
  };
  for (const [stop, expected] of Object.entries(glossed)) {
    const [, fullPages] = conformanceScope({ ...CLEAN, sweeps: [{ type: "link", stop }] });
    assert.match(fullPages.limitation, expected,
      `a stranger meeting a bare "${stop}" has no way to know what it means without this gloss`);
  }
});

// #1881: #1873's own reviewer flagged `silent`'s gloss as a stronger, definitive claim than
// `awaitLateSpeech` (capture-probes.mjs) actually supports -- it retries at the same log offset
// specifically because late speech is not the end of the page, and only reports `silent` once nothing
// arrived after every retry. The producer never learns WHY nothing arrived, so the gloss must not
// either.
test("#1881: the `silent` gloss states what the producer actually guarantees, not a screen-reader failure", () => {
  const [, fullPages] = conformanceScope({ ...CLEAN, sweeps: [{ type: "link", stop: "silent" }] });
  assert.match(fullPages.limitation, /silent -- no new speech arrived after retries, cause unknown/);
  assert.doesNotMatch(fullPages.limitation, /stopped responding/i,
    "a fresh reader must not come away believing NVDA definitely failed");
  assert.doesNotMatch(fullPages.limitation, /\bfailed\b/i,
    "the honest state is an ambiguity the producer itself could not resolve, not a failure claim");
});

test("a `met` stop is reported as incomplete, without calling it a failure or a full examination", () => {
  const [, fullPages] = conformanceScope({ ...CLEAN, sweeps: [{ type: "link", stop: "met" }] });
  assert.equal(fullPages.establishes, "Part of the page was examined.");
  assert.match(fullPages.limitation, /INCOMPLETE/);
  assert.doesNotMatch(fullPages.limitation, /\bfail(ed|ure)?\b|in full/i);
});

test("an untruncated run still admits iframes and post-interaction content", () => {
  // Full-page coverage of what a screen reader can REACH is not full-page coverage.
  const [, fullPages] = conformanceScope(CLEAN);
  assert.match(fullPages.establishes, /examined in full/);
  assert.match(fullPages.limitation, /iframes/);
});

// #835: nothing pinned that Requirement 2's two branches must differ on `establishes` specifically --
// the property ADR 0037 relies on is not "the two strings differ" (any accidental wording difference
// would satisfy that), it is that ONLY the complete branch may claim completeness. So this names the
// exact phrase (`/examined in full/`) and asserts its PRESENCE on one branch and its ABSENCE on the
// other, compared directly rather than each checked alone.
test("#835: the truncated branch's `establishes` must NOT claim what the complete branch claims", () => {
  const complete = conformanceScope(CLEAN)[1];
  // `deadline`, not `cap` -- #835's acceptance is explicit that ADR 0037 was written from a `deadline`
  // stop (a time budget running out mid-sweep, the IKEA capture's own shape) and the existing fixture
  // only ever used `cap` (a step-count budget). A stop reason no fixture has used is one this guard has
  // never actually seen fail correctly.
  const truncated = conformanceScope({
    ...CLEAN,
    sweeps: [{ type: "heading", stop: "exhausted" }, { type: "graphic", stop: "deadline" }],
  })[1];
  assert.match(complete.establishes, /examined in full/,
    "the complete branch must still claim completeness -- otherwise this test could pass by both "
    + "branches losing the claim, not by the truncated one correctly lacking it");
  assert.doesNotMatch(truncated.establishes, /examined in full/,
    "the truncated branch's `establishes` must not contain the completeness phrase -- this is the exact "
    + "confusion ADR 0037 exists to prevent: a report claiming a full page while naming truncated sweeps "
    + "underneath it");
  assert.notEqual(complete.establishes, truncated.establishes,
    "belt and suspenders: the two must not be textually identical either");
});

// #835 ACCEPTANCE 4: driven against the REAL IKEA capture named in the row, not only a synthetic fixture.
// `runs/` is gitignored -- a CI runner's checkout never has this local capture, so this SKIPS HONESTLY
// when it is absent, the same pattern `announcement.corpus.test.ts` (this same package) and
// `verify.corpus.test.ts` already use. `sweepOutcomes` is the REAL exported reader, driven on the
// capture's REAL diagnostics -- not a hand-built `sweeps` array standing in for what a real capture
// would produce.
const IKEA_CAPTURE = fileURLToPath(
  new URL("../../../runs/witness/2026-09-09T14-31-43-041Z-www-ikea-com.json", import.meta.url));
/** Why it skips, printed after `# SKIP` (#1415) -- a boolean `skip` prints nothing there. */
const NO_IKEA_CAPTURE = existsSync(IKEA_CAPTURE) ? false
  : `no IKEA capture at ${IKEA_CAPTURE} (runs/ is gitignored; local-only)`;

test("#835 ACCEPTANCE 4: the real IKEA capture (10 of 16 sweep outcomes truncated by `deadline`) still "
  + "keeps the two branches apart", { skip: NO_IKEA_CAPTURE }, () => {
  const record = JSON.parse(readFileSync(IKEA_CAPTURE, "utf8")) as { capture?: { diagnostics?: unknown[] } };
  const diagnostics = record.capture?.diagnostics ?? [];
  const sweeps = sweepOutcomes(diagnostics);
  const truncated = truncatedSweeps(sweeps);
  assert.equal(truncated.length, 10, "the row's own measurement -- re-read the fixture if this drifts");
  assert.ok(truncated.every((s) => s.stop === "deadline"),
    "every truncated outcome on this real capture stops on `deadline`, which is the stop reason ADR "
    + "0037 was written from and the one the synthetic fixture above must also cover");
  const [, fullPages] = conformanceScope({ ...CLEAN, sweeps });
  assert.doesNotMatch(fullPages.establishes, /examined in full/,
    "the real IKEA capture's truncated sweeps must not produce a full-page claim");
  assert.match(fullPages.limitation, /INCOMPLETE/);
});

test("only `exhausted` and `repeat` count as the page ending first", () => {
  // Everything else is us stopping first. Getting this backwards would silently restore the false
  // full-page claim: a capped sweep would be reported as complete.
  assert.equal(truncatedSweeps([{ type: "h", stop: "exhausted" }, { type: "l", stop: "repeat" }]).length, 0);
  for (const stop of ["cap", "deadline", "error", "silent", "channelReset", "focusModeStuck", "budget", "met",
    "browseModeNotEstablished", "placeLost"]) {
    assert.equal(truncatedSweeps([{ type: "h", stop }]).length, 1, `${stop} means we stopped first`);
  }
});

test("a sweep with no recorded stop is not counted as truncated", () => {
  // Absence of a stop reason is "not recorded", which must not become "truncated" — the same
  // could-not-ask/answer-is-no conflation this project refuses everywhere else.
  assert.equal(truncatedSweeps([{ type: "heading" }]).length, 0);
  assert.equal(truncatedSweeps().length, 0);
});

test("sweep outcomes are read from diagnostics, both directions per mark", () => {
  // A sweep walks backwards and forwards from the cursor and either can truncate on its own, so one
  // mark carries two outcomes.
  const outcomes = sweepOutcomes([
    { event: "sweep", type: "heading", prevStop: "exhausted", nextStop: "cap" },
    { event: "structureCensus", graphic: 3 },
    { event: "sweep", type: "link", prevStop: "repeat" },
  ]);
  assert.deepEqual(outcomes, [
    { type: "heading", stop: "exhausted" },
    { type: "heading", stop: "cap" },
    { type: "link", stop: "repeat" },
  ]);
  assert.equal(truncatedSweeps(outcomes).length, 1);
});

test("requirement 4 names the exact stack, because support is only demonstrated for it", () => {
  const [, , , supported] = conformanceScope(CLEAN);
  assert.match(supported.establishes, /NVDA 2026\.1\.1 driving Edge 141/);
  assert.match(supported.limitation, /that one combination only/);
  // Without a browser it must degrade to naming the screen reader alone, not print "undefined".
  const noBrowser = conformanceScope({ ...CLEAN, browser: null })[3];
  assert.match(noBrowser.establishes, /NVDA 2026\.1\.1 actually announced/);
  assert.doesNotMatch(noBrowser.establishes, /undefined|null/);
});

test("requirement 5 names which of the four non-interference criteria went unchecked", () => {
  // These apply to ALL content whether or not it is relied upon, so silence about them is the exact
  // gap §5.2.5 exists to close.
  const [, , , , nonInterference] = conformanceScope(CLEAN);
  assert.match(nonInterference.establishes, /2\.1\.2/);
  assert.match(nonInterference.limitation, /NOT assessed: 1\.4\.2, 2\.2\.2, 2\.3\.1/);
  assert.match(nonInterference.limitation, /whether or not/);
});

test("CAPTURING focus-order evidence does not count as assessing 2.1.2", () => {
  // The trap this asserts against, and the project made it in its own docs: `interaction.focusOrder` is
  // captured by the worker and read by no rule and no scorer head, so a keyboard trap in that array
  // reaches nobody. Only `assessedCriteria` counts — a criterion is covered when something can return a
  // finding for it, not when bytes about it exist.
  const [, , , , nonInterference] = conformanceScope({ ...CLEAN, assessedCriteria: ["1.1.1"] });
  assert.match(nonInterference.limitation, /NOT assessed: 1\.4\.2, 2\.1\.2, 2\.2\.2, 2\.3\.1/);
  assert.match(nonInterference.establishes, /None of the four/);
});

test("requirement 5 says whether the layer that owns 2.3.1 actually ran", () => {
  // "The other layer handles it" is only true if the other layer ran; otherwise it is an unchecked
  // criterion wearing a delegation.
  assert.match(conformanceScope(CLEAN)[4].limitation, /rule-based layer, which ran/);
  assert.match(conformanceScope({ ...CLEAN, ruleLayerRan: false })[4].limitation,
    /rule-based layer, which did NOT run/);
});

test("the four non-interference criteria are the ones WCAG names", () => {
  // Pinned against the spec, so an edit cannot quietly drop one.
  assert.deepEqual([...NON_INTERFERENCE_CRITERIA], ["1.4.2", "2.1.2", "2.2.2", "2.3.1"]);
});

test("the report says plainly that it is NOT a conformance claim", () => {
  // §5.3 specifies what a claim must carry, and two of the five components are the author's determination
  // about their own site rather than anything a tool can observe. A document listing WCAG criteria,
  // evidence and a date looks exactly like a claim to a reader who has not read §5.3.
  const disclaimer = notAConformanceClaim();
  assert.match(disclaimer.name, /not a conformance claim/i);
  assert.match(disclaimer.limitation, /relied upon/i, "must name the components only the author can supply");
  assert.match(disclaimer.limitation, /no level is asserted/i);
});

test("requirement 2 admits one viewport, iframes, and single-URI application states", () => {
  // Three separate things WCAG counts as part of "the full page" that we do not reach. The third is the
  // least obvious: an application at one URI is ONE page, so its dialogs and wizard steps belong to it.
  const [, fullPages] = conformanceScope(CLEAN);
  assert.match(fullPages.limitation, /viewport/i);
  assert.match(fullPages.limitation, /iframes/i);
  assert.match(fullPages.limitation, /without a URL change/i);
});

/**
 * #1438: THE FRAME SCOPE IS STATED PER LAYER, in every branch of Requirement 2.
 *
 * All five sentences said "iframes not entered", and rehearsals 4 and 5 read it beside three axe findings addressed
 * `["iframe", …]` and a transcript that went into the YouTube player's frame ("Video, frame, clickable" at line 101,
 * "out of frame" at 110). Neither layer stays out of an iframe:
 *   - the rule layer: `new AxeBuilder({ page }).analyze()` (packages/cli/src/scan/axe.ts), and @axe-core/playwright
 *     "automatically injects into all frames";
 *   - the screen-reader layer: its read-through and sweeps follow the screen reader into a frame, but the probe
 *     operates nothing announced as a frame or embedded object (#1363), and the DOM counts read the top document
 *     only (`document.querySelectorAll`).
 * `conformanceScope` never sees findings, only whether the rule layer ran, so the rule clause turns on that.
 */
const REQUIREMENT_2_BRANCHES: { name: string, marker: RegExp, input: ConformanceScopeInput }[] = [
  { name: "complete", marker: /examined in full/, input: CLEAN },
  { name: "truncated", marker: /INCOMPLETE/,
    input: { ...CLEAN, sweeps: [{ type: "heading", stop: "exhausted" }, { type: "graphic", stop: "deadline" }] } },
  { name: "short of the census (#887)", marker: /fewer trips/,
    input: { ...CLEAN, census: { link: 57 },
      sweeps: [{ type: "link", stop: "exhausted", trips: 3, found: 2 }, { type: "link", stop: "exhausted", trips: 3, found: 2 }] } },
  { name: "sealed inside a dialog (#897)", marker: /modal dialog was open/,
    input: { ...CLEAN,
      sweeps: [{ type: "link", stop: "exhausted", openDialog: "Hub Bot" }, { type: "link", stop: "exhausted", openDialog: "Hub Bot" }] } },
  { name: "left the site (#1363)", marker: /examination ENDED/,
    input: { ...CLEAN, leftSite: { control: "Video, frame, clickable", notExamined: ["links"] } } },
];

const requirement2 = (input: ConformanceScopeInput) => conformanceScope(input)[1];
const both = (r: { establishes: string, limitation: string }) => `${r.establishes} ${r.limitation}`;

test("#1438: no branch of requirement 2 says iframes were not entered, and each states the screen reader's frame scope", () => {
  for (const { name, marker, input } of REQUIREMENT_2_BRANCHES) {
    const text = both(requirement2(input));
    assert.match(text, marker, `the positive control: the ${name} branch was actually reached`);
    assert.doesNotMatch(text, /iframes?\s+(?:is\s+|are\s+)?not\s+entered/i, `${name}: "not entered" is false for both layers`);
    assert.match(text, /screen reader\x27s read-through and sweeps can pass into a frame/i, `${name}: the screen-reader layer's scope`);
    assert.match(text, /nothing inside a frame or embedded object is operated/i, `${name}: what it does not do inside one`);
    assert.match(text, /top document only/i, `${name}: what the element counts cover`);
  }
});

test("#1438: when the rule layer ran, requirement 2 says axe examines iframe documents, in every branch", () => {
  for (const { name, input } of REQUIREMENT_2_BRANCHES) {
    assert.match(both(requirement2({ ...input, ruleLayerRan: true })), /rule layer \(axe-core\) examines iframe documents too/i, name);
  }
});

test("#1438: when the rule layer did not run, requirement 2 says so instead, and still states the screen-reader scope", () => {
  for (const { name, input } of REQUIREMENT_2_BRANCHES) {
    const text = both(requirement2({ ...input, ruleLayerRan: false }));
    assert.doesNotMatch(text, /axe-core\) examines iframe/i, `${name}: no claim for a layer that did not run`);
    assert.match(text, /the rule layer did not run/i, name);
    assert.match(text, /screen reader\x27s read-through and sweeps can pass into a frame/i, `${name}: the positive control`);
  }
});

test("requirement 3 admits third-party content, which §5.4 exists for", () => {
  const [, , processes] = conformanceScope(CLEAN);
  assert.match(processes.limitation, /third-party/i);
  assert.match(processes.limitation, /cannot control/i);
});

test("requirement 4 admits one language and one technology configuration", () => {
  // §5.5 requires each language offered to conform on its own, and §5.2.5 requires conformance with the
  // technology turned off or unsupported. We do neither, and silence about them would read as coverage.
  const [, , , supported] = conformanceScope(CLEAN);
  assert.match(supported.limitation, /language/i);
  assert.match(supported.limitation, /turned OFF|unsupported/i);
});

test("a truncated FOCUS probe is reported like a truncated sweep", () => {
  // It is not a quick-nav sweep, but it stops after a fixed number of Tab presses and the consequence is
  // the same: a keyboard trap past that point was never looked for. 2.1.2 must not read as passed.
  const outcomes = sweepOutcomes([
    { event: "focusOrder", stops: 12, truncated: true, stalled: false },
    { event: "focusOrder", stops: 4, truncated: false, stalled: false },
  ]);
  assert.deepEqual(outcomes, [{ type: "focusOrder", stop: "cap" }]);
  assert.equal(truncatedSweeps(outcomes).length, 1);
});

/**
 * Measured coverage — the number that replaces the word "INCOMPLETE".
 *
 * A real page reported `link (cap)` and the report could only say examination was incomplete. A reader cannot
 * act on that: missing two links and missing two hundred are the same sentence. The census is the browser's own
 * element count, so the reach can be stated — and when the census is absent that must read as UNKNOWN, never as
 * full coverage, which is this project's first rule applied to its own reporting.
 */
test("states reach per type against the browser's own count", () => {
  const coverage = sweepCoverage({
    assessedCriteria: [], screenReader: "NVDA", ruleLayerRan: true,
    census: { heading: 10, landmark: 5, link: 57, graphic: 12 },
    swept: { heading: 10, landmark: 5, link: 46, graphic: 12 },
  });
  assert.deepEqual(coverage.find((c) => c.type === "link"),
    // `examined: "examined"` with NO sweep outcomes given, and that is the deliberate default (#677):
    // a capture predating the stop marks must not be relabelled as truncated on a field it never had.
    // `reachable === present` with no raw census supplied: both denominators fall back to the same
    // number, which is exactly what a capture predating `censusElements` must keep doing.
    { type: "link", reached: 46, present: 57, reachable: 57, complete: false, examined: "examined" });
  assert.equal(coverage.every((c) => c.type === "link" || c.complete), true);
});

test("a missing census yields NO coverage claim, not a claim of full coverage", () => {
  assert.deepEqual(sweepCoverage({
    assessedCriteria: [], screenReader: "NVDA", ruleLayerRan: true,
    census: null, swept: { link: 46 },
  }), []);
});

test("a failed census makes the report say coverage is UNKNOWN", () => {
  const [, fullPages] = conformanceScope({
    assessedCriteria: ["1.1.1"], screenReader: "NVDA", ruleLayerRan: true,
    sweeps: [{ type: "link", stop: "exhausted" }], census: null, swept: { link: 46 },
  });
  assert.match(fullPages.establishes + fullPages.limitation, /coverage could not be measured/i);
});

test("reaching MORE than the census counted is not a coverage gap", () => {
  // The two walk different trees: the sweep walks what the screen reader exposes, the census walks the AX
  // tree, and a link inside a list can be announced twice. Calling that incomplete would report a defect in
  // the page for a disagreement between two measuring instruments.
  const [link] = sweepCoverage({
    assessedCriteria: [], screenReader: "NVDA", ruleLayerRan: true,
    census: { link: 40 }, swept: { link: 46 },
  });
  assert.equal(link.complete, true);
});

test("types with no census entry are omitted rather than given an invented denominator", () => {
  const coverage = sweepCoverage({
    assessedCriteria: [], screenReader: "NVDA", ruleLayerRan: true,
    census: { link: 10 }, swept: { link: 10, formField: 13, list: 4 },
  });
  assert.deepEqual(coverage.map((c) => c.type), ["link"]);
});

test("THE COVERAGE SENTENCE COMPARES LIKE WITH LIKE when the census has distinct names", () => {
  // Its own comment has named this since it was written: the sweep deduplicates by announcement, so 66
  // images with 47 distinct alt values were reported as "5 of 66" — "understating our own coverage is the
  // safe direction to be wrong in, but it is still wrong". `census.distinct` is the number that fixes it.
  const scope = conformanceScope({
    assessedCriteria: ["1.1.1"], screenReader: "NVDA 2026.1", ruleLayerRan: false,
    census: { graphic: 47 }, swept: { graphic: 47 }, censusCountsDistinctNames: true,
  } as never);
  const text = JSON.stringify(scope);
  assert.match(text, /DISTINCT NAMES the browser/, "the sentence must say which denominator it used");
  assert.match(text, /like compared with like/);
});

test("an older capture keeps the honest caveat, rather than claiming a comparison it cannot make", () => {
  // Absent `distinct` is not a licence to pretend. Every capture before 2026-08-29 is in this state.
  const scope = conformanceScope({
    assessedCriteria: ["1.1.1"], screenReader: "NVDA 2026.1", ruleLayerRan: false,
    census: { graphic: 66 }, swept: { graphic: 5 },
  } as never);
  assert.match(JSON.stringify(scope), /identical announcements collapse/);
});

test("censusCountsDistinctNames reads the MARK, and absence is false rather than a throw", () => {
  assert.equal(censusCountsDistinctNames([{ event: "structureCensus", distinct: { link: 3 } }]), true);
  assert.equal(censusCountsDistinctNames([{ event: "structureCensus", link: 3 }]), false,
    "a census without `distinct` cannot support the like-for-like sentence");
  assert.equal(censusCountsDistinctNames([]), false);
});

test("censusFromDiagnostics PREFERS the distinct-name count, which is what the sweep can be compared with", () => {
  // The test above asserts the SENTENCE and feeds `conformanceScope` a census directly, so it never
  // exercised the merge — a mutation removing the merge left it green. Caught by mutation, not by reading:
  // a test that cannot see its own subject disabled is the shape this repo keeps paying for.
  const census = censusFromDiagnostics([
    { event: "structureCensus", graphic: 66, link: 58, distinct: { graphic: 47, link: 51 } },
  ]);
  assert.equal(census?.graphic, 47, "66 elements collapse to 47 distinct alt values; the sweep sees 47");
  assert.equal(census?.link, 51);
});

// --- #685/#691: calendly's OAuth-redirected census, "reach 44/1" printed and quoted as evidence ---

/**
 * `runs/witness/2026-09-09T08-12-27-003Z-calendly-com.json`, verbatim (`runs/` is gitignored and not
 * available in CI — the same reason `verify.test.ts` pins the `w3.org` and `tfl.gov.uk` real-page shapes
 * as literal fixtures rather than reading a file). The form probe activated calendly's own "Continue with
 * Google" button (`interaction.formChanges`: `{control:"Continue with Google, button", kind:"submit",
 * after:"unavailable, busy"}`), which navigated to `accounts.google.com`'s sign-in screen BEFORE the
 * census ran — `structural` (the sweep) read 44 real calendly headings, `structureCensus` (taken later, at
 * the time this fix closes) read Google's page: `heading:1, link:5, targetMatch:"fallback", candidates:1`.
 * 10:42Z re-ran the identical script on a redeployed fleet and produced byte-identical numbers; 10:50Z
 * with `probeForms` off navigated nowhere and its census (`targetMatch:"fallback", candidates:2` — the
 * ambiguity is calendly's own CDP target resolution, not proof of navigation) agreed with its own 44/46
 * sweep. Confirmed live by reading all three files before writing this fixture, not assumed from the
 * incident report.
 */
const CALENDLY_08_12Z_CENSUS = [
  { event: "structureCensus", atMs: 258312, landmark: 2, heading: 1, link: 5, graphic: 1, formControl: 6,
    targetMatch: "fallback", candidates: 1,
    targetUrl: "https://accounts.google.com/v3/signin/identifier?...",
    expectedUrl: "https://calendly.com/" },
];
const CALENDLY_08_12Z_SWEPT = { heading: 44, landmark: 19, link: 0, graphic: 0 };
const CALENDLY_08_12Z_ROUTE_CHANGE = {
  control: "Privacy Policy, visited, link",
  titleBefore: "Sign in - Google Accounts",
  titleAfter: "Privacy Notice Calendly - Profile 1 - Microsoft​ Edge",
};

test("censusFromDiagnostics REFUSES a fallback-target census outright, not just a failed one", () => {
  assert.equal(censusFromDiagnostics(CALENDLY_08_12Z_CENSUS), null,
    "a census that could not confirm its own target must read as 'coverage unknown', the same as no "
    + "census at all -- never as a real, small page");
});

test("MUTATION TARGET: censusTargetMismatchReason names the mismatch on the real 08:12Z capture, with "
  + "both numbers", () => {
  const reason = censusTargetMismatchReason(CALENDLY_08_12Z_CENSUS, CALENDLY_08_12Z_SWEPT);
  assert.ok(reason, "a fallback-target census must produce a reason, not silently agree with the sweep");
  assert.match(reason as string, /44 swept against 1 the census claims/,
    "the exact numbers that were printed and quoted as evidence today must be traceable in the refusal");
  assert.match(reason as string, /UNKNOWN/, "coverage must read as unknown, not as a small real page");
  assert.doesNotMatch(reason as string, /form probe/i,
    "the cause is named from THIS capture's own recorded evidence, never a hardcoded mechanism a report "
    + "reader cannot actually see run");
});

test("the routeChange title transition is quoted verbatim when this capture recorded one", () => {
  const reason = censusTargetMismatchReason(CALENDLY_08_12Z_CENSUS, CALENDLY_08_12Z_SWEPT,
    CALENDLY_08_12Z_ROUTE_CHANGE);
  assert.match(reason as string, /"Sign in - Google Accounts" to "Privacy Notice Calendly/,
    "an observed fact this capture already recorded, not an inferred cause");
});

test("no routeChange evidence -- the reason still fires, just without the title note", () => {
  const reason = censusTargetMismatchReason(CALENDLY_08_12Z_CENSUS, CALENDLY_08_12Z_SWEPT, null);
  assert.ok(reason);
  assert.doesNotMatch(reason as string, /titleBefore|undefined/i);
});

test("a MATCHED target (hubspot/ikea's own shape) is never refused, even with a real coverage gap", () => {
  // hubspot's real capture the same session: sweep found 1 heading against the (TRUSTED, matched) census's
  // 28 -- a genuine 'reached almost none of this page' finding, not a mismatched document. The refusal
  // must not fire here, or a real, useful finding would be silently swallowed by this fix.
  const matched = [{ event: "structureCensus", heading: 28, targetMatch: "matched", candidates: 1 }];
  assert.equal(censusTargetMismatchReason(matched, { heading: 1 }), null);
  assert.equal(censusFromDiagnostics(matched)?.heading, 28, "a matched census is trusted as before");
});

test("a census that predates `targetMatch` entirely is trusted as before -- this field cannot "
  + "retroactively accuse a capture it was never computed for", () => {
  const noTargetMatch = [{ event: "structureCensus", heading: 40 }];
  assert.equal(censusTargetMismatchReason(noTargetMatch, { heading: 40 }), null);
  assert.equal(censusFromDiagnostics(noTargetMatch)?.heading, 40);
});

test("the full report over the real 08:12Z capture states the refusal, never 'reached in full'", () => {
  const scope = conformanceScope({
    assessedCriteria: ["1.3.1"], screenReader: "NVDA 2026.1.1", ruleLayerRan: false,
    census: censusFromDiagnostics(CALENDLY_08_12Z_CENSUS), swept: CALENDLY_08_12Z_SWEPT,
    censusMismatchReason: censusTargetMismatchReason(CALENDLY_08_12Z_CENSUS, CALENDLY_08_12Z_SWEPT,
      CALENDLY_08_12Z_ROUTE_CHANGE),
  } as never);
  const text = JSON.stringify(scope);
  assert.match(text, /44 swept against 1 the census claims/);
  // The exact OLD success-claim sentence `coverageSentence` prints when every type's `complete` reads
  // true -- not the bare phrase, which this fix's own explanation legitimately quotes.
  assert.doesNotMatch(text, /Every type with ground truth was reached in full/,
    "the old, misleading claim this fix exists to stop printing over a page that was never examined");
});

test("and falls back to the element count when the capture predates `distinct`", () => {
  const census = censusFromDiagnostics([{ event: "structureCensus", graphic: 66 }]);
  assert.equal(census?.graphic, 66, "an older capture keeps its only number, and the sentence says so");
});


// --- #677: the absence of a measurement is not the measurement zero ---

test("NOT EXAMINED is distinct from found-nothing, and PARTIAL is distinct from both -- the three states "
  + "read off the stop reasons every capture already carries", () => {
  // The real shape of `2026-09-09T08-20-19-020Z-www-ikea-com.json`: one sweep spent the whole budget and
  // five never ran. `formField` is the case a BINARY would report wrongly -- it also stopped on
  // `deadline`, and it found 100.
  assert.equal(examinationState(["exhausted", "exhausted"], 80), "examined");
  assert.equal(examinationState(["deadline", "deadline"], 100), "partial",
    "it examined a great deal and then ran out; calling that NOT EXAMINED is false in the other direction");
  assert.equal(examinationState(["deadline", "deadline"], 0), "not-examined");
  assert.equal(examinationState(["exhausted", "deadline"], 0), "not-examined",
    "a sweep walks both directions and either can truncate independently");
  assert.equal(examinationState([undefined, undefined], 0), "examined",
    "a capture predating the stop marks has no stop reason, and reading that silence as truncation would "
    + "relabel the whole corpus on a field that did not exist when it was taken");
});

test("THE REPORT SAYS SO: a type whose sweep never ran renders as NOT EXAMINED, never as `0/340` -- the "
  + "sentence a reader acts on is where this defect was survivable", () => {
  const input = {
    assessedCriteria: ["1.1.1"], screenReader: "NVDA", ruleLayerRan: true,
    census: { heading: 80, link: 340 },
    swept: { heading: 80, link: 0 },
    sweeps: [
      { type: "heading", stop: "exhausted" }, { type: "heading", stop: "exhausted" },
      { type: "link", stop: "deadline" }, { type: "link", stop: "deadline" },
    ],
  };
  const sentence = conformanceScope(input).map((r) => r.establishes + " " + r.limitation).join(" ");
  assert.match(sentence, /link NOT EXAMINED \(of 340\)/,
    "`link 0/340` is a true number answering a question nobody asked: it reads as a coverage shortfall "
    + "and means the capture is truncated");
  assert.match(sentence, /TRUNCATED/);
  assert.doesNotMatch(sentence, /link 0\/340/);
  assert.match(sentence, /heading 80\/80/, "a type that DID run still reports its reach normally");
});

/**
 * #687 — Requirement 2 has always said "one viewport, one state, one document" without saying WHICH.
 */
test("Full pages names the document the report describes, and omits the sentence when nobody read one", () => {
  const base = { assessedCriteria: ["1.1.1"], screenReader: "NVDA 2024.4", ruleLayerRan: false };
  const identified = conformanceScope({
    ...base,
    documentIdentity: documentIdentity({ diagnostics: [
      { event: "structureCensus", targetUrl: "https://calendly.com/scheduling", targetMatch: "fallback" },
      { event: "domCensus", tabbable: 98, heading: 28 },
      { event: "titleSource", title: "Automated scheduling software", source: "document" },
    ] }),
  }).find((r) => r.number === 2)!;
  assert.match(identified.limitation, /served https:\/\/calendly\.com\/scheduling/);
  assert.match(identified.limitation, /tabbable=98/);

  // ABSENT MEANS ABSENT. A report that named "the page you asked for" from a reading nobody took would be
  // the claim this whole row exists to stop something making.
  const anonymous = conformanceScope(base).find((r) => r.number === 2)!;
  assert.doesNotMatch(anonymous.limitation, /Document /);
  assert.doesNotMatch(anonymous.limitation, /NOT RECORDED/);
});

/**
 * #677 — TWO DENOMINATORS, BECAUSE "NOT EXAMINED (of N)" AND "reach R/N" ASK DIFFERENT QUESTIONS.
 *
 * `distinct` collapses by NAME and an element with no name counts as its own, so on a page with unnamed
 * graphics it is nearly the element count. Measured 2026-09-09: calendly `graphic=63, graphicUnnamed=38,
 * distinct.graphic=61` (two collapsed); ikea `graphic=205, graphicUnnamed=0, distinct.graphic=165`
 * (forty collapsed, correctly).
 */
const calendlyGraphics = {
  assessedCriteria: [], screenReader: "NVDA", ruleLayerRan: true,
  census: { graphic: 61 },                                  // distinct-overlaid, as the reader produces it
  censusElements: { graphic: 63, graphicUnnamed: 38 },       // raw, straight off the mark
  swept: { graphic: 10 },
};

test("reach excludes what a sweep could never announce; NOT EXAMINED counts every element", () => {
  const [graphic] = sweepCoverage(calendlyGraphics);
  assert.equal(graphic.present, 63, "NOT EXAMINED asks how much of the page went unlooked-at");
  assert.equal(graphic.reachable, 23, "61 distinct minus 38 unnamed — distinct names among NAMED elements");
  assert.equal(graphic.reached, 10);
  assert.equal(graphic.complete, false);
});

test("the sentence states both numbers, so neither denominator can be mistaken for the other", () => {
  const sentence = conformanceScope({ ...calendlyGraphics, sweeps: [] })
    .find((r) => r.number === 2)!.establishes;
  assert.match(sentence, /graphic 10\/23 of 63 on the page/);
});

test("without the raw census, both denominators fall back and the report is unchanged", () => {
  // A capture predating `censusElements` must read exactly as it always did. Reporting a NEW number on an
  // OLD capture would be this project's own defect — a value invented from an absent measurement.
  const [graphic] = sweepCoverage({ ...calendlyGraphics, censusElements: null });
  assert.equal(graphic.present, 61);
  assert.equal(graphic.reachable, 61);
  const sentence = conformanceScope({ ...calendlyGraphics, censusElements: null, sweeps: [] })
    .find((r) => r.number === 2)!.establishes;
  assert.match(sentence, /graphic 10\/61/);
  assert.doesNotMatch(sentence, /on the page/);
});

test("a type with every element named is untouched by the correction", () => {
  // ikea's graphics: 205 raw, 0 unnamed, 165 distinct. The dedupe is real name-collapsing and must survive.
  const [graphic] = sweepCoverage({
    assessedCriteria: [], screenReader: "NVDA", ruleLayerRan: true,
    census: { graphic: 165 }, censusElements: { graphic: 205, graphicUnnamed: 0 }, swept: { graphic: 165 },
  });
  assert.equal(graphic.reachable, 165, "nothing unnamed, so nothing to subtract");
  assert.equal(graphic.present, 205);
  assert.equal(graphic.complete, true, "reaching every NAMED graphic is complete reach");
});

test("a nonsense denominator is clamped rather than printed", () => {
  // The two numbers come from one mark and cannot disagree today. A reach of "10/-3" would render rather
  // than fail, and a nonsense number in a report is worse than a conservative one.
  const [graphic] = sweepCoverage({
    assessedCriteria: [], screenReader: "NVDA", ruleLayerRan: true,
    census: { graphic: 5 }, censusElements: { graphic: 9, graphicUnnamed: 9 }, swept: { graphic: 1 },
  });
  assert.equal(graphic.reachable, 0);
});

/**
 * #1855 — measured on a real report: `landmark 15/13` (reach EXCEEDS the census) sat in the same sentence
 * as `link 13/70` (a genuine shortfall), and the trailing "a shortfall here is a coverage question about
 * this tool" read as though it applied to landmark's number too. It must not: exceeding the census is a
 * different, harmless fact (the sweep announced the same distinct name more than once), and the sentence
 * has to say that FOR THE TYPE THAT EXCEEDED rather than let one caveat cover both.
 */
const w3Shape = {
  assessedCriteria: [], screenReader: "NVDA", ruleLayerRan: true, sweeps: [],
  census: { heading: 19, landmark: 13, link: 75, graphic: 3 },
  swept: { heading: 19, landmark: 15, link: 13, graphic: 1 },
};

test("a type whose reach exceeds the census is named as fine, separately from a real shortfall", () => {
  const said = conformanceScope(w3Shape).find((r) => r.number === 2)!.establishes;
  assert.match(said, /landmark 15\/13/, "the exceeding number is still printed plainly");
  assert.match(said, /Reach ABOVE the count for landmark is not an error/);
  assert.match(said, /A shortfall here is a coverage question about this tool, not a finding about the page/,
    "link 13\\/70 is a genuine shortfall and still needs its own caveat");
});

test("reach exceeding the census with NO other shortfall gets the exceeds note, not the old blanket line", () => {
  const said = conformanceScope({
    ...w3Shape, census: { landmark: 13 }, swept: { landmark: 15 },
  }).find((r) => r.number === 2)!.establishes;
  assert.match(said, /Reach ABOVE the count for landmark is not an error/);
  assert.doesNotMatch(said, /Every type with ground truth was reached in full/,
    "that sentence undersells an exceeding type -- it reads as an exact match, not as more than expected");
});

test("censusElementCounts returns the RAW counts, with no distinct laid over them", () => {
  const raw = censusElementCounts([
    { event: "structureCensus", graphic: 63, graphicUnnamed: 38, link: 76, distinct: { graphic: 61 } }]);
  assert.equal(raw?.graphic, 63, "the distinct overlay must not reach this reader");
  assert.equal(raw?.graphicUnnamed, 38, "the unnamed count is what `reachable` subtracts");
  assert.equal(censusElementCounts([{ event: "structureCensus", error: "CDP listed no page target" }]), null,
    "a failed census is not a reading");
  assert.equal(censusElementCounts([]), null);
});

/**
 * #677 part 2 — A CONTROL THE BUDGET REFUSED AND A CONTROL THAT SAID NOTHING PRODUCE THE SAME EVIDENCE.
 */
const withBudget = (budget: ConformanceScopeInput["activationBudget"]) =>
  conformanceScope({ assessedCriteria: [], screenReader: "NVDA", ruleLayerRan: true, sweeps: [],
    activationBudget: budget }).find((r) => r.number === 2)!.limitation;

test("an exhausted activation budget is reported as NOT ACTIVATED, with the count", () => {
  const said = withBudget({ fields: 100, allowed: 60, skipped: 40, exhausted: true });
  assert.match(said, /40 of 100 form control\(s\) were NOT ACTIVATED/);
  assert.match(said, /statement about this capture and not about the page/);
});

test("a budget that covered every control says so, rather than saying nothing", () => {
  // ALWAYS PRINTED, including the good case. A line that appears only when something went wrong cannot
  // tell "nothing went wrong" from "nobody looked" — the distinction this whole row is about.
  const said = withBudget({ fields: 12, allowed: 12, skipped: 0, exhausted: false });
  assert.match(said, /Every one of the 12 form control\(s\) found was offered/);
  assert.doesNotMatch(said, /NOT ACTIVATED/);
});

test("a control never offered is said so with the worker's reason, not counted as a spent budget (A11-1122)", () => {
  const said = withBudget({ fields: 12, allowed: 0, skipped: 0, exhausted: false, notReached: 12,
    notReachedWhy: "the press walk failed: moveToPreviousFormField timed out after 6000ms" });
  assert.match(said, /12 of 12 form control\(s\) were NEVER OFFERED to the activation probe \(the press walk failed: moveToPreviousFormField timed out after 6000ms\), so any absence/);
  assert.match(said, /statement about this capture and not about the page/);
  assert.doesNotMatch(said, /Every one of|budget ran out|NOT ACTIVATED/);
});

test("refused and never-offered controls are each counted, against one total", () => {
  const said = withBudget({ fields: 10, allowed: 3, skipped: 2, exhausted: true, notReached: 5,
    notReachedWhy: "the press walk ended early: deadline" });
  assert.match(said, /2 of 10 form control\(s\) were NOT ACTIVATED/);
  assert.match(said, /5 of 10 form control\(s\) were NEVER OFFERED/);
  assert.doesNotMatch(said, /Every one of/);
});

test("the reason is put on one line, and a mark with none still says the controls were never offered", () => {
  const counts = { fields: 4, allowed: 0, skipped: 0, exhausted: false, notReached: 4 };
  assert.match(withBudget({ ...counts, notReachedWhy: "the press walk failed: boom\n    at next\n" }),
    /\(the press walk failed: boom at next\)/);
  assert.match(withBudget(counts), /4 of 4 [^(]*\(s\) were NEVER OFFERED [^(]*\(the capture recorded no reason\)/);
});

test("activationBudgetFromDiagnostics reads the never-offered count and its reason", () => {
  const read = activationBudgetFromDiagnostics([
    { event: "activationBudget", budgetMs: 1000, spentMs: 0, allowed: 0, skipped: 0, exhausted: false,
      fields: 12, notReached: 12, notReachedWhy: "the press walk failed: boom" }]);
  assert.deepEqual(read, { fields: 12, allowed: 0, skipped: 0, exhausted: false, notReached: 12,
    notReachedWhy: "the press walk failed: boom" });
});

test("only a count of one or more is read as never offered", () => {
  const read = (notReached: unknown) => activationBudgetFromDiagnostics([
    { event: "activationBudget", allowed: 0, skipped: 0, fields: 1, notReached }])!.notReached;
  assert.equal(read(1), 1);
  assert.equal(read(0), undefined);
  assert.equal(read("1"), undefined);
});

test("no budget, or no controls, states nothing at all", () => {
  // A configured form activates exactly the control the author named and keeps no budget; a page with no
  // form controls consulted none. Neither is a coverage claim, and inventing one would be the defect.
  assert.doesNotMatch(withBudget(null), /activation probe|NOT ACTIVATED|form control/);
  assert.doesNotMatch(withBudget({ fields: 0, allowed: 0, skipped: 0, exhausted: false }),
    /activation probe|NOT ACTIVATED|form control/);
});

/**
 * #1855 — a real report read `Render (domCensus): ..., formField=1, ...` two sentences before "Every one
 * of the 18 form control(s) found was offered to the activation probe", and two independent fresh readers
 * both flagged the gap as a contradiction. It is not one: `domCensus.formField` is a narrow DOM selector
 * (`input`/`select`/`textarea`/`role=textbox`/`role=combobox`); the activation count is every stop the
 * screen reader's own quick-navigation key made over a wider role set including buttons, checkboxes,
 * radios, switches and sliders. The report must say so, and only when there is a render-line number for
 * the reader to have been confused by in the first place.
 */
const withBudgetAndRender = (
  budget: ConformanceScopeInput["activationBudget"], identity?: ConformanceScopeInput["documentIdentity"],
) => conformanceScope({ assessedCriteria: [], screenReader: "NVDA", ruleLayerRan: true, sweeps: [],
  activationBudget: budget, documentIdentity: identity }).find((r) => r.number === 2)!.limitation;

test("the form-control count explains itself against the render line's own formField figure", () => {
  const identity = documentIdentity({ diagnostics: [{ event: "domCensus", formField: 1, tabbable: 78 }] });
  const said = withBudgetAndRender({ fields: 18, allowed: 18, skipped: 0, exhausted: false }, identity);
  assert.match(said, /formField=1/, "the render line's own number is still printed");
  assert.match(said, /Every one of the 18 form control\(s\) found was offered/);
  assert.match(said, /wider alphabet than the `formField` figure on the render line above/);
  assert.match(said, /legitimately differ/);
});

test("the same note covers the NOT ACTIVATED branch, not only the clean one", () => {
  const identity = documentIdentity({ diagnostics: [{ event: "domCensus", formField: 2 }] });
  const said = withBudgetAndRender({ fields: 50, allowed: 30, skipped: 20, exhausted: true }, identity);
  assert.match(said, /20 of 50 form control\(s\) were NOT ACTIVATED/);
  assert.match(said, /wider alphabet than the `formField` figure on the render line above/);
});

test("no note when there is no render-line formField figure to have looked contradictory", () => {
  // No `documentIdentity` at all (the plain `withBudget` fixture above) already covers the "no identity"
  // case implicitly; this covers an identity that read OTHER counts but never `formField`.
  const identity = documentIdentity({ diagnostics: [{ event: "domCensus", tabbable: 78, heading: 19 }] });
  const said = withBudgetAndRender({ fields: 18, allowed: 18, skipped: 0, exhausted: false }, identity);
  assert.match(said, /Every one of the 18 form control\(s\) found was offered/);
  assert.doesNotMatch(said, /wider alphabet/);
});

test("#2116: an identity that read nothing reaches the limitation as 'no document identity was read', not as a render", () => {
  const said = withBudgetAndRender({ fields: 18, allowed: 18, skipped: 0, exhausted: false },
    documentIdentity({ diagnostics: [] }));
  assert.match(said, /No document identity was read: served document NOT RECORDED\./,
    "the honest half survives: the reader is told the document is not recorded");
  assert.doesNotMatch(said, /Document [0-9a-f]{8}\b/, "and the render-shaped label the dishonest half carried is gone");
  // THE POSITIVE CONTROL: an identity that read a served path is still named.
  const named = withBudgetAndRender({ fields: 18, allowed: 18, skipped: 0, exhausted: false },
    documentIdentity({ diagnostics: [{ event: "structureCensus", targetUrl: "https://example.org/a" }] }));
  assert.match(named, /Document [0-9a-f]{8}: served https:\/\/example\.org\/a/);
});

test("activationBudgetFromDiagnostics reads the mark, and absence is null rather than a zeroed budget", () => {
  const read = activationBudgetFromDiagnostics([
    { event: "activationBudget", budgetMs: 175000, spentMs: 175200, allowed: 60, skipped: 40,
      exhausted: true, fields: 100 }]);
  assert.deepEqual(read, { fields: 100, allowed: 60, skipped: 40, exhausted: true });
  assert.equal(activationBudgetFromDiagnostics([]), null,
    "a capture with no mark has no budget — not a budget of zero, which would claim it covered everything");
});

/**
 * THE CENSUS ELEMENT COUNTS ARE READ OFF A DENYLIST, AND #854 ADDS A FIELD — so this pins the interaction
 * rather than the intention. `censusElementCounts` and `censusFromDiagnostics` take every numeric field on
 * the `structureCensus` mark except `event` and `atMs`; a flat `readAtMs: 3200` would have arrived here as
 * an element type named `readAtMs` with 3,200 of them, and no test in either package would have noticed.
 *
 * The capture nests it under `readAt` for exactly this reason. This test is the other end of that
 * agreement: flattening it there breaks here, which is where the damage would actually be done.
 */
test("the census read moment is not reported as an element count", () => {
  const diagnostics = [{
    event: "structureCensus", atMs: 452791,
    heading: 69, formControl: 125, landmark: 12,
    readAt: { startedAtMs: 5211, tookMs: 47 },
  }];
  const counts = censusElementCounts(diagnostics);
  assert.deepEqual(counts, { heading: 69, formControl: 125, landmark: 12 });

  // The mutation that would have shipped it: the same numbers, flat.
  const flattened = [{
    event: "structureCensus", atMs: 452791,
    heading: 69, formControl: 125, landmark: 12,
    readAtMs: 5211, readTookMs: 47,
  }];
  assert.deepEqual(Object.keys(censusElementCounts(flattened) ?? {}).sort(),
    ["formControl", "heading", "landmark", "readAtMs", "readTookMs"],
    "this is what a flat field does here — two invented element types, silently");
});

/**
 * THE TRAP WAS SPRUNG, AND #865 IS THE FIX — this test used to assert the current (wrong) behaviour, so
 * the day it was narrowed would be visible rather than silent. That day is this one: `candidates` (how
 * many CDP page targets `structuralCensus()` had to choose from — a diagnostic about the READ, not the
 * page) is now excluded by `censusNumericCounts`, the ONE shared predicate both `censusElementCounts` and
 * `censusFromDiagnostics` call, replacing the two copies of the same denylist line this row's title names.
 *
 * `graphicUnnamed`/`graphicExempted` stay — they are genuine sub-counts `reachableCountOf` and
 * `elementCountOf` look up by name elsewhere in `conformance.ts`, not incidental leakage, and #865's own
 * design-decision comment (posted to the row before this code was written) is explicit that narrowing them
 * too is not part of this fix.
 *
 * Read off the marks of 8 real captures at filing time, this was the ONLY field five years^Wminutes of a
 * denylist missed; the risk that a FUTURE flat field repeats it is named in `censusNumericCounts`'s own
 * comment, not solved here — solving it means nesting at the source (`browser-session.mjs`) or importing a
 * canonical key list, both rejected for this row (see the design comment on #865 for why).
 */
test("ACCEPTANCE #865: candidates -- a fact about the READ -- is no longer reported as an element count", () => {
  const realShape = [{
    event: "structureCensus", atMs: 452791,
    heading: 69, landmark: 12, link: 340, graphic: 165, formControl: 125,
    graphicUnnamed: 9, graphicExempted: 3,
    // Not the page. How many CDP targets the census could have read, and which one it took.
    candidates: 1, targetMatch: "matched", targetUrl: "https://www.ikea.com/de/de/",
  }];
  assert.deepEqual(Object.keys(censusElementCounts(realShape) ?? {}).sort(),
    ["formControl", "graphic", "graphicExempted", "graphicUnnamed", "heading", "landmark", "link"],
    "candidates must be gone; the two graphic sub-counts stay, they are genuine lookups, not leakage");
  assert.deepEqual(Object.keys(censusFromDiagnostics(realShape) ?? {}).sort(),
    ["formControl", "graphic", "graphicExempted", "graphicUnnamed", "heading", "landmark", "link"],
    "both readers share censusNumericCounts now -- one predicate, not two, so they cannot disagree");
});

test("#865 ACCEPTANCE 2: the census-count exclusion is stated in exactly ONE place in the source -- a "
  + "second copy is the exact defect this row's title names, drifting from this one silently", () => {
  const source = readFileSync(fileURLToPath(new URL("./conformance.ts", import.meta.url)), "utf8");
  const occurrences = [...source.matchAll(/key !== "event" && key !== "atMs"/g)];
  assert.equal(occurrences.length, 1,
    `expected the denylist predicate exactly once (inside censusNumericCounts), found ${occurrences.length}`);
});

test("KNOWN #865: the residual risk is real, not just named in a comment -- an UNRECOGNISED numeric "
  + "field still leaks, exactly as censusNumericCounts's own comment warns", () => {
  const contaminated = [{
    event: "structureCensus", atMs: 452791,
    heading: 69, landmark: 12,
    // A field indistinguishable in SHAPE from a real element count -- this is what censusNumericCounts
    // does NOT and cannot exclude by name, since it was never told about it.
    invented: 4200,
  }];
  assert.deepEqual(Object.keys(censusElementCounts(contaminated) ?? {}).sort(), ["heading", "invented", "landmark"],
    "an unrecognised numeric field is NOT filtered today -- pinned here so a future narrowing of this is "
      + "visible rather than silent, same discipline as the readAtMs test above");
});

/**
 * A FOCUS WALK THAT READ NOTHING IS NOT A PAGE WITH NO TAB STOPS — #863.
 *
 * `stops: 0` leaves `truncated` false, so a zero-stop walk pushed no outcome at all and 2.1.2/2.4.3 read
 * a clean channel from a probe that never read one. Measured on five IKEA captures reporting `stops: 0`
 * beside the same capture's `focusConfinement` mark saying `controlsOnPage: 265`.
 */
test("a silent focus walk is reported as an outcome, so 2.1.2 cannot claim an unearned pass", () => {
  const silent = sweepOutcomes([
    { event: "focusOrder", stops: 0, cycled: false, stalled: false, truncated: false, stop: "silent" },
  ]);
  assert.deepEqual(silent, [{ type: "focusOrder", stop: "silent" }]);

  // A walk that COMPLETED its ring says nothing here, exactly as before: it is not truncated and not
  // silent, and inventing an outcome for it would make every conformant page a cantTell.
  assert.deepEqual(sweepOutcomes([
    { event: "focusOrder", stops: 14, cycled: true, stalled: false, truncated: false, stop: "cycled" },
  ]), []);

  // AND THE OLD RECORDS. A capture taken before #863 has no `stop`, so its zero-stop walk keeps the
  // answer it has always had. Inventing truncation in old evidence is the wrong direction to be wrong in
  // — `examinationState` states the same rule for an absent sweep stop.
  assert.deepEqual(sweepOutcomes([
    { event: "focusOrder", stops: 0, cycled: false, stalled: false, truncated: false },
  ]), [], "a pre-#863 capture cannot say which ending it had, and must not be told");

  // `truncated` still wins where it applies, unchanged.
  assert.deepEqual(sweepOutcomes([
    { event: "focusOrder", stops: 90, cycled: false, stalled: false, truncated: true, stop: "cap" },
  ]), [{ type: "focusOrder", stop: "cap" }]);
});
