/**
 * The report a person reads, as lines of text.
 *
 * Separated from printing it because this is the product's output — the thing a user judges their
 * site by — and it was the only part of the CLI that could not be tested at all: `cli.ts` calls
 * `main()` on import, so importing it to check a heading runs a capture.
 *
 * Building the lines here and letting the CLI do nothing but `console.log` them is the Humble Object
 * pattern: the interesting half becomes a pure function, and the half that touches the world becomes
 * too small to hold a bug.
 */
import type { Judgment } from "@a11ign/judge";
import { taskVerdictLabel, judgeBackend } from "@a11ign/judge";
import type { AxeFinding } from "./scan/axe.js";
import type { PdfFinding } from "@a11ign/documents";
import { layerOf, orderByLayer, LAYER_LABEL, type ExperienceLayer } from "@a11ign/judge/layers";
import { notAConformanceClaim, type ConformanceRequirement }
  from "@a11ign/evidence/conformance";
import { outcomeTally, type CriterionOutcome } from "@a11ign/judge/outcomes";
import { WCAG_22_AA } from "@a11ign/evidence/wcag";
import type { CaptureDoubt } from "@a11ign/evidence/verify";
import { documentsSpannedSentence, insideFrame, TASK_LABEL_NOTE, uncoveredNewIn22 } from "./action/summary.js";

/**
 * A bare criterion number, with its plain-language name appended when we know it -- "4.1.2 Name,
 * Role, Value" rather than "4.1.2". Axe and the PDF layer report only the number (see `AxeFinding`'s
 * and `PdfFinding`'s own `wcag: string[]`); the lived-experience layer's own findings already carry the
 * name baked into `finding.wcag` at the point they are produced (`local-judge.ts`'s `criterionLabel`,
 * `rules.ts`'s own literal strings), so this is never applied there. A stranger who has not memorised
 * WCAG's numbering meets "4.1.2" on its own as a fact with no content; the name is what lets them judge
 * whether the finding matters to them without looking anything up.
 */
function withCriterionName(num: string): string {
  const name = WCAG_22_AA.find((c) => c.num === num)?.name;
  return name ? `${num} ${name}` : num;
}

/** How much offending markup to quote as evidence. Enough to recognise the element, not the page. */
const EVIDENCE_CHARS = 100;

export interface Report {
  url: string;
  task: string;
  screenReader: string;
  announcements: number;
  /**
   * Absent for a target the lived-experience layer never runs against at all (ADR 0036's PDF layer: no
   * live page to navigate, so no worker is leased and no capture is taken) — distinct from `axe`'s
   * `null`, which means a layer that COULD have run did not. See `livedExperienceSection`.
   */
  verdict?: Judgment;
  /** null when the rule-based layer did not run — distinct from "ran and found nothing". */
  axe: AxeFinding[] | null;
  /**
   * The PDF layer's findings (ADR 0036, #68) — undefined for an ordinary run this field predates or that
   * never considered a PDF target, null when the target WAS a PDF but could not be fetched or read, an
   * array (possibly empty) once the tag tree was actually read.
   */
  pdf?: PdfFinding[] | null;
  /**
   * What this run establishes against WCAG's five CONFORMANCE REQUIREMENTS (§5.2), which govern whether
   * a conformance claim is valid at all and are not success criteria. Optional so an older caller still
   * renders — but when it is absent the section says so rather than being silently dropped, because a
   * missing limit is exactly what makes a findings list read as a clean bill of health.
   */
  conformance?: ConformanceRequirement[];
  /**
   * Per-criterion ACT outcomes. Optional so an older caller still renders, but its absence is stated
   * rather than skipped — see `outcomesSection`.
   */
  outcomes?: CriterionOutcome[];
  /**
   * The capture's own `environment` block, from the RUNNING WORKER, never from a pin or a manifest —
   * publish blocker B4. `screenReaderVersion` and `guidepupVersion` matter most: the shipped scorer was
   * trained on evidence from the fleet's NVDA, so a consumer's report has to say which NVDA build (and
   * which client drove it) actually produced these announcements, not which one a lockfile or an
   * installer manifest merely NAMES. The `browserVersion` memo defect, precisely: a pin says what was
   * asked for, and only the instrument can say what was there. Optional so an older caller still renders.
   */
  environment?: Record<string, string>;
  /**
   * The controls an AUTHENTICATED run pressed, by accessible name (ADR 0038, Constraint 7). Present only on an authenticated
   * run, where it is the whole list: automatic pressing and link-following are off there, so a run presses only what its own
   * files name. Never a value. Absent on every other run, whose probes press by the rules SECURITY.md documents.
   */
  pressed?: string[];
  /**
   * Set when the capture could not be confirmed to have read the page. The lived-experience, outcomes and conformance
   * sections are then not printed: whatever they hold may describe a dialog or browser chrome, not the page.
   */
  captureUnverifiedReason?: CaptureDoubt;
  /** The modal that sealed the page, when that is why. */
  sealingModal?: string | null;
}

