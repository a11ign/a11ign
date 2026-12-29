/**
 * The four states that "0 findings" used to hide.
 *
 * Each test below is one of them, because the value of this module is entirely in telling them apart:
 * checked-and-fine, nothing-of-that-kind-here, could-not-determine, and never-evaluated. If they ever
 * collapse back into one another, a report goes back to reading as a clean bill of health.
 *
 * Precedence is asserted directly, not incidentally, since the order is the design: failed beats
 * everything, abstention beats truncation, truncation beats inapplicable.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { WCAG_22_AA } from "@a11ign/evidence/wcag";

import { assessedCriteria } from "./coverage.js";
import { criterionOutcomes, NOT_SWEEP_DERIVED, outcomeTally, type CriterionOutcome }
  from "./outcomes.js";

/** A capture with images, links, headings and an editable field, so most channels are non-empty. */
const RICH = {
  transcript: ["heading, level 1, Newsletter", "Sign up for updates, link"],
  structure: {
    headings: ["Newsletter, heading, level 1"],
    landmarks: ["main"],
    links: ["Sign up for updates, link"],
    graphics: ["Company logo, graphic"],
    formFields: ["Email address, edit", "Sign up, button"],
    lists: [],
  },
  interaction: { controls: [], stateChanges: [], formChanges: [], postSubmitFields: [] },
};

const find = (outcomes: CriterionOutcome[], criterion: string): CriterionOutcome =>
  outcomes.find((o) => o.criterion === criterion)!;

test("every WCAG 2.2 A/AA criterion gets an outcome — silence about the rest is the defect", () => {
  const outcomes = criterionOutcomes({ capture: RICH, findings: [] });
  assert.equal(outcomes.length, WCAG_22_AA.length);
  assert.equal(new Set(outcomes.map((o) => o.criterion)).size, WCAG_22_AA.length);
});

test("criteria no assessor covers are UNTESTED, not passed", () => {
  // The majority of them. A consumer reading only the ones we cover and inferring the rest are fine is what
  // this prevents, and ACT gives the word for it.
  const outcomes = criterionOutcomes({ capture: RICH, findings: [] });
  const tally = outcomeTally(outcomes);
  assert.equal(tally.untested, WCAG_22_AA.length - assessedCriteria().length);
  assert.equal(find(outcomes, "1.4.3").outcome, "untested", "contrast is not something we assess");
  assert.match(find(outcomes, "1.4.3").reason, /unchecked, not clean/);
});

test("a CONFORMANCE-mapped finding makes the criterion FAILED", () => {
  // Only a rule whose evidence establishes the criterion is unsatisfied may assert it — here, NVDA
  // announcing "Unlabeled graphic", which is 1.1.1 stated directly.
  const outcomes = criterionOutcomes({
    capture: RICH,
    findings: [
      { wcag: "1.1.1 Non-text Content", mapping: "conformance" as const },
      { wcag: "1.1.1 Non-text Content", mapping: "conformance" as const },
    ],
  });
  assert.equal(find(outcomes, "1.1.1").outcome, "failed");
  assert.match(find(outcomes, "1.1.1").reason, /2 finding/);
});

test("a SECONDARY-mapped finding is reported but does NOT assert non-conformance", () => {
  // The whole point of ACT's two mapping kinds. Our "click here" rule is stricter than 2.4.4, which lets
  // the link's surrounding context supply its purpose — so the finding is real and worth showing, and
  // claiming the criterion is unsatisfied from it would be an accusation the standard does not support.
  const outcomes = criterionOutcomes({
    capture: RICH, findings: [{ wcag: "2.4.4 Link Purpose (In Context)", mapping: "secondary" as const }],
  });
  assert.equal(find(outcomes, "2.4.4").outcome, "cantTell");
  assert.match(find(outcomes, "2.4.4").reason, /needs human confirmation/);
});

test("a finding with NO mapping is treated as secondary, never as an assertion", () => {
  // The default has to be the weaker claim: a new finding source must opt IN to asserting non-conformance,
  // or the next rule added quietly starts making them.
  const outcomes = criterionOutcomes({ capture: RICH, findings: [{ wcag: "2.4.4 Link Purpose" }] });
  assert.equal(find(outcomes, "2.4.4").outcome, "cantTell");
});

