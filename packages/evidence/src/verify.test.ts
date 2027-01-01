// The verification layer's job is to refuse evidence that only looks like evidence.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { layerFile } from "../../guards/src/layer-file.ts";
import {
  captureDoubt, captureHasSubstance, captureIsSelfConsistent, captureMentionsTitle,
  captureRanRequestedProbes, probeStates, sweepCompleteness, captureReachedThePage, domCensus, pageCensus,
  censusTargetIsSuspect, censusSuspectReason, submitNavigatedTheDocument, earlyContainmentVerdict,
  sealingModalRead,
} from "./verify.js";
import type { CapturedAnnouncements } from "./verify.js";

const TITLE = "Aquarium 001 schedule";
const empty = { headings: [], landmarks: [], formFields: [] };

test("a capture of only the document title has no substance", () => {
  // The real shape of the failure: 2 of 5 captures on a live worker looked exactly like this, and
  // captureMentionsTitle accepts them because the title IS the transcript.
  const degenerate = { transcript: [TITLE], structure: empty };
  assert.equal(captureMentionsTitle(degenerate, TITLE), true, "the title check cannot catch this");
  assert.equal(captureHasSubstance(degenerate, TITLE), false);
});

test("the title repeated is still not substance", () => {
  const repeated = { transcript: [TITLE, TITLE, "  " + TITLE + " "], structure: empty };
  assert.equal(captureHasSubstance(repeated, TITLE), false);
});

test("one phrase beyond the title is substance", () => {
  const real = { transcript: [TITLE, "heading, level 1, Aquarium 001 schedule"], structure: empty };
  assert.equal(captureHasSubstance(real, TITLE), true);
});

test("a structural element alone is substance", () => {
  // A page read by quick-nav but not line-by-line is unusual, not empty.
  const structural = { transcript: [TITLE], structure: { ...empty, headings: ["Aquarium, heading, level 1"] } };
  assert.equal(captureHasSubstance(structural, TITLE), true);
});

test("an interaction result alone is substance", () => {
  const interactive = {
    transcript: [TITLE],
    structure: empty,
    interaction: { controls: [], stateChanges: [{ control: "button, collapsed", after: "button, expanded" }] },
  };
  assert.equal(captureHasSubstance(interactive, TITLE), true);
});

test("a wholly empty capture has no substance", () => {
  assert.equal(captureHasSubstance({ transcript: [], structure: empty }, TITLE), false);
});

test("a capture that heard a heading but swept none contradicts itself", () => {
  // The real shape, from a live worker: the read-through announced the h1 and then advanced nowhere,
  // and the heading sweep found nothing. Both other checks pass on it.
  const degenerate = {
    transcript: ["heading, level 1, Aquarium 001 schedule"],
    structure: { headings: [], landmarks: [], formFields: [] },
  };
  assert.equal(captureMentionsTitle(degenerate, TITLE), true, "title check cannot catch this");
  assert.equal(captureHasSubstance(degenerate, TITLE), true, "substance check cannot catch this either");
  assert.equal(captureIsSelfConsistent(degenerate), false);
});

test("headings swept but none in the transcript is normal", () => {
  // The read-through is capped by `steps` and may stop before reaching a heading. Only the reverse
  // is a contradiction.
  const fine = {
    transcript: ["some body text"],
    structure: { headings: ["Aquarium, heading, level 1"], landmarks: [], formFields: [] },
  };
  assert.equal(captureIsSelfConsistent(fine), true);
});

test("a consistent capture passes", () => {
  const good = {
    transcript: ["heading, level 1, Aquarium 001 schedule", "table, with 2 rows"],
    structure: { headings: ["Aquarium 001 schedule, heading, level 1"], landmarks: [], formFields: [] },
  };
  assert.equal(captureIsSelfConsistent(good), true);
});

// Measured shape: `["blank","blank"]` -- NVDA reading an empty document.
const BLANK_CAPTURE = {
  transcript: ["blank", "blank"],
  structure: { headings: [], landmarks: [], formFields: [] },
};

test("a transcript of only NVDA's \"blank\" has no substance", () => {
  assert.equal(captureHasSubstance(BLANK_CAPTURE, TITLE), false);
});

test("a distinctive title catches the blank capture before substance has to", () => {
  // Worth stating so nobody assumes the substance check is load-bearing for every blank capture.
  assert.equal(captureMentionsTitle(BLANK_CAPTURE, TITLE), false);
});

test("a title of common words is where the substance check earns its place", () => {
  // captureMentionsTitle is lenient by design: "Home page" has no distinctive word to look for, so it
  // passes anything. Substance is the only check left standing.
  assert.equal(captureMentionsTitle(BLANK_CAPTURE, "Home page"), true);
  assert.equal(captureHasSubstance(BLANK_CAPTURE, "Home page"), false);
});

test("\"blank\" among real content is fine", () => {
  // Pages legitimately contain empty lines; only a transcript that is ENTIRELY blank is the fault.
  const mixed = { transcript: ["blank", "heading, level 1, Aquarium"], structure: { headings: [], landmarks: [], formFields: [] } };
  assert.equal(captureHasSubstance(mixed, TITLE), true);
});

test("a requested table probe that found no cells is incomplete", () => {
  const noCells = {
    transcript: ["heading, level 1, Train timetable", "table, with 2 rows and 3 columns"],
    structure: { headings: ["Train timetable, heading, level 1"], landmarks: [], formFields: [], tableCells: [] },
  };
  assert.equal(captureRanRequestedProbes(noCells, { probeTables: true }), false);
  assert.equal(captureRanRequestedProbes(noCells, { probeTables: false }), true);
});

test("a table probe that found cells passes", () => {
  const withCells = {
    transcript: ["heading, level 1, Train timetable"],
    structure: { headings: [], landmarks: [], formFields: [], tableCells: ["column 2, 09:15"] },
  };
  assert.equal(captureRanRequestedProbes(withCells, { probeTables: true }), true);
});

// --- The gov.uk false refusal, and the overlay that must still be caught ---
//
// Both shapes below are real, taken from captures on this machine. They are a pair on purpose: the fix
// for the first must not weaken the second, and the two differ only in whether what NVDA said has
// anything to do with the page.

/** gov.uk's own accessible names, as the CDP census recorded them. */
const GOVUK_NAMES = [
  "Welcome to GOV.UK", "Cookies on GOV.UK", "Skip to main content", "Accept additional cookies",
  "Reject additional cookies", "View cookies", "The best place to find government services and information",
];

const census = (names: string[]) => [{ event: "structureCensus", names }];

test("a capture that READ the page is accepted even when no title word appears in it", () => {
  // "Welcome to GOV.UK" yields exactly one word that can vote — `gov` is 3 characters and `uk` is 2 —
  // and `welcome` is in the <title> only. The h1 is "The best place to find government services and
  // information". Before the page's own names were consulted this exact capture was reported as
  // "could not read this page", so the Action refused to report findings about a page it had read.
  const capture = {
    transcript: [
      "heading, level 2, Cookies on GOV dot UK",
      "button, Accept additional cookies",
      "main landmark, heading, level 1, The best place to find government services and information",
    ],
    diagnostics: census(GOVUK_NAMES),
  };
  assert.equal(captureMentionsTitle(capture, "Welcome to GOV.UK"), true);
});

test("Edge's image-magnifier overlay is STILL rejected, on the same page and title", () => {
  // The fault this gate exists for. Ctrl twice over an image opens Edge's magnifier, and NVDA reads the
  // overlay: the run then reported a 4.1.2 finding about the browser's own Zoom In and Rotate buttons as
  // though gov.uk were at fault. None of those is a gov.uk accessible name, so overlap is zero.
  const capture = {
    transcript: ["Image Magnify, document", "Zoom In, button", "Rotate, button", "Close, button"],
    diagnostics: census(GOVUK_NAMES),
  };
  assert.equal(captureMentionsTitle(capture, "Welcome to GOV.UK"), false,
    "blaming a page for its browser is the one thing this gate must prevent");
});

test("ONE page name heard is not enough to vouch for a capture", () => {
  // Two independent long names is not a coincidence; one can be. "Skip to main content" in particular is
  // boilerplate that appears on a great many pages, so it cannot be the sole proof of which page was read.
  const capture = {
    transcript: ["Image Magnify, document", "link, Skip to main content"],
    diagnostics: census(GOVUK_NAMES),
  };
  assert.equal(captureMentionsTitle(capture, "Welcome to GOV.UK"), false);
});

test("a short accessible name cannot vouch for a capture at all", () => {
  // "View cookies" is 12 characters and counts; anything shorter sits in browser chrome as readily as in
  // a page. Without a length floor, a magnifier overlay announcing "Close" and "Zoom In" could match a
  // page that happens to have buttons of those names.
  const capture = {
    transcript: ["Image Magnify, document", "Close, button", "Zoom In, button"],
    diagnostics: census(["Close", "Zoom In", "Search", "Home", "Menu"]),
  };
  assert.equal(captureMentionsTitle(capture, "Welcome to GOV.UK"), false);
});