/** Why a capture is doubted, in words. */
export function unverifiedBecause(reason: CaptureDoubt, modal: string | null | undefined): string {
  if (modal) return `a modal dialog ("${modal}") seals this page, so the screen reader read the dialog and not the page`;
  return reason === "contained"
    ? "the screen reader reached almost none of this page"
    : "what the screen reader announced does not match the page title, so it read something else, such as browser chrome";
}

function unreadableSection(
  reason: CaptureDoubt, modal: string | null | undefined, environment?: Record<string, string>,
): string[] {
  return [
    "-- Lived-experience layer: COULD NOT READ THIS PAGE --",
    `Why: ${unverifiedBecause(reason, modal)}.`,
    "No findings, per-criterion outcomes or conformance statements are reported: they would not be about this page.",
    "This is a failed measurement, not a clean page.",
    ...screenReaderRuntimeLine(environment),
  ];
}

/**
 * The vocabulary this report uses, explained ONCE, in reading order, before any of it appears.
 *
 * #40's acceptance test is a stranger reading one report end to end and being able to say which findings
 * are claims and which need a human, and what to do about each. Before this, that answer was assembled
 * from three separate places — an ASSERTED/INDICATOR legend printed only when a non-conformance finding
 * existed (so a report of ONLY rule-asserted findings never explained the tag at all), a `cantTell`/
 * `untested` gloss inside `outcomesSection`, and nothing anywhere for `passed`/`inapplicable`. A reader
 * who reached the findings first, with no legend above them (the ASSERTED-only case), had no way to know
 * what the tag meant.
 *
 * ONE explanation, always printed, in the order the terms are used below it. This is also this repo's
 * own rule about a fact stated twice applied to prose rather than to code: the two other explanations
 * this replaced were correct on their own and would have drifted from this one the first time either was
 * edited alone.
 *
 * #1851 folded in the four terms #1802's own blind read named as the report's remaining jargon --
 * `confidence`'s 0-1 scale, the `Support`/novelty line, `ACT`, and the `§5.x` citations -- for the same
 * reason: each is used below this legend (confidence and Support inside the lived-experience section,
 * `ACT` in the outcomes header, `§5.x` in the conformance section), so each is explained here first,
 * once, rather than glossed inline at every site it appears.
 *
 * #1855 is round 3 of the same blind read, against #1851's own fixture: two more independent readers,
 * unprompted, both named the SAME two further gaps -- a severity word appears on every finding, but
 * nothing said the rule-based layer's own severity words and the lived-experience layer's own severity
 * words are two separate scales rather than one ranking; and "guidepup"/"domCensus" appear as bare names
 * (screenReaderRuntimeLine, the conformance section's render line) with no gloss, unlike every other term
 * here. Both folded in below for the same reason as #1851's four: each is used further down this report.
 */
