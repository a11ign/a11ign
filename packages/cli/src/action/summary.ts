/**
 * Render a witness run as Markdown for a GitHub job summary or PR comment, and decide pass/fail.
 *
 * Kept pure and separate from the Action's YAML so the output is testable without pushing a commit and
 * waiting for a Windows runner. That matters more here than usual: the whole point of the Action is to
 * tell someone their page has an accessibility problem, so a renderer that drops a finding, or a gate
 * that passes when it should fail, is worse than no Action at all.
 */

export type Severity = "blocker" | "serious" | "moderate" | "minor";

import type { CaptureInteraction, CaptureStructure } from "@a11ign/evidence";
import type { Judgment } from "@a11ign/judge";
import { WCAG_22_AA, type Criterion } from "@a11ign/evidence/wcag";
import type { announcedStateChanges } from "@a11ign/judge/rules";

export interface RunFinding {
  issue: string;
  wcag: string;
  severity: Severity;
  evidence: string;
  confidence: number;
  /**
   * #1366: whether this finding ASSERTS the criterion (`conformance`) or REFERS it (absent or `secondary`) -- the
   * judge's own `RequirementMapping`, taken from its `Judgment` type so it has one definition. The result JSON has
   * carried it all along; this renderer dropped it, so a referral rated `serious` was logged as "1 serious".
   */
  mapping?: Judgment["findings"][number]["mapping"];
}

/** #1366: absent means `secondary`, so an unmapped finding never reads as an assertion (`report.ts` reads it the same way). */
function isReferral(finding: RunFinding): boolean {
  return finding.mapping !== "conformance";
}

export interface RunResult {
  /**
   * False when the capture could not be confirmed to have read the requested page.
   *
   * Not cosmetic. On gov.uk the capture read Edge's image-magnifier overlay, the retry fired three times
   * and warned, and the run still reported a 4.1.2 finding about the browser's own Zoom In / Rotate
   * buttons as if the site were at fault. Findings from an unverified capture are not merely unreliable,
   * they can blame a page for its browser — so they are not shown at all.
   */
  captureVerified?: boolean;
  /**
   * Why the capture is unverified: `"wrong-content"` (it read something else) or `"contained"` (it read
   * only part of the right page, almost always a consent or cookie modal holding the screen reader).
   * Absent on older results, which are explained with the original wrong-content wording.
   */
  captureUnverifiedReason?: "wrong-content" | "contained";
  url: string;
  task: string;
  screenReader: string;
  transcript?: string[];
  /**
   * #3629: the document each sweep BEGAN on, as `cli.ts --json` reads it from the capture's `pageState` marks. Absent on a result
   * that predates the field, which is "not recorded" and never "began nowhere". `sweep` is the mark's own label (`formField`).
   */
  sweepStarts?: { sweep: string; url: string }[];
  /** null when the rule layer did not run — NOT the same as running and finding nothing. */
  ruleBased: { impact: string; wcag: string[]; rule: string; help: string; nodes?: { target?: unknown[] }[] }[] | null;
  verdict: {
    taskCompletable: boolean;
    summary: string;
    findings: RunFinding[];
    confidence: number;
    /**
     * True when the trained scorer DECLINED to score the page (`@a11ign/judge`'s `abstained`, which `--json` emits on
     * the verdict). `findings` is then empty because nothing was scored, which is the opposite of a page that was
     * read and found fine. Absent on older results, which render as scored: they never said otherwise.
     */
    abstained?: boolean;
  };
  /**
   * Per-criterion ACT outcomes, when the result carries them.
   *
   * `cli.ts --json` has emitted these all along and this renderer dropped them, so the most PUBLIC output
   * this tool produces — a comment on somebody's pull request, in bold — could not say `cantTell`. A page
   * where six of the ten covered criteria came back undetermined rendered identically to one where all ten
   * passed. The CLI prints the tally with "Neither is clean"; the PR comment could not.
   *
   * Optional because an older result JSON has none, and absent must render as SILENCE rather than as a
   * tally of zeroes — a fabricated "0 untested" would be worse than the omission it replaced.
   */
  outcomes?: { criterion: string; outcome: string; reason: string; assessor?: string }[];
  /**
   * Where the examination ENDED because an activation took the browser off the page's site (#1363). Nothing
   * after it was examined and no finding describes it. Absent on results whose activations stayed on the
   * page, and on results written before the check existed.
   */
  leftSite?: { control: string; to: string | null; source: "recorded" | "derived" } | null;
  /**
   * The disclosure probe's before/after pairs: a control as first announced, and what took focus after it was
   * activated. Declared for #1391 only -- `run.ts` reads it to compute which changes were announced correctly --
   * and TYPED FROM `@a11ign/evidence`'s own `CaptureInteraction`, never restated, so the shape has one definition.
   * The import is `import type`: erased at runtime, so this renderer still imports nothing when it runs. Absent on
   * results written before the probe. `formChanges` and `navigatedOnSubmit` are read for "what this run pressed on
   * its own" (#3297), by the same rule.
   */
  interaction?: Partial<Pick<CaptureInteraction, "stateChanges" | "formChanges" | "navigatedOnSubmit" | "controls">> | null;
  /**
   * The structural sweeps, declared for one thing (#3617): `formFields` is where an asserted 4.1.2 finding's evidence
   * often came from rather than the transcript, so the row can say which entry. TYPED FROM `@a11ign/evidence`, `import
   * type` only. Absent on results written before the sweep and on a capture that ran none.
   */
  structure?: Partial<Pick<CaptureStructure, "formFields">> | null;
  /**
   * WCAG §5.2's five conformance requirements, as `cli.ts --json` emits them (`@a11ign/evidence/conformance`).
   * Declared for one sentence only (#1387): Requirement 2 names a capture that spanned more than one document,
   * and until this field was declared the summary could not show it. Absent on older results, which say nothing.
   */
  conformance?: { number: number; name: string; establishes: string; limitation: string }[];
  /** An authenticated run's whole list of pressed controls, by accessible name (ADR 0038); absent on every other run. */
  pressed?: string[];
}

/**
 * What the `Task:` line IS, said beside it in BOTH renderers (`report.ts` imports this): an echo of the input,
 * which names a button for the probe to press and labels the report. Unmarked, a reader takes the line for a
 * finding about the page, and on the default `local` judge it changes nothing that is found (#2268, #2262 a).
 */
export const TASK_LABEL_NOTE = "a label you gave this run, not a finding";

/**
 * The conformance scope's own sentence for a capture whose marks named more than one document -- #1387.
 *
 * READ, never rephrased: `@a11ign/evidence`'s `document-identity.ts` writes it into Requirement 2, and the
 * JSON already carries it, so the summary quotes what the evidence layer concluded rather than deciding again.
 * Rehearsals 3 and 5 each named two documents, and only a reader who opened the artifact could find out.
 * `summary.test.ts` takes the wording from the real producer, so a change to it fails there rather than here
 * going quiet. Null when no requirement carries it, including a result with no conformance at all.
 *
 * Found by its two ends and not by a regex: one that opens, then scans for the close, rescans the text once per opening.
 */