test("with no census the check behaves exactly as it did before", () => {
  // Every capture already on disk predates the census mark, and a capture from an older worker has no
  // diagnostics at all. The new route must be unreachable for those rather than throwing or, worse,
  // silently accepting them.
  assert.equal(captureMentionsTitle({ transcript: ["blank", "blank"] }, "Welcome to GOV.UK"), false);
  assert.equal(captureMentionsTitle({ transcript: ["heading, level 1, Welcome"] }, "Welcome to GOV.UK"), true);
});

// --- The consent wall: right page, right title, almost none of it read ---

const censusHeadings = (heading: number, names: string[] = []) =>
  [{ event: "structureCensus", heading, names }];

test("a capture held inside a consent modal is REJECTED, though every other gate passes", () => {
  // theregister.com, measured: the page exposes 463 headings, 793 links and 13 landmarks; the sweep
  // reached 1 heading, 0 links and 0 landmarks, because the consent dialog traps focus and quick
  // navigation cannot leave it. The URL was right, the title was right, and "Register" appears in the
  // dialog's own text — so the title gate passed and the run reported "No lived-experience findings"
  // about a page it had never seen.
  const walled = {
    transcript: ["button, Close", "heading, level 2, The Register asks for your consent to use your personal data to:"],
    structure: { headings: ["heading, level 2, The Register asks for your consent"], landmarks: [], formFields: [] },
    diagnostics: censusHeadings(463),
  };
  assert.equal(captureMentionsTitle(walled, "The Register: Enterprise Technology News"), true,
    "the title gate genuinely cannot see this — that is why a second gate exists");
  assert.equal(captureReachedThePage(walled), false);
  assert.equal(captureDoubt(walled, "The Register: Enterprise Technology News"), "contained");
});

// --- The same "contained" verdict, read EARLY off in-flight `/progress` marks -- #426 ---
//
// FIRST SHIPPED reading `structureCensus`, and #426's own fleet measurement refuted that build before it
// merged: across nine real captures, `structureCensus`'s timestamp equalled the capture's TOTAL DURATION
// in all nine -- it is the last mark of a capture, never an early one. `pageState` (`beforeProbe: "sweep"`,
// a raw DOM census via `domCensus()`) answers the same question 80-90 seconds sooner on real pages, and
// the fixtures below are the exact three verified captures that proved it, not invented numbers.

/** `runs/witness/2026-09-09T11-28-26-617Z-www-theregister-com.json`, `pageState`(sweep) and `structural`
 * marks, verbatim (`runs/` is gitignored and unavailable in CI, the same reason #685's fixture above is
 * pinned rather than read from disk). `--probe-forms` was off for all three captures in this section,
 * deliberately -- #685 measured that flag causing its OWN navigation, and this fix is not about that one. */
const THEREGISTER_MARKS = [
  { event: "pageState", beforeProbe: "sweep", atMs: 19857, heading: 725, targetMatch: "matched" },
  { event: "structural", atMs: 23575, headings: 1, landmarks: 0, formFields: 3, roundTrips: 4 },
];

/** `runs/witness/2026-09-09T11-32-02-886Z-www-hubspot-com.json`, verbatim. A positive from a DIFFERENT
 * mechanism than theregister's consent wall (#398: "reached almost none of this page") -- proves the
 * notice discriminates containment generally, not one specific cause. */
const HUBSPOT_MARKS = [
  { event: "pageState", beforeProbe: "sweep", atMs: 35875, heading: 99, targetMatch: "matched" },
  { event: "structural", atMs: 45257, headings: 1, landmarks: 1, formFields: 0, roundTrips: 6 },
];

/** `runs/witness/2026-09-09T11-39-12-947Z-en-wikipedia-org.json`, verbatim -- the CONTROL. It is the
 * SLOWEST of the three real captures (`structural` does not land until 117s) and must NOT read as
 * contained: without this fixture, "fires on theregister" could not be told from "fires on anything
 * slow", which is exactly the confound a duration-based check would have. */
const WIKIPEDIA_CONTROL_MARKS = [
  { event: "pageState", beforeProbe: "sweep", atMs: 64973, heading: 30, targetMatch: "matched" },
  { event: "structural", atMs: 116984, headings: 29, landmarks: 8, formFields: 2, roundTrips: 40 },
];

/** `runs/witness/2026-09-09T13-41-41-784Z-www-theregister-com.json`, verbatim -- the SAME page as
 * `THEREGISTER_MARKS` on a later capture, kept separately because this one carries the per-sweep marks and
 * the older fixture does not. `structural` lands at 23085; the heading sweep's own mark says the same
 * thing (`found: 1`) at 20276. */
const THEREGISTER_WITH_SWEEP_MARKS = [
  { event: "pageState", beforeProbe: "sweep", atMs: 19402, heading: 725, targetMatch: "matched" },
  { event: "sweep", type: "heading", atMs: 20276, found: 1 },
  { event: "sweep", type: "landmark", atMs: 20824, found: 0 },
  { event: "structural", atMs: 23085, headings: 1 },
];

/** `runs/witness/2026-09-09T14-31-43-041Z-www-ikea-com.json`, verbatim -- a NOT-contained capture whose
 * `structural` mark is the latest measured anywhere (402462, on a 453-second capture). It is the reason
 * this change exists and it must keep reading the same verdict. */
const IKEA_MARKS = [
  { event: "pageState", beforeProbe: "sweep", atMs: 67153, heading: 71, targetMatch: "matched" },
  { event: "sweep", type: "heading", atMs: 99036, found: 80 },
  { event: "structural", atMs: 402462, headings: 80 },
];

test("#426: the verdict decides off the HEADING SWEEP's mark, 2.8s earlier on theregister", () => {
  // Same page, same verdict, same numerator -- only the moment moves. `structural` would give 23085.
  assert.deepEqual(earlyContainmentVerdict(THEREGISTER_WITH_SWEEP_MARKS),
    { decided: true, contained: true, observedAtMs: 20276 });
});

test("#426: ikea, the worst measured case -- same verdict, 303s earlier", () => {
  // Not contained (80 reached against 71 exposed), which is the point: the earlier mark must not change
  // WHAT is decided. `structural` does not land until 402462 on this capture.
  assert.deepEqual(earlyContainmentVerdict(IKEA_MARKS), { decided: true, contained: false });
});

test("#426 FALLBACK: a capture with no heading-sweep mark still decides off `structural`", () => {
  // Additive, never a replacement: every capture taken before the sweep marks carried `found` -- and any
  // `probeOrder` with no heading sweep -- must read exactly as it did. The three fixtures above this line
  // are real captures of that shape, and they are the proof; this states the rule the reader needs.
  assert.deepEqual(earlyContainmentVerdict(HUBSPOT_MARKS),
    { decided: true, contained: true, observedAtMs: 45257 },
    "no `sweep` mark present -- `structural` is still the numerator, at its own later time");
});

test("MUTATION TARGET: a sweep mark of a DIFFERENT type is not mistaken for the heading sweep", () => {
  // Landmark FIRST, deliberately: `phases.find` returns the earliest match, so a reader that filtered on
  // `event === "sweep"` without checking `type` would pass on the real captures (heading is swept first)
  // and take a landmark count here. That would compare landmarks reached against headings exposed --
  // #685's shape exactly, two populations one comparison.
  const landmarkFirst = [
    { event: "pageState", beforeProbe: "sweep", atMs: 19402, heading: 725, targetMatch: "matched" },
    { event: "sweep", type: "landmark", atMs: 20000, found: 900 },
    { event: "sweep", type: "heading", atMs: 20276, found: 1 },
  ];
  assert.deepEqual(earlyContainmentVerdict(landmarkFirst),
    { decided: true, contained: true, observedAtMs: 20276 },
    "the landmark sweep's 900 must not be read as headings reached, which would clear the doubt");
});

test("theregister.com's real consent wall reads 'contained', off pageState+structural alone (1 of 725)", () => {
  assert.deepEqual(earlyContainmentVerdict(THEREGISTER_MARKS),
    { decided: true, contained: true, observedAtMs: 23575 });
});

test("hubspot.com's real capture ALSO reads 'contained' (1 of 99) -- a different mechanism, same verdict", () => {
  assert.deepEqual(earlyContainmentVerdict(HUBSPOT_MARKS),
    { decided: true, contained: true, observedAtMs: 45257 });
});

test("the CONTROL -- wikipedia, slowest of the three -- reads 'not contained' (29 of 30)", () => {
  // If this fired, the notice would be discriminating duration, not containment, and the two positives
  // above would prove nothing.
  assert.deepEqual(earlyContainmentVerdict(WIKIPEDIA_CONTROL_MARKS), { decided: true, contained: false });
});

test("observedAtMs is the LATER of the two marks -- 'the moment both inputs exist', #426's revised acceptance", () => {
  // theregister's own marks arrive pageState-then-structural (19857, then 23575); a capture where the
  // sweep somehow finished first must still report the later of the two honestly.
  const reordered = [
    { event: "structural", atMs: 5000, headings: 1 },
    { event: "pageState", beforeProbe: "sweep", atMs: 30000, heading: 500, targetMatch: "matched" },
  ];
  assert.deepEqual(earlyContainmentVerdict(reordered), { decided: true, contained: true, observedAtMs: 30000 });
});