test("one conformance finding outranks several secondary ones on the same criterion", () => {
  const outcomes = criterionOutcomes({
    capture: RICH,
    findings: [
      { wcag: "1.1.1 Non-text Content" },
      { wcag: "1.1.1 Non-text Content", mapping: "conformance" as const },
      { wcag: "1.1.1 Non-text Content" },
    ],
  });
  assert.equal(find(outcomes, "1.1.1").outcome, "failed");
  assert.match(find(outcomes, "1.1.1").reason, /1 finding/, "only the asserted one is counted as proof");
});

test("an empty channel is INAPPLICABLE, never passed", () => {
  // A page with no links cannot pass 2.4.4 — there is nothing to be right or wrong about. This is the
  // case that once had the scorer returning 0.19 for link purpose on a page containing no links.
  const outcomes = criterionOutcomes({
    capture: { ...RICH, structure: { ...RICH.structure, links: [] } },
    findings: [],
  });
  assert.equal(find(outcomes, "2.4.4").outcome, "inapplicable");
  assert.match(find(outcomes, "2.4.4").reason, /nothing of the kind/i);
});

test("a full examination with nothing wrong is PASSED, and says what was checked", () => {
  const outcomes = criterionOutcomes({ capture: RICH, findings: [] });
  assert.equal(find(outcomes, "2.4.4").outcome, "passed");
  // A bare "passed" is the same unearned reassurance as a bare "0 findings".
  assert.match(find(outcomes, "2.4.4").reason, /examined in full/);
});

test("a TRUNCATED sweep makes the criteria it feeds cantTell, not passed", () => {
  // WCAG Conformance Requirement 2 per criterion: we stopped, the page did not, so an unclear link past
  // the cap was never looked at. Measured for real — link, list and postSubmit all hit `deadline` on the
  // W3C survey page.
  const outcomes = criterionOutcomes({
    capture: RICH, findings: [], truncatedSweeps: [{ type: "link" }],
  });
  assert.equal(find(outcomes, "2.4.4").outcome, "cantTell");
  assert.match(find(outcomes, "2.4.4").reason, /link sweep stopped before the page did/);
  // Only the criteria that sweep feeds are affected; the rest are unchanged.
  assert.equal(find(outcomes, "2.4.6").outcome, "passed", "a link truncation says nothing about headings");
});

test("the postSubmit sweep truncating makes BOTH interaction criteria cantTell", () => {
  // The real defect this was written for: postSubmit came back empty because the capture budget expired,
  // and "found nothing" was indistinguishable from "never asked". 3.3.1 and 4.1.3 both read that field.
  const outcomes = criterionOutcomes({
    capture: RICH, findings: [], truncatedSweeps: [{ type: "postSubmit" }],
  });
  assert.equal(find(outcomes, "3.3.1").outcome, "cantTell");
  assert.equal(find(outcomes, "4.1.3").outcome, "cantTell");
});

test("abstention makes every covered criterion cantTell, including rule-covered ones", () => {
  // Deliberate: a deterministic rule covers PART of a criterion, so a silent rule plus an absent scorer is
  // not a pass. 1.1.1 has both a rule and a scorer head, and it must still come back undetermined.
  const outcomes = criterionOutcomes({ capture: RICH, findings: [], abstained: true });
  for (const criterion of assessedCriteria()) {
    assert.equal(find(outcomes, criterion).outcome, "cantTell", `${criterion} must be undetermined`);
  }
  assert.match(find(outcomes, "1.1.1").reason, /abstained/);
});

test("a finding still outranks abstention and truncation", () => {
  // What we found is real even if the scorer abstained and the sweep later stopped early. Reporting it as
  // cantTell would discard a confirmed failure.
  const outcomes = criterionOutcomes({
    capture: RICH,
    findings: [{ wcag: "1.1.1 Non-text Content", mapping: "conformance" as const }],
    abstained: true,
    truncatedSweeps: [{ type: "graphic" }],
  });
  assert.equal(find(outcomes, "1.1.1").outcome, "failed");
});

test("abstention outranks truncation, because nothing was scored either way", () => {
  const outcomes = criterionOutcomes({
    capture: RICH, findings: [], abstained: true, truncatedSweeps: [{ type: "link" }],
  });
  assert.match(find(outcomes, "2.4.4").reason, /abstained/);
});

test("truncation outranks inapplicable — 'we stopped early' is not 'there are none'", () => {
  // The conflation this project refuses everywhere: an empty channel after an incomplete sweep must not be
  // reported as "nothing of that kind here".
  const outcomes = criterionOutcomes({
    capture: { ...RICH, structure: { ...RICH.structure, links: [] } },
    findings: [],
    truncatedSweeps: [{ type: "link" }],
  });
  assert.equal(find(outcomes, "2.4.4").outcome, "cantTell");
});

