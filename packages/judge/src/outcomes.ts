/**
 * Per-criterion outcomes in the vocabulary of the W3C's ACT Rules Format.
 *
 * ACT defines FIVE outcomes — `inapplicable`, `passed`, `failed`, `cantTell`, `untested` — and this tool
 * emitted only findings, which is `failed` and nothing else. So "0 findings" silently meant any of four
 * different things:
 *
 *   passed        we checked and the page is fine
 *   inapplicable  there is nothing of that kind on the page to be right or wrong about
 *   cantTell      we could not determine it — the scorer abstained, or a sweep stopped early
 *   untested      no assessor of ours covers that criterion at all
 *
 * Collapsing those into one number is the exact defect this project fights everywhere else. `local-judge`
 * already says "unchecked, not clean" in prose and axe's absence is already distinguished from a clean
 * scan; ACT supplies the standard vocabulary to say it per criterion, machine-readably, so a CI consumer
 * can act on it.
 *
 * **Applicability is NOT redefined here.** `hasEvidenceFor` already answers "is there anything of the right
 * kind here to be right or wrong about?" for every criterion we cover, and its table carries rationale measured
 * the hard way — Wikipedia navigating on submit, apache.org's search toggle that submitted nothing. A
 * second applicability table would drift from that one, and the drift would be silent.
 *
 * Specification: https://www.w3.org/TR/act-rules-format/
 */
import { WCAG_22_AA } from "@a11ign/evidence/wcag";

import { assessedCriteria, criterionNumber } from "./coverage.js";
import { hasEvidenceFor, unrecognisedSubmitRejection, type CaptureEvidence } from "./local-judge.js";
import { EXAMINED_IN_FULL } from "./channel-comparison.js";
import type { RequirementMapping } from "./judge.js";

/** ACT's five outcomes. https://www.w3.org/TR/act-rules-format/#output-outcome */
export type ActOutcome = "inapplicable" | "passed" | "failed" | "cantTell" | "untested";

export interface CriterionOutcome {
  /** The criterion number, e.g. "1.1.1". */
  criterion: string;
  outcome: ActOutcome;
  /**
   * WHICH assessor produced this, when it was not the screen-reader layer.
   *
   * ADR 0021's subject is that the layer which DECIDES must be the layer allowed to CLAIM, and this is
   * that distinction reaching the report. A criterion answered by a rule engine reading the DOM and one
   * answered by driving a real screen reader are different claims resting on different evidence, and
   * merging them into an undifferentiated "assessed" would undo the separation this project exists to
   * make. Absent means the screen-reader layer, which is the default assessor here.
   *
   * It is also what EARL wants: `earl:assertedBy` names an assertor per assertion, so a report with two
   * assessors is already expressible and was being flattened to one.
   */
  assessor?: string;
  /**
   * Why this outcome, in one sentence. Required for EVERY outcome including `passed`, because "passed"
   * without saying what was checked is the same unearned reassurance as a bare "0 findings".
   */
  reason: string;
}

/**
 * Which structural sweeps a criterion's evidence comes from.
 *
 * Used only to turn a TRUNCATED sweep into `cantTell`. If the link sweep stopped at its step cap, we do
 * not know whether an unclear link sits past that point — so 2.4.4 is undetermined, not passed. This is
 * WCAG Conformance Requirement 2 (Full pages) expressed per criterion: an examination that stopped before
 * the page did cannot support a claim about the whole page.
 *
 * `type` values are the sweep labels recorded in the capture's `sweep` diagnostics.
 */
/**
 * Criteria whose evidence does NOT come from a structural sweep, so a truncated sweep says nothing about
 * them. 1.4.2 is read from the DOM in one query that either ran or did not.
 *
 * Listed explicitly rather than defaulted, so that a criterion missing from BOTH tables is a mistake the
 * parity test can catch — the alternative silently disables the truncation guard for it.
 */