function howToReadThisSection(): string[] {
  return [
    "-- How to read this report --",
    "Findings below are tagged with what kind of claim they are:",
    "  ASSERTED    a confirmed problem -- the evidence establishes it directly. Fix it.",
    "  INDICATOR   a likely problem, but this check is looser than the criterion itself.",
    "              Have a person confirm it before treating it as a failure.",
    "Each finding and axe-core violation also carries a severity word, but the two layers use their OWN",
    "separate scales, not one shared ranking: axe-core's own words are minor/moderate/serious/critical;",
    "the lived-experience layer's own words are minor/moderate/serious/blocker. A `critical` from axe-core",
    "and a BLOCKER from the lived-experience layer are each assessor's own top word -- not the same",
    "severity, and not comparable across the two.",
    "Each finding carries a confidence from 0 (no confidence) to 1 (full confidence); an \"overall",
    "confidence\" line is the WEAKEST finding's number, not an average -- a report is only as good as its",
    "shakiest claim.",
    "A \"Support\" line, where present, says how closely this page's evidence resembles the pages the",
    "scorer was validated on. That is a check on the SCORER's confidence here, not a finding about the",
    "page -- outside its range means trust the rest of this report a little less, not that the page failed.",
    "Its number is a cosine similarity to the closest page the scorer trained on, from -1 (as unlike that",
    "page as the space allows) to 1 (identical); the scorer's own training pages sit at roughly 0.85-0.99",
    "from their nearest neighbour, so a \"floor\" a little under that band is the cutoff below which a page",
    "no longer resembles anything the scorer was shown.",
    "A \"Screen reader runtime\" line, where present, names \"guidepup\" alongside the screen reader --",
    "guidepup is the client library that drives the screen reader and turns its speech into the text this",
    "report reads; its version matters because this tool's scorer was validated against evidence one",
    "specific guidepup build produced.",
    "Per-criterion outcomes (further down) use a wider vocabulary than \"finding\":",
    "  passed        checked, and this criterion is fine",
    "  asserted      this FAILS the criterion -- the evidence establishes it directly (ACT: `failed`)",
    "  referred      worth a person's eyes; the tool cannot decide this one on its own (ACT: `cantTell`).",
    "                This is normal, not a malfunction -- most of what a real page produces lands here.",
    "  inapplicable  nothing of this kind is on the page to be right or wrong about",
    "  untested      nothing here checks this criterion yet",
    "(Same split, two vocabularies: an ASSERTED finding is what makes a criterion asserted, an INDICATOR",
    " finding is what makes one referred -- \"asserted\"/\"referred\" just also cover criteria no finding",
    " mentions at all. \"ACT\" is W3C's Accessibility Conformance Testing framework -- the words above are",
    " this report's own translation of it, so you do not need to have read it to use this report. Only",
    " asserted and referred criteria are listed by name below; passed, inapplicable and untested are given",
    " as totals only, because there is nothing to act on for any one of them -- naming every fine or",
    " not-yet-tested criterion would bury the ones that need a person's attention.)",
    "Further down, a WCAG conformance section (§5.2) lists five things a formal conformance CLAIM needs;",
    "this report is evidence toward that, never the claim itself. §5.2/§5.3 are WCAG's own section",
    "numbers, printed so you can look one up if you want to -- nothing here depends on you already knowing",
    "them. That section's \"Render (domCensus)\" line counts elements directly in the page's markup (not",
    "the accessibility tree) to say which document was examined; other counts nearby come from the screen",
    "reader's own walk over a different, wider set of roles, so the two can legitimately disagree -- see",
    "the render line's own note when that happens.",
  ];
}