test("every outcome carries a reason", () => {
  // Including `passed`. An outcome a reader cannot interpret is a number to be quoted out of context.
  const withBoth = [
    { wcag: "1.1.1", mapping: "conformance" as const }, { wcag: "2.4.4", mapping: "secondary" as const },
  ];
  for (const outcome of criterionOutcomes({ capture: RICH, findings: withBoth })) {
    assert.ok(outcome.reason.trim().length > 20,
      `${outcome.criterion} (${outcome.outcome}) must explain itself`);
  }
});

test("a criterion number is parsed from the full WCAG label", () => {
  // Findings carry "1.1.1 Non-text Content"; the outcome list is keyed on "1.1.1". Getting this wrong
  // would match nothing and silently downgrade every failure to passed.
  const outcomes = criterionOutcomes({
    capture: RICH, findings: [{ wcag: "4.1.2 Name, Role, Value", mapping: "conformance" as const }],
  });
  assert.equal(find(outcomes, "4.1.2").outcome, "failed");
});

test("a malformed or missing wcag string does not crash or match everything", () => {
  const outcomes = criterionOutcomes({ capture: RICH, findings: [{}, { wcag: "" }, { wcag: "   " }] });
  assert.equal(outcomeTally(outcomes).failed, 0);
});

test("every criterion we assess has an entry in SWEEPS_FEEDING", () => {
  // A missing entry does not fail loudly, it silently DISABLES the truncation guard for that criterion —
  // so a sweep that stopped at its cap would be reported as `passed`. This repo's most expensive defect
  // was exactly this shape: a required entry added to a shared table with nothing checking the call sites,
  // which emptied `postSubmitFields` on all 2,122 captures while every other check stayed green.
  //
  // Asserted through the public behaviour rather than by importing the table: for each criterion, claiming
  // its sweeps truncated must change the outcome. If it does not, the criterion is missing from the table.
  for (const criterion of assessedCriteria()) {
    if (NOT_SWEEP_DERIVED.includes(criterion)) continue; // declared explicitly, so not a silent gap
    const everySweep = ["heading", "landmark", "list", "link", "formField", "graphic", "postSubmit"]
      .map((type) => ({ type }));
    const outcome = find(criterionOutcomes({ capture: RICH, findings: [], truncatedSweeps: everySweep }),
      criterion);
    assert.equal(outcome.outcome, "cantTell",
      `${criterion} ignored a truncated sweep — it is probably missing from SWEEPS_FEEDING`);
  }
  // Nothing may fall through BOTH tables: that is the silent gap this guard exists for.
  for (const criterion of assessedCriteria()) {
    const known = NOT_SWEEP_DERIVED.includes(criterion)
      || criterionOutcomes({ capture: RICH, findings: [], truncatedSweeps: [] }).some(
        (o) => o.criterion === criterion);
    assert.ok(known, `${criterion} is in neither SWEEPS_FEEDING nor NOT_SWEEP_DERIVED`);
  }
});

test("the tally accounts for every criterion exactly once", () => {
  const outcomes = criterionOutcomes({ capture: RICH, findings: [{ wcag: "1.1.1" }] });
  const tally = outcomeTally(outcomes);
  const total = Object.values(tally).reduce((sum, n) => sum + n, 0);
  assert.equal(total, WCAG_22_AA.length);
});

/**
 * COMPLETENESS IS THE SECOND WAY A SWEEP IS SHORT, and the one that fires on a healthy-looking capture.
 *
 * `truncatedSweeps` reads a sweep's own stop reason — it says "I gave up". Completeness compares what the
 * sweep announced against what the browser exposes, and catches the sweep that ended CLEANLY and still
 * missed something. That is the norm: quick navigation cannot reach a landmark containing the caret, so
 * `structure.landmarks` misses a page-wrapping `<main>` on 2,063 of 2,064 corpus captures — every one of
 * which reported "Content of the relevant kind was examined in full".
 *
 * Measured on 80 fresh protocol-7 captures: 16 flip, all `1.3.1 passed -> cantTell`, none any other way.
 */
const bare = {
  transcript: ["Home, document", "Welcome, heading, level 1"],
  structure: { headings: ["Welcome, heading, level 1"], landmarks: [], links: ["About, link"] },
  interaction: {},
} as never;