const SPANNED_OPENS = "THIS CAPTURE NAMED MORE THAN ONE DOCUMENT";
const SPANNED_CLOSES = "more than one page.";

function spannedSentenceIn(limitation: string): string | null {
  const start = limitation.indexOf(SPANNED_OPENS);
  if (start === -1) return null;
  const close = limitation.indexOf(SPANNED_CLOSES, start + SPANNED_OPENS.length);
  return close === -1 ? null : limitation.slice(start, close + SPANNED_CLOSES.length);
}

export function documentsSpannedSentence(conformance: RunResult["conformance"]): string | null {
  for (const requirement of conformance ?? []) {
    const sentence = spannedSentenceIn(requirement.limitation ?? "");
    if (sentence) return sentence;
  }
  return null;
}

/**
 * The producer's own sentences for a criterion resting on an examination that stopped short -- #1563.
 *
 * READ, never rephrased, like the two-documents sentence above: `@a11ign/judge`'s `outcomes.ts` ends a `cantTell` reason
 * with one of these when a sweep feeding the criterion stopped before the page did, or ended having reached less
 * than the browser exposes. Rehearsal 2's result carried eight, and its log read `1 finding(s)` with no word of
 * them. `summary.test.ts` drives the real producer for both sentences, so a change to its wording fails there
 * rather than this count going quietly to zero. Left out: the left-site reason, which #1363's own line states.
 */
const PARTIAL_EXAMINATION = new RegExp("(?:so this criterion rests on an examination known to be partial"
  + "|sweep stopped before the page did, so content past that point was never examined for this criterion)\\.$");

/**
 * Requirement 2's own sentence for an examination whose sweeps stopped before the page did -- #3295.
 *
 * READ, never rephrased, like the two-documents sentence: `@a11ign/evidence`'s `conformance.ts` writes it, and `summary.test.ts`
 * drives the real producer. Capture group 1 is the producer's list of stopped sweeps, e.g. `focusOrder (cap)`.
 * Run 37134253796 (gov.uk) carried it with a log that read `0 finding(s) (none)`.
 */
const EXAMINATION_INCOMPLETE = /Examination was INCOMPLETE — these sweeps stopped before the page did: (.*?)\. Elements beyond/s;

/** The stopped sweeps Requirement 2 names, or null when it records a complete examination or there is no conformance. */
export function incompleteExaminationSweeps(conformance: RunResult["conformance"]): string | null {
  for (const requirement of conformance ?? []) {
    const found = requirement.limitation?.match(EXAMINATION_INCOMPLETE);
    if (found) return found[1];
  }
  return null;
}

/** `@a11ign/judge`'s `outcomes.ts` names the rule layer's assessor this; absent means the screen-reader layer. */
const RULE_LAYER_ASSESSOR = "axe-core";

/** How many criteria the rule layer failed. Zero with no outcomes at all, and for a result whose outcomes name no assessor. */
export function ruleLayerFailedCount(outcomes: RunResult["outcomes"]): number {
  return (outcomes ?? []).filter((o) => o.outcome === "failed" && o.assessor === RULE_LAYER_ASSESSOR).length;
}

/** How many undetermined criteria rest on an examination known to be partial. Zero with no outcomes at all. */
export function partialExaminationCount(outcomes: RunResult["outcomes"]): number {
  return (outcomes ?? []).filter((o) => o.outcome === "cantTell" && PARTIAL_EXAMINATION.test(o.reason)).length;
}

/** Ordered worst-first, so a threshold can be "this severity or worse". */
const SEVERITY_ORDER: Severity[] = ["blocker", "serious", "moderate", "minor"];

export type FailOn = "never" | "any" | Severity;

/** #1618: `ceo`'s wording, stated wherever fail-on is: the input's description, the Action guide, and the log when it can decide the exit. */
const FAIL_ON_RULE = "fail-on counts asserted findings; referrals are listed and never fail the run";

/**
 * Should this run fail the check?
 *
 * `never` is the default deliberately. A tool that starts failing builds the day it is installed gets
 * uninstalled; one that reports first, and fails when the team asks it to, gets adopted. The same
 * reasoning is why the rule layer is opt-out rather than mandatory.
 */
export function shouldFail(findings: RunFinding[], failOn: FailOn): boolean {
  if (failOn === "never") return false;
  // #1618, `ceo`'s ruling (a): only an ASSERTED finding can fail the run. A referral is by definition a person's decision,
  // and a threshold that fired on its severity made the tool assert what the judge had refused to.
  const assertedFindings = findings.filter((f) => !isReferral(f));
  if (failOn === "any") return assertedFindings.length > 0;
  const threshold = SEVERITY_ORDER.indexOf(failOn);
  // An unrecognised threshold must not silently mean "never fail" -- that would turn a typo in a
  // workflow file into a check that always passes, which is the failure mode nobody notices.
  if (threshold === -1) throw new Error(`unknown fail-on value ${JSON.stringify(failOn)}`);
  return assertedFindings.some((f) => {
    const rank = SEVERITY_ORDER.indexOf(f.severity);
    return rank !== -1 && rank <= threshold;
  });
}

const ICON: Record<Severity, string> = {
  blocker: "🛑", serious: "🔴", moderate: "🟠", minor: "🟡",
};

/** Sort worst-first so the most important finding is the one a reader sees without scrolling. */
function bySeverity(findings: RunFinding[]): RunFinding[] {
  return [...findings].sort(
    (a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity),
  );
}

/** Markdown table cells cannot contain a raw pipe or newline. */
function cell(text: string): string {
  return String(text ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();
}

/** An inline code span in a table cell. A code span ends at a backtick, so one inside the text is replaced rather than escaped. */
const code = (text: string): string => `\`${cell(text).replace(/`/g, "'")}\``;

/**
 * #3617: WHERE IN THE RESULT AN ASSERTED FINDING'S EVIDENCE SITS, so a reader can find the control and not only read its role.
 *
 * W41 (run 37273212707): 4.1.2 asserted on `edit`, which names neither of sqlite's two unlabelled inputs nor, on python.org's
 * two-document capture, the page. The rule layer's evidence IS the verbatim entry of whichever list it read, so the entry is
 * located by reading those lists back: the JSON path a reader with the artifact can follow, the neighbours that say which
 * control, and EVERY entry reading exactly this (the rule layer keeps one finding for identical text).
 *
 * What it does NOT say is the document, and says so. The sweep presses controls as it walks them, so a submit can move the
 * document mid-list, and an entry records none: attributing it to "the first document" would be a guess wearing a fact's
 * clothes. What the result DOES hold is whether a submit was pressed earlier in that same list and whether the run's submit
 * moved the document, and that is said as "may", never as a reading. Said only when the capture names more than one document
 * (`documentsSpannedSentence`), because on one there is nothing to be unsure of. Null when the entry is found nowhere and the
 * capture spans nothing.
 *
 * `interaction.controls` mirrors the sweep entry for entry, so it is read only when `structure.formFields` has no match.
 */