// 3.3.3 joined 1.4.2 on 2026-09-02. Its evidence is `formChanges` and `postSubmitFields` — the form
// probe's own output, not a quick-nav sweep — so no sweep can truncate it and there is no completeness
// caveat to raise. DECLARED rather than left out of `SWEEPS_FEEDING`, because this repo's rule is that
// "nothing needs this" and "somebody forgot" must stay different states: an omission reads as the second.
// 3.2.1 and 3.2.2 joined on 2026-09-02. Both read a probe's own before/after title pair, not a quick-nav
// sweep, so no sweep can truncate them and there is no completeness caveat to raise.
// 1.4.13 joined on 2026-09-05. Its evidence is `focusRevealVerdict`'s own verdict -- three censuses and
// two focus reads the worker already computed -- not a quick-nav sweep, so the same reasoning applies.
// 1.3.5 joined on 2026-09-09 (#869, issue #79): its evidence is `formInputs`, one DOM query for the
// `autocomplete` attribute that either ran or did not -- no quick-nav sweep, so no completeness caveat.
// 3.3.8 joined on 2026-10-09 (#4259): the same `formInputs` query, one paste event per password field.
// 3.3.7 joined on 2026-10-09 (#4355): the same `formInputs` query, one fill per form.
export const NOT_SWEEP_DERIVED: readonly string[] = ["1.4.2", "1.3.5", "3.2.1", "3.2.2", "3.3.3", "1.4.13", "3.3.7", "3.3.8"];

const SWEEPS_FEEDING: Record<string, readonly string[]> = {
  "1.1.1": ["graphic"],
  // Not a quick-nav sweep, but it truncates the same way: the probe stops after a fixed number of Tab
  // presses, and a trap past that point was never looked for.
  "2.1.2": ["focusOrder"],
  // Same probe, same truncation: `probeFocusOrder` installs the focusin/focusout log `focusEventVerdict`
  // reads, so a script-removal past the Tab-stop cap was never looked for either.
  "2.4.7": ["focusOrder"],
  // Both sequences it compares. A starved formField sweep shortens the reading order and a truncated focus
  // probe shortens the tab order; either way "never reached" stops meaning "unreachable".
  "2.1.1": ["formField", "focusOrder"],
  // Also not a quick-nav sweep. The route probe reaches a navigation control with `moveToNextLink`, so a
  // page whose link sweep starved is one where it may never have found a link to activate — and "we did
  // not reach a link" must read as unchecked, not as a page that navigates correctly.
  // The link sweep reaches the skip link, and the focus probe supplies the ordinary tab order it is compared
  // against. Starve either and the two sequences stop describing the same page.
  "2.4.1": ["link", "focusOrder", "routeChange"],
  "2.4.2": ["link", "routeChange"],
  // Both channels it compares. A starved formField sweep means the reading order is a PREFIX, and a
  // truncated focus probe means the tab order is — either way the two sequences are no longer describing
  // the same set of controls, and a difference between them stops being evidence of anything.
  "2.4.3": ["formField", "focusOrder"],
  "1.3.1": ["heading", "landmark", "list"],
  "2.4.4": ["link"],
  "2.4.6": ["heading", "formField"],
  "3.3.2": ["formField"],
  "4.1.2": ["formField"],
  // Both interaction criteria are read from the post-submit re-read, which is the sweep that was found
  // hitting `deadline` on real pages — the case that motivated reporting `cantTell` at all.
  "3.3.1": ["postSubmit"],
  "4.1.3": ["postSubmit"],
};

/**
 * What a rule engine concluded about one criterion.
 *
 * These are axe's OWN buckets rather than a confidence we invented, which matters: axe already separates
 * what it is sure of (`violations`) from what it wants a human to look at (`incomplete`), so the dividing
 * line between "assert" and "refer" is the engine's own judgement and not ours.
 */
export type RuleLayerVerdict = "violated" | "needsReview" | "clean";

/**
 * Criterion -> what the rule layer found: its verdict, and the rules that violated it. ONLY criteria it actually ran a rule
 * for appear.
 *
 * Absence is the whole point and it is load-bearing twice over. A criterion missing from this map was
 * never examined by the rule layer, which is a different fact from one it examined and found clean — the
 * distinction this repo has paid for a dozen times, arriving at the report boundary. And it is genuinely
 * unknowable on one supported path: an imported `--axe-results` file frequently carries `violations` and
 * nothing else, so a criterion with no violation in such a file may have been checked and passed, or never
 * checked at all. On that path only violated criteria are recorded, and the rest stay untested — which is
 * the honest answer rather than the flattering one.
 */
export type RuleLayerCoverage = Readonly<Record<string, RuleLayerEntry>>;

/**
 * One criterion's rule-layer result: axe's verdict, and the axe rule ids that VIOLATED it (#1606).
 *
 * `rules` is empty for a criterion that was not violated. A passing or review-needed rule reported no failure, and naming
 * it beside a verdict it did not produce would attribute the wrong rule. The ids exist so #1342's precedence reasons can
 * say which rule axe reported, not only that it reported one.
 */
export interface RuleLayerEntry {
  readonly verdict: RuleLayerVerdict;
  readonly rules: readonly string[];
}