test("before EITHER mark has arrived, the verdict is UNDECIDED -- never read as cleared", () => {
  // The gap this exists to close: "no doubt yet" and "decided, not contained" must never collapse into
  // one state, or a caller watching for the FIRST decided verdict would print "not contained" the instant
  // polling starts, before the sweep has told it anything.
  assert.deepEqual(earlyContainmentVerdict([]), { decided: false });
  assert.deepEqual(
    earlyContainmentVerdict([{ event: "structural", atMs: 4000, headings: 1 }]),
    { decided: false },
    "only the sweep's own mark has arrived -- no denominator yet to compare it against");
  assert.deepEqual(
    earlyContainmentVerdict([{ event: "pageState", beforeProbe: "sweep", atMs: 4000, heading: 500 }]),
    { decided: false },
    "only the denominator has arrived -- the sweep has not yet reported what it reached");
});

test("MUTATION TARGET: a pageState mark for the FOCUS probe is not mistaken for the sweep's own", () => {
  // The calendly incident's own shape (#685): a LATER pageState mark can carry a corrupted, post-
  // navigation count. Filtering on beforeProbe === 'sweep' specifically is what keeps this reader immune
  // to that -- a mark for a different probe must never satisfy it.
  const focusOnly = [
    { event: "structural", atMs: 5000, headings: 1 },
    { event: "pageState", beforeProbe: "focus", atMs: 6000, heading: 500, targetMatch: "matched" },
  ];
  assert.deepEqual(earlyContainmentVerdict(focusOnly), { decided: false });
});

test("a small page cannot be judged early, for the identical reason a small page cannot be judged at the end", () => {
  // Reuses the SAME floor value `reachedEnoughHeadings` uses for the AX-tree population (re-derived, not
  // imported -- see domReachedEnoughHeadings's own header) -- a page with 3 headings reached 0 tells this
  // heuristic nothing.
  const small = [
    { event: "pageState", beforeProbe: "sweep", atMs: 4000, heading: 3, targetMatch: "matched" },
    { event: "structural", atMs: 4500, headings: 0 },
  ];
  assert.deepEqual(earlyContainmentVerdict(small), { decided: true, contained: false });
});

test("MUTATION TARGET: an unconfirmed pageState target reads as UNDECIDED, never as a false verdict either way", () => {
  // #685's own lesson, applied defensively: a fallback CDP target must never be trusted as a real
  // denominator. Unlike `structureCensus` (where a fallback still gets a verdict via `censusTargetIsSuspect`'s
  // more permissive rule), pageState's fallback here means "cannot judge" -- there is no later poll that
  // could improve this single mark, so refusing is the only honest answer.
  const suspectPageState = [
    { event: "pageState", beforeProbe: "sweep", atMs: 4000, heading: 500, targetMatch: "fallback", candidates: 2 },
    { event: "structural", atMs: 4500, headings: 1 },
  ];
  assert.deepEqual(earlyContainmentVerdict(suspectPageState), { decided: false });
});

test("a healthy capture of a big page is accepted", () => {
  // gov.uk, measured: 38 headings exposed, 37 reached.
  const healthy = {
    transcript: [
      "heading, level 2, Cookies on GOV dot UK",
      "button, Accept additional cookies",
      "main landmark, heading, level 1, The best place to find government services and information",
    ],
    structure: { headings: Array.from({ length: 37 }, (_, i) => `heading, level 2, section ${i}`), landmarks: [], formFields: [] },
    // Real census names, because the title "Welcome to GOV.UK" offers only the word `welcome` and the
    // page never says it — the names route is what verifies this capture, and a fixture without them
    // tests the wrong thing. (It did, and this test failed against correct code until it carried them.)
    diagnostics: censusHeadings(38, GOVUK_NAMES),
  };
  assert.equal(captureReachedThePage(healthy), true);
  assert.equal(captureDoubt(healthy, "Welcome to GOV.UK"), null);
});

test("a SMALL page cannot be judged on reachability, so it is not", () => {
  // Missing two of three headings says nothing; missing 462 of 463 says everything. Without a floor this
  // gate would fire on the synthetic dataset pages, which have single-figure heading counts.
  const small = { transcript: ["blank"], structure: { headings: [], landmarks: [], formFields: [] }, diagnostics: censusHeadings(3) };
  assert.equal(captureReachedThePage(small), true);
});

test("no census means no verdict on reachability", () => {
  // Every capture taken before the census existed, and any guest whose CDP call failed, lands here. A
  // gate that treats a missing oracle as a failure would reject the entire corpus.
  assert.equal(captureReachedThePage({ transcript: ["x"], structure: { headings: [], landmarks: [], formFields: [] } }), true);
  assert.equal(captureReachedThePage({ transcript: ["x"], diagnostics: [{ event: "structureCensus", error: "CDP listed no page target" }] }), true);
});

test("wrong-content beats contained, because it is the more fundamental doubt", () => {
  // Edge's magnifier overlay: we did not read a fraction of the page, we read a different document.
  const overlay = { transcript: ["Image Magnify, document", "Zoom In, button"], diagnostics: censusHeadings(463) };
  assert.equal(captureDoubt(overlay, "Welcome to GOV.UK"), "wrong-content");
});

/**
 * DID THE TWO PROBES SEE THE SAME PAGE? — determinism-plan D7.
 *
 * The capture has stamped a fingerprint before each probe since D7's first half, and nothing read it. The
 * rules INFERRED the same fact from zero overlap between the channels, which cannot distinguish "the page
 * moved" from "the sweep found nothing" and is silent whenever the two overlap a little.
 */
test("two fingerprints that agree report sameState, and name nothing as changed", () => {
  const states = probeStates({ diagnostics: [
    { event: "pageState", beforeProbe: "sweep", tabbable: 150, heading: 12 },
    { event: "pageState", beforeProbe: "focus", tabbable: 150, heading: 12 },
  ] } as never);
  assert.equal(states?.sameState, true);
  assert.equal(states?.changed, undefined);
});

test("a page whose shape moved reports WHICH counts moved, not merely that something did", () => {
  // nls.uk/join/: the sweep's disclosure probe opens the search panel, and the tab ring collapses.
  const states = probeStates({ diagnostics: [
    { event: "pageState", beforeProbe: "sweep", tabbable: 150, heading: 12 },
    { event: "pageState", beforeProbe: "focus", tabbable: 10, heading: 12 },
  ] } as never);
  assert.equal(states?.sameState, false);
  assert.deepEqual(states?.changed, ["tabbable"]);
});

test("A TICKING CLOCK IS NOT A STATE CHANGE — content moves, structure does not", () => {
  // tfl.gov.uk differs between probe orders by `"now at 17:30" -> "now at 17:34"` and a link's `visited`
  // state. A fingerprint comparing CONTENT would refuse every real site; this one compares shape.
  const states = probeStates({ diagnostics: [
    { event: "pageState", beforeProbe: "sweep", tabbable: 67, link: 51, heading: 9 },
    { event: "pageState", beforeProbe: "focus", tabbable: 67, link: 51, heading: 9 },
  ] } as never);
  assert.equal(states?.sameState, true);
});

test("ONE fingerprint cannot answer the question, and says so rather than saying yes", () => {
  const states = probeStates({ diagnostics: [
    { event: "pageState", beforeProbe: "sweep", tabbable: 150 },
  ] } as never);
  assert.equal(states?.sameState, undefined,
    "a single reading is not agreement — `undefined` is a third answer and rules must read it as such");
  assert.deepEqual(states?.states.sweep, { tabbable: 150 });
});

test("A FAILED CENSUS IS NOT A READING OF ZERO", () => {
  // `markPageState` marks even when the count failed, precisely so "not counted" stays distinguishable
  // from "none". Reading that mark as zeroes would invent a state change on every capture that had one.
  const states = probeStates({ diagnostics: [
    { event: "pageState", beforeProbe: "sweep", tabbable: 150 },
    { event: "pageState", beforeProbe: "focus", error: "not counted" },
  ] } as never);
  assert.equal(states?.sameState, undefined);
  assert.equal(states?.states.focus, undefined);
});

test("a key only ONE probe counted is not a change — that is a census upgrade mid-capture", () => {
  const states = probeStates({ diagnostics: [
    { event: "pageState", beforeProbe: "sweep", tabbable: 40, heading: 3 },
    { event: "pageState", beforeProbe: "focus", heading: 3 },
  ] } as never);
  assert.equal(states?.sameState, true, "only keys every fingerprint carries can be compared");
});

test("a capture with no pageState marks yields null, never a fabricated agreement", () => {
  assert.equal(probeStates({ diagnostics: [{ event: "structureCensus", heading: 4 }] } as never), null);
  assert.equal(probeStates({} as never), null);
});