const NEIGHBOUR_CHARS = 60;

function brief(entry: string): string {
  return code(entry.length > NEIGHBOUR_CHARS ? `${entry.slice(0, NEIGHBOUR_CHARS)}…` : entry);
}

function neighbours(list: readonly string[], at: number): string {
  const sides = [at > 0 ? `after ${brief(list[at - 1])}` : null, at + 1 < list.length ? `before ${brief(list[at + 1])}` : null];
  return sides.filter(Boolean).join(", ");
}

interface EvidenceSite { path: string; first: number; text: string }

/** One list's account of an entry: every index reading exactly it, and the neighbours of the first. Null when it has none. */
function siteIn(path: string, list: readonly string[] | null | undefined, evidence: string): EvidenceSite | null {
  const entries = list ?? [];
  const at = entries.flatMap((entry, index) => (entry.trim() === evidence.trim() ? [index] : []));
  if (at.length === 0) return null;
  const places = at.map((index) => code(`${path}[${index}]`)).join(", ");
  const near = neighbours(entries, at[0]);
  return { path, first: at[0], text: near ? `${places} (${near})` : places };
}

/** The first sweep entry, before `index`, that the probe pressed as a submit; null when none was, or the run's submit did not move. */
function submitPressedBefore(result: RunResult, index: number): { at: number; from: string; to: string } | null {
  const moved = result.interaction?.navigatedOnSubmit;
  if (!moved?.navigated || !moved.from || !moved.to) return null;
  const pressed = new Set((result.interaction?.formChanges ?? []).filter((change) => change.kind === "submit").map((change) => change.control));
  const at = (result.structure?.formFields ?? []).findIndex((entry) => pressed.has(entry));
  return at !== -1 && at < index ? { at, from: moved.from, to: moved.to } : null;
}

/** Where the form-field sweep BEGAN, said as a start and never as the page of an entry: the sweep presses controls as it walks. */
function formFieldStartNote(result: RunResult): string {
  const start = (result.sweepStarts ?? []).find((s) => s.sweep === "formField");
  return start ? ` The form-field sweep began on ${code(start.url)}.` : "";
}

function documentNote(result: RunResult, site: EvidenceSite | null): string | null {
  if (!documentsSpannedSentence(result.conformance)) return null;
  const note = "This capture spans more than one document and does not record which one this control was read on."
    // Only for an entry of the sweep's own list: a transcript line or an entry found nowhere was not read by that sweep.
    + (site ? formFieldStartNote(result) : "");
  const pressed = site?.path === "structure.formFields" ? submitPressedBefore(result, site.first) : null;
  return pressed
    ? `${note} The sweep pressed a submit at ${code(`structure.formFields[${pressed.at}]`)} first, and a submit took the run from `
      + `${code(pressed.from)} to ${code(pressed.to)}, so it may have been read on either.`
    : note;
}

export function evidenceLocator(finding: RunFinding, result: RunResult): string | null {
  const transcript = siteIn("transcript", result.transcript, finding.evidence);
  const sweep = siteIn("structure.formFields", result.structure?.formFields, finding.evidence)
    ?? siteIn("interaction.controls", result.interaction?.controls, finding.evidence);
  const found = [transcript, sweep].flatMap((site) => site?.text ?? []);
  return [
    found.length ? `Found at ${found.join("; ")}.` : null,
    !transcript && sweep && result.transcript ? "Not a line of the transcript." : null,
    documentNote(result, sweep),
  ].filter(Boolean).join(" ") || null;
}

/**
 * The screen-reader layer's section.
 *
 * Every finding quotes the announcement it came from, because that is the entire value proposition: a
 * rule scanner can say "this control has no accessible name", and only this can say "a screen reader
 * announced it as `button` and a user would hear nothing else".
 */
function findingsSection(findings: RunFinding[], limit: number, locate: (finding: RunFinding) => string | null): string[] {
  if (findings.length === 0) {
    return ["**No lived-experience findings.** The screen-reader layer found nothing it could evidence."];
  }
  const shown = bySeverity(findings).slice(0, limit);
  const lines = [
    `**${findings.length} lived-experience finding(s)**`,
    "",
    "| | WCAG | Issue | What the screen reader announced |",
    "|---|---|---|---|",
  ];
  for (const f of shown) {
    // #1366: a referral says so beside its severity, which is otherwise the most declarative word on the row.
    const kind = isReferral(f) ? ", referred" : "";
    // #3617: only an ASSERTION is located, since it is the one thing a person acts on. The note is built from `code`, which escapes pipes.
    const where = isReferral(f) ? null : locate(f);
    const evidence = `\`${cell(f.evidence)}\`${where ? `<br><sub>${where}</sub>` : ""}`;
    lines.push(`| ${ICON[f.severity] ?? "•"} ${cell(f.severity)}${kind} | ${cell(f.wcag)} | ${cell(f.issue)} | ${evidence} |`);
  }
  if (shown.some(isReferral)) lines.push("", REFERRED_NOTE);
  // Never a silent cap. A truncated report that looks complete is how a real finding gets missed, and
  // this project has the scars: a run once reported success while a probe had crashed 604 times.
  if (findings.length > shown.length) {
    lines.push("", `_… and ${findings.length - shown.length} more, omitted to keep this summary within GitHub's size limit. The full JSON is in the workflow artifacts._`);
  }
  return lines;
}

/**
 * #1366: what "referred" on a findings row means, in the words `outcomeSection` below already uses for the count.
 * Stated once, and only when a shown row is a referral.
 */
const REFERRED_NOTE = "_A finding marked **referred** is worth a person's eyes: the tool cannot decide it on its own, so "
  + "it is not an assertion that the criterion fails, however its severity reads._";

/**
 * The headline for a page the trained scorer declined to score -- 2026-W40 review, run 37134253796 on gov.uk.
 *
 * The empty findings list is the SAME bytes as a page that was read and found fine, so the bold line that used to
 * answer it ("No lived-experience findings") told a reader who stopped there that the page was assessed. It was not;
 * the scorer's own summary says so one paragraph up, and a bold line outweighs a plain one.
 */
const NOT_SCORED_HEADLINE = "**Not scored: no lived-experience verdict for this page.** The trained scorer declined to score it, "
  + "so zero findings here means nothing was assessed, not that nothing was found.";