export interface OutcomeInput {
  capture: CaptureEvidence;
  /**
   * The SECOND assessor. Criteria the rule layer (axe-core) examined, and what it concluded.
   *
   * Without this the report told a provable untruth: `criterionOutcomes` built its covered-set from
   * `assessedCriteria()`, which is pinned to the trained model plus our own deterministic rules — the
   * screen-reader layer only — so every criterion outside it printed "No assessor in this tool covers
   * this criterion" even in a run where axe had just checked it. The CLI runs axe BY DEFAULT and prints
   * "rule-based axe-core + real screen reader" as it starts, so the tool was contradicting itself within
   * one run. A missing capability is a gap; a false claim about our own coverage is worse.
   */
  ruleLayer?: RuleLayerCoverage;
  /**
   * Per-type sweep completeness from `oracleCounts`, the SECOND way a sweep can be short.
   *
   * `truncatedSweeps` reads a sweep's own STOP REASON: it says "I gave up". Completeness compares what the
   * sweep announced against what the browser exposes, and catches the case where the sweep stopped
   * cleanly and still missed something — which is the norm, not the exception. Quick navigation cannot
   * reach a landmark containing the caret, so `structure.landmarks` misses a page-wrapping `<main>` on
   * 2,063 of 2,064 corpus captures, every one of which reported "examined in full".
   */
  completeness?: Readonly<Record<string, string>>;
  /**
   * Findings produced by any layer. `wcag` starts with the criterion number; `mapping` says whether a
   * failure asserts non-conformance, and absent means `secondary` — see `RequirementMapping`.
   */
  findings: readonly { wcag?: string; mapping?: RequirementMapping }[];
  /**
   * True when the trained scorer declined to score this capture because it is unlike anything it was
   * validated on. Nothing was scored, so every criterion it covers is undetermined rather than clean.
   */
  abstained?: boolean;
  /** Sweeps that stopped before the page ran out of elements. */
  truncatedSweeps?: readonly { type: string }[];
  /**
   * WHERE THE EXAMINATION ENDED (#1363): the control whose activation left the page's site, and every capture
   * channel observed after it that `withinTheSite` removed. A criterion fed by one is `cantTell`, never
   * `inapplicable` or `passed`: its evidence was not read on this page. Absent when every activation stayed.
   */
  notExamined?: { control: string; channels: readonly string[] } | null;
}

/**
 * Sweep label -> the census type its completeness is measured against.
 *
 * `formField` maps to `formControl` because the census counts the roles NVDA's form-field quick-nav
 * actually visits — buttons included — which the DOM's narrower `formField` does not. `list`,
 * `routeChange` and `focusOrder` have no census type, so nothing is claimed about them here; that is the
 * same honesty `sweepCoverage` applies, and an invented denominator would be worse than an omission.
 */
const COMPLETENESS_OF: Readonly<Record<string, string>> = {
  heading: "heading", link: "link", landmark: "landmark", graphic: "graphic", formField: "formControl",
};

/**
 * Which of this criterion's sweeps examined LESS of the page than a pass needs?
 *
 * Anything outside `EXAMINED_IN_FULL`, which is the one spelling of that set and says why `unknown` is in
 * it. The trade was "treating it as incompleteness would turn the whole corpus `cantTell` overnight"; as
 * measured 2026-09-11 (#961), the missing-census `unknown` it protected reaches zero scored captures, and it
 * is kept on that number -- `EXAMINED_IN_FULL`'s comment carries the counts and the two routes (#962) by
 * which `unknown` still arrives. Asked as "not examined" rather than as a list of bad verdicts, so a verdict
 * added later withdraws the pass instead of reporting "examined in full" (#951's `elsewhere` did exactly
 * that until named).
 *
 * @param criterion the WCAG criterion number
 * @param completeness per-type verdicts from `oracleCounts`
 * @returns the sweep names whose completeness is anything but `exact` or `unknown`
 */
function incompleteFeeds(criterion: string, completeness: Readonly<Record<string, string>>): string[] {
  return (SWEEPS_FEEDING[criterion] ?? []).filter((sweep) => {
    const verdict = completeness[COMPLETENESS_OF[sweep] ?? ""];
    return verdict !== undefined && !EXAMINED_IN_FULL.has(verdict);
  });
}

/** What each partial verdict means, in the words the `cantTell` reason uses. */
const WHY_PARTIAL: Readonly<Record<string, string>> = {
  truncated: "announced a different number of elements than the browser exposes",
  phantom: "announced a different number of elements than the browser exposes",
  elsewhere: "said it reached the end having found far less than the page's census, so something held it",
};

