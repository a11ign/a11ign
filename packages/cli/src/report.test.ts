// The report is what a person judges their site by, so its wording is behaviour, not decoration.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { reportLines, type Report } from "./report.js";
import { renderSummary, type RunResult } from "./action/summary.js";
import type { Judgment } from "@a11ign/judge";

const verdict = {
  taskCompletable: false,
  confidence: 0.8,
  summary: "The form cannot be completed without sight.",
  findings: [
    {
      wcag: "4.1.2 Name, Role, Value (A)", severity: "serious", confidence: 0.9,
      issue: "The submit control is announced as a bare role.", evidence: "\"button\"",
    },
    {
      wcag: "1.1.1 Non-text Content (A)", severity: "critical", confidence: 1,
      issue: "The illustration has no alternative text.", evidence: "\"graphic\"",
    },
  ],
} as unknown as Judgment;

const base: Report = {
  url: "https://example.com/booking",
  task: "Book a table",
  screenReader: "NVDA",
  announcements: 12,
  verdict,
  axe: null,
};

const render = (over: Partial<Report> = {}) => reportLines({ ...base, ...over }).join("\n");

test("a report that did not run axe says the visual criteria are unchecked, not clean", () => {
  // The most dangerous thing this tool could do is let silence read as a pass.
  assert.match(render({ axe: null }), /not run\. Visual criteria are unchecked, not clean\./);
});

test("axe running and finding nothing is stated as zero violations, not as 'not run'", () => {
  const output = render({ axe: [] });
  assert.match(output, /0 violation\(s\)/);
  assert.doesNotMatch(output, /not run/);
});

test("an axe finding with no success criterion still renders", () => {
  const axe = [{
    impact: "serious", wcag: [], rule: "region", help: "All content should be in landmarks",
    nodes: [{ html: "<div>orphan</div>" }],
  }] as unknown as Report["axe"];
  assert.match(render({ axe }), /\(no SC\)\s+ASSERTED\s+region: All content should be in landmarks/);
});

test("an axe finding names its criterion, not just its number -- a stranger has not memorised WCAG", () => {
  const axe = [{
    impact: "serious", wcag: ["1.4.3"], rule: "color-contrast", help: "Elements must meet contrast ratio",
    nodes: [{ html: "<p>low contrast</p>" }],
  }] as unknown as Report["axe"];
  assert.match(render({ axe }), /1\.4\.3 Contrast \(Minimum\)/);
});

test("every axe-core violation is tagged ASSERTED, not left for the reader to infer", () => {
  // A blind read of a real report found the three axe-core lines carried neither ASSERTED nor
  // INDICATOR -- the legend defines both words, but nothing on the line itself said which one applied,
  // so the reader had to guess from "violation" and the absence of the other tag. A rule match is a DOM
  // fact read directly, the same class of claim as a rules-layer finding, so it is always ASSERTED.
  const axe = [{
    impact: "critical", wcag: ["4.1.2"], rule: "button-name", help: "Buttons must have discernible text",
    nodes: [{ html: "<button></button>" }],
  }] as unknown as Report["axe"];
  assert.match(render({ axe }), /\[critical\] 4\.1\.2 Name, Role, Value {2}ASSERTED {2}button-name/);
});

test("a PDF-layer finding is tagged ASSERTED too -- a structural read, not an inference", () => {
  const pdf = [{
    rule: "pdf-untagged", wcag: ["1.3.1"], impact: "critical",
    help: "The document has no accessibility tag tree.",
  }] as unknown as Report["pdf"];
  assert.match(render({ pdf }), /\[critical\] 1\.3\.1 Info and Relationships {2}ASSERTED {2}pdf-untagged/);
});

test("findings are grouped Perceive before Interact, however they arrive", () => {
  // 1.1.1 is perceive, 4.1.2 is interact; the input above lists 4.1.2 first on purpose.
  const output = render();
  assert.ok(output.indexOf("1.1.1") < output.indexOf("4.1.2"), "perceive must come before interact");
});

test("every finding carries its severity, criterion, confidence and evidence", () => {
  const output = render();
  assert.match(output, /\[CRITICAL\] 1\.1\.1 Non-text Content \(A\)\s+\(confidence 1\)/);
  assert.match(output, /evidence: "graphic"/);
});