test("A TRUNCATED FEEDING SWEEP WITHDRAWS THE PASS, and the reason names the sweep", () => {
  const [outcome] = criterionOutcomes({
    capture: bare, findings: [], truncatedSweeps: [],
    completeness: { landmark: "truncated", heading: "exact", link: "exact" },
  }).filter((o) => o.criterion === "1.3.1");
  assert.equal(outcome.outcome, "cantTell");
  assert.match(outcome.reason, /landmark sweep/, "a reader must be told WHICH channel was short");
});

test("a criterion whose own sweeps are exact is UNTOUCHED by another's shortfall", () => {
  // Per-criterion, not blanket. 2.4.4 reads links; a short landmark sweep says nothing about it, and
  // withdrawing that pass too would be the over-broad guard this repo has shipped before.
  const [outcome] = criterionOutcomes({
    capture: bare, findings: [], truncatedSweeps: [],
    completeness: { landmark: "truncated", link: "exact" },
  }).filter((o) => o.criterion === "2.4.4");
  assert.equal(outcome.outcome, "passed");
});

test("UNKNOWN IS NOT INCOMPLETE — or every capture predating the counter goes cantTell", () => {
  // The same trade `assertableSweep` makes. Refusing on `unknown` would turn the entire corpus
  // undetermined overnight and read as a catastrophic regression, for no new information.
  const [outcome] = criterionOutcomes({
    capture: bare, findings: [], truncatedSweeps: [],
    completeness: { landmark: "unknown", heading: "unknown", link: "unknown" },
  }).filter((o) => o.criterion === "1.3.1");
  assert.equal(outcome.outcome, "passed");
});

test("a FINDING still outranks it, so evidence of a failure is never softened into cantTell", () => {
  // Step 1 of the precedence order, and it must survive: what we found is real even if the sweep that
  // found it was later shown to be partial. Softening a real failure would be the worse error.
  const [outcome] = criterionOutcomes({
    capture: bare,
    findings: [{ wcag: "1.3.1 Info and Relationships", mapping: "conformance" }],
    truncatedSweeps: [], completeness: { landmark: "truncated" },
  }).filter((o) => o.criterion === "1.3.1");
  assert.equal(outcome.outcome, "failed");
});

test("a PHANTOM sweep withdraws the pass too — it announced things the page does not have", () => {
  const [outcome] = criterionOutcomes({
    capture: bare, findings: [], truncatedSweeps: [], completeness: { link: "phantom" },
  }).filter((o) => o.criterion === "2.4.4");
  assert.equal(outcome.outcome, "cantTell");
});

// --- #1255: AN UNCONFIRMED FOCUS LOG AND A GENUINE ABSENCE OF FOCUS EVENTS ARE DIFFERENT OUTCOMES ----
//
// #29 measured four of seven pages returning `{asked: true, checked: false, why: "focus-event log target
// unconfirmed (targetMatch=fallback, candidates=1)", log: null}` and reported that nothing downstream
// separates that from a genuine absence. `act-rules.ts`'s own applicability says it does. Both records
// could not be right, and driving them showed WHERE each is:
//
//   at rules.ts        unconfirmed -> []        confirmed-and-empty -> []        BYTE-IDENTICAL
//   at outcomes.ts     unconfirmed -> cantTell  confirmed-and-empty -> inapplicable
//
// So the distinction is real and it lives ENTIRELY HERE -- and this file had no 2.4.7 test at all. The
// behaviour was correct and unguarded: mutating `notProbed` to `empty` was caught only by
// `every criterion we assess has an entry in SWEEPS_FEEDING`, an unrelated invariant that happened to
// notice, which is not a pin anyone should rely on.
//
// The shape verbatim from the recorded artefact, not retyped from the row:
//   runs/n984-true/focus-removed-on-receipt-claim.good/capture-2.json

const UNCONFIRMED = { asked: true, checked: false,
  why: "focus-event log target unconfirmed (targetMatch=fallback, candidates=1)", log: null };
type FocusEvents = { asked?: boolean; checked: boolean; why?: string; events?: number;
  log?: { type: string; id: number; name: string; atMs: number }[] | null };
// CaptureEvidence's own declaration (local-judge.ts:114) has neither `why` nor `log` and still carries
// `scriptRemovedFocus`, retired by #14 — so this cast is deliberate and narrow: the tests below must pass
// the shape the CAPTURE really writes, not the one the type still describes. Named on #1255 as a finding
// for its own row rather than widened here; this row is about the reader.
const focusCapture = (focusEvents: FocusEvents | undefined) =>
  ({ ...RICH, interaction: { ...RICH.interaction, focusEvents } }) as unknown as Parameters<
    typeof criterionOutcomes>[0]["capture"];