/**
 * What was NOT determined, as a count — the half a findings list cannot express.
 *
 * A findings table answers "what did you find". It cannot answer "what could you not tell", and on a PR
 * comment those read the same: an empty table looks like a clean page. `criterionOutcomes` has computed
 * the difference all along and this renderer discarded it.
 *
 * Silent when the result carries no outcomes: an older run cannot say, and inventing a tally of zeroes
 * would turn "we did not record this" into "nothing was undetermined", which is the exact substitution
 * this whole file is written against.
 */
function outcomeSection(outcomes: RunResult["outcomes"]): string[] {
  if (!outcomes) return [];
  const tally = (name: string) => outcomes.filter((o) => o.outcome === name).length;
  const undetermined = tally("cantTell");
  const untested = tally("untested");
  if (undetermined === 0 && untested === 0) return [];
  const partial = partialExaminationCount(outcomes);
  // #1563: the one reason among the referrals that is about this tool rather than the page, so it is counted apart.
  const cutShort = partial
    ? ` **${partial} of the referred criteria rest on an examination known to be partial:** a sweep stopped short `
      + "of the page, so they were not examined in full."
    : "";
  // #254: this renders on a STRANGER'S pull request, with no legend and no chance to ask -- worse than
  // #242's `report.ts` instance, which at least reaches someone who ran the CLI and can scroll up to one.
  // `cantTell` is ACT's own vocabulary term (still what `--json`/`ActOutcome` emit, untouched); a reviewer
  // who has never read the ACT spec reads it as a typo or an accusation. Uses #242's own wording, `ceo`'s
  // ruling on PR #252 -- "referred" (worth a person's eyes, the tool cannot decide it) rather than a third
  // spelling of the same distinction. UNLIKE report.ts, no legend exists here to house even one
  // parenthetical ACT mention, so the term does not appear at all -- the acceptance for this row forbids
  // it outright, correctly: a reader with no legend gets no term to misread.
  return ["", `**Not determined:** ${undetermined} criteria we cover were referred — worth a person's `
    + `eyes, the tool cannot decide these on its own — and ${untested} are not covered by any assessor `
    + `of ours. Neither is a pass — see the run artifact for the per-criterion reasons.${cutShort}`,
  ...uncoveredCriteriaLine(outcomes)];
}

/**
 * The WCAG 2.2 criteria this run did NOT cover, by name -- the part of the `untested` count an outside evaluator
 * targeting 2.2 AA needs and a bare number withheld (#4091, #4084 outcome 2).
 *
 * Derived from the run's own `outcomes` and the criterion list's `since`, never a fixed four: a 2.2 criterion the
 * run assessed (2.4.11 and 2.5.8 read `cantTell` through the rule layer) is not "uncovered" and must not be listed.
 * Absent outcomes (an older run) return `[]`, because no record is not "nothing was untested".
 */
export function uncoveredNewIn22(outcomes: RunResult["outcomes"]): Criterion[] {
  if (!outcomes) return [];
  const untested = new Set(outcomes.filter((o) => o.outcome === "untested").map((o) => o.criterion));
  return WCAG_22_AA.filter((c) => c.since === "2.2" && untested.has(c.num));
}

/** One line for the PR comment; no line at all when every WCAG 2.2 criterion was assessed or the run recorded no outcomes. */
function uncoveredCriteriaLine(outcomes: RunResult["outcomes"]): string[] {
  const uncovered = uncoveredNewIn22(outcomes);
  if (uncovered.length === 0) return [];
  return ["", `**Not covered, and new in WCAG 2.2 AA:** ${uncovered.map((c) => `${c.num} ${c.name}`).join("; ")}. `
    + "Nothing in this tool checks these, so their absence from the findings is not a pass."];
}

/**
 * #1388: IS THIS RULE-LAYER ROW ABOUT CONTENT INSIDE A FRAME?
 *
 * axe's `target` holds one selector per frame boundary it crossed, so a target of more than one entry points inside an
 * iframe. It says the node is in A frame, never WHOSE: a same-origin frame is the author's own, and the result records no
 * frame origin, so the marker claims no more than that. A single entry that is itself an array is a shadow-DOM path, not
 * a frame. A row with no nodes (an older result) cannot be told, so it is not marked.
 */
export function insideFrame(row: NonNullable<RunResult["ruleBased"]>[number]): boolean {
  return (row.nodes ?? []).some((node) => Array.isArray(node.target) && node.target.length > 1);
}

/**
 * #1388: the caveat the run artifact already carries (Conformance Requirement 3's limitation: "Third-party content …
 * is also not distinguished from the author's own"), stated beside the table it concerns, and only when a row is inside a
 * frame. Rehearsal 3 read "Rule layer (axe-core): 3 violation(s)" on w3.org/WAI, all three inside the embedded YouTube
 * player, with the caveat two layers down in the JSON.
 */
const FRAME_CAVEAT = "_A row marked **in a frame** concerns content inside an embedded frame. This run did not examine "
  + "whose frame it is, so it may be third-party content (an embed, advert or widget) the page's author cannot control._";

/**
 * #1391: THE EVIDENCE A RUN COLLECTED THAT NOTHING FAILED ON. Rehearsal 3's reader: *"the one piece of evidence that
 * would have shown me what this tool is for was collected, stored, and then not shown to me."*
 *
 * EVIDENCE OBSERVED, NEVER A PASS. Each line quotes what the screen reader said before and after one control was
 * activated. It names no criterion and says nothing passed: ADR 0021 gives the RULE the right to conclude about
 * `4.1.2:state-change-silent`, and one clean control is not a conclusion about the page. Silent when there is
 * nothing to show, so a report without this evidence reads exactly as it did.
 */
function stateChangeSection(observed: readonly ObservedStateChange[] | undefined): string[] {
  if (!observed?.length) return [];
  return [
    "",
    `**Evidence observed: ${observed.length} state change(s) the screen reader announced after activation**`,
    "",
    ...observed.map((change) => `- ${code(change.control)} → ${code(change.after)} `
      + `(${cell(change.from)} → ${cell(change.to)})`),
    "",
    "<sub>What one control said before and after it was activated, not a result for the page.</sub>",
  ];
}

/**
 * The rule layer's section.
 *
 * "not run" and "0 violations" must never look alike: one means the visual criteria are unchecked, the
 * other means they were checked and passed. Reporting silence as a clean bill of health is the single
 * most misleading thing this tool could do — the same rule `src/report.ts` states for the CLI.
 */