/**
 * The rule layer's section.
 *
 * "not run" and "0 violations" must never look alike: one means the visual criteria are unchecked,
 * the other means they were checked and passed. Reporting silence as a clean bill of health is the
 * single most misleading thing this tool could do.
 *
 * Every violation prints ASSERTED, unconditionally. A stranger reading this cold had no way to tell that
 * apart from the lived-experience layer's own INDICATOR findings below it -- the legend defines the two
 * words but nothing on an axe-core line actually carried either one, so the tag had to be inferred rather
 * than read. It is never anything else: an axe-core rule match is a DOM fact read directly, the same
 * class of evidence as the rules layer's own `1.1.1:missing-alt`/`4.1.2:unnamed-control`, and ADR 0021's
 * addendum settles that an axe-core `violated` is asserted and attributed to axe-core, never softened to
 * a referral.
 */
function axeSection(axe: AxeFinding[] | null): string[] {
  // #1596: a finding inside an embedded frame is not silently the page's own. `insideFrame` is #1388's rule, imported so
  // the job summary and this report cannot disagree about which findings it covers.
  const framed = (axe ?? []).filter(insideFrame).length;
  const lines = [
    "-- Rule-based layer (axe-core): contrast, colour, ARIA, parsing --",
    axe === null
      ? "not run. Visual criteria are unchecked, not clean."
      : `${axe.length} violation(s)${framed > 0 ? `, ${framed} inside a frame` : ""}:`,
  ];
  for (const finding of axe ?? []) {
    const marker = insideFrame(finding) ? "  (in a frame; origin not examined)" : "";
    lines.push(`  [${finding.impact}] ${finding.wcag.map(withCriterionName).join(", ") || "(no SC)"}  ASSERTED  `
      + `${finding.rule}: ${finding.help}${marker}`);
    if (finding.nodes[0]) lines.push(`     evidence: ${finding.nodes[0].html.slice(0, EVIDENCE_CHARS)}`);
  }
  if (framed > 0) lines.push(FRAME_CAVEAT);
  return lines;
}

/**
 * The PDF layer's section (ADR 0036, #68) — a new field alongside `axe`, never a change to what either
 * carries. Three states, not two: `undefined` is a report from before this field existed (or one that
 * never considered a PDF target at all) and says so the same passive way `conformance`/`outcomes` do;
 * `null` is a PDF target this run could not fetch or read; an array is the tag tree actually read,
 * possibly empty (tagged, alt text present, language declared — a genuinely clean PDF).
 */
function pdfSection(pdf: PdfFinding[] | null | undefined): string[] {
  const lines = ["-- PDF layer (accessibility tag tree): tagging, alt text, document language --"];
  if (pdf === undefined) {
    lines.push("NOT REPORTED for this run.");
  } else if (pdf === null) {
    lines.push("not run. The PDF could not be fetched or read.");
  } else {
    lines.push(`${pdf.length} finding(s):`);
    for (const finding of pdf) {
      const page = finding.page ? ` (page ${finding.page})` : "";
      // Same reasoning as `axeSection`'s own ASSERTED tag: this layer reads the tag tree's structural
      // facts (an untagged document, a missing `/Lang`, a `Figure` with no `/Alt`) directly, never by
      // rendering or inference, so it is the same class of claim as a rule-layer or axe-core finding.
      lines.push(`  [${finding.impact}] ${finding.wcag.map(withCriterionName).join(", ") || "(no SC)"}  ASSERTED  `
        + `${finding.rule}: ${finding.help}${page}`);
    }
  }
  return lines;
}

/**
 * #1596: #1388's caveat, in the words the job summary uses, as plain text for a terminal. Its second sentence and the
 * marker are pinned equal to the summary's by `report.test.ts`, so the two outputs say one thing about a frame.
 */
const FRAME_CAVEAT = "  A finding marked in a frame concerns content inside an embedded frame. This run did not examine "
  + "whose frame it is, so it may be third-party content (an embed, advert or widget) the page's author cannot control.";

/**
 * The judge's findings, grouped by the Perceive -> Navigate -> Interact waterfall.
 *
 * Most fundamental first, because a page you cannot perceive is not worth reporting navigation
 * problems on.
 */