test("a fingerprint key the old hand-rolled copy ignored is still a page that moved", () => {
  // `gate:probe-order` hand-rolled this comparison over FOUR counts — tabbable, formField, link, heading —
  // hours before `probeStates` existed, and the two lived side by side for a day. `FINGERPRINT_KEYS` has
  // six. So a page whose GRAPHIC or LANDMARK count moved under its own probes was invisible to the copy
  // and is caught here, which is why the dedup is an improvement rather than a tidy-up.
  const states = probeStates({ diagnostics: [
    { event: "pageState", beforeProbe: "sweep", tabbable: 9, formField: 2, link: 5, heading: 3, graphic: 4 },
    { event: "pageState", beforeProbe: "focus", tabbable: 9, formField: 2, link: 5, heading: 3, graphic: 1 },
  ] } as never);
  assert.equal(states?.sameState, false);
  assert.deepEqual(states?.changed, ["graphic"]);
});

/**
 * IS THE SWEEP COMPLETE? — capture-integrity-plan C1.
 *
 * The sweep is a SAMPLE that everything downstream reads as a CENSUS, and when they differ an absence
 * claim describes the walk rather than the page. Comparing them honestly took two corrections: the census
 * counting DISTINCT NAMES rather than elements (75% of named elements on real pages share a name), and
 * then extracting the NAME from each announcement, because the sweep dedupes on the announcement and
 * "Contact, heading, level 2" / "level 3" are two announcements of one name.
 */
test("a sweep that announced every distinct name is EXACT", () => {
  const verdict = sweepCompleteness({
    structure: { headings: ["Overview, heading, level 1", "Contact, heading, level 2"], landmarks: [], formFields: [] },
    diagnostics: [{ event: "structureCensus", distinct: { heading: 2, link: 0, landmark: 0, graphic: 0 } }],
  } as never);
  assert.equal(verdict.heading, "exact");
});

test("TWO ANNOUNCEMENTS OF ONE NAME ARE ONE NAME — the finer gap the census fix exposed", () => {
  // The sweep dedupes on the ANNOUNCEMENT, so a page with "Contact" at two heading levels produces two
  // entries. The census counts names. Comparing lengths would call this a phantom; comparing names does
  // not. Measured on tfl.gov.uk, which reported `heading sweep 23 vs 17` for exactly this reason.
  const verdict = sweepCompleteness({
    structure: { headings: ["Contact, heading, level 2", "Contact, heading, level 3"], landmarks: [], formFields: [] },
    diagnostics: [{ event: "structureCensus", distinct: { heading: 1, link: 0, landmark: 0, graphic: 0 } }],
  } as never);
  assert.equal(verdict.heading, "exact", "two announcements of one name match a census of one name");
});

test("a sweep that missed names is TRUNCATED — the claim absence rules must not rest on", () => {
  // Measured on scotcourts.gov.uk after the census fix: `link sweep 1 vs 22 distinct`. A real failure that
  // the old element-count noise buried.
  const verdict = sweepCompleteness({
    structure: { headings: [], links: ["Judgments, link"], landmarks: [], formFields: [] },
    diagnostics: [{ event: "structureCensus", distinct: { heading: 0, link: 22, landmark: 0, graphic: 0 } }],
  } as never);
  assert.equal(verdict.link, "truncated");
});

test("UNKNOWN IS A VERDICT, and an older capture must never read as EXACT", () => {
  // A census predating `distinct` cannot answer. Absence treated as agreement is the defect this project
  // pays for most often — census.heading absent read as zero, sameState undefined read as false.
  const old = sweepCompleteness({
    structure: { headings: ["A, heading, level 1"], landmarks: [], formFields: [] },
    diagnostics: [{ event: "structureCensus", heading: 4 }],
  } as never);
  assert.equal(old.heading, "unknown");
  const none = sweepCompleteness({ structure: { headings: [], landmarks: [], formFields: [] }, diagnostics: [] } as never);
  assert.equal(none.heading, "unknown");
});

test("AN ENTIRELY UNNAMED SWEEP IS COMPLETE when it reached everything the tree exposes", () => {
  // REVERSED 2026-08-29, and the old assertion is kept in this comment because it was pinning a defect.
  //
  // It read: "AN ENTIRELY UNNAMED SWEEP CANNOT SAY, rather than reading as truncated", asserting
  // `graphic: "unknown"` here. The reasoning was that the census counts unnamed elements while extracting
  // names drops them, so the comparison is meaningless. The remedy chosen was to drop unnamed elements
  // from the sweep side and DECLINE when nothing was left — which fixed the symptom on a page of wholly
  // unnamed elements and created a worse one on every page carrying a MIX.
  //
  // Three named controls and one unnamed compare 3 against a census of 4: TRUNCATED, on a sweep that
  // announced all four. And an unnamed control IS the 4.1.2 and 3.3.2 finding, so the verdict fired on
  // exactly the captures whose finding was present. `assertableSweep` then refused 2.1.1's absence claim
  // and `rules:gate` failed the record — which is how it was found, on the real corpus, after this test
  // had been green for the whole time.
  //
  // The honest comparison is to count unnamed elements on BOTH sides, which is what `census.distinct`
  // already does: "an UNNAMED element has no name to be distinct from, and the sweep still announces it".
  // Three announcements against a census of three is a complete sweep, whether or not it could name them.
  const verdict = sweepCompleteness({
    structure: { headings: [], graphics: ["graphic", "graphic", "graphic"], landmarks: [], formFields: [] },
    diagnostics: [{ event: "structureCensus", distinct: { heading: 0, link: 0, landmark: 0, graphic: 3 } }],
  } as never);
  assert.equal(verdict.graphic, "exact",
    "the sweep announced three graphics and the tree exposes three; being unable to NAME them is the "
    + "1.1.1 finding, not a failure of the sweep");
});

test("A LANDMARK'S NAME IS IN `containers`, NOT `objects` — the channel this got wrong first", () => {
  // `announcement.ts` treats a landmark as CONTEXT by deliberate design: reading one as the object's role
  // once reported three conformant W3C pages as 4.1.2 failures. So `objects[0]` is correctly undefined for
  // "complementary landmark, Related WCAG resources", and the first version of `sweepCompleteness` read
  // `objects` for every type — yielding nothing for 100 of 267 real landmark announcements and reporting
  // `unknown` on essentially every page. It was recorded as a grammar gap. The grammar was right.
  const capture = {
    structure: { landmarks: ["Page Contents, navigation landmark, Page Contents"] },
    diagnostics: [{ event: "structureCensus", distinct: { landmark: 1 } }],
  } as unknown as CapturedAnnouncements;
  assert.equal(sweepCompleteness(capture).landmark, "exact");
});

test("AN UNNAMED LANDMARK COUNTS, because the census counts it per element", () => {
  // "complementary landmark, Related WCAG resources" is an UNNAMED complementary landmark followed by its
  // content. Dropping it — as the name-set does for every other type — would make a page of unnamed
  // landmarks read as truncated, which is a capture defect invented out of the page's own markup.
  const capture = {
    structure: { landmarks: ["complementary landmark, Related WCAG resources", "form, Explore Site by Topic:"] },
    diagnostics: [{ event: "structureCensus", distinct: { landmark: 2 } }],
  } as unknown as CapturedAnnouncements;
  assert.equal(sweepCompleteness(capture).landmark, "exact");
});

test("EVERY landmark container is counted, not just the first", () => {
  // 5% of real entries carry more than one, because NVDA announces the containers it passed through on
  // the way in. Taking `containers[0]` alone would under-count and read as truncated.
  const capture = {
    structure: { landmarks: ["banner landmark, Meta and Search, navigation landmark, list, with 3 items"] },
    diagnostics: [{ event: "structureCensus", distinct: { landmark: 2 } }],
  } as unknown as CapturedAnnouncements;
  assert.equal(sweepCompleteness(capture).landmark, "exact",
    "one entry announcing two landmarks is two landmarks");
});

test("an entry with NO landmark in it contributes nothing rather than counting as one", () => {
  // 35 of 267 real entries are the landmark sweep announcing something that is not a landmark —
  // "Get Involved, link". Counting those would inflate the found total into a phantom.
  //
  // When NOTHING resolves, the verdict is `unknown` and not `truncated`, and the test first asserted the
  // wrong one. "The page has no landmarks and NVDA announced something else" and "our extraction failed"
  // are indistinguishable from here, so declining is the honest answer — the same reasoning as the
  // entirely-unnamed-sweep guard. Claiming `truncated` would be inventing a capture defect.
  const capture = {
    structure: { landmarks: ["Get Involved, link"] },
    diagnostics: [{ event: "structureCensus", distinct: { landmark: 1 } }],
  } as unknown as CapturedAnnouncements;
  assert.equal(sweepCompleteness(capture).landmark, "unknown");
});

test("but a non-landmark entry ALONGSIDE real ones is a short sweep, and says so", () => {
  // The common shape on a real page: most entries resolve, one is the sweep landing on a link. Here we
  // CAN tell — landmarks were found, and fewer than the tree exposes.
  const capture = {
    structure: { landmarks: ["Page Contents, navigation landmark, x", "Get Involved, link"] },
    diagnostics: [{ event: "structureCensus", distinct: { landmark: 2 } }],
  } as unknown as CapturedAnnouncements;
  assert.equal(sweepCompleteness(capture).landmark, "truncated");
});