function ruleSection(ruleBased: RunResult["ruleBased"], limit: number): string[] {
  if (ruleBased === null) {
    return ["**Rule layer (axe-core): not run.** Visual criteria such as contrast are *unchecked*, not clean."];
  }
  if (ruleBased.length === 0) return ["**Rule layer (axe-core): 0 violations.**"];
  // #1388: the count line does not silently absorb rows about content inside a frame. A split count, not a bare total.
  const framed = ruleBased.filter(insideFrame).length;
  const split = framed > 0 ? `, ${framed} inside a frame` : "";
  const lines = [`**Rule layer (axe-core): ${ruleBased.length} violation(s)${split}**`, "", "| Impact | WCAG | Rule |", "|---|---|---|"];
  for (const v of ruleBased.slice(0, limit)) {
    const marker = insideFrame(v) ? " _(in a frame; origin not examined)_" : "";
    lines.push(`| ${cell(v.impact)} | ${cell((v.wcag ?? []).join(", ")) || "—"} | ${cell(v.rule)}: ${cell(v.help)}${marker} |`);
  }
  if (ruleBased.length > limit) lines.push("", `_… and ${ruleBased.length - limit} more._`);
  if (framed > 0) lines.push("", FRAME_CAVEAT);
  return lines;
}

/**
 * #1391: ONE STATE CHANGE ANNOUNCED CORRECTLY -- exactly the judge's `announcedStateChanges` element type, taken from
 * it by a type-only import (erased at runtime; this renderer still loads nothing), so the shape has one definition.
 * `from` and `to` are the expandable-state words the rule reads; `control` and `after` are the two announcements.
 */
export type ObservedStateChange = ReturnType<typeof announcedStateChanges>[number];

export interface SummaryOptions {
  /** Rows per table. Bounded because a job summary has a hard size limit and truncation must be stated. */
  limit?: number;
  /** Included as an HTML comment so a PR comment can be found and UPDATED rather than duplicated. */
  marker?: string;
  /**
   * What `taskCompletable` should be LABELLED as, because it means different things per backend.
   *
   * Passed in rather than read from the environment here: this renderer is deliberately pure so the
   * output is testable without a Windows runner, and reading process.env would end that.
   *
   * The default is the honest one for the shipped `local` scorer, which has no head for task completion
   * and never sees the task — local-judge.ts computes `!findings.some(f => f.severity === "blocker")`
   * and its own comment says claiming a task answer would be inventing one. This comment is posted on
   * someone's PULL REQUEST in bold, so inventing it there is the worst place to do it. The LLM backends
   * do read the task, and pass their own wording.
   */
  taskQuestion?: string;
  /**
   * `taskVerdictLabel().isTaskClaim` (`@a11ign/judge`), passed in for the identical reason `taskQuestion`
   * is: this renderer is pure. `report.ts`'s own `verdictHeadline` already makes this split -- a bare
   * "Yes"/"No" only when `taskCompletable` really answers a question about the task (the LLM backends).
   * For the shipped `local` scorer it is `!findings.some(f => f.severity === "blocker")`, so a report of
   * six SERIOUS findings answered "**No blocking findings** Yes" until this flag existed: true, and
   * indistinguishable from a clean page to anyone who did not read past the first line. Defaults to
   * `false`, the honest default for the backend that ships.
   */
  isTaskClaim?: boolean;
  /**
   * #1391: the state changes the screen reader announced correctly, computed by `run.ts` through the judge's
   * `announcedStateChanges` -- the SAME gates as the `4.1.2:state-change-silent` rule, so this renderer never
   * decides what counts. Passed in for the identical reason `taskQuestion` is: this renderer is pure. Absent or
   * empty renders nothing, which is also what a result without the probe gets.
   */
  stateChangesObserved?: readonly ObservedStateChange[];
  /**
   * #4089: whether the run submitted any form (`probe-forms`, or a `forms` config). `false` is the Action's DEFAULT, and
   * it makes 3.3.1 and 4.1.3 unreachable, so the summary says "not assessed" rather than leaving a quiet report to read as
   * clean. Passed in because the result does not record the setting, for the reason `taskQuestion` is: this renderer is
   * pure. ABSENT says nothing, which is what an authenticated run and an older caller get.
   */
  formsProbed?: boolean;
}

const DEFAULT_LIMIT = 20;
/** See SummaryOptions.taskQuestion: true for the shipped local scorer, which never sees the task. No
 *  trailing colon -- `blockerCountLine` adds its own, matching `taskVerdictLabel().question`'s own text
 *  (`@a11ign/judge`) exactly, so this default is not a second, independently-punctuated copy of it. */
const DEFAULT_TASK_QUESTION = "No blocking findings";

/**
 * The line `taskQuestion` renders as, when `taskCompletable` is not really an answer to a question --
 * the SAME split `report.ts`'s `verdictHeadline` makes, so the two consumers cannot answer the same
 * verdict two different ways. A count, never a bare yes/no: a number cannot contradict a list of the
 * same things the way "No" can when the list right below it is all findings.
 */
function blockerCountLine(label: string, findings: readonly RunFinding[]): string {
  const blockers = findings.filter((f) => f.severity === "blocker").length;
  const rest = findings.length - blockers;
  const others = rest ? `; ${rest} finding(s) below that severity` : "";
  return `**${label}:** ${blockers === 0 ? "none" : blockers}${others}`;
}

/**
 * The Action's log lines -- EXPORTED so a test drives the real wording (#1363).
 *
 * When the examination ended because an activation left the site, that is said FIRST. Rehearsal 2's log read
 * `a11ign: 1 finding(s) (1 serious)` about a finding observed on youtube.com, and a reader of that line alone
 * would have filed a 2.4.2 bug against the W3C.
 */
export function logLines(result: RunResult, failOn: FailOn): string[] {
  const { findings } = result.verdict;
  const breakdown = findingBreakdown(findings);
  const left = result.leftSite;
  const lines: string[] = [];
  if (left) {
    lines.push(`a11ign: examination ENDED -- left the site at ${JSON.stringify(left.control)}`
      + `${left.to ? ` (to ${left.to})` : ""}; everything after it was NOT EXAMINED`);
  }
  // #1387: rehearsal 5's reader found nothing about it "in the log, the count, or the three documents".
  if (documentsSpannedSentence(result.conformance)) {
    lines.push("a11ign: this capture named MORE THAN ONE DOCUMENT -- its evidence was gathered across more "
      + "than one page (see the summary)");
  }
  // #3295: both bound the count as surely as the lines above, and the docs promise a line before it for each.
  const stopped = incompleteExaminationSweeps(result.conformance);
  if (stopped) {
    lines.push(`a11ign: examination INCOMPLETE -- these sweeps stopped before the page did: ${stopped}; `
      + "elements beyond that point were never reached, so no finding or absence of one covers them");
  }
  const partial = partialExaminationCount(result.outcomes);
  if (partial) {
    lines.push(`a11ign: ${partial} criteria rest on an examination known to be partial -- see the artifact`);
  }
  if (result.verdict.abstained) {
    lines.push("a11ign: the scorer ABSTAINED -- this page is unlike the evidence it was validated on, so it scored "
      + "nothing and the count below is not a clean result");
  }
  // W41 (#3616): the count below is the screen-reader layer's alone, so a page axe-core failed read "0 finding(s) (none)".
  const ruleFailed = ruleLayerFailedCount(result.outcomes);
  if (ruleFailed) {
    lines.push(`a11ign: ${ruleFailed} ${ruleFailed === 1 ? "criterion" : "criteria"} FAILED by the rule layer `
      + "(axe-core) -- not in the count below, which is the screen-reader layer's findings only; see the artifact");
  }
  lines.push(`a11ign: ${findings.length} finding(s) (${breakdown})${left ? " in what was examined" : ""}; `
    + `fail-on=${failOn}`);
  // #1618: its own line, so the count line above stays as #1366 pinned it, and only when a threshold is set -- at `never`
  // nothing fails the run, and the rule would be a sentence about an exit that cannot happen.
  if (failOn !== "never") lines.push(`a11ign: ${FAIL_ON_RULE}`);
  return lines;
}