/**
 * Which assessor ran, from the judge's OWN resolver so the two cannot disagree.
 *
 * The comment here already claimed that and it was not true: this read the env var itself, defaulting
 * "local" in a second place. Four copies of that expression existed and one had drifted to `??`.
 */
function judgeLabel(): string {
  const backend = judgeBackend();
  return backend === "local" ? "trained scorer" : `${backend} judge`;
}

/**
 * The five conformance requirements, each as "established / not established".
 *
 * Printed on EVERY report, including one with no findings — that is the case it exists for. Success
 * criteria tell you what was found; these tell you what the run was capable of concluding, and WCAG
 * §5.2 is explicit that a claim needs all five. Requirement 2 in particular is why a truncated sweep
 * cannot be reported as a clean page.
 */
function conformanceSection(requirements: ConformanceRequirement[] | undefined): string[] {
  if (!requirements?.length) {
    return ["-- WCAG conformance requirements --",
      "  NOT REPORTED for this run, so nothing here should be read as full-page or full-process coverage."];
  }
  const lines = ["-- WCAG conformance requirements (§5.2) — what this run can and cannot conclude --"];
  for (const requirement of requirements) {
    lines.push(`  ${requirement.number}. ${requirement.name}`);
    lines.push(`     established: ${requirement.establishes}`);
    lines.push(`     limit:       ${requirement.limitation}`);
  }
  // Last, and unconditional. A document listing WCAG criteria, evidence and a date looks exactly like a
  // conformance claim to a reader who has not read §5.3 — and being mistaken for a certificate is the most
  // damaging way this output could be misread.
  const disclaimer = notAConformanceClaim();
  lines.push(`  ${disclaimer.name}`);
  lines.push(`     ${disclaimer.limitation}`);
  return lines;
}

/**
 * The tag a stranger meets on every per-criterion line below, in words rather than ACT's own vocabulary
 * (#242, wording decided by `ceo`). `cantTell` is the correct value for a machine — ACT's own term, and
 * what `--json` still emits unchanged — but a reader who has not read the ACT spec meets it as if it were
 * a malfunction, when it is the tool working exactly as designed: most of what a real page produces lands
 * here, not on `failed`. The two things a reader must be able to tell apart: `asserted` — this FAILS the
 * criterion — and `referred` — worth a person's eyes, the tool cannot decide this one. The ACT term itself
 * appears exactly once, in the legend's parenthetical, never repeated at each finding.
 */
const HUMAN_OUTCOME_TAG: Readonly<Record<"failed" | "cantTell", string>> = {
  failed: "ASSERTED", cantTell: "REFERRED",
};

/**
 * Per-criterion outcomes in the W3C ACT vocabulary.
 *
 * The reason this is worth printing next to the findings: a findings list answers "what is wrong", and
 * says nothing about the difference between checked-and-fine, nothing-of-that-kind-here, could-not-
 * determine, and never-evaluated. Four states, previously all rendered as the absence of a line.
 *
 * `passed` criteria are counted but not listed — the tally carries them, and listing 8 passes invites
 * exactly the "so the page is fine" reading the rest of this section exists to prevent. Everything that
 * is NOT a pass is named, because those are the ones a reader has to act on or account for.
 */