test("#1255: an UNCONFIRMED focus log is cantTell -- undetermined, never a clean zero", () => {
  const outcome = find(criterionOutcomes({ capture: focusCapture(UNCONFIRMED), findings: [] }), "2.4.7");
  assert.equal(outcome.outcome, "cantTell");
  assert.match(outcome.reason, /not collected/,
    "and the reason must say the evidence is missing, not that the page exposed nothing");
});

// THE CONFIRMED SHAPE, AS `focusEventVerdict` WRITES IT -- not hand-built. worker-capture's finding on
// #1270: my first control passed `{checked: true, events: 0, log: []}`, which is a shape assembled to
// suit the assertion. `capture-pure.mjs`'s producer has exactly three returns, and the confirmed one is
// always `{asked, checked, events: events.length, log, truncated}` -- the 11 confirmed captures in
// `runs/` all carry exactly those five keys. A fixture that omits `truncated` and invents its own key
// set asserts a distinction the real captures may not get.
const confirmed = (log: { type: string; id: number; name: string; atMs: number }[]) =>
  ({ asked: true, checked: true, events: log.length, log, truncated: false });

test("#1255 POSITIVE CONTROL: a CONFIRMED empty log is inapplicable -- the oracle ran and found none", () => {
  // Without this, the test above is satisfied by a reader that answers cantTell for every capture, which
  // is the same defect one level up: a verdict that cannot move with its input.
  const outcome = find(criterionOutcomes({
    capture: focusCapture(confirmed([])), findings: [] }), "2.4.7");
  assert.equal(outcome.outcome, "inapplicable");
  assert.notEqual(outcome.reason,
    find(criterionOutcomes({ capture: focusCapture(UNCONFIRMED), findings: [] }), "2.4.7").reason,
    "THE PAIR IS THE POINT: the two absences must not arrive as the same sentence");
});

test("#1255: a CONFIRMED log with events is APPLICABLE, so the confirmed branch discriminates", () => {
  // The other half of the control above: empty and non-empty must not both read `inapplicable`. Built
  // from the producer's own shape, so `events` and `log.length` agree the way a real capture makes them.
  const log = [{ type: "focusin", id: 1, name: "Book", atMs: 10 },
    { type: "focusout", id: 1, name: "Book", atMs: 15 }];
  assert.equal(find(criterionOutcomes({ capture: focusCapture(confirmed(log)), findings: [] }), "2.4.7")
    .outcome, "passed", "the oracle ran, events occurred, and no F55 was found -- a real zero");
});

test("#1255: focusEvents missing entirely is cantTell too -- absent and unconfirmed are both 'cannot say'", () => {
  assert.equal(find(criterionOutcomes({ capture: focusCapture(undefined), findings: [] }), "2.4.7").outcome,
    "cantTell");
});

// --- #1378: 1.4.13, 3.2.1 and 3.2.2 read their PROBE'S OWN VERDICT -- three states, never a pass ---
//
// Every shape is a producer's own return, not one assembled to suit an assertion: `probeFocusContext`,
// `probeTypedFeedback` and `probeFocusReveal` in `capture-probes.mjs`, and `focusRevealVerdict` in `capture-pure.mjs`.
// Before this, all of them -- absent included -- read `inapplicable`, "The page exposed nothing of the kind".
const probeCapture = (key: string, value: unknown) =>
  ({ ...RICH, interaction: { ...RICH.interaction, ...(value === undefined ? {} : { [key]: value }) } }) as unknown as
    Parameters<typeof criterionOutcomes>[0]["capture"];

const NOT_COLLECTED = /not collected/;
const NOTHING_OF_THE_KIND = /exposed nothing of the kind/;
const ONE_EXAMINED = /examined, not the page/;
type ProbeState = { criterion: string; key: string; name: string; value: unknown; outcome: string; reason: RegExp };