/**
 * The `cantTell` reason for sweeps that examined less than the page, grouped by WHY -- a sweep something held
 * did not "announce a different number of elements", it never covered the page (#951), and a reader told the
 * wrong reason goes looking for the wrong defect. A verdict with no entry is named as it is.
 */
function partialExaminationReason(short: string[], completeness: Readonly<Record<string, string>>): string {
  const byWhy = new Map<string, string[]>();
  for (const sweep of short) {
    const verdict = completeness[COMPLETENESS_OF[sweep] ?? ""] ?? "";
    const why = WHY_PARTIAL[verdict] ?? `returned "${verdict}", which is not a verdict of a complete examination`;
    byWhy.set(why, [...(byWhy.get(why) ?? []), sweep]);
  }
  const said = [...byWhy].map(([why, sweeps]) => `the ${sweeps.join(" and ")} sweep ${why}`).join("; ");
  return `${said.charAt(0).toUpperCase()}${said.slice(1)}, so this criterion rests on an examination known `
    + "to be partial.";
}

/** Did a truncated sweep feed this criterion? Returns the sweep names, so the reason can name them. */
function truncatedFeeds(criterion: string, truncated: readonly { type: string }[]): string[] {
  const feeding = SWEEPS_FEEDING[criterion] ?? [];
  return [...new Set(truncated.map((s) => s.type).filter((type) => feeding.includes(type)))];
}

/**
 * THE CHANNELS A CUT CAPTURE NO LONGER CARRIES, named as `SWEEPS_FEEDING` names its feeds (#1363).
 *
 * When an activation left the page's site, `withinTheSite` removes every channel observed after it. An absent
 * channel must then read as NOT EXAMINED, and nothing downstream could tell: `applicabilityOf` read the removed
 * `links` as a page with none, and `completeness` read a removed sweep as `unknown`, which `EXAMINED_IN_FULL`
 * counts as examined in full. `worker-judge` measured it on both rehearsal artifacts on #1376.
 */
const FEED_OF_CHANNEL: Readonly<Record<string, string>> = {
  headings: "heading", landmarks: "landmark", formFields: "formField", graphics: "graphic", links: "link",
  lists: "list", focusOrder: "focusOrder", focusEvents: "focusOrder", routeChange: "routeChange",
  postSubmitFields: "postSubmit", postSubmitNames: "postSubmit", navigatedOnSubmit: "postSubmit",
};

/** The probe-derived criteria `SWEEPS_FEEDING` leaves to `NOT_SWEEP_DERIVED`, and the channel each is read from. */
const PROBE_CHANNEL_FEEDING: Readonly<Record<string, readonly string[]>> = {
  "1.4.13": ["focusReveal"], "3.2.1": ["focusContext"], "3.2.2": ["typedFeedback"], "3.3.3": ["postSubmitFields"],
};

/** Which of this criterion's feeds did the examination never reach, because it ended first? */
function notExaminedFeeds(criterion: string, notExamined: OutcomeInput["notExamined"]): string[] {
  if (!notExamined) return [];
  const removed = new Set(notExamined.channels);
  const feeds = new Set(notExamined.channels.flatMap((channel) => FEED_OF_CHANNEL[channel] ?? []));
  return [...new Set([...(SWEEPS_FEEDING[criterion] ?? []).filter((feed) => feeds.has(feed)),
    ...(PROBE_CHANNEL_FEEDING[criterion] ?? []).filter((channel) => removed.has(channel))])];
}

/** `cantTell`, naming where the examination ended and which of this criterion's evidence came after it. */
function notExaminedOutcome(criterion: string, feeds: string[],
  notExamined: NonNullable<OutcomeInput["notExamined"]>): CriterionOutcome {
  return {
    criterion, outcome: "cantTell",
    reason: `The examination ended -- left the site at ${JSON.stringify(notExamined.control)} -- before the `
      + `${feeds.join(" and ")} evidence this criterion needs was read, so it was NOT EXAMINED rather than empty.`,
  };
}