test("A TABLE'S COMPLETENESS COMES FROM NVDA'S OWN WORDS, not the census", () => {
  // The census counts landmarks, headings, links, graphics and form controls — never cells. NVDA states
  // the dimensions when the caret enters ("table, with 3 rows and 7 columns"), which is the only ground
  // truth there is, and arguably the better oracle: it is what the screen reader actually said.
  const capture = {
    transcript: ["Prices, table, with 3 rows and 7 columns"],
    structure: { tableCells: Array.from({ length: 18 }, (_, i) => `cell ${i}`) },
    // The mark says the probe RAN. Without it the verdict is `unknown`, because `probeTables` is opt-in
    // and an empty `tableCells` from a probe nobody ran is not a sweep that came up short.
    diagnostics: [{ event: "tableCells", found: 18 }],
  } as unknown as CapturedAnnouncements;
  assert.equal(sweepCompleteness(capture).tableCells, "exact");
});

test("a cell sweep that barely started is TRUNCATED, which is the case this was built for", () => {
  // The real page that prompted it reached 0 of 21 cells. A 1.3.1 finding of "no cell announces a header"
  // ranges over every cell, so a sweep that did not look cannot support it.
  const capture = {
    transcript: ["Prices, table, with 3 rows and 7 columns"],
    structure: { tableCells: [] },
    // The probe RAN and found none — which is the case this test is about, and is a different fact from
    // the probe never running. Only the mark separates them.
    diagnostics: [{ event: "tableCells", found: 0 }],
  } as unknown as CapturedAnnouncements;
  assert.equal(sweepCompleteness(capture).tableCells, "truncated");
});

test("A FRACTION AND NOT EQUALITY, because merged cells make exactness wrong", () => {
  // Demanding rows x columns exactly would mark healthy captures incomplete and suppress real findings:
  // merged cells, a caption row, and cells NVDA groups all legitimately reduce the count. 122 of 122
  // corpus table captures are complete at this threshold.
  const capture = {
    transcript: ["Prices, table, with 4 rows and 4 columns"],
    structure: { tableCells: Array.from({ length: 9 }, (_, i) => `cell ${i}`) },
    diagnostics: [{ event: "tableCells", found: 9 }],
  } as unknown as CapturedAnnouncements;
  assert.equal(sweepCompleteness(capture).tableCells, "exact", "9 of 16 is a real table, not a short sweep");
});

test("no table announced means UNKNOWN, never complete", () => {
  // A page with no table has nothing to be incomplete about, and saying `exact` would let a 1.3.1 absence
  // claim rest on a channel that was never exercised.
  assert.equal(sweepCompleteness({ transcript: ["Home, document"], structure: {} } as never).tableCells,
    "unknown");
});

/**
 * COMPLETENESS MUST NOT FIRE ON THE FINDING ITSELF.
 *
 * `sweptElements` counted unnamed elements for landmarks only. `browser-session.mjs` builds
 * `census.distinct` the other way and says why: "An UNNAMED element has no name to be distinct from, and
 * the sweep still announces it — so it counts once per element rather than being collapsed. Treating
 * unnamed elements as one would under-count the very thing 1.1.1 and 4.1.2 are about."
 *
 * So the two sides could never agree on a page carrying an unnamed control, and the verdict was TRUNCATED
 * on exactly the captures whose finding IS an unnamed control. `assertableSweep` then refused 2.1.1's
 * absence claim and `rules:gate` failed the record — which is how this was found.
 */
const censusOf = (distinct: Record<string, number>) =>
  [{ event: "structureCensus", distinct }];

test("an unnamed control does not make its own sweep read as truncated", () => {
  // Verbatim from `keyboard-unreachable-native-button+also-filename-alt-bare-edit-inert.bad`: four
  // controls, one of them unnamed, and a census that counts all four.
  const verdicts = sweepCompleteness({
    structure: { formFields: ["Full name, edit", "Delete draft, button", "Email, edit", "edit"] },
    diagnostics: censusOf({ formControl: 4 }),
  } as never);
  assert.equal(verdicts.formControl, "exact",
    "the sweep announced all four; dropping the unnamed one invents a truncation");
});

test("a genuinely short sweep is still truncated", () => {
  // The guard must not become permissive: counting unnamed elements must not turn a real miss into a pass.
  const verdicts = sweepCompleteness({
    structure: { formFields: ["Full name, edit"] },
    diagnostics: censusOf({ formControl: 4 }),
  } as never);
  assert.equal(verdicts.formControl, "truncated");
});

test("a sweep that announced MORE than the tree exposes is a phantom", () => {
  const verdicts = sweepCompleteness({
    structure: { headings: ["A, heading, level 1", "B, heading, level 2", "C, heading, level 2"] },
    diagnostics: censusOf({ heading: 2 }),
  } as never);
  assert.equal(verdicts.heading, "phantom");
});

test("a table probe that never ran is UNKNOWN, not truncated", () => {
  // `probeTables` is opt-in. A page whose transcript announces a table, captured without the probe, has
  // `tableCells: []` — and reading that as TRUNCATED says the sweep tried and missed, which refuses
  // 1.3.1's claim on a capture that was never asked. Measured on
  // `keyboard-unreachable-action+also-position-only-table-bare-edit-inert.bad`.
  const verdicts = sweepCompleteness({
    transcript: ["table with 2 rows and 2 columns"],
    structure: { tableCells: [] },
    diagnostics: [],
  } as never);
  assert.equal(verdicts.tableCells, "unknown");
});

test("a table probe that RAN and came up short is truncated", () => {
  // The probe marks `tableCells` whenever it runs, including when it finds none — which is the whole
  // reason that mark exists, and the only thing separating these two cases.
  const verdicts = sweepCompleteness({
    transcript: ["table with 2 rows and 2 columns"],
    structure: { tableCells: [] },
    diagnostics: [{ event: "tableCells", found: 0 }],
  } as never);
  assert.equal(verdicts.tableCells, "truncated");
});


test("protocol 9: a channel the capture says nobody asked about is `unknown`, not `truncated`", () => {
  // The whole point of `observed`. Before it, a page with a table captured without `probeTables` read
  // TRUNCATED — "the sweep tried and missed" — and `assertableSweep` then refused 1.3.1's claim on a
  // capture that had simply never been asked. The capture now says so itself.
  const capture = {
    url: "https://example.test/", screenReader: "NVDA", transcript: ["Example, document"],
    structure: { headings: [], links: [], landmarks: [], graphics: [], formFields: [], lists: [] },
    diagnostics: [{ event: "structureCensus", distinct: { heading: 4 } }],
    observed: { headings: { asked: false, why: "not asked" } },
  } as unknown as Parameters<typeof sweepCompleteness>[0];
  assert.equal(sweepCompleteness(capture).heading, "unknown",
    "the census counts 4 and the sweep found 0, which WITHOUT `observed` is truncated — the recorded "
    + "fact must win, because a sweep nobody ran did not come up short");
});

test("protocol 9: absent `observed` falls back to inference rather than assuming it was asked", () => {
  // A pre-9 capture cannot say, and reading absence as `asked: true` is the defect this field removes.
  const capture = {
    url: "https://example.test/", screenReader: "NVDA", transcript: ["Example, document"],
    structure: { headings: [], links: [], landmarks: [], graphics: [], formFields: [], lists: [] },
    diagnostics: [{ event: "structureCensus", distinct: { heading: 4 } }],
  } as unknown as Parameters<typeof sweepCompleteness>[0];
  assert.equal(sweepCompleteness(capture).heading, "truncated",
    "with no `observed` the census comparison still decides — deleting that would make every pre-9 "
    + "capture unreadable to answer a question they can answer");
});

test("the LANGUAGE census reaches the rule layer, and an absent one is not 'no language'", () => {
  // THE DEFECT THIS REPO HAS ALREADY PAID FOR ONCE, in different fields. `addMissingHeadings` needs
  // `census.heading === 0`; the worker recorded it on every capture and `domCensus` did not carry it, so
  // the rule read `undefined` and `rules:coverage` reported "NEVER FIRED ANYWHERE — the claim rests on
  // nothing" for as long as that rule had existed.
  //
  // Same shape here until 2026-09-05: a real capture read `documentLang: "en", partLangs: ["fr"],
  // partLangCount: 1` and every rule saw nothing, because these three were computed by the worker and
  // dropped at this hop. 3.1.2's marked-but-silent rule is specified as `partLangCount > 0 AND no language
  // announced`, so building it first would have produced a rule that never fires — indistinguishable, from
  // the outside, from a corpus with nothing to find.
  const withLang = domCensus({
    diagnostics: [{ event: "domCensus", heading: 2, documentLang: "en", partLangs: ["fr"], partLangCount: 1 }],
  } as never);
  assert.equal(withLang?.documentLang, "en");
  assert.deepEqual(withLang?.partLangs, ["fr"]);
  assert.equal(withLang?.partLangCount, 1);

  // ABSENT IS NOT ZERO. Every capture taken before the census learned to read these carries no such field,
  // and `partLangCount === 0` would mean "this page marks no passage" — a claim about the page. `undefined`
  // means "we did not look", and a rule keyed on the first would accuse every old capture.
  const older = domCensus({ diagnostics: [{ event: "domCensus", heading: 2 }] } as never);
  assert.equal(older?.partLangCount, undefined, "a capture predating the census must read 'cannot say'");
  assert.equal(older?.documentLang, undefined);
});