const PROBE_STATES: ProbeState[] = [
  { criterion: "3.2.1", key: "focusContext", name: "absent: the probe never ran", value: undefined,
    outcome: "cantTell", reason: NOT_COLLECTED },
  { criterion: "3.2.1", key: "focusContext", name: "nothing focusable",
    value: { focused: false, control: "", titleBefore: null, titleAfter: null }, outcome: "inapplicable", reason: NOTHING_OF_THE_KIND },
  { criterion: "3.2.1", key: "focusContext", name: "one control focused, no change",
    value: { focused: true, control: "Email address, edit", titleBefore: "Sign up", titleAfter: "Sign up" },
    outcome: "cantTell", reason: ONE_EXAMINED },
  { criterion: "3.2.2", key: "typedFeedback", name: "absent: the probe never ran", value: undefined,
    outcome: "cantTell", reason: NOT_COLLECTED },
  { criterion: "3.2.2", key: "typedFeedback", name: "no edit field on this page",
    value: { typed: false, focusBefore: "", echoed: "", announced: "", titleBefore: null, titleAfter: null },
    outcome: "inapplicable", reason: NOTHING_OF_THE_KIND },
  { criterion: "3.2.2", key: "typedFeedback", name: "focus not in an editable control: could not tell",
    value: { typed: false, focusBefore: "Sign up, button", echoed: "", announced: "", titleBefore: null, titleAfter: null },
    outcome: "cantTell", reason: NOT_COLLECTED },
  { criterion: "3.2.2", key: "typedFeedback", name: "one field typed into, no change",
    value: { typed: true, focusBefore: "Email address, edit", echoed: "a", announced: "", titleBefore: "Sign up", titleAfter: "Sign up" },
    outcome: "cantTell", reason: ONE_EXAMINED },
  { criterion: "1.4.13", key: "focusReveal", name: "absent: the probe never ran", value: undefined,
    outcome: "cantTell", reason: NOT_COLLECTED },
  { criterion: "1.4.13", key: "focusReveal", name: "nothing focusable",
    value: { asked: true, revealed: null, why: "nothing focusable on this page" }, outcome: "inapplicable", reason: NOTHING_OF_THE_KIND },
  { criterion: "1.4.13", key: "focusReveal", name: "census unavailable: could not tell",
    value: { asked: true, why: "census unavailable", revealed: null }, outcome: "cantTell", reason: NOT_COLLECTED },
  { criterion: "1.4.13", key: "focusReveal", name: "baseline not untouched: could not tell (rehearsal 2's own verdict)",
    value: { asked: true, revealed: null, why: "a control held focus from an earlier probe, so the baseline was not the "
      + "untouched document -- content already revealed before this probe began cannot appear in its delta" },
    outcome: "cantTell", reason: NOT_COLLECTED },
  { criterion: "1.4.13", key: "focusReveal", name: "walked, nothing appeared (rehearsal 3's own verdict)",
    value: { asked: true, revealed: false, timeSeparated: true, why: "nothing appeared on focus" },
    outcome: "cantTell", reason: ONE_EXAMINED },
  { criterion: "1.4.13", key: "focusReveal", name: "revealed and dismissed",
    value: { asked: true, revealed: true, revealedBy: ["Help"], revealedNames: ["Help"], timeSeparated: true, focusHeld: true,
      dismissed: true, vanished: false },
    outcome: "cantTell", reason: ONE_EXAMINED },
];

test("#1378: each probe criterion reads NOT COLLECTED, NOTHING TO PROBE or ONE EXAMINED from its probe's own verdict", () => {
  for (const state of PROBE_STATES) {
    const outcome = find(criterionOutcomes({ capture: probeCapture(state.key, state.value), findings: [] }), state.criterion);
    assert.equal(outcome.outcome, state.outcome, `${state.criterion}, ${state.name}: ${outcome.reason}`);
    assert.match(outcome.reason, state.reason, `${state.criterion}, ${state.name}`);
  }
});

test("#1378: no probe state makes 1.4.13, 3.2.1 or 3.2.2 PASSED -- one control never shows the page conforms", () => {
  const outcomes = PROBE_STATES.map((state) =>
    find(criterionOutcomes({ capture: probeCapture(state.key, state.value), findings: [] }), state.criterion).outcome);
  assert.ok(outcomes.includes("inapplicable") && outcomes.includes("cantTell"), "the positive control: the states really differ");
  assert.equal(outcomes.includes("passed"), false);
});

test("#1378 CONTROL: 2.1.2, 2.4.7 and 1.4.2 are untouched -- still NOT COLLECTED on a capture without their probes", () => {
  // Three separate facts, each read by its own branch in `channelApplicabilityOf` (focusOrder, focusEvents, media) -- asserted
  // one by one rather than looped over a typed list, which `criterion-list-duplication.test.ts` would rightly ask about.
  const outcomes = criterionOutcomes({ capture: probeCapture("focusContext", undefined), findings: [] });
  const notCollected = (criterion: string) => {
    assert.equal(find(outcomes, criterion).outcome, "cantTell", criterion);
    assert.match(find(outcomes, criterion).reason, NOT_COLLECTED, criterion);
  };
  notCollected("2.1.2");
  notCollected("2.4.7");
  notCollected("1.4.2");
});