/**
 * #1378: 1.4.13, 3.2.1 AND 3.2.2 ARE READ FROM A PROBE'S OWN VERDICT, and a probe has three answers an empty channel
 * cannot give.
 *
 * None of the three has an `EVIDENCE_CHANNEL` entry, so each fell through `hasEvidenceFor` to "empty" in EVERY state:
 * a probe that never ran, a probe with nothing to probe, and a probe that examined a control all read "The page exposed
 * nothing of the kind". Measured at `a199b435` over each producer's own return shapes (`probeFocusContext`,
 * `probeTypedFeedback` and `probeFocusReveal` in `capture-probes.mjs`, `focusRevealVerdict` in `capture-pure.mjs`).
 *   - NOT COLLECTED (`notProbed`, cantTell): the key is absent -- the probe was not asked, ran out of time or threw, and
 *     the worker writes none of the three unless truthy -- or the probe could not tell: `revealed: null` for any reason
 *     but "nothing focusable", or `typed: false` with focus on something that is not an edit field.
 *   - NOTHING TO PROBE (`empty`, inapplicable): nothing focusable (3.2.1, 1.4.13), or no edit field (3.2.2).
 *   - EXAMINED ONE (`examinedOne`, cantTell): the probe ran on one control, one field or a short tab walk and found no
 *     failure. Never `passed`: that would claim the PAGE conforms from one control. It refers; it does not assert.
 */
type ProbeApplicability = "notProbed" | "empty" | "examinedOne";
type ProbeChannel = Record<string, unknown> | null | undefined;

/** `probeFocusReveal`'s own words when the page has no focusable control: the one `revealed: null` that is an answer. */
const NOTHING_FOCUSABLE = "nothing focusable on this page";

const probeChannelOf = (capture: CaptureEvidence, key: string): ProbeChannel =>
  (capture.interaction as Record<string, ProbeChannel> | undefined)?.[key];

/** Null titles mean the probe read nothing -- the same absence rule `contextChanged` in `rules.ts` applies. */
const bothTitlesRead = (channel: Record<string, unknown>): boolean =>
  typeof channel.titleBefore === "string" && typeof channel.titleAfter === "string";

const PROBE_APPLICABILITY: Readonly<Record<string, (capture: CaptureEvidence) => ProbeApplicability>> = {
  "1.4.13": (capture) => {
    const reveal = probeChannelOf(capture, "focusReveal");
    if (!reveal || reveal.error) return "notProbed";
    if (reveal.revealed === null) return reveal.why === NOTHING_FOCUSABLE ? "empty" : "notProbed";
    return typeof reveal.revealed === "boolean" ? "examinedOne" : "notProbed";
  },
  "3.2.1": (capture) => {
    const focus = probeChannelOf(capture, "focusContext");
    if (!focus || focus.error) return "notProbed";
    if (focus.focused === false) return "empty";
    return focus.focused === true && bothTitlesRead(focus) ? "examinedOne" : "notProbed";
  },
  "3.2.2": (capture) => {
    const typing = probeChannelOf(capture, "typedFeedback");
    if (!typing || typing.error) return "notProbed";
    if (typing.typed === false) return typing.focusBefore === "" ? "empty" : "notProbed";
    return typing.typed === true && bothTitlesRead(typing) ? "examinedOne" : "notProbed";
  },
};

/** What an EXAMINED-ONE probe checked, said as what it is: never the page. */
const EXAMINED_ONE_REASON: Readonly<Record<string, string>> = {
  "1.4.13": "The focus-reveal probe walked a short run of tab stops and found no failure there -- a few controls "
    + "examined, not the page, so this is undetermined rather than clean.",
  "3.2.1": "The focus probe focused one control and found no change of context -- one control examined, not the "
    + "page, so this is undetermined rather than clean.",
  "3.2.2": "The typing probe typed into one field and found no change of context -- one field examined, not the "
    + "page, so this is undetermined rather than clean.",
};

/** The criteria read from what pressing the page's first link did (`probeRouteChange`). */
const ROUTE_PRESS_CRITERIA: readonly string[] = ["2.4.1", "2.4.2"];

/**
 * A press that timed out or threw carries an `error`, or `announced: null` (A11-1105): we failed to measure, which is not
 * the page having nothing. `""` with no `error` is real silence, and is not this.
 */
function routePressUnmeasured(capture: CaptureEvidence): boolean {
  const route = probeChannelOf(capture, "routeChange");
  return Boolean(route?.error) || route?.announced === null;
}

/**
 * Is there anything on this page for the criterion to be about?
 *
 * Mostly delegates to `hasEvidenceFor`, which is the applicability table the scorer already uses. The
 * exception is 1.4.2, which is rule-only: its evidence is a DOM query, and a capture taken before that
 * probe existed carries no `media` field at all. "The probe did not run" and "there is no media" must not
 * collapse into one answer — the first is `cantTell` and the second is `inapplicable`.
 */
function applicabilityOf(criterion: string, capture: CaptureEvidence):
  "applicable" | "empty" | "notProbed" | "unrecognised" | "examinedOne" {
  if (ROUTE_PRESS_CRITERIA.includes(criterion) && routePressUnmeasured(capture)) return "notProbed";
  return PROBE_APPLICABILITY[criterion]?.(capture) ?? channelApplicabilityOf(criterion, capture);
}