/**
 * #1366: THE LOG LINE'S BREAKDOWN, ASSERTED AND REFERRED APART. A severity belongs to an assertion; a referral is
 * counted as a referral and never as its severity, because "1 serious" read as a failure to rehearsal 2's reader
 * about a finding the judge had only referred. Examples: "1 referred"; "2 asserted: 1 serious, 1 moderate; 1 referred".
 */
function findingBreakdown(findings: readonly RunFinding[]): string {
  const asserted = findings.filter((f) => !isReferral(f));
  const referred = findings.length - asserted.length;
  const counts = asserted.reduce<Record<string, number>>((acc, f) => {
    acc[f.severity] = (acc[f.severity] ?? 0) + 1;
    return acc;
  }, {});
  const severities = Object.entries(counts).map(([s, n]) => `${n} ${s}`).join(", ");
  const parts = [
    ...(asserted.length ? [`${asserted.length} asserted: ${severities}`] : []),
    ...(referred ? [`${referred} referred`] : []),
  ];
  return parts.join("; ") || "none";
}

/** The summary's warning when the examination ended early (#1363), above everything it did find. */
function leftSiteLead(left: NonNullable<RunResult["leftSite"]>): string[] {
  return [
    `> **The examination ended early.** Activating ${JSON.stringify(left.control)} took the browser off this `
      + `site${left.to ? ` (to ${left.to})` : ""}. Nothing observed after that point is reported as this page's, `
      + "and the sweeps and probes that would have run after it were not examined.",
    "",
  ];
}

/**
 * A run over several pages (#2272), as `cli.ts --json` emits it for a list of two or more URLs. One entry per
 * URL in the order supplied; `results` holds that page's own single-page results (one per configured form
 * state, else one). A list of ONE never takes this shape: it is the single-page result, unchanged.
 */
export interface PageReport {
  url: string;
  status: "captured" | "failed";
  results: RunResult[];
  error?: string;
}

export interface MultiPageResult {
  multiPage: true;
  pages: PageReport[];
}

export function isMultiPage(value: unknown): value is MultiPageResult {
  const candidate = value as { multiPage?: unknown; pages?: unknown } | null;
  return candidate?.multiPage === true && Array.isArray(candidate.pages);
}

/**
 * What became of ONE page. `failed` and `unreadable` are both "we did not measure it", and neither is ever a
 * clean page: the first threw before a result existed (or left one with no verdict), the second produced a
 * capture that could not be confirmed to have read the page, so its findings are withheld.
 */
export type PageOutcome = "checked" | "unreadable" | "failed";

export function pageOutcome(page: PageReport): PageOutcome {
  const hasVerdict = (result: RunResult) => Array.isArray(result?.verdict?.findings);
  if (page.status === "failed" || page.results.length === 0 || !page.results.every(hasVerdict)) return "failed";
  return page.results.some((result) => result.captureVerified === false) ? "unreadable" : "checked";
}

function pageFindings(page: PageReport): RunFinding[] {
  return page.results.flatMap((result) => result.verdict.findings);
}

/** Did THIS page's asserted findings meet the threshold? A page nobody measured cannot trip it; the roll-up says so apart. */
export function pageTripsFailOn(page: PageReport, failOn: FailOn): boolean {
  return pageOutcome(page) === "checked" && shouldFail(pageFindings(page), failOn);
}

/**
 * The exit code for a list: a page that tripped `fail-on` is 1 (there is a finding to act on), else any page
 * nobody measured is 2 (we could not look), else 0. Trip first, because a real finding must not be
 * re-labelled as a tooling failure by an unrelated page's bad capture; both are red, and the log names both.
 */
export function multiPageExitCode(multi: MultiPageResult, failOn: FailOn): 0 | 1 | 2 {
  if (multi.pages.some((page) => pageTripsFailOn(page, failOn))) return 1;
  return multi.pages.every((page) => pageOutcome(page) === "checked") ? 0 : 2;
}

const OUTCOME_TEXT: Record<PageOutcome, string> = {
  checked: "checked",
  unreadable: "**could not read this page**",
  failed: "**capture FAILED**",
};

function rollUpRow(page: PageReport, index: number, failOn: FailOn): string {
  const checked = pageOutcome(page) === "checked";
  const findings = checked ? findingBreakdown(pageFindings(page)) : "—";
  const trips = failOn === "never" ? "—" : checked ? (pageTripsFailOn(page, failOn) ? "**yes**" : "no") : "not measured";
  return `| ${index + 1} | ${cell(page.url)} | ${OUTCOME_TEXT[pageOutcome(page)]} | ${cell(findings)} | ${trips} |`;
}

/** The sentence beneath the roll-up table: which pages tripped `fail-on`, and which were not measured at all. */
function rollUpVerdict(multi: MultiPageResult, failOn: FailOn): string[] {
  const numbered = (pick: (page: PageReport) => boolean) =>
    multi.pages.flatMap((page, index) => (pick(page) ? [String(index + 1)] : [])).join(", ");
  const unmeasured = numbered((page) => pageOutcome(page) !== "checked");
  const tripped = numbered((page) => pageTripsFailOn(page, failOn));
  return [
    failOn === "never"
      ? "**fail-on is `never`, so no page can fail the check.**"
      : `**Pages that tripped fail-on=${failOn}:** ${tripped || "none"}. ${FAIL_ON_RULE}.`,
    ...(unmeasured ? ["", `**Page(s) ${unmeasured} were NOT measured.** A page that could not be captured or read is `
      + "not a clean page: nothing was assessed on it."] : []),
  ];
}

/**
 * #4377 (#4084 outcome 4): A CRITERION REFERRED ON MOST OF A RUN'S PAGES IS SAID ONCE, with its page count.
 *
 * A referral is a `cantTell` CRITERION (a reason, no quoted text), so it repeats ACROSS pages and never within one:
 * on the 46 conformant pages of the calibration sweep 12 criteria carried 427 of the 471 referrals (`docs/referral-load.md`).
 * The per-page sections keep their own count line, so this ADDS a line and cuts nothing here; what it saves a reader is the
 * trip to the artifact for the same criterion once per page.
 *
 * Both bounds, because a half of two pages is one page, which is no recurrence. Only `checked` pages count toward N: a page
 * nobody measured has no outcomes to roll up, and it stays in M so the figure never reads as more complete than the run.
 * `failed` outcomes are never rolled up -- an assertion is about a page, and is read per page.
 */