/**
 * #1342: a criterion BOTH layers cover, one test per row of `ceo`'s table (ADR 0021's 2026-09-14 addendum).
 *
 * Every row drives 2.4.4 twice, without and with axe's violation, and asserts the screen-reader outcome first: a row whose
 * premise did not hold would be testing a shape it never built.
 */
const AXE_VIOLATED = { "2.4.4": { verdict: "violated", rules: ["link-name"] } } as const;
const NO_LINKS = { ...RICH, transcript: ["heading, level 1, Newsletter"], structure: { ...RICH.structure, links: [] } };
const besideAxe = (input: Parameters<typeof criterionOutcomes>[0]) => ({
  screenReader: find(criterionOutcomes(input), "2.4.4"),
  withAxe: find(criterionOutcomes({ ...input, ruleLayer: AXE_VIOLATED }), "2.4.4"),
});

test("#1342 violated + cantTell: FAILED, asserted by axe-core, and the reason keeps both facts", () => {
  // The rehearsal's own shape: axe's link-name violation beside a link sweep that stopped early.
  const { screenReader, withAxe } = besideAxe({ capture: RICH, findings: [], truncatedSweeps: [{ type: "link" }] });
  assert.equal(screenReader.outcome, "cantTell", "the row's premise: the screen-reader layer could not decide 2.4.4");
  assert.equal(withAxe.outcome, "failed");
  assert.equal(withAxe.assessor, "axe-core");
  assert.match(withAxe.reason,
    /^axe-core reported link-name as a violation of 2\.4\.4; the screen-reader layer could not decide it because the link sweep stopped before the page did/);
});

test("#1342 violated + passed: the two layers DISAGREE, so it is cantTell and no assessor asserts", () => {
  const { screenReader, withAxe } = besideAxe({ capture: RICH, findings: [] });
  assert.equal(screenReader.outcome, "passed", "the row's premise: the screen-reader layer examined 2.4.4 in full");
  assert.equal(withAxe.outcome, "cantTell");
  assert.equal(withAxe.assessor, undefined);
  assert.match(withAxe.reason,
    /^axe-core reported link-name as a violation of 2\.4\.4; the screen-reader layer examined it in full and found no failure — the two layers disagree\.$/);
});

test("#1342 violated + inapplicable: meeting nothing is an observation too, so it is a cantTell disagreement", () => {
  const { screenReader, withAxe } = besideAxe({ capture: NO_LINKS, findings: [] });
  assert.equal(screenReader.outcome, "inapplicable", "the row's premise: the screen-reader layer met no links");
  assert.equal(withAxe.outcome, "cantTell");
  assert.equal(withAxe.assessor, undefined);
  assert.match(withAxe.reason,
    /^The screen-reader layer met nothing this criterion applies to; axe-core reported link-name as a violation of 2\.4\.4 in the DOM\.$/);
});

test("#1342 violated + failed: the screen-reader layer's own failure stands, not attributed to axe", () => {
  const { screenReader, withAxe } = besideAxe({ capture: RICH, findings: [{ wcag: "2.4.4", mapping: "conformance" }] });
  assert.equal(screenReader.outcome, "failed", "the row's premise: the screen-reader layer's own finding fails 2.4.4");
  assert.deepEqual(withAxe, screenReader);
});

test("#1342 no violation: a clean or needs-review rule layer leaves every screen-reader outcome exactly as it was", () => {
  const shapes = [
    { capture: RICH, findings: [], truncatedSweeps: [{ type: "link" }] },
    { capture: RICH, findings: [] },
    { capture: NO_LINKS, findings: [] },
  ];
  // The positive control: the three shapes really are the three outcomes a violation would change.
  assert.deepEqual(shapes.map((input) => find(criterionOutcomes(input), "2.4.4").outcome), ["cantTell", "passed", "inapplicable"]);
  for (const verdict of ["clean", "needsReview"] as const) {
    for (const input of shapes) {
      assert.deepEqual(find(criterionOutcomes({ ...input, ruleLayer: { "2.4.4": { verdict, rules: [] } } }), "2.4.4"),
        find(criterionOutcomes(input), "2.4.4"), verdict);
    }
  }
});