test("headingHidden reaches the rule layer too -- the same defect this file just paid for once (#1811)", () => {
  // #1549 split the worker's heading count into `heading` (rendered) and `headingHidden` (CSS-hidden), but
  // never touched this function -- so a page whose headings are ALL hidden read `heading: 0` here exactly
  // like a page that never rendered, which is a different finding. Same shape as the `documentLang` case
  // just above: the worker recorded the field, this hop dropped it, and every downstream reader saw nothing.
  const allHidden = domCensus({
    diagnostics: [{ event: "domCensus", heading: 0, headingHidden: 40 }],
  } as never);
  assert.equal(allHidden?.heading, 0);
  assert.equal(allHidden?.headingHidden, 40, "MUTATION: dropping this field reads `undefined` here, which "
    + "every caller must treat as 'cannot say', not as the 0 that routes a rendered page into 'did not render'");

  // ABSENT IS NOT ZERO, same rule as `documentLang`: a capture taken before #1549 never recorded this field.
  const preHiddenCount = domCensus({ diagnostics: [{ event: "domCensus", heading: 40 }] } as never);
  assert.equal(preHiddenCount?.headingHidden, undefined, "a capture predating #1549 must read 'cannot say'");
});

test("a census whose CDP target was never confirmed reads as ABSENT, not as its own numbers", () => {
  // The bathingwaters/lbhf shape, reproduced directly: two real page-type targets competed and neither
  // matched the URL this capture navigated to. `targetMatch: "fallback"` alone cannot say whether the
  // fallback was forced (this) or vacuous (one candidate); `candidates` is what tells them apart.
  const suspectStructure = { diagnostics: [
    { event: "structureCensus", heading: 173, link: 253, graphic: 6, targetMatch: "fallback", candidates: 2 },
  ] } as never;
  assert.equal(pageCensus(suspectStructure), null,
    "a census from an unconfirmed target among real competitors must not be handed to a rule as this page's own");

  const suspectDom = { diagnostics: [
    { event: "domCensus", heading: 55, link: 281, targetMatch: "fallback", candidates: 2 },
  ] } as never;
  assert.equal(domCensus(suspectDom), null);

  // "no-expected-url" is the same finding by a different route: nothing was recorded to compare against,
  // so a real second candidate is exactly as unconfirmed as a fallback that failed to match one.
  const noExpectedUrl = { diagnostics: [
    { event: "structureCensus", heading: 40, targetMatch: "no-expected-url", candidates: 3 },
  ] } as never;
  assert.equal(pageCensus(noExpectedUrl), null);
});

test("a fallback with only ONE candidate and no submit-caused navigation is TRUSTED -- known-gaps §41", () => {
  // CORRECTED AGAIN, 2026-09-06, same day as the correction this test used to describe. That correction
  // (below, in spirit) was right for the risk it targeted: `probeRouteChange` navigating the SAME tab
  // mid-capture, contaminating the census with a different real document's numbers -- measured on two GOV.UK
  // Design System pages whose post-navigation censuses were byte-identical despite the requested pages
  // differing by 11 headings and 136 links. But `navigateByStructure` now takes its one `structureCensus`
  // reading BEFORE `probeRouteChange` runs (`capture-probes.mjs`, closing known-gaps §40), so that
  // contamination can no longer reach this mark at all -- the ordering fix already closed the door this
  // test was refusing everything to guard. What is LEFT behind a surviving `fallback, candidates: 1` is a
  // genuine site redirect (`tfl.gov.uk/modes/tube/` -> a service-status page) or a server-side rewrite
  // (`.../survey.html` served as `.../survey.php`) -- neither is a wrong document, and refusing them was
  // refusing real, current pages for a risk this reading can no longer have. `navigatedOnSubmit` absent is
  // what proves it: nothing this capture DID explains the mismatch, so it predates the capture entirely.
  const census = pageCensus({ diagnostics: [
    { event: "structureCensus", heading: 12, link: 40, targetMatch: "fallback", candidates: 1 },
  ] } as never);
  assert.equal(census?.heading, 12);
});

test("...but the identical shape stays suspect when navigatedOnSubmit says our own submit explains it", () => {
  // The risk `candidates <= 1` alone cannot rule out, and the reason this section is not a blanket
  // reversion: a GET form submit that changes the URL (known-gaps §41's own population,
  // `focus-removed-on-receipt-*`) is exactly as single-candidate as a genuine redirect, and trusting it
  // would be trusting a different document -- the very objection §41 was opened for. `navigatedOnSubmit`
  // present is ONE of the two discriminators that keep this case refused while the one above is not; see
  // the fixture below for the OTHER, for the case where this field is unhelpfully absent.
  const census = pageCensus({
    diagnostics: [
      { event: "structureCensus", heading: 12, link: 40, targetMatch: "fallback", candidates: 1 },
    ],
    interaction: { controls: [], stateChanges: [], navigatedOnSubmit: { from: "a", to: "b" } },
  } as never);
  assert.equal(census, null);
});

test("REAL PAGE SHAPE: w3.org/WAI/demos/bad/after/survey.html, verbatim -- the case that broke the first attempt", () => {
  // The design first shipped trusting an ABSENT `navigatedOnSubmit` outright, and this page's real capture
  // refuted that within a day: `capture-probes.mjs:3082` sets `navigatedOnSubmit` only when
  // `before && after && before !== after`, and here it is null despite the submit demonstrably navigating
  // -- `postSubmitFields: 15` proves the re-scan ran, and `formChanges[0].after` names a different
  // document's title outright. Verbatim from the stored capture's marks (trimmed to what decides this):
  //
  //   atMs    154   browserReused    url: .../survey.html
  //   atMs    178   pageServed       requested .../survey.html, status 200
  //   atMs 191443   focusEventLog    installTargetMatch: "matched", installTargetUrl: .../survey.html
  //   atMs 302934   structureCensus  targetMatch: "fallback", targetUrl: .../survey.php
  //
  // At 191s the document was still `.html` and CONFIRMED matched; by 303s it is `.php`, and the only thing
  // between them is the form probe. `candidates` was not part of the excerpted marks; 1 is used here
  // because it is the HARD case -- a `candidates > 1` fallback was already suspect under the old rule, so
  // only `candidates <= 1` actually exercises whether the two navigation signals catch what
  // `navigatedOnSubmit` alone missed.
  const census = pageCensus({
    diagnostics: [
      { event: "structureCensus", heading: 8, link: 3, targetMatch: "fallback", candidates: 1,
        targetUrl: "https://www.w3.org/WAI/demos/bad/after/survey.php",
        expectedUrl: "https://www.w3.org/WAI/demos/bad/after/survey.html" },
    ],
    interaction: {
      controls: [], stateChanges: [], postSubmitFields: new Array(15).fill("field"),
      formChanges: [{ control: "submit, button", kind: "submit",
        after: "Citylights Survey - Submission Failed Accessible Survey Page, document" }],
      // navigatedOnSubmit ABSENT is the point of this fixture, not an omission.
    },
  } as never);
  assert.equal(census, null,
    "the formChanges document-title signal must catch what navigatedOnSubmit's ambiguous absence could not");
});

test("REAL PAGE SHAPE: tfl.gov.uk/modes/tube/, verbatim -- proves the \"submit\" kind check is load-bearing", () => {
  // Not "no formChanges at all", which would make the kind check redundant. Verbatim from the stored
  // capture's marks:
  //
  //   navigatedOnSubmit: null
  //   formChanges: 1  ->  kind='route', after=''
  //
  // There IS one formChanges entry -- from `probeRouteChange`'s own delta-capture, not a submit -- and its
  // `kind` is `"route"`, excluded by `submitNavigatedTheDocument`'s `kind === "submit"` guard before the
  // DOCUMENT_ANNOUNCEMENT regex is even consulted. Its `after` is empty anyway, so even an unguarded regex
  // would find nothing here -- but a future capture whose route-change delta legitimately ends "..., document"
  // must not be misread as OUR submit navigating, which is exactly what the guard exists to prevent.
  const census = pageCensus({
    diagnostics: [
      { event: "structureCensus", heading: 12, targetMatch: "fallback", candidates: 1,
        targetUrl: "https://tfl.gov.uk/tube-dlr-overground/status/",
        expectedUrl: "https://tfl.gov.uk/modes/tube/" },
    ],
    interaction: {
      controls: [], stateChanges: [],
      formChanges: [{ control: undefined, kind: "route", after: "" }],
      // navigatedOnSubmit ABSENT, same as survey.html -- the difference is entirely the `kind` guard.
    },
  } as never);
  assert.equal(census?.heading, 12,
    "a non-submit formChange must not be read as evidence of our own submit navigating");
});