function outcomesSection(outcomes: CriterionOutcome[] | undefined): string[] {
  if (!outcomes?.length) {
    return ["-- Per-criterion outcomes (W3C ACT) --",
      "  NOT REPORTED for this run, so an absence of findings below distinguishes nothing."];
  }
  const tally = outcomeTally(outcomes);
  const lines = [
    // Vocabulary explained once, in `howToReadThisSection`, before this section is ever reached.
    // The LABEL here is presentation only — `tally.failed`/`tally.cantTell` still read the machine fields
    // ACT and `--json` need (#242's boundary); only the words printed next to the counts change.
    "-- Per-criterion outcomes (W3C ACT vocabulary) --",
    `  asserted ${tally.failed}   referred ${tally.cantTell}   passed ${tally.passed}   `
      + `inapplicable ${tally.inapplicable}   untested ${tally.untested}`,
  ];
  // #4091: the untested count alone does not say WHICH criteria; for WCAG 2.2 AA, which the tool reports against, it does.
  const uncovered = uncoveredNewIn22(outcomes);
  if (uncovered.length) {
    lines.push("  Not covered, and new in WCAG 2.2 AA (nothing here checks them, so silence is not a pass): "
      + uncovered.map((c) => `${c.num} ${c.name}`).join("; "));
  }
  // The ASSESSOR is in the tag, not left to be read out of the prose. ADR 0021 turns on which layer is
  // entitled to claim what, so a reader deciding how much weight to give a `failed` needs to know whether
  // it came from a DOM rule or from driving a real screen reader — and a consumer parsing these lines
  // should not have to regex a sentence to find out. Absent means the screen-reader layer, which is the
  // default assessor and does not earn a tag on every line.
  for (const outcome of outcomes.filter(
    (o): o is CriterionOutcome & { outcome: "failed" | "cantTell" } =>
      o.outcome === "failed" || o.outcome === "cantTell",
  )) {
    const by = outcome.assessor ? ` · ${outcome.assessor}` : "";
    lines.push(`    [${HUMAN_OUTCOME_TAG[outcome.outcome]}${by}] ${withCriterionName(outcome.criterion)} — ${outcome.reason}`);
  }
  return lines;
}

/**
 * The one-line verdict, which must not appear to contradict the list underneath it.
 *
 * It printed `No blocking findings: yes` directly above three findings marked `[SERIOUS]`. Both were
 * accurate — `taskCompletable` is `!findings.some(f => f.severity === "blocker")`, and `serious` is a rung
 * below `blocker` — but nothing on the page said so, and a reader seeing "yes" over three SERIOUS lines has
 * to decide which of them is lying. Observed on the first real page this was ever pointed at.
 *
 * So the line states the count it is actually about. A number cannot contradict a list of the same things
 * the way a bare "yes" can.
 *
 * The LLM backends are untouched: there `taskCompletable` really does answer "could a screen-reader user
 * complete the task?", which is a yes/no question and reads correctly as one.
 */
function verdictHeadline(verdict: Judgment): string {
  const label = taskVerdictLabel();
  // CONFIDENCE DESCRIBES THE FINDINGS, so with none there is nothing for it to describe.
  //
  // `local-judge` defines it as `Math.min(...findings.map(f => f.confidence))` — "a report is only as good
  // as its shakiest claim" — and returns 1 when the list is empty. Printed, that became
  // `Findings at BLOCKER severity: none (overall confidence 1)`, which reads as certainty about the
  // ABSENCE. It is the same unearned reassurance as a bare "0 findings", in the line this function was
  // rewritten to stop making. The ACT tally below says what was and was not determined; this line should
  // not appear to answer it first.
  //
  // Abstention is unaffected: it returns 0 findings AND confidence 0, and its own sentence says nothing
  // was scored.
  const confidence = verdict.findings.length === 0 ? "" : ` (overall confidence ${verdict.confidence})`;
  if (label.isTaskClaim) {
    return `${label.question}: ${verdict.taskCompletable ? "yes" : "no"}${confidence}`;
  }
  const blockers = verdict.findings.filter((f) => f.severity === "blocker").length;
  const rest = verdict.findings.length - blockers;
  const others = rest ? `; ${rest} finding(s) below that severity` : "";
  return `Findings at BLOCKER severity: ${blockers === 0 ? "none" : blockers}${others}${confidence}`;
}