test("#1606 CONTROL: two rules that violated one criterion are both named in the reason", () => {
  const outcome = find(criterionOutcomes({
    capture: RICH, findings: [], truncatedSweeps: [{ type: "link" }],
    ruleLayer: { "2.4.4": { verdict: "violated", rules: ["area-alt", "link-name"] } },
  }), "2.4.4");
  assert.equal(outcome.outcome, "failed");
  assert.match(outcome.reason, /^axe-core reported area-alt and link-name as violations of 2\.4\.4; the screen-reader layer could not decide it because /);
});

test("#1606 a violated entry with no rule ids still states the violation, naming the criterion alone", () => {
  // An imported results file whose rules carry no `id` records the verdict with an empty rule list.
  const outcome = find(criterionOutcomes({
    capture: RICH, findings: [], truncatedSweeps: [{ type: "link" }], ruleLayer: { "2.4.4": { verdict: "violated", rules: [] } },
  }), "2.4.4");
  assert.equal(outcome.outcome, "failed");
  assert.match(outcome.reason, /^axe-core reported a violation of 2\.4\.4; the screen-reader layer could not decide it because /);
});

// A11-1105: the link press behind 2.4.1 and 2.4.2 timed out. `""` with no `error` is what a silent page records.
const PRESS = { control: "Skip to content, link", titleBefore: "Shop", titleAfter: "Shop", headingBefore: "Shop",
  headingAfter: "Basket", nextFocusAfter: "Home, link" };
const TIMED_OUT = "not measured: route timed out after 5000ms";
const routeOutcomes = (routeChange: unknown, findings: Parameters<typeof criterionOutcomes>[0]["findings"] = []) => {
  const outcomes = criterionOutcomes({ capture: probeCapture("routeChange", routeChange), findings });
  return [find(outcomes, "2.4.1"), find(outcomes, "2.4.2")];
};

test("A11-1105: a link press that was not measured leaves 2.4.1 and 2.4.2 undetermined, never inapplicable", () => {
  const unmeasured = [
    { ...PRESS, announced: null, error: TIMED_OUT },
    { ...PRESS, announced: null },
    { control: null, announced: null, error: TIMED_OUT },
    { ...PRESS, announced: "", error: TIMED_OUT },
  ];
  for (const record of unmeasured) {
    for (const outcome of routeOutcomes(record)) {
      assert.equal(outcome.outcome, "cantTell", `${outcome.criterion}, ${JSON.stringify(record)}`);
      assert.match(outcome.reason, NOT_COLLECTED, outcome.criterion);
    }
  }
});

test("A11-1105: a silent press, a page with no link and an unprobed page answer as they did", () => {
  const measured = [{ ...PRESS, announced: "" }, { control: null, announced: "" }, undefined];
  for (const record of measured) {
    for (const outcome of routeOutcomes(record)) {
      assert.equal(outcome.outcome, "inapplicable", `${outcome.criterion}, ${JSON.stringify(record)}`);
      assert.match(outcome.reason, NOTHING_OF_THE_KIND, outcome.criterion);
    }
  }
});

test("A11-1105: a finding still outranks a press that was not measured", () => {
  const found = [{ wcag: "2.4.1 Bypass Blocks" }, { wcag: "2.4.2 Page Titled" }];
  for (const outcome of routeOutcomes({ ...PRESS, announced: null, error: TIMED_OUT }, found)) {
    assert.match(outcome.reason, /1 finding/, outcome.criterion);
  }
});

test("A11-1105: only the two criteria read from the press change -- 1.4.2 answers from its own probe", () => {
  const capture = { ...probeCapture("routeChange", { ...PRESS, announced: null, error: TIMED_OUT }), media: [] };
  assert.equal(find(criterionOutcomes({ capture, findings: [] }), "1.4.2").outcome, "inapplicable");
});

test("A11-1105: an axe violation stands on a press that was not measured, asserted by axe-core", () => {
  const capture = probeCapture("routeChange", { ...PRESS, announced: null, error: TIMED_OUT });
  const ruleLayer = { "2.4.1": { verdict: "violated", rules: ["bypass"] } } as const;
  const outcome = find(criterionOutcomes({ capture, findings: [], ruleLayer }), "2.4.1");
  assert.equal(outcome.outcome, "failed", outcome.reason);
  assert.match(outcome.reason, NOT_COLLECTED);
});