test("the report always warns that a screen reader cannot see visual issues", () => {
  // Present whether or not axe ran, because the reader's wrong conclusion is the same either way.
  for (const axe of [null, [] as unknown as Report["axe"]]) {
    assert.match(render({ axe }), /a screen reader cannot perceive them/);
  }
});

test("a clean verdict reports no findings without inventing a section", () => {
  const clean = { ...verdict, findings: [], taskCompletable: true } as Report["verdict"];
  const output = render({ verdict: clean });
  // The DEFAULT local scorer has no head for task completion and never sees the task, so the report
  // must not claim one. This test used to assert "Task completable: yes" — it was pinning the
  // overclaim in place. Now it pins the honest label, and refuses the claim, so reintroducing it fails.
  // The headline states a COUNT, not a yes/no. `No blocking findings: yes` printed directly above three
  // `[SERIOUS]` findings on the first real page this was pointed at — accurate (serious is a rung below
  // blocker) and unreadable, because nothing on the page said what "blocking" meant.
  assert.match(output, /Findings at BLOCKER severity: none/);
  assert.doesNotMatch(output, /Task completable/,
    "the local scorer must not claim task completion — it never sees the task");
  assert.match(output, /0 finding\(s\)/);
});

test("the headline cannot contradict the findings listed under it", () => {
  // The MDN shape: findings present, none at blocker severity. The old line said "yes" over them.
  const serious = {
    ...verdict,
    taskCompletable: true,
    findings: [
      { ...verdict.findings[0], severity: "serious", wcag: "2.4.3 Focus Order" },
      { ...verdict.findings[0], severity: "serious", wcag: "1.1.1 Non-text Content" },
    ],
  } as Report["verdict"];
  const output = render({ verdict: serious });
  assert.match(output, /Findings at BLOCKER severity: none; 2 finding\(s\) below that severity/,
    "the headline must account for findings it is not counting, or it reads as a clean bill of health");
  assert.doesNotMatch(output, /No blocking findings: yes/, "the wording that caused the contradiction");
});

test("the report never prints a score, grade or percentage", () => {
  // A STANDING commitment, asserted rather than remembered. WCAG-EM warns that aggregated scores "can be
  // misleading", and the reason is specific: a single number absorbs exactly the criteria we could not
  // check. `cantTell` and `untested` are the honest answer, and they cannot survive being averaged.
  //
  // Asserted over a report carrying findings, outcomes and conformance statements, because a score would
  // most plausibly be added next to one of those.
  const lines = reportLines({
    url: "https://example.com/page",
    task: "Complete the checkout",
    screenReader: "NVDA 2026.1.1",
    announcements: 42,
    verdict: {
      taskCompletable: false,
      summary: "Confirmed failures below.",
      confidence: 1,
      findings: [{
        issue: "Control announced with a role but no accessible name",
        wcag: "4.1.2 Name, Role, Value",
        severity: "serious",
        evidence: "combo box, collapsed",
        confidence: 1,
        mapping: "conformance",
      }],
    },
    axe: null,
  }).join("\n");

  assert.doesNotMatch(lines, /\b\d{1,3}\s?%/, "no percentage");
  assert.doesNotMatch(lines, /\bscore\b/i, "no score");
  assert.doesNotMatch(lines, /\bgrade\b|\brating\b/i, "no grade or rating");
  // The confidence numbers ARE allowed and are not a score: they are per-finding, never aggregated into
  // one figure for the page. Asserting their presence keeps this test honest about what it forbids.
  assert.match(lines, /confidence 1/);
});

test("no line above the findings makes a claim the findings contradict", () => {
  // Two lines did, one after the other. The headline said "No blocking findings: yes" over three [SERIOUS]
  // items; the summary underneath said "No failures were confirmed" over `1 finding(s)`, because it counted
  // the SCORER's findings while the deterministic rules' are merged into the same layer afterwards.
  //
  // Both were accurate about the quantity they measured and wrong about the section they headed. The rule
  // that falls out: only the line that LISTS the findings states how many there are.
  const withFinding = {
    ...verdict,
    taskCompletable: true,
    findings: [{ ...verdict.findings[0], severity: "serious", wcag: "1.1.1 Non-text Content" }],
  } as Report["verdict"];
  const output = render({ verdict: withFinding });
  const header = output.slice(0, output.indexOf("1 finding(s):"));
  assert.doesNotMatch(header, /No failures were confirmed/,
    "the summary must state scope, not a count it does not own");
  assert.doesNotMatch(header, /No blocking findings: yes/);
  // The scope sentence itself is the JUDGE's, not the renderer's — `verdict.summary` is passed through.
  // Asserted where it is produced, in local-judge's own test, so this one does not pin fixture data.
});