const RECURRING_MIN_PAGES = 3;

/** `1.4.13 Content on Hover or Focus`; the bare number when the list does not know it. */
const criterionLabel = (num: string): string => {
  const name = WCAG_22_AA.find((c) => c.num === num)?.name;
  return name ? `${num} ${name}` : num;
};

interface RecurringReferral { criterion: string; pages: number; firstReason: string }

function recurringReferrals(multi: MultiPageResult): RecurringReferral[] {
  const byCriterion = new Map<string, RecurringReferral>();
  for (const page of multi.pages.filter((p) => pageOutcome(p) === "checked")) {
    const referred = new Map<string, string>();
    for (const outcome of page.results.flatMap((result) => result.outcomes ?? [])) {
      if (outcome.outcome === "cantTell" && !referred.has(outcome.criterion)) referred.set(outcome.criterion, outcome.reason);
    }
    for (const [criterion, reason] of referred) {
      const seen = byCriterion.get(criterion);
      if (seen) seen.pages += 1;
      else byCriterion.set(criterion, { criterion, pages: 1, firstReason: reason });
    }
  }
  const floor = Math.max(RECURRING_MIN_PAGES, multi.pages.length / 2);
  return [...byCriterion.values()].filter((r) => r.pages >= floor).sort((a, b) => b.pages - a.pages || a.criterion.localeCompare(b.criterion, "en", { numeric: true }));
}

/** The roll-up lines, or none: a run with no recurring referral prints exactly as it did before. */
function recurringReferralLines(multi: MultiPageResult): string[] {
  const recurring = recurringReferrals(multi);
  if (recurring.length === 0) return [];
  return ["", `**Left to a person on at least half the pages:** each criterion below was referred (worth a person's eyes, the tool cannot `
    + "decide it on its own) on at least half of this run's pages, so it is said once here with the reason from its first page. "
    + "Every page's own list is still in the run artifact.", "",
  ...recurring.map((r) => `- ${cell(criterionLabel(r.criterion))}: left to a person on ${r.pages} of ${multi.pages.length} pages. `
    + `First page's reason: ${cell(r.firstReason)}`)];
}

/** A page whose capture failed, in the summary: said plainly, never rendered as an empty findings table. */
function failedPageSection(page: PageReport): string[] {
  const reason = (page.error ?? "the capture produced no result").split("\n").map((line) => `> ${line}`);
  return ["## a11ign — **could not capture this page**", "", `**Page:** ${page.url}`, "",
    "The capture failed, so nothing was assessed: **this is not a clean page.**", "", ...reason];
}

/** Rows per table for each page of a list: PR comments are capped at 65,536 characters, and there may be many pages. */
const MULTI_PAGE_LIMIT = 10;

/**
 * The summary for a list of pages: a roll-up first (per page, in the order supplied, with which tripped
 * `fail-on`), then each page's own report separately. `options.marker` is written once, at the top.
 */
export function renderMultiSummary(multi: MultiPageResult, options: SummaryOptions & { failOn: FailOn }): string {
  const { failOn, marker, ...pageOptions } = options;
  const perPage = { limit: MULTI_PAGE_LIMIT, ...pageOptions };
  const lines = [
    ...(marker ? [`<!-- ${marker} -->`] : []),
    `## a11ign — ${multi.pages.length} pages`, "",
    "| # | Page | Outcome | Findings | Tripped fail-on |", "|---|---|---|---|---|",
    ...multi.pages.map((page, index) => rollUpRow(page, index, failOn)), "",
    ...rollUpVerdict(multi, failOn),
    ...recurringReferralLines(multi),
  ];
  for (const page of multi.pages) {
    const sections = pageOutcome(page) === "failed" ? [failedPageSection(page).join("\n")]
      : page.results.map((result) => renderSummary(result, perPage));
    lines.push("", "---", "", sections.join("\n\n"));
  }
  return lines.join("\n");
}

/** The Action's log for a list: one block per page, then the pages that tripped `fail-on` and the ones not measured. */
export function multiPageLogLines(multi: MultiPageResult, failOn: FailOn): string[] {
  const lines = multi.pages.flatMap((page, index) => {
    const tag = `page ${index + 1}/${multi.pages.length} (${page.url})`;
    const outcome = pageOutcome(page);
    if (outcome !== "checked") {
      return [`a11ign: ${tag}: ${outcome === "failed" ? "capture FAILED" : "could not be read"} -- NOT MEASURED, not a clean page`];
    }
    return page.results.flatMap((result) => logLines(result, failOn).map((line) => line.replace(/^a11ign: /, `a11ign: ${tag}: `)));
  });
  const tripped = multi.pages.flatMap((page, index) => (pageTripsFailOn(page, failOn) ? [index + 1] : []));
  if (failOn !== "never") lines.push(`a11ign: pages that tripped fail-on=${failOn}: ${tripped.join(", ") || "none"}`);
  return lines;
}

/** The pressed list for the summary: a line each, and never a value. Nothing at all when the run is not authenticated. */
export function pressedSummaryLines(pressed: readonly string[] | undefined): string[] {
  if (pressed === undefined) return [];
  return [
    "",
    "**What this run pressed** (an authenticated run presses only what its files name):",
    ...(pressed.length > 0 ? pressed.map((name) => `- ${name}`) : ["- nothing: automatic pressing and link-following are off"]),
  ];
}

/** What the probe did, by the `kind` it recorded. An absent or unknown kind says "pressed": the capture cannot say more. */
const PRESS_VERB: Record<string, string> = { submit: "submitted", toggle: "toggled", route: "followed" };

/**
 * #3297: WHAT THE DEFAULT RUN OPERATED ON A SITE IT DOES NOT OWN, by control name -- the unauthenticated counterpart of
 * `pressedSummaryLines`. Weekly review W40 (gov.uk): the run submitted the search form empty twice and toggled two
 * sort radios, and the comment listed none of it; the reader rebuilt it from `interaction.formChanges` in the JSON.
 *
 * DELIBERATELY A DIFFERENT HEADING from the authenticated list. That one is the WHOLE list ("presses only what its
 * files name"); this one is what the probes chose, so it claims no completeness and says they pressed on their own.
 * Control names only, never a value. Past `limit` the count of the rest is said, never dropped silently.
 * Empty (no section) when the capture holds neither `formChanges` nor `stateChanges`: the probes never ran, so nothing can
 * be named. Either one alone is a probe record, because the disclosure probe writes `stateChanges` with no form probe at all.
 */