/** Everything but the three probe-verdict criteria: a channel's presence, or the probe field 1.4.2, 2.1.2 and 2.4.7 read. */
function channelApplicabilityOf(criterion: string, capture: CaptureEvidence):
  "applicable" | "empty" | "notProbed" | "unrecognised" {
  if (criterion === "1.4.2") {
    if (capture.media === undefined) return "notProbed";
    return capture.media.length > 0 ? "applicable" : "empty";
  }
  // 2.1.2 needs the focus probe. It was reachable from nothing at all until recently, so most captures
  // carry no `focusOrder` — and "we never tabbed" must not read as "there is no trap".
  if (criterion === "2.1.2") {
    const stops = capture.interaction?.focusOrder;
    if (stops === undefined) return "notProbed";
    return stops.length > 0 ? "applicable" : "empty";
  }
  // 2.4.7 reads the SAME probe's event log, not `focusOrder`'s stop count — `focusEventVerdict`'s own
  // contract makes `checked: false` the oracle's "could not run" (`why` says why), which must not read as
  // "no script removed focus" any more than a missing `focusOrder` may read as "no trap". `events === 0`
  // on a `checked: true` log is the 2.1.2-shaped case: the probe ran and nothing ever received focus, so
  // there is nothing here for a script to have stripped.
  if (criterion === "2.4.7") {
    const focusEvents = capture.interaction?.focusEvents;
    if (!focusEvents?.checked) return "notProbed";
    return (focusEvents.events ?? 0) > 0 ? "applicable" : "empty";
  }
  return hasEvidenceFor(criterion, capture) ? "applicable" : emptyChannelOf(criterion, capture);
}

/**
 * #1519: a closed channel is not always an EMPTY one. A submit that was probed and stayed, with post-submit text nothing
 * here recognises, closed 3.3.1's channel through the error-text veto, and there was something to judge.
 */
function emptyChannelOf(criterion: string, capture: CaptureEvidence): "empty" | "unrecognised" {
  return criterion === "3.3.1" && unrecognisedSubmitRejection(capture) ? "unrecognised" : "empty";
}

/**
 * The outcome for ONE criterion we cover, in precedence order.
 *
 * The order is the whole design, so each step says why it beats the next:
 *
 * 1. A finding outranks everything. Evidence of a failure stands even if the sweep that found it was
 *    later truncated — there may be more, but what we found is real.
 * 2. Abstention beats applicability. When the scorer declines, nothing was scored, and that includes the
 *    criteria a deterministic rule also touches: a rule covers part of a criterion, so a silent rule plus
 *    an absent scorer is not a pass.
 * 3. Truncation beats applicability. "We stopped early and saw none" must never become "there are none".
 *    An examination that ENDED before this criterion's evidence was read (#1363) is checked first, for the same
 *    reason and more strongly: that evidence was never looked for on this page at all.
 * 4. Only then may an empty channel mean `inapplicable`, which is ACT's "nothing here to judge".
 */
function outcomeFor(criterion: string, input: OutcomeInput): CriterionOutcome {
  const failed = input.findings.filter((f) => criterionNumber(f.wcag) === criterion);
  // Only a CONFORMANCE-mapped failure may say the criterion is not satisfied. ACT is explicit that a
  // secondary-mapped rule "could" indicate non-conformance, which is `cantTell` — the finding is real and
  // still reported, but the rule is stricter or looser than the criterion, so asserting from it would be
  // an accusation the standard itself does not support. "click here" is the case that proves it: 2.4.4
  // permits the purpose to come from surrounding context we cannot see.
  const asserted = failed.filter((f) => f.mapping === "conformance");
  if (asserted.length) {
    return {
      criterion, outcome: "failed",
      reason: `${asserted.length} finding(s) whose evidence establishes this criterion is not satisfied.`,
    };
  }
  if (failed.length) {
    return {
      criterion, outcome: "cantTell",
      reason: `${failed.length} finding(s) indicate a possible failure, but the rules that produced them `
        + "are stricter or looser than the criterion, so this needs human confirmation.",
    };
  }
  if (input.abstained) {
    return {
      criterion, outcome: "cantTell",
      reason: "The trained scorer abstained: this page is unlike the evidence it was validated on, so "
        + "nothing was scored for this criterion.",
    };
  }
  const unexamined = notExaminedFeeds(criterion, input.notExamined);
  if (unexamined.length && input.notExamined) return notExaminedOutcome(criterion, unexamined, input.notExamined);
  const stalled = truncatedFeeds(criterion, input.truncatedSweeps ?? []);
  if (stalled.length) {
    return {
      criterion, outcome: "cantTell",
      reason: `The ${stalled.join(" and ")} sweep stopped before the page did, so content past that point `
        + "was never examined for this criterion.",
    };
  }
  // THE SECOND TRUNCATION SOURCE, and the one that fires on a healthy-looking capture. A sweep that ended
  // cleanly can still have missed elements — the caret rule alone costs one per type, per position — and
  // before this, such a capture reported "examined in full".
  const short = incompleteFeeds(criterion, input.completeness ?? {});
  if (short.length) {
    return { criterion, outcome: "cantTell", reason: partialExaminationReason(short, input.completeness ?? {}) };
  }
  const applies = applicabilityOf(criterion, input.capture);
  if (applies === "notProbed") {
    return {
      criterion, outcome: "cantTell",
      reason: "The evidence this criterion needs was not collected on this capture, so it is undetermined "
        + "rather than clean.",
    };
  }
  const referred = referredOutcome(criterion, applies, input.capture);
  if (referred) return referred;
  if (applies === "empty") {
    return {
      criterion, outcome: "inapplicable",
      reason: "The page exposed nothing of the kind this criterion is about, so there is nothing to be "
        + "right or wrong about.",
    };
  }
  return {
    criterion, outcome: "passed",
    reason: passedReason(criterion),
  };
}