test("the report says how far the page sat from what the scorer was validated on", () => {
  // The number that decides whether the scorer was ENTITLED to an opinion was reported only when it
  // declined. So "I looked and found nothing" and "I was never validated on anything like this" produced
  // identical output — measured on developer.mozilla.org, whose report showed no abstention, no scorer
  // findings, and nothing saying which of the two had happened.
  //
  // It is also the measurement the realism tier needs: widening the corpus means knowing which real pages
  // sit near the boundary, and this was computed on every run and thrown away.
  const scored = {
    ...verdict,
    findings: [],
    novelty: { nearestTrainingCosine: 0.82, inSupport: true, floor: 0.7 },
  } as Report["verdict"];
  assert.match(render({ verdict: scored }), /Support: within the scorer's validated range \(nearest training similarity 0\.82, floor 0\.7\)/);

  const outside = {
    ...verdict,
    findings: [],
    novelty: { nearestTrainingCosine: 0.61, inSupport: false, floor: 0.7 },
  } as Report["verdict"];
  assert.match(render({ verdict: outside }), /Support: OUTSIDE the scorer's validated range/);

  // An artifact with no reference must not read as safe.
  const unmeasured = {
    ...verdict,
    findings: [],
    novelty: { nearestTrainingCosine: null, inSupport: null },
  } as Report["verdict"];
  assert.match(render({ verdict: unmeasured }), /Support: NOT MEASURED/);

  // And the LLM backends, which have no support region, must not grow a line about one.
  assert.doesNotMatch(render({ verdict: { ...verdict, findings: [] } as Report["verdict"] }), /Support:/);
});

test("the report names the scorer's own runtime versions, so a disputed finding is traceable to them", () => {
  // Publish blocker B2: `action.yml` pins onnxruntime/transformers/safetensors/numpy behind a cache key
  // that used to name the packages and no versions. A disputed finding has to be traceable to the runtime
  // it was scored under, not only to the weights.
  const withRuntime = {
    ...verdict,
    findings: [],
    runtime: { numpy: "2.5.1", onnxruntime: "1.28.0", safetensors: "0.8.0", transformers: null },
  } as Report["verdict"];
  const line = render({ verdict: withRuntime });
  assert.match(line, /Scorer runtime:.*numpy 2\.5\.1/);
  assert.match(line, /onnxruntime 1\.28\.0/);
  assert.match(line, /transformers absent/, "a null version must read as absent, not print literal `null`");

  // Absent for the LLM backends, and for a local-scorer artifact old enough to predate this field.
  assert.doesNotMatch(render({ verdict: { ...verdict, findings: [] } as Report["verdict"] }), /Scorer runtime:/);
});

test("the report names the screen reader and client versions the CAPTURE actually ran under", () => {
  // Publish blocker B4: the shipped scorer was trained on the fleet's NVDA, so the report has to say
  // which build produced the evidence in front of a reader -- from the running capture, never a pin.
  const withEnvironment = render({
    environment: { screenReader: "NVDA", screenReaderVersion: "2026.1.1", guidepupVersion: "0.31.0" },
  });
  assert.match(withEnvironment, /Screen reader runtime: NVDA 2026\.1\.1, guidepup 0\.31\.0\./);

  // Absent when the capture predates the field, or carries neither version.
  assert.doesNotMatch(render(), /Screen reader runtime:/);
  assert.doesNotMatch(render({ environment: { screenReader: "NVDA" } }), /Screen reader runtime:/);
});

test("A CONFIDENCE OF 1 IS NOT PRINTED OVER AN EMPTY FINDINGS LIST", () => {
  // `local-judge` defines confidence as the weakest FINDING's — "a report is only as good as its shakiest
  // claim" — and returns 1 when there are none. Printed, that read
  // `Findings at BLOCKER severity: none (overall confidence 1)`, which claims certainty about the
  // ABSENCE. Same unearned reassurance as a bare "0 findings", in the line rewritten to stop making it.
  const clean = render({ verdict: { taskCompletable: true, summary: "", findings: [], confidence: 1 } });
  assert.doesNotMatch(clean, /overall confidence/,
    "with nothing found there is no shakiest claim, so there is no confidence to report");
});

test("#40: the ASSERTED/INDICATOR vocabulary is explained even when every finding IS asserted", () => {
  // Before this, the legend only printed when a non-conformance (INDICATOR) finding existed, so a report
  // carrying ONLY rules-asserted findings showed the tag with no explanation anywhere in the document --
  // exactly the shape #40 exists to close: a stranger seeing "ASSERTED" for the first time with nothing
  // above it saying what that means.
  const output = render({
    verdict: { ...verdict, findings: [{ ...verdict.findings[0], mapping: "conformance" }] } as Report["verdict"],
  });
  assert.match(output, /ASSERTED\s+a confirmed problem/i);
  assert.match(output, /INDICATOR\s+a likely problem/i,
    "the vocabulary is explained ONCE up front, not conditionally on which tags this particular run used");
});

test("#40: the vocabulary explanation appears before any finding, axe section or outcome", () => {
  const output = render();
  const legendAt = output.indexOf("How to read this report");
  assert.ok(legendAt >= 0 && legendAt < output.indexOf("Rule-based layer"),
    "a stranger must meet the vocabulary before the first jargon-bearing section, not partway through it");
});

test("the legend says how the finding-level and outcome-level vocabularies line up", () => {
  // A blind read found ASSERTED/INDICATOR (findings) and asserted/referred (outcomes) confusing on
  // their own -- two vocabularies for what is, by design, one split, with no line saying so.
  const output = render();
  assert.match(output, /an ASSERTED finding is what makes a criterion asserted/i);
  assert.match(output, /an INDICATOR\s+finding is what makes one referred/i);
});

// #1851: #1802's own closing blind-read named four terms still unglossed after #1791/#242 closed the
// ASSERTED/INDICATOR split -- confidence's scale, the Support/novelty line, `ACT`, and `§5.x`. Each is
// used further down in the report (confidence and Support inside the lived-experience section, `ACT` in
// the outcomes header, `§5.x` in the conformance section), so each gets the same treatment
// ASSERTED/INDICATOR did: explained once, in the shared legend, before the report reaches it.
test("#1851: the legend states the confidence scale before any confidence number is printed", () => {
  const output = render();
  const legendAt = output.indexOf("How to read this report");
  const firstConfidence = output.indexOf("(confidence", output.indexOf("finding(s):"));
  assert.match(output, /confidence from 0 \(no confidence\) to 1 \(full confidence\)/,
    "a bare 'confidence 0.9' means nothing to a reader never told what the number ranges over");
  assert.ok(legendAt < firstConfidence, "the scale must be stated before the first per-finding number");
});

test("#1851: the legend explains what the Support/novelty line means, in the reader's own words", () => {
  const scored = {
    ...verdict,
    findings: [],
    novelty: { nearestTrainingCosine: 0.82, inSupport: true, floor: 0.7 },
  } as Report["verdict"];
  const output = render({ verdict: scored });
  const legendAt = output.indexOf("How to read this report");
  const supportAt = output.indexOf("Support: within");
  assert.match(output, /how closely this page's evidence resembles the pages the/i,
    "a stranger must be told what 'Support' measures, not left to guess from 'nearest training similarity'");
  assert.ok(legendAt >= 0 && legendAt < supportAt, "explained before the line it describes, like every other term");
});

// Round 4 (#1873) of the same blind read -- #1855's own two readers named this as the other gap: #1851's
// legend said which DIRECTION the Support number goes (outside range = trust less) but never what the
// number itself measures on its own scale, unlike confidence's own "0 (no confidence) to 1 (full
// confidence)" a few lines above it.
test("#1873: the legend states the Support number's own scale, not just its direction", () => {
  const scored = {
    ...verdict, findings: [],
    novelty: { nearestTrainingCosine: 0.82, inSupport: true, floor: 0.7 },
  } as Report["verdict"];
  const output = render({ verdict: scored });
  const legendAt = output.indexOf("How to read this report");
  const supportAt = output.indexOf("Support: within");
  assert.match(output, /cosine similarity to the closest page the scorer trained on, from -1/i,
    "a bare 'nearest training similarity 0.82' means nothing to a reader never told what the number ranges over");
  assert.ok(legendAt >= 0 && legendAt < supportAt, "the scale must be stated before the first Support number");
});

test("#1851: `ACT` is expanded once, in the legend, not left as a bare acronym", () => {
  const output = render();
  assert.match(output, /Accessibility Conformance Testing/,
    "a stranger meeting '(W3C ACT)' on the outcomes header has no way to know what ACT stands for otherwise");
});

test("#1851: the §5.x citations in the conformance section are glossed as WCAG's own section numbers", () => {
  const output = render();
  assert.match(output, /WCAG's own section\s+numbers/,
    "a bare '(§5.2)' reads as an internal reference unless the report says whose numbering it is");
});

// #1855: round 3 of the same blind read, against #1851's own fixture -- two independent fresh readers
// both flagged the SAME two further gaps: a severity word on every finding with no statement of whether
// the rule-based layer's own scale and the lived-experience layer's own scale are one ranking, and
// "guidepup"/"domCensus" appearing as bare names with no gloss, unlike every other term here.
test("#1855: the legend says the two severity scales are separate, before any severity word is printed", () => {
  const output = render();
  const legendAt = output.indexOf("How to read this report");
  const firstSeverity = output.indexOf("[SERIOUS]");
  assert.match(output, /axe-core's own words are minor\/moderate\/serious\/critical/i);
  assert.match(output, /lived-experience layer's own words are minor\/moderate\/serious\/blocker/i);
  assert.match(output, /not the same\s+severity, and not comparable across the two/i,
    "a stranger must be told a `critical` from axe-core and a BLOCKER from the lived-experience layer "
    + "are not one shared ranking -- neither word says so on its own");
  assert.ok(legendAt >= 0 && legendAt < firstSeverity, "explained before the first severity tag is printed");
});

test("#1855: `guidepup` is glossed in the legend before the screen-reader-runtime line names it", () => {
  const output = render({
    environment: { screenReader: "NVDA", screenReaderVersion: "2026.1.1", guidepupVersion: "0.31.0" },
  });
  const legendAt = output.indexOf("How to read this report");
  const runtimeAt = output.indexOf("guidepup 0.31.0");
  assert.match(output, /guidepup is\s+the client library that drives the screen reader/i,
    "a stranger meeting the bare word \"guidepup\" has no way to know it is software, not a typo");
  assert.ok(legendAt >= 0 && legendAt < runtimeAt, "glossed before the line that names it");
});

test("#1855: `domCensus` is glossed in the legend before the conformance section's render line names it", () => {
  const output = render({
    conformance: [{ number: 2, name: "Full pages",
      establishes: "x", limitation: "Render (domCensus): tabbable=78, formField=1." }],
  });
  const legendAt = output.indexOf("How to read this report");
  const renderAt = output.indexOf("Render (domCensus)");
  assert.match(output, /counts elements directly in the page's markup \(not/i,
    "a stranger meeting \"domCensus\" on the render line has no way to know what it counts");
  assert.ok(legendAt >= 0 && legendAt < renderAt, "glossed before the line that names it");
});

test("#1855: the outcomes legend explains why only asserted/referred are itemized by name", () => {
  const output = render();
  assert.match(output, /passed, inapplicable and untested are given\s+as totals only/i,
    "a stranger who notices asserted/referred listed by criterion and the other three are not deserves "
    + "to be told that is deliberate, not an omission");
  assert.match(output, /nothing to act on/i);
});

test("#40: the legend is not repeated -- one explanation, not three slightly different ones", () => {
  // This repo's own most-repeated defect is a fact stated twice, drifting. Pins that the OLD conditional
  // legend text and the OLD inline cantTell/untested gloss are both gone now that howToReadThisSection
  // owns the vocabulary.
  const output = render({
    verdict: { ...verdict, findings: [{ ...verdict.findings[0], mapping: "conformance" }] } as Report["verdict"],
  });
  assert.doesNotMatch(output, /the evidence establishes the criterion is not satisfied/,
    "the old per-finding-section legend text must be gone, not duplicated alongside the new one");
});

test("#40: the outcomes tally explains asserted/referred/untested only in the shared legend, not a second time", () => {
  const outcomes = [
    { criterion: "1.1.1", outcome: "cantTell" as const, reason: "abstained" },
    { criterion: "2.4.3", outcome: "untested" as const, reason: "no assessor" },
  ];
  const output = render({ outcomes });
  assert.match(output, /referred 1/);
  assert.doesNotMatch(output, /no assessor of ours covers it/,
    "the old inline gloss inside outcomesSection must be gone -- the shared legend already said this");
});

/**
 * #242, wording decided by `ceo`: `asserted` ("this FAILS the criterion") and `referred` ("worth a
 * person's eyes; the tool cannot decide this one") replace ACT's own `failed`/`cantTell` at every point a
 * stranger reads the report. `cantTell` IS ACT's own vocabulary and stays exactly that in the
 * machine-readable field a consumer of `CriterionOutcome[]` (and `--json`) reads -- so the acceptance is
 * not "never appears", it is "appears exactly once, in the legend's own parenthetical, and nowhere a
 * finding is actually reported."
 */
test("#242: `cantTell` appears exactly once -- the legend's parenthetical -- never on a finding line", () => {
  const outcomes = [
    { criterion: "1.1.1", outcome: "cantTell" as const, reason: "the scorer abstained" },
    { criterion: "4.1.2", outcome: "failed" as const, reason: "a finding establishes this" },
  ];
  const output = render({ outcomes });
  const occurrences = output.match(/cantTell/g) ?? [];
  assert.equal(occurrences.length, 1,
    "exactly one occurrence, in the legend's parenthetical -- any more means it leaked onto a finding line");
  assert.match(output, /\(ACT: `cantTell`\)/, "and that one occurrence is the legend's own gloss");
  assert.match(output, /\[ASSERTED\]/, "the per-outcome tag for a FAILED criterion, not the ACT word");
  assert.match(output, /\[REFERRED\]/, "the per-outcome tag for a criterion needing a person's eyes");
  assert.match(output, /asserted 1/, "and in the tally line");
  assert.match(output, /referred 1/);
});

test("a per-criterion outcome names its criterion, not just its number", () => {
  // `CriterionOutcome.criterion` is a bare number ("1.1.1") everywhere it is produced -- it is also
  // the machine-readable field EARL and `--json` read, so it stays bare there. Only the text report
  // decorates it with the name a stranger needs to judge whether the criterion is one they care about.
  const outcomes = [{ criterion: "1.1.1", outcome: "cantTell" as const, reason: "the scorer abstained" }];
  const output = render({ outcomes });
  assert.match(output, /\[REFERRED\] 1\.1\.1 Non-text Content — the scorer abstained/);
});

test("and IS printed when there are findings, because then it describes them", () => {
  const found = render({
    verdict: {
      taskCompletable: false, summary: "", confidence: 0.72,
      findings: [{ issue: "x", wcag: "4.1.2 Name, Role, Value (A)", severity: "blocker",
        evidence: "button", confidence: 0.72 }],
    },
  });
  assert.match(found, /overall confidence 0\.72/);
});

// #1596: THE CLI'S TEXT REPORT SAYS WHAT #1388'S JOB SUMMARY SAYS ABOUT AN AXE FINDING INSIDE A FRAME. Rehearsal 3's
// committed artifact, read in place: its three axe findings all sit inside the YouTube player embedded on w3.org/WAI
// (targets ["iframe", …]), and `npx a11ign` printed them as the page's own.
const REHEARSAL3 = new URL("./fixtures/rehearsal3-34774183433-a11ign-result.json", import.meta.url);
const rehearsal3Result = (): RunResult => JSON.parse(readFileSync(REHEARSAL3, "utf8")) as RunResult;
const rehearsal3Axe = (): Report["axe"] => rehearsal3Result().ruleBased as unknown as Report["axe"];
/** The three axe findings on rehearsal 3's committed artifact, every one inside the YouTube player's frame (measured). */
const REHEARSAL3_FRAME_FINDINGS = 3;
const axeRow = (rule: string, target: unknown[]) => ({
  source: "axe-core", impact: "serious", wcag: ["4.1.2"], rule, help: `${rule} help`, helpUrl: "",
  nodes: [{ html: `<div class="${rule}">`, target }],
});
const axeOf = (...rows: ReturnType<typeof axeRow>[]) => rows as unknown as Report["axe"];
/** The rule-based layer's section alone, up to the next section's `--` header. */
const axeLayer = (out: string): string => {
  const start = out.indexOf("-- Rule-based layer (axe-core)");
  assert.notEqual(start, -1, "the rule-based layer section is missing");
  const next = out.indexOf("\n--", start + 1);
  return out.slice(start, next === -1 ? undefined : next);
};
const findingLines = (section: string) => section.split("\n").filter((line) => line.startsWith("  ["));

test("#1596: rehearsal 3's frame-hosted axe findings are counted, marked and caveated in the text report", () => {
  const out = axeLayer(render({ axe: rehearsal3Axe() }));
  const n = REHEARSAL3_FRAME_FINDINGS;
  assert.match(out, new RegExp(`\\n${n} violation\\(s\\), ${n} inside a frame:\\n`));
  assert.equal(findingLines(out).filter((line) => line.endsWith("(in a frame; origin not examined)")).length, n,
    "every frame finding is marked");
  assert.match(out, /concerns content inside an embedded frame/);
  assert.match(out, /may be third-party content/, "it says MAY be: the result records a frame, never whose");
});

test("#1596 CONTROL: a top-level axe finding prints as it did before, unmarked, with no split count and no caveat", () => {
  const out = axeLayer(render({ axe: axeOf(axeRow("color-contrast", ["#main > p"])) }));
  assert.match(out, /\n1 violation\(s\):\n/);
  assert.deepEqual(findingLines(out),
    ["  [serious] 4.1.2 Name, Role, Value  ASSERTED  color-contrast: color-contrast help"]);
  assert.doesNotMatch(out, /in a frame|inside a frame|embedded frame/);
});

test("#1596: a mixed list splits the count and marks only the frame finding", () => {
  const out = axeLayer(render({ axe: axeOf(axeRow("button-name", ["iframe", ".player"]), axeRow("color-contrast", ["#main > p"])) }));
  assert.match(out, /\n2 violation\(s\), 1 inside a frame:\n/);
  assert.deepEqual(findingLines(out).map((line) => line.includes("in a frame")), [true, false]);
  assert.match(out, /concerns content inside an embedded frame/);
});

test("#1596: a shadow-DOM target is one element, not a frame, and is not marked", () => {
  const out = axeLayer(render({ axe: axeOf(axeRow("label", [["#host", "input"]])) }));
  assert.doesNotMatch(out, /in a frame|inside a frame/);
});

test("#1596: the text report's frame marker and caveat are #1388's job-summary wording", () => {
  const summary = renderSummary(rehearsal3Result());
  const marker = /_\((in a frame; origin not examined)\)_/.exec(summary)?.[1];
  const caveat = /(This run did not examine whose frame it is[^_]*)_/.exec(summary)?.[1];
  assert.ok(marker && caveat, "the job summary no longer carries #1388's marker or caveat -- this pin has nothing to read");
  const out = axeLayer(render({ axe: rehearsal3Axe() }));
  assert.ok(out.includes(`(${marker})`), `the text report's marker is not #1388's "(${marker})"`);
  assert.ok(out.includes(caveat), `the text report's caveat is not #1388's: "${caveat}"`);
});

// #4091: the WCAG 2.2 criteria rehearsal 3 records `untested` (2.5.7, 3.2.6, 3.3.7, 3.3.8 and, by its own outcomes, 2.4.11) are named, not only counted.
const NEW_IN_22_UNTESTED = ["2.4.11 Focus Not Obscured (Minimum)", "2.5.7 Dragging Movements", "3.2.6 Consistent Help", "3.3.7 Redundant Entry",
  "3.3.8 Accessible Authentication (Minimum)"];
const notCoveredLine = (out: string) => out.split("\n").find((line) => line.includes("Not covered, and new in WCAG 2.2 AA"));
const assessed = (outcomes: NonNullable<RunResult["outcomes"]>, criteria: string[]) =>
  outcomes.map((o) => criteria.includes(o.criterion) ? { ...o, outcome: "passed" as const } : o);

test("#4091: the report names the untested WCAG 2.2 criteria of rehearsal 3 (the row's four, plus 2.4.11 which the run also records untested), by number and name", () => {
  const outcomes = rehearsal3Result().outcomes as never;
  const line = notCoveredLine(render({ outcomes }));
  assert.ok(line, "no 'Not covered' line for a run with four untested 2.2 criteria");
  for (const criterion of NEW_IN_22_UNTESTED) assert.ok(line.includes(criterion), `${criterion} missing from: ${line}`);
  assert.doesNotMatch(line, /2\.5\.8/, "2.5.8 reads cantTell in that run, so it was assessed and is not uncovered");
});

test("#4091 control: a criterion rewritten to an assessed outcome leaves the report's list, and the others stay", () => {
  const outcomes = assessed(rehearsal3Result().outcomes as never, ["3.3.8"]) as never;
  const line = notCoveredLine(render({ outcomes }));
  assert.ok(line);
  assert.doesNotMatch(line, /3\.3\.8/);
  for (const criterion of NEW_IN_22_UNTESTED.filter((c) => !c.startsWith("3.3.8"))) assert.ok(line.includes(criterion));
  assert.equal(notCoveredLine(render({ outcomes: assessed(rehearsal3Result().outcomes as never, ["2.4.11", "2.5.7", "3.2.6", "3.3.7", "3.3.8"]) as never })),
    undefined, "with none of the 2.2 criteria untested there is no line at all");
});

test("#4091: a run with no outcomes prints no 'Not covered' line (absence is not 'none untested')", () => {
  assert.equal(notCoveredLine(render({ outcomes: undefined })), undefined);
});

test("#4091: an untested criterion that is NOT new in WCAG 2.2 is not listed", () => {
  const out = render({ outcomes: [{ criterion: "2.4.3", outcome: "untested" as const, reason: "no assessor" }] });
  assert.equal(notCoveredLine(out), undefined);
});

// --- A11-955: a capture that did not read the page reports nothing about it ---
const axeViolation = { wcag: ["1.4.3"], impact: "serious", rule: "color-contrast", help: "Text is too faint", nodes: [] } as never;
const doubted: Partial<Report> = {
  axe: [axeViolation],
  conformance: [{ number: 2, name: "Full pages", establishes: "a full walk", limitation: "none" }] as never,
  outcomes: [{ criterion: "4.1.2", outcome: "failed", reason: "The control has no name." }] as never,
};

test("a doubted report keeps axe's findings, says why, and says nothing else about the page", () => {
  const reasons = [
    { captureUnverifiedReason: "contained" as const, sealingModal: "Cookies", why: /a modal dialog \("Cookies"\) seals this page/ },
    { captureUnverifiedReason: "contained" as const, sealingModal: null, why: /reached almost none of this page/ },
    { captureUnverifiedReason: "wrong-content" as const, sealingModal: null, why: /does not match the page title/ },
  ];
  for (const { why, ...reason } of reasons) {
    const out = render({ ...doubted, ...reason });
    assert.match(out, /COULD NOT READ THIS PAGE/);
    assert.match(out, why);
    assert.match(out, /color-contrast: Text is too faint/);
    assert.doesNotMatch(out, /The submit control is announced|cannot be completed without sight|finding\(s\):/);
    assert.doesNotMatch(out, /asserted \d+ +referred|The control has no name/);
    assert.doesNotMatch(out, /WCAG conformance requirements|Full pages/);
  }
});

test("a doubted report still names the screen reader that was run", () => {
  const out = render({ captureUnverifiedReason: "contained", environment: { screenReader: "NVDA", screenReaderVersion: "2026.3.2" } });
  assert.match(out, /Screen reader runtime: NVDA 2026\.3\.2/);
});

test("a report with no doubt still carries its findings, outcomes and conformance", () => {
  const out = render({ ...doubted, captureUnverifiedReason: undefined, sealingModal: null });
  assert.match(out, /The submit control is announced/);
  assert.match(out, /asserted 1 +referred/);
  assert.match(out, /WCAG conformance requirements/);
  assert.doesNotMatch(out, /COULD NOT READ/);
});