function automaticPressLines(interaction: RunResult["interaction"], limit: number): string[] {
  if (!interaction || !(Array.isArray(interaction.formChanges) || Array.isArray(interaction.stateChanges))) return [];
  const entries = [
    ...(interaction.formChanges ?? []).map((change) => ({ control: change.control, verb: PRESS_VERB[change.kind ?? ""] ?? "pressed" })),
    // A disclosure is pressed with no `probe-forms` gate, and records in `stateChanges` (the same control may be in both).
    ...(interaction.stateChanges ?? []).map((change) => ({ control: change.control, verb: "pressed" })),
  ];
  const seen = new Set<string>();
  const pressed = entries.filter(({ control }) => !seen.has(control) && seen.add(control));
  const heading = "**What this run pressed on its own** (`probe-navigation` follows a link and the disclosure probe opens collapsed "
    + "controls, unprompted; `probe-forms`, when you set it, submits forms with no valid input; `probe-navigation: false` stops the link):";
  if (pressed.length === 0) return ["", heading, "- nothing pressed"];
  const navigated = interaction.navigatedOnSubmit;
  return [
    "",
    heading,
    ...pressed.slice(0, limit).map(({ control, verb }) => `- ${verb} ${code(control)}`),
    ...(pressed.length > limit
      ? [`- _… and ${pressed.length - limit} more. The full list is \`interaction.formChanges\` in \`result-json\`._`]
      : []),
    ...(navigated?.navigated && navigated.from && navigated.to
      ? [`- _A submit took the run from ${code(navigated.from)} to ${code(navigated.to)}._`]
      : []),
  ];
}

/**
 * #4089 (ceo's condition): A RUN THAT SUBMITTED NO FORM READS AS "NOT PROBED", NEVER AS CLEAN. 3.3.1 and 4.1.3 are about what a
 * submit does, so with probing off they are unreachable, and a report with no finding under them looks the same as a pass.
 * Silent when `formsProbed` is not `false`.
 */
export function notProbedLines(formsProbed: boolean | undefined): string[] {
  if (formsProbed !== false) return [];
  return ["", "**Not probed:** no form was submitted (`probe-forms` is off), so 3.3.1 and 4.1.3 were not assessed. That is not a pass."];
}

/** An authenticated run lists its own files' presses; every other run lists what its probes pressed. */
function pressedSection(result: RunResult, limit: number): string[] {
  return result.pressed === undefined ? automaticPressLines(result.interaction, limit) : pressedSummaryLines(result.pressed);
}

/**
 * The task line, the scorer's summary and the findings, which an abstained verdict replaces as a unit: its
 * `taskCompletable` is a constant and its empty list means "none scored", so neither answers the line above them.
 * See SummaryOptions.taskQuestion/isTaskClaim for the scored case.
 */
function verdictLines(
  verdict: RunResult["verdict"],
  { taskQuestion, isTaskClaim, limit, locate }:
    { taskQuestion: string; isTaskClaim: boolean; limit: number; locate: (finding: RunFinding) => string | null },
): string[] {
  if (verdict.abstained) {
    return [`**${taskQuestion.replace(/[?:]$/, "")}:** not scored`, "", verdict.summary, "", NOT_SCORED_HEADLINE];
  }
  return [
    isTaskClaim
      ? `**${taskQuestion}** ${verdict.taskCompletable ? "Yes" : "**No**"}`
      : blockerCountLine(taskQuestion, verdict.findings),
    "",
    verdict.summary,
    "",
    ...findingsSection(verdict.findings, limit, locate),
  ];
}

export function renderSummary(result: RunResult, options: SummaryOptions = {}): string {
  const taskQuestion = options.taskQuestion ?? DEFAULT_TASK_QUESTION;
  const isTaskClaim = options.isTaskClaim ?? false;
  const limit = options.limit ?? DEFAULT_LIMIT;
  const { verdict } = result;
  const lines: string[] = [];
  if (options.marker) lines.push(`<!-- ${options.marker} -->`);
  // Lead with it, and show nothing else. A reader who skims must not come away with a finding that was
  // never about their page.
  if (result.captureVerified === false) {
    lines.push(
      "## a11ign — **could not read this page**",
      "",
      `**Page:** ${result.url}`,
      "",
      result.captureUnverifiedReason === "contained"
        ? "The screen reader reached almost none of this page. That is the signature of a modal dialog holding "
          + "the screen reader in place, most often a cookie or consent banner: a page sealed by one, of any "
          + "size, is read from inside the dialog. A keyboard user meets the same wall, but what we captured "
          + "describes the dialog, not your content."
        : "The capture could not be confirmed to have read the requested page: what the screen reader "
          + "announced did not contain the page's own title, after three attempts. That usually means it read "
          + "browser chrome — an interstitial, a consent dialog, an image or PDF viewer — rather than your "
          + "content.",
      "",
      result.captureUnverifiedReason === "contained"
        ? "**No findings are reported.** Any that were produced would describe the dialog rather "
          + "than your page, and a report about somebody else's cookie banner is worse than saying nothing."
        : "**No findings are reported.** Any that were produced would describe the browser, not this page, "
          + "and blaming a site for its browser is worse than saying nothing.",
      "",
      "<sub>The full capture is in the run artifact if you want to see what it did read.</sub>",
    );
    return lines.join("\n");
  }
  if (result.leftSite) lines.push(...leftSiteLead(result.leftSite));
  const spanned = documentsSpannedSentence(result.conformance);
  // #1387: said above the heading, like the early end above, because every finding below may describe either page.
  if (spanned) {
    lines.push(`> **This capture's evidence spans more than one document.** ${spanned} So what follows is not `
      + "only about the page requested.", "");
  }
  lines.push(
    "## a11ign — what a screen reader actually experienced",
    "",
    `**Page:** ${result.url}`,
    `**Task:** ${result.task} _${TASK_LABEL_NOTE}_`,
    `**Screen reader:** ${result.screenReader}${result.transcript ? ` · ${result.transcript.length} announcements` : ""}`,
    ...pressedSection(result, limit),
    ...notProbedLines(options.formsProbed),
    "",
    // See SummaryOptions.taskQuestion/isTaskClaim. This is posted on a PULL REQUEST in bold, and with
    // the shipped local scorer it used to ask "could a screen-reader user complete the task?" (or claim
    // "No blocking findings") and answer from a signal that never saw the task -- a report of six SERIOUS
    // findings once read "**No blocking findings** Yes" above the very table listing them.
    ...verdictLines(verdict, { taskQuestion, isTaskClaim, limit, locate: (finding) => evidenceLocator(finding, result) }),
    ...outcomeSection(result.outcomes),
    ...stateChangeSection(options.stateChangesObserved),
    "",
    ...ruleSection(result.ruleBased, limit),
    "",
    "<sub>Two layers, deliberately. The screen-reader layer judges the lived experience; axe-core covers "
      + "the visual and rule-based criteria a screen reader cannot perceive. Neither replaces the other, "
      + "and neither replaces a human.</sub>",
  );
  return lines.join("\n");
}