test("submitNavigatedTheDocument: an ordinary error message does not read as a navigation", () => {
  // The heuristic's own false-positive risk, stated and checked: an error message ending in a word this
  // grammar could mistake for the document role would over-fire. "document" itself is not that common a
  // last word in a validation message, but the boundary is worth pinning so nobody widens the regex later
  // without noticing what it would catch.
  assert.equal(submitNavigatedTheDocument({
    transcript: [], interaction: { controls: [], stateChanges: [],
      formChanges: [{ control: "submit, button", kind: "submit", after: "Error: name is required" }] },
  } as CapturedAnnouncements), false);
});

test("submitNavigatedTheDocument: a non-submit activation's document-shaped delta does not count", () => {
  // Only a "submit" formChange is evidence of OUR OWN submit navigating -- a disclosure or toggle that
  // happens to leave a document-role announcement behind (an unrelated capture in-flight, the
  // `activateAndCaptureDelta` race its own header names) must not be read as a submit-caused redirect.
  assert.equal(submitNavigatedTheDocument({
    transcript: [], interaction: { controls: [], stateChanges: [],
      formChanges: [{ control: "Show details, button", kind: "toggle", after: "Energy results, document" }] },
  } as CapturedAnnouncements), false);
});

test("submitNavigatedTheDocument: navigatedOnSubmit present is sufficient on its own (pre-fix shape)", () => {
  assert.equal(submitNavigatedTheDocument({
    transcript: [], interaction: { controls: [], stateChanges: [],
      navigatedOnSubmit: { from: "https://example.test/a", to: "https://example.test/b" } as never },
  } as CapturedAnnouncements), true);
});

test("submitNavigatedTheDocument: neither signal present means false, not absence-as-unknown", () => {
  assert.equal(submitNavigatedTheDocument({ transcript: [] } as CapturedAnnouncements), false);
  assert.equal(submitNavigatedTheDocument({
    transcript: [], interaction: { controls: [], stateChanges: [] },
  } as CapturedAnnouncements), false);
});

// --- The three states `navigatedOnSubmit` can now record, fixed 2026-09-06 (known-gaps §41) ---
//
// Before this fix, `capture-probes.mjs` set this field only on a confirmed navigation, so its absence
// conflated "did not navigate" with "could not ask" with "this probe never ran" -- exactly what let
// survey.html's real navigation go unrecorded. `checked` is the new discriminant; these three tests are
// each one of its states, and the fourth pins that the pre-fix shape (no `checked` key at all) still
// reads the way it always did, for the thousands of captures on disk before a recapture happens.

test("submitNavigatedTheDocument: checked and navigated -- trusted directly, no heuristic needed", () => {
  assert.equal(submitNavigatedTheDocument({
    transcript: [], interaction: { controls: [], stateChanges: [],
      navigatedOnSubmit: { checked: true, navigated: true, from: "https://a.test/", to: "https://b.test/" } },
  } as CapturedAnnouncements), true);
});

test("submitNavigatedTheDocument: checked and did NOT navigate -- trusted directly, even with a " +
  "document-shaped formChanges the heuristic would otherwise have caught", () => {
  // The confirmed "no" must win over the heuristic, not merely be consulted alongside it -- a genuine
  // error message that happens to end ", document" (a page named "Booking, document" in its error banner,
  // say) must not be turned into a false navigation once we HAVE a direct answer.
  assert.equal(submitNavigatedTheDocument({
    transcript: [],
    interaction: {
      controls: [], stateChanges: [],
      navigatedOnSubmit: { checked: true, navigated: false, from: "https://a.test/", to: "https://a.test/" },
      formChanges: [{ control: "submit, button", kind: "submit", after: "Booking, document" }],
    },
  } as CapturedAnnouncements), false);
});

test("submitNavigatedTheDocument: checked: false (could not ask) falls through to the text heuristic, " +
  "exactly like an old-shape absence", () => {
  const couldNotAsk = {
    transcript: [],
    interaction: { controls: [], stateChanges: [], navigatedOnSubmit: { checked: false } },
  } as CapturedAnnouncements;
  assert.equal(submitNavigatedTheDocument(couldNotAsk), false, "no other signal either -> false");
  assert.equal(submitNavigatedTheDocument({
    ...couldNotAsk,
    interaction: { ...couldNotAsk.interaction, controls: [], stateChanges: [],
      formChanges: [{ control: "submit, button", kind: "submit", after: "Confirmation, document" }] },
  } as CapturedAnnouncements), true, "the heuristic must still fire when checked is false");
});

test("submitNavigatedTheDocument: the OLD pre-fix shape (no `checked` key) still means navigated=true " +
  "on presence alone -- backward compatibility for every capture already on disk", () => {
  assert.equal(submitNavigatedTheDocument({
    transcript: [],
    interaction: { controls: [], stateChanges: [], navigatedOnSubmit: { from: "a", to: "b" } as never },
  } as CapturedAnnouncements), true);
});

test("a fallback with SEVERAL candidates stays suspect regardless of navigatedOnSubmit", () => {
  // Real ambiguity (more than one page-type target existed) is a different question from causation, and
  // an absent `navigatedOnSubmit` cannot answer it -- ruling out OUR navigation says nothing about which
  // of several targets Edge was actually offering.
  const census = pageCensus({ diagnostics: [
    { event: "structureCensus", heading: 12, targetMatch: "fallback", candidates: 3 },
  ] } as never);
  assert.equal(census, null);
});

test("a matched target is trusted regardless of how many candidates existed", () => {
  const census = pageCensus({ diagnostics: [
    { event: "structureCensus", heading: 12, targetMatch: "matched", candidates: 4 },
  ] } as never);
  assert.equal(census?.heading, 12);
});

test("a capture predating targetMatch entirely is trusted exactly as before -- this field cannot "
  + "retroactively accuse a capture it was never computed for", () => {
  const census = pageCensus({ diagnostics: [{ event: "structureCensus", heading: 12 }] } as never);
  assert.equal(census?.heading, 12);
});

test("targetMatch present with candidates missing is read as suspect, not as trusted", () => {
  // The transitional gap: a capture taken after `targetMatch` shipped and before `candidates` did.
  // Conservative by design -- a census this function cannot vouch for is treated the same as one it can
  // disprove, never the same as one it has no opinion about.
  const census = pageCensus({ diagnostics: [
    { event: "structureCensus", heading: 12, targetMatch: "fallback" },
  ] } as never);
  assert.equal(census, null);
});

test("censusSuspectReason names the actual URL, not the bare word fallback", () => {
  // The CEO's standing requirement, and the reason `censusLine` (check-real-page-findings.ts) used to
  // print a WRONG explanation -- "a real second CDP target existed" -- on a capture that had exactly one.
  // submitNavigated: true, so this exercises the wording on a case that stays suspect either way -- the
  // case below covers the newly-trusted shape, and this one is not it.
  const reason = censusSuspectReason({
    targetMatch: "fallback", candidates: 1,
    targetUrl: "https://design-system.service.gov.uk/cookies",
    expectedUrl: "https://design-system.service.gov.uk/components/details/",
  }, true);
  assert.match(reason ?? "", /cookies/);
  assert.match(reason ?? "", /components\/details/);
  assert.doesNotMatch(reason ?? "", /second CDP target/,
    "must not repeat the old, now-false explanation for a single-candidate fallback");
});

test("censusSuspectReason falls back to a candidate count when no URL was recorded", () => {
  // Historical captures predate `targetUrl`/`expectedUrl` (added alongside the fix this test's sibling
  // describes) -- the reason must still say SOMETHING true rather than crash on the missing fields.
  // candidates: 2 keeps this suspect regardless of submitNavigated, so `false` changes nothing here.
  const reason = censusSuspectReason({ targetMatch: "fallback", candidates: 2 }, false);
  assert.match(reason ?? "", /2 candidates/);
});

test("censusSuspectReason and censusTargetIsSuspect can never disagree -- one is derived from the other", () => {
  const cases = [
    { targetMatch: "matched", candidates: 1 },
    { targetMatch: "fallback", candidates: 1 },
    { targetMatch: "fallback", candidates: 2 },
    { targetMatch: "no-expected-url", candidates: 1 },
    { targetMatch: "no-expected-url", candidates: 2 },
    { targetMatch: undefined, candidates: undefined },
  ];
  // The SAME submitNavigated value passed to both calls each iteration -- this test's whole point is
  // that the two functions agree with EACH OTHER given identical inputs, not what a specific input decides.
  for (const record of cases) {
    for (const submitNavigated of [false, true]) {
      assert.equal(censusTargetIsSuspect(record, submitNavigated), censusSuspectReason(record, submitNavigated) !== null,
        `disagreement on ${JSON.stringify(record)} with submitNavigated=${submitNavigated}`);
    }
  }
});