/**
 * The cantTell answers an applicability gives WITH something examined: #1519's unrecognised submit rejection, and #1378's
 * probe that examined one control, one field or a short tab walk. Null for every other applicability.
 */
function referredOutcome(criterion: string, applies: string, capture: CaptureEvidence): CriterionOutcome | null {
  if (applies === "unrecognised") return { criterion, outcome: "cantTell", reason: unrecognisedRejectionReason(capture) };
  if (applies !== "examinedOne") return null;
  return { criterion, outcome: "cantTell",
    reason: EXAMINED_ONE_REASON[criterion] ?? "One control was examined, not the page, so this is undetermined rather than clean." };
}

/**
 * #1519's reason, in counts only: which post-submit name is the error is not decidable here, and a reason must never
 * quote a string it cannot stand behind. The judgement it defers is WCAG's own, in Understanding 3.3.1.
 */
function unrecognisedRejectionReason(capture: CaptureEvidence): string {
  const { names, unheard } = unrecognisedSubmitRejection(capture) ?? { names: 0, unheard: 0 };
  return `A submit was probed and the page stayed, but none of the ${names} names shown afterwards was recognised as `
    + `error text (${unheard} of them were never spoken). Whether the page identified the error, including a browser's `
    + "own validation message, whose accessibility support WCAG's Understanding 3.3.1 leaves to human judgement, "
    + "needs a person.";
}

const PASSED_REASON = "Content of the relevant kind was examined in full and no failure was found.";

/** #1519: 4.1.3 reads the page's own changes. A browser's validation message is the user agent's, so it is not judged there. */
function passedReason(criterion: string): string {
  return criterion === "4.1.3"
    ? `${PASSED_REASON} A browser's own form validation message is not judged under 4.1.3.`
    : PASSED_REASON;
}

/**
 * Every WCAG 2.2 A/AA criterion with its ACT outcome for this run.
 *
 * ALL of them are returned, not just the ones we cover. The rest come back as `untested`,
 * which is the point: a consumer reading a list of eight and inferring the rest are fine is the failure
 * this exists to prevent, and ACT has a word for it.
 */
export function criterionOutcomes(input: OutcomeInput): CriterionOutcome[] {
  const covered = new Set(assessedCriteria());
  return WCAG_22_AA.map(({ num }) => covered.has(num)
    ? besideTheRuleLayer(outcomeFor(num, input), input.ruleLayer?.[num])
    : ruleLayerOutcome(num, input.ruleLayer?.[num]));
}

/**
 * A criterion BOTH layers cover: the screen-reader outcome, weighed against an axe-core violation (#1342, `ceo`'s ruling,
 * recorded as ADR 0021's 2026-09-14 addendum).
 *
 * Before this, a covered criterion never read `ruleLayer`. V1 rehearsal run 34764686304's axe `link-name` violation reached
 * neither 2.4.4 nor 4.1.2, and on a page whose sweeps had finished those criteria would have read `passed`.
 *
 * What the screen reader met is the evidence. A DOM rule may override SILENCE -- `cantTell`, where the screen-reader layer
 * could not decide -- but not a contrary lived reading. `passed` and `inapplicable` are observations, so a violation beside
 * either is a disagreement between two layers that examined different things, and a disagreement is referred with no
 * assessor. The screen-reader layer's own `failed` stands as its own, and a rule layer that found no violation outranks
 * nothing.
 *
 * The reasons name the axe rule(s) that violated the criterion (#1606), and fall back to the criterion alone when an entry
 * carries no rule ids -- an imported results file whose rules have no `id`.
 */