/**
 * How far this page sat from the evidence the scorer was validated on.
 *
 * Printed whether or not the scorer declined, because those are the two answers a support region exists to
 * separate and only one of them used to be visible. A page scored at the very edge of the distribution and
 * one comfortably inside it produced identical reports.
 *
 * Silent for the LLM backends, which have no support region, and it says so when an artifact ships no
 * reference — unknown must not read as safe.
 */
function noveltyLine(verdict: Judgment): string[] {
  const novelty = verdict.novelty;
  if (!novelty) return [];
  if (novelty.inSupport === null || novelty.nearestTrainingCosine == null) {
    return ["Support: NOT MEASURED — this scorer artifact ships no reference distribution, so nothing "
      + "checked whether the page resembles what it was validated on."];
  }
  const verdictWord = novelty.inSupport ? "within" : "OUTSIDE";
  return [`Support: ${verdictWord} the scorer's validated range `
    + `(nearest training similarity ${novelty.nearestTrainingCosine}, floor ${novelty.floor ?? "?"}).`];
}

/**
 * The scorer's own Python inference-runtime versions, so a disputed finding is traceable to what it was
 * scored under as well as to the weights (publish blocker B2). Silent when absent — an LLM backend, or a
 * local-scorer artifact that predates this field.
 */
function runtimeLine(verdict: Judgment): string[] {
  const runtime = verdict.runtime;
  if (!runtime) return [];
  const parts = Object.entries(runtime).map(([name, version]) => `${name} ${version ?? "absent"}`);
  return [`Scorer runtime: ${parts.join(", ")}.`];
}

/**
 * The screen reader and client versions the CAPTURE actually ran under, read from `environment` — the
 * running instance, never a pin. Publish blocker B4: the shipped scorer was trained on the fleet's NVDA,
 * so a consumer needs to know which build produced the evidence in front of them, not which one a
 * lockfile or an installer manifest names. Silent when `environment` (or the fields inside it) is
 * missing — an older capture that predates this block, or a non-NVDA backend with nothing to report.
 */
function screenReaderRuntimeLine(environment?: Record<string, string>): string[] {
  const screenReaderVersion = environment?.screenReaderVersion;
  const guidepupVersion = environment?.guidepupVersion;
  if (!screenReaderVersion && !guidepupVersion) return [];
  const parts = [
    screenReaderVersion ? `${environment?.screenReader ?? "screen reader"} ${screenReaderVersion}` : null,
    guidepupVersion ? `guidepup ${guidepupVersion}` : null,
  ].filter((part): part is string => part !== null);
  return [`Screen reader runtime: ${parts.join(", ")}.`];
}

/**
 * `findingsSection`, guarded for a target the lived-experience layer never ran against at all — a PDF
 * (ADR 0036, #68): no live page, so no worker is leased and no `Judgment` exists to report. Parallels
 * `axeSection`'s own "not run" line rather than inventing a placeholder `Judgment`, which would be
 * reporting an opinion nothing actually formed.
 */
function livedExperienceSection(
  verdict: Judgment | undefined, screenReader: string, announcements: number,
  environment?: Record<string, string>,
): string[] {
  if (!verdict) {
    return [`-- Lived-experience layer (${screenReader}) --`,
      "not run. This target has no live page to navigate; nothing here should be read as checked or clean."];
  }
  return findingsSection(verdict, screenReader, announcements, environment);
}