/**
 * ISSUE #30 — a GET submit reloads the same document with a query string, and the census refused it.
 *
 * `censusSuspectReason` trusts a one-candidate fallback UNLESS the submit navigated. A GET submit rewrites
 * the URL, `submitNavigatedTheDocument` said "navigated", and a census of a page nothing was wrong with was
 * refused. The widening branch that reads this predicate was added the same day, so this is the cost of
 * that guard surfacing rather than an old defect.
 *
 * THE TWO QUESTIONS ARE DIFFERENT AND THAT IS THE WHOLE FIX. `sameDocument` asks "is this the same page for
 * evidence purposes", where a search RESULTS page genuinely differs from the search FORM —
 * `known-gaps.md`'s objection to widening on query strings, which stands. This predicate asks only whether
 * the submit reached a different DOCUMENT. The last test below pins the objection's own example, so nobody
 * widens `sameDocument` later on the strength of this change.
 */
const submitNav = (from: string, to: string) => ({
  interaction: { navigatedOnSubmit: { checked: true, navigated: from !== to, from, to } },
} as unknown as Parameters<typeof submitNavigatedTheDocument>[0]);

test("#30: a GET submit that only adds a query string did NOT navigate to another document", () => {
  const capture = submitNav(
    "http://203.0.113.79:5050/focus-removed-on-receipt-order/bad",
    "http://203.0.113.79:5050/focus-removed-on-receipt-order/bad?first=&second=&third=",
  );
  assert.equal(submitNavigatedTheDocument(capture), false,
    "the form posted to itself; refusing the census of that page is the defect #30 describes");
});

test("#30: a submit that reaches a DIFFERENT PATH still counts as navigating away", () => {
  // The direction that must not regress. If this ever returns false, the guard added this morning is gone
  // and a census taken on the destination page would be trusted as the origin page's.
  const capture = submitNav(
    "http://203.0.113.79:5050/checkout/details",
    "http://203.0.113.79:5050/checkout/confirmation?ref=A1",
  );
  assert.equal(submitNavigatedTheDocument(capture), true);
});

test("#30: a submit that reaches another ORIGIN has left the document, however similar the path", () => {
  const capture = submitNav("http://203.0.113.79:5050/search", "https://www.bing.com/search?q=x");
  assert.equal(submitNavigatedTheDocument(capture), true,
    "same pathname, different host -- this is the wrong-page shape the URL guard exists to catch");
});

test("#30: identical from and to is not a navigation, and the query check does not invent one", () => {
  const url = "http://203.0.113.79:5050/form/bad?first=";
  assert.equal(submitNavigatedTheDocument(submitNav(url, url)), false);
});

test("#30: an unparseable URL claims nothing rather than guessing", () => {
  // Absence is not proof, in either direction: a URL we cannot read must not become evidence that the
  // document did or did not change. It falls through to the caller's existing answer.
  const capture = {
    interaction: { navigatedOnSubmit: { checked: true, navigated: true, from: "not a url", to: "also not" } },
  } as unknown as Parameters<typeof submitNavigatedTheDocument>[0];
  assert.equal(submitNavigatedTheDocument(capture), true, "it stays with `navigated: true` rather than overriding it");
});

test("#30: the OBJECTION'S OWN EXAMPLE — a search form to its results page is a DIFFERENT page for `sameDocument`", () => {
  // known-gaps.md: "a query string is exactly how a search results page differs from a search form, and
  // those ARE different." That is true of `sameDocument`, whose question is which page to MEASURE, and
  // this change does not touch it. Pinned here so the narrower fix below cannot be cited as licence to
  // widen the wider comparison.
  //
  // Note what this predicate answers for the same pair: the DOCUMENT did not change, because a search form
  // submitting to itself is one document. Both answers are correct because the questions differ -- which is
  // the entire argument, and it is asserted rather than left in a comment.
  const searchToResults = submitNav(
    "http://example.test/search",
    "http://example.test/search?q=accessibility",
  );
  assert.equal(submitNavigatedTheDocument(searchToResults), false,
    "one document, reloaded with a query -- the narrow question");

  // AND `sameDocument` IS STILL STRICT ABOUT THE QUERY, checked rather than asserted in prose. A hardcoded
  // `true` here would look checked and examine nothing, which is the shape this repo keeps paying for --
  // so this reads the real source (the layer publishes `dist/` only, #3937, where `browser-session.mjs` is bundled into this chunk). If someone widens `sameDocument` on the strength of this change, the
  // comparison below stops matching and this test says so.
  const browserSession = readFileSync(layerFile("@a11ign/screenreader-worker", "dist/src_auth-flow_ts.mjs", { from: import.meta.dirname }), "utf8");
  assert.match(browserSession, /return samePath\(actual\.pathname, expected\.pathname\) && actual\.search === expected\.search;/,
    "`sameDocument` must still compare `search` EXACTLY -- this fix deliberately does not touch it, because "
    + "a search results page really is a different page to measure");
});

// --- A page a modal seals is read from inside the dialog (A11-955) ---
const sealedPair = JSON.parse(readFileSync(new URL("./fixtures/sealed-modal-a11-955.json", import.meta.url), "utf8")) as
  { sealed: CapturedAnnouncements; unsealed: CapturedAnnouncements };
const SEALED_TITLE = "Newsletter sign-up";

const readWith = (...diagnostics: object[]): CapturedAnnouncements =>
  ({ transcript: ["Newsletter sign-up, heading, level 2"], structure: { headings: ["Newsletter sign-up"], landmarks: [], formFields: [] },
    diagnostics: [...diagnostics, { event: "structureCensus", heading: 1 }] });
const atStart = { event: "dialogAtStart", open: true, name: "t" };
const entered = { event: "sealedModal", sealed: true, entered: true, name: "t" };

test("a real capture read inside a sealing modal is contained, though the census counts one heading", () => {
  assert.equal(sealingModalRead(sealedPair.sealed), "t");
  assert.equal(captureReachedThePage(sealedPair.sealed), false);
  assert.equal(captureDoubt(sealedPair.sealed, SEALED_TITLE), "contained");
});

test("the real unsealed control keeps its answer", () => {
  assert.equal(sealingModalRead(sealedPair.unsealed), null);
  assert.equal(captureDoubt(sealedPair.unsealed, "Library opening hours"), null);
});

test("a sealing modal wins over a title that was not heard", () => {
  assert.equal(captureDoubt(readWith(atStart, entered), "Order details"), "contained");
});

test("an entry that neither entered nor stayed sealed, or is older than the last dialogAtStart, is no sealed read", () => {
  const notSealed: [string, object[]][] = [
    ["no mark", [atStart]],
    ["sealed: false", [atStart, { event: "sealedModal", sealed: false, entered: false, name: null }]],
    ["sealed: null", [atStart, { event: "sealedModal", sealed: null, entered: false, name: null }]],
    ["closed before the entry finished", [atStart, { event: "sealedModal", sealed: true, sealedAfter: false, entered: false, name: "t" }]],
    ["entered is not the boolean", [atStart, { ...entered, entered: "true" }]],
    ["an earlier attempt's mark", [atStart, entered, atStart]],
  ];
  for (const [label, marks] of notSealed) {
    assert.equal(sealingModalRead(readWith(...marks)), null, label);
    assert.equal(captureDoubt(readWith(...marks), SEALED_TITLE), null, label);
    assert.equal(captureDoubt(readWith(...marks), "Order details"), "wrong-content", label);
  }
});

test("a page still sealed after the entry is refused, whatever entered says (A11-1244)", () => {
  const noFocus = { ...entered, entered: false };
  const capture = readWith(atStart, { ...noFocus, sealedAfter: true });
  assert.equal(sealingModalRead(capture), "t");
  assert.equal(captureDoubt(capture, SEALED_TITLE), "contained");
  assert.equal(captureReachedThePage(capture), false);
  assert.equal(sealingModalRead(readWith(atStart, { ...noFocus, name: null, sealedAfter: true })), "unnamed dialog");
});

test("an entry that did not enter, with no proof the page stayed sealed, is judged as before (A11-1244)", () => {
  const noFocus = { ...entered, entered: false };
  for (const mark of [{ ...noFocus, sealedAfter: false }, { ...noFocus, sealedAfter: null }, noFocus, { ...noFocus, sealedAfter: "true" }]) {
    assert.equal(sealingModalRead(readWith(atStart, mark)), null, JSON.stringify(mark));
    assert.equal(captureDoubt(readWith(atStart, mark), SEALED_TITLE), null, JSON.stringify(mark));
  }
  assert.equal(sealingModalRead(readWith(atStart, { ...noFocus, sealedAfter: true }, atStart)), null, "an earlier attempt's mark");
});

test("a sealing modal the worker could not name is still sealed", () => {
  for (const name of [null, "", "  ", 7]) {
    assert.equal(sealingModalRead(readWith(atStart, { ...entered, name })), "unnamed dialog", String(name));
  }
});

test("a capture whose structure holds no sweep is judged, not thrown on", () => {
  assert.equal(captureDoubt({ transcript: ["heading, level 1, Search"], structure: {} } as unknown as CapturedAnnouncements, ""), null);
});