function besideTheRuleLayer(screenReader: CriterionOutcome, entry: RuleLayerEntry | undefined): CriterionOutcome {
  if (entry?.verdict !== "violated") return screenReader;
  const { criterion, outcome, reason } = screenReader;
  const axe = axeReported(criterion, entry.rules);
  if (outcome === "cantTell") {
    return { criterion, outcome: "failed", assessor: RULE_LAYER,
      reason: `${axe}; the screen-reader layer could not decide it because ${lowerFirst(reason)}` };
  }
  if (outcome === "passed") {
    return { criterion, outcome: "cantTell",
      reason: `${axe}; the screen-reader layer examined it in full and found no failure — the two layers disagree.` };
  }
  if (outcome === "inapplicable") {
    return { criterion, outcome: "cantTell",
      reason: `The screen-reader layer met nothing this criterion applies to; ${axe} in the DOM.` };
  }
  return screenReader;
}

const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

/** "axe-core reported link-name as a violation of 2.4.4", naming every violating rule, or the criterion alone when none is known. */
function axeReported(criterion: string, rules: readonly string[]): string {
  if (rules.length === 0) return `axe-core reported a violation of ${criterion}`;
  const named = rules.length === 1 ? rules[0] : `${rules.slice(0, -1).join(", ")} and ${rules[rules.length - 1]}`;
  return `axe-core reported ${named} as ${rules.length === 1 ? "a violation" : "violations"} of ${criterion}`;
}

/**
 * The outcome for a criterion the screen-reader layer does not cover.
 *
 * A CLEAN rule result is deliberately `cantTell` and never `passed`, and that is the one judgement in
 * this function worth defending. Reporting `passed` because a rule engine found no violation is the
 * "false assurance" the accessibility literature names directly — *Inclusive Design for Accessibility*
 * puts it as an automated tool confirming that alt text is PRESENT while saying nothing about whether it
 * is meaningful. The numbers say the same: Deque's study across 13,000+ pages measures automated coverage
 * at 57% of ISSUES, and separately notes that only 16 of the 50 WCAG 2.1 AA criteria are machine-evaluable
 * at all. So "axe found nothing" supports "not shown to fail", never "satisfied".
 *
 * That is not a downgrade from what this reported before. `untested` said the tool had not looked; the
 * tool HAD looked. `cantTell` with the reason attached says what was actually done, which is strictly
 * more information and — unlike the sentence it replaces — true.
 */
function ruleLayerOutcome(criterion: string, entry: RuleLayerEntry | undefined): CriterionOutcome {
  const verdict = entry?.verdict;
  if (verdict === "violated") {
    return {
      criterion, outcome: "failed", assessor: RULE_LAYER,
      reason: "The rule layer (axe-core) reported a violation of this criterion. It is a DOM-level rule "
        + "result, not a screen-reader observation.",
    };
  }
  if (verdict === "needsReview") {
    return {
      criterion, outcome: "cantTell", assessor: RULE_LAYER,
      reason: "The rule layer (axe-core) could not decide this criterion and flagged it for review, "
        + "which is axe's own signal that a human should look.",
    };
  }
  if (verdict === "clean") {
    return {
      criterion, outcome: "cantTell", assessor: RULE_LAYER,
      reason: "The rule layer (axe-core) ran its rules for this criterion and found no violation. "
        + "Automated rules cover only part of any criterion, so this is not shown to fail — which is not "
        + "the same as satisfied.",
    };
  }
  return {
    criterion, outcome: "untested",
    reason: "No assessor in this tool covers this criterion. It is unchecked, not clean.",
  };
}

/** Named once. It appears in three outcomes and in the EARL assertor, and a retyped string drifts. */
const RULE_LAYER = "axe-core";

/** How many criteria landed on each outcome, for a one-line summary. */
export function outcomeTally(outcomes: readonly CriterionOutcome[]): Record<ActOutcome, number> {
  const tally: Record<ActOutcome, number> = {
    failed: 0, cantTell: 0, passed: 0, inapplicable: 0, untested: 0,
  };
  for (const { outcome } of outcomes) tally[outcome] += 1;
  return tally;
}