function findingsSection(
  verdict: Judgment, screenReader: string, announcements: number, environment?: Record<string, string>,
): string[] {
  const lines = [
    // Names what actually assessed the page rather than claiming "AI judge". The shipped default is
    // this project's own trained scorer, not an LLM — and when that scorer abstains on a page unlike
    // its training data, nothing judged anything at all. A report that overstates its own assessor is
    // the same defect as reporting "not run" as a pass.
    `-- Lived-experience layer (${screenReader} + ${judgeLabel()}): ${announcements} announcements --`,
    // See taskVerdictLabel: with the default local scorer this is "no finding was a blocker", not a
    // task verdict — that scorer never sees the task. Only the LLM backends actually answer it.
    verdictHeadline(verdict),
    verdict.summary,
    ...noveltyLine(verdict),
    ...screenReaderRuntimeLine(environment),
    ...runtimeLine(verdict),
    `${verdict.findings.length} finding(s):`,
    // ASSERTED/INDICATOR is explained once, in `howToReadThisSection`, before any finding appears --
    // see that function's header for why repeating it here (conditionally, and in different words) was
    // itself a defect: a report with no INDICATOR findings never explained the tag at all.
  ];
  let currentLayer: ExperienceLayer | "" = "";
  for (const finding of orderByLayer(verdict.findings)) {
    const layer = layerOf(finding.wcag);
    if (layer !== currentLayer) {
      currentLayer = layer;
      lines.push(`  ${LAYER_LABEL[layer]}`);
    }
    // ASSERTED vs INDICATOR is the ACT requirement mapping, and it is the most consequential thing on the
    // line: it tells the reader whether they may act on this as a failure or must confirm it by hand.
    // Absent means secondary, so an unmapped finding never reads as an assertion.
    const claim = finding.mapping === "conformance" ? "ASSERTED" : "INDICATOR";
    lines.push(
      `    [${finding.severity.toUpperCase()}] ${finding.wcag}  (confidence ${finding.confidence}) ${claim}`);
    lines.push(`       ${finding.issue}`);
    lines.push(`       evidence: ${finding.evidence}`);
  }
  return lines;
}

/** Two lines -- a gap, then the note -- when the capture named more than one document; none otherwise. */
function documentsSpannedLead(conformance: Report["conformance"]): string[] {
  const sentence = documentsSpannedSentence(conformance);
  return sentence ? ["", `NOTE: this capture's evidence spans more than one document. ${sentence}`] : [];
}

/** "What this run pressed": the list, headed, and never a value. Nothing at all for a run that is not authenticated. */
export function pressedSection(pressed: readonly string[] | undefined): string[] {
  if (pressed === undefined) return [];
  return [
    "What this run pressed (an authenticated run presses only what its files name):",
    ...(pressed.length > 0 ? pressed.map((name) => `  - ${name}`) : ["  (nothing: automatic pressing and link-following are off)"]),
  ];
}

/** What the screen reader's walk establishes about the page, or why it establishes nothing. */
function pageReadingSections(report: Report): string[] {
  const { captureUnverifiedReason, sealingModal, verdict, screenReader, announcements, environment } = report;
  if (captureUnverifiedReason) return unreadableSection(captureUnverifiedReason, sealingModal, environment);
  return [
    ...livedExperienceSection(verdict, screenReader, announcements, environment),
    "",
    ...outcomesSection(report.outcomes),
    "",
    ...conformanceSection(report.conformance),
  ];
}

/** The whole report, ready to print. */
export function reportLines(report: Report): string[] {
  const { url, task, axe, pdf, conformance, pressed, captureUnverifiedReason } = report;
  return [
    "",
    "a11ign report",
    "===================",
    `URL:   ${url}`,
    `Task:  ${task}  (${TASK_LABEL_NOTE})`,
    ...pressedSection(pressed),
    // #1387: the same lead the Action's summary gives, from the same sentence. §5.2 below still carries it,
    // but that is the last section a reader meets, and every finding in between may describe either page.
    ...(captureUnverifiedReason ? [] : documentsSpannedLead(conformance)),
    "",
    ...howToReadThisSection(),
    "",
    ...axeSection(axe),
    "",
    ...pdfSection(pdf),
    "",
    ...pageReadingSections(report),
    "",
    // Kept in the output on purpose: a report that lists only what a screen reader can hear invites
    // the reader to conclude the rest is fine.
    "Note: visual issues (contrast, colour, target size) come from the rule-based layer;",
    "a screen reader cannot perceive them. Some criteria still need human review.",
    "",
  ];
}
