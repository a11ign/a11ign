/**
 * The Action's rendering and pass/fail policy.
 *
 * Tested here rather than by pushing a commit and waiting for a Windows runner, because the Action's
 * whole job is to tell someone their page has a problem: a renderer that drops a finding, or a gate that
 * passes when it should fail, is worse than no Action at all.
 */
import { strict as assert } from "node:assert";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

import { conformanceScope } from "@a11ign/evidence/conformance";
import { documentIdentity } from "@a11ign/evidence/document-identity";
import { criterionOutcomes } from "@a11ign/judge/outcomes";
import { printJson } from "../cli.js";
import {
  documentsSpannedSentence,
  logLines, notProbedLines, partialExaminationCount, renderSummary, ruleLayerFailedCount, shouldFail, type RunFinding, type RunResult,
} from "./summary.js";

const finding = (severity: RunFinding["severity"], issue = "issue", mapping?: RunFinding["mapping"]): RunFinding => ({
  issue, wcag: "4.1.2 Name, Role, Value", severity, evidence: "button", confidence: 0.9, ...(mapping ? { mapping } : {}),
});
/** #1618: a finding whose evidence establishes the criterion is not met -- the only kind `fail-on` counts. */
const asserted = (severity: RunFinding["severity"]): RunFinding => finding(severity, "issue", "conformance");

const result = (over: Partial<RunResult> = {}): RunResult => ({
  url: "https://example.com/checkout",
  task: "Complete the checkout",
  screenReader: "NVDA",
  transcript: ["heading, level 1, Checkout", "button"],
  ruleBased: [],
  verdict: { taskCompletable: true, summary: "A summary.", findings: [], confidence: 0.9 },
  ...over,
});

test("failing is OFF by default, because a tool that breaks builds on day one gets uninstalled", () => {
  assert.equal(shouldFail([asserted("blocker")], "never"), false);
});

test("'any' fails on a single finding of any severity", () => {
  assert.equal(shouldFail([asserted("minor")], "any"), true);
  assert.equal(shouldFail([], "any"), false);
});

test("a severity threshold means THAT severity or worse", () => {
  assert.equal(shouldFail([asserted("moderate")], "serious"), false, "moderate is less severe than serious");
  assert.equal(shouldFail([asserted("serious")], "serious"), true);
  assert.equal(shouldFail([asserted("blocker")], "serious"), true, "blocker is worse than serious, so it must fail");
  assert.equal(shouldFail([asserted("minor")], "minor"), true, "the lowest threshold catches every asserted finding");
});

const THRESHOLDS = ["any", "blocker", "serious", "moderate", "minor"] as const;

/**
 * #1618 ACCEPTANCE, `ceo`'s ruling (a): `fail-on` counts ASSERTED findings only. Rehearsal 2's real result (run 34767932873,
 * committed verbatim under `fixtures/`) carries one finding, rated `serious` and mapped `secondary`: the judge referred it,
 * and #1366's log line already says "1 referred". Counted by severity alone it failed `fail-on: serious` all the same.
 */
test("#1618: rehearsal 2's real referred serious finding fails the run at NO threshold; the same finding asserted does", () => {
  const file = new URL("../fixtures/rehearsal2-34767932873-a11ign-result.json", import.meta.url);
  const { findings } = (JSON.parse(readFileSync(file, "utf8")) as RunResult).verdict;
  assert.deepEqual(findings.map((f) => [f.severity, f.mapping]), [["serious", "secondary"]], "the fixture as committed");
  for (const failOn of THRESHOLDS) {
    assert.equal(shouldFail(findings, failOn), false, `a referral failed fail-on: ${failOn}`);
  }
  // CONTROL: the identical finding, asserted. Without it, a shouldFail that never fails would pass the loop above.
  const assertedCopy = findings.map((f) => ({ ...f, mapping: "conformance" as const }));
  assert.deepEqual(THRESHOLDS.map((failOn) => shouldFail(assertedCopy, failOn)), [true, false, true, true, true],
    "any, serious, moderate and minor fail on an asserted serious finding; blocker does not");
});

test("#1618: a referral is any finding not mapped `conformance`, absent included, and it never outweighs an asserted one", () => {
  for (const failOn of THRESHOLDS) {
    assert.equal(shouldFail([finding("blocker"), finding("blocker", "issue", "secondary")], failOn), false,
      `absent and secondary mappings are referrals, even rated blocker (fail-on: ${failOn})`);
  }
  const mixed = [finding("blocker", "referred"), asserted("minor")];
  assert.equal(shouldFail(mixed, "serious"), false, "a referred blocker does not lift an asserted minor over serious");
  assert.equal(shouldFail(mixed, "minor"), true, "the asserted minor alone meets minor");
  assert.equal(shouldFail(mixed, "any"), true);
});

/** `ceo`'s wording (#1618), typed here rather than imported, so a change to the module's copy is a change this test sees. */
const RULED = "fail-on counts asserted findings; referrals are listed and never fail the run";
const REHEARSAL2 = new URL("../fixtures/rehearsal2-34767932873-a11ign-result.json", import.meta.url);

test("#1618: the log states the rule as its own line when fail-on is a threshold, and the count line is unchanged", () => {
  const rehearsal2 = JSON.parse(readFileSync(REHEARSAL2, "utf8")) as RunResult;
  const partial = "a11ign: 8 criteria rest on an examination known to be partial -- see the artifact";
  const count = "a11ign: 1 finding(s) (1 referred); fail-on=";
  assert.deepEqual(logLines(rehearsal2, "never"), [partial, `${count}never`], "at never nothing can fail, so no rule line");
  for (const failOn of THRESHOLDS) {
    assert.deepEqual(logLines(rehearsal2, failOn), [partial, `${count}${failOn}`, `a11ign: ${RULED}`]);
  }
});

/** The Action's own entry point, as the Report step runs it: its exit code is the contract a workflow reads. */
function runAction(resultFile: string, failOn: string): { status: number | null; stderr: string } {
  const env = { ...process.env };
  delete env.GITHUB_STEP_SUMMARY;
  const out = spawnSync(process.execPath,
    ["--import", "tsx", fileURLToPath(new URL("./run.ts", import.meta.url)), `--result=${resultFile}`, `--fail-on=${failOn}`],
    { encoding: "utf8", env });
  return { status: out.status, stderr: out.stderr };
}

test("#1618: the Action's exit agrees with its log -- rehearsal 2's referral passes at serious, the asserted control fails", () => {
  const referred = runAction(fileURLToPath(REHEARSAL2), "serious");
  assert.equal(referred.status, 0, referred.stderr);
  assert.ok(referred.stderr.includes(`a11ign: ${RULED}\n`), referred.stderr);
  assert.doesNotMatch(referred.stderr, /failing the check/);

  const dir = mkdtempSync(join(tmpdir(), "fail-on-1618-"));
  try {
    const rehearsal2 = JSON.parse(readFileSync(REHEARSAL2, "utf8")) as RunResult;
    const assertedFile = join(dir, "asserted.json");
    writeFileSync(assertedFile, JSON.stringify({ ...rehearsal2, verdict: { ...rehearsal2.verdict,
      findings: rehearsal2.verdict.findings.map((f) => ({ ...f, mapping: "conformance" })) } }));
    const control = runAction(assertedFile, "serious");
    assert.equal(control.status, 1, control.stderr);
    assert.ok(control.stderr.includes(`a11ign: ${RULED}\n`), control.stderr);
    assert.ok(control.stderr.includes("a11ign: failing the check — asserted findings met the serious threshold.\n"), control.stderr);
    const unset = runAction(assertedFile, "never");
    assert.equal(unset.status, 0, unset.stderr);
    assert.ok(!unset.stderr.includes(RULED), "at never the rule cannot decide the exit, so the log does not state it");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const normalised = (text: string): string => text.replace(/[*`]/g, "").replace(/\s+/g, " ");

test("#1618: the fail-on input's description and the Action guide each state the rule in ceo's words", () => {
  const action = readFileSync(new URL("../../../../action.yml", import.meta.url), "utf8");
  const block = /^ {2}fail-on:\n([\s\S]*?)^ {4}required:/m.exec(action)?.[1] ?? "";
  assert.match(block, /never \| any \| blocker/, "CONTROL: the fail-on input's block was found, or this reads nothing");
  assert.ok(normalised(block).includes(RULED), `action.yml's fail-on description:\n${block}`);
  const guide = readFileSync(new URL("../../../../docs/github-action.md", import.meta.url), "utf8");
  assert.ok(normalised(guide).includes(RULED), "docs/github-action.md does not state the rule");
});

test("an unknown threshold THROWS rather than defaulting to never failing", () => {
  // A typo in a workflow file must not silently produce a check that always passes. That is the failure
  // nobody notices, because green is exactly what they expected to see.
  assert.throws(() => shouldFail([asserted("blocker")], "srious" as never), /unknown fail-on/);
  assert.throws(() => shouldFail([], "srious" as never), /unknown fail-on/, "with nothing asserted, a typo still throws");
});

test("'not run' and '0 violations' are rendered differently for the rule layer", () => {
  // The single most misleading thing this tool could do is report silence as a clean bill of health.
  const notRun = renderSummary(result({ ruleBased: null }));
  const ranClean = renderSummary(result({ ruleBased: [] }));
  // Note the emphasis: the real line reads "are *unchecked*, not clean", so the pattern has to allow
  // the asterisks. Both assertions here were first written from what I expected the renderer to say
  // rather than from what it does say, and both failed against correct output — which is the cheap
  // version of the mistake that matters, a test asserting something the code never claimed.
  assert.match(notRun, /not run.*\*unchecked\*, not clean/is);
  assert.match(ranClean, /0 violations/);
  assert.doesNotMatch(ranClean, /unchecked/);
});

test("findings are ordered worst-first and quote the announcement", () => {
  const out = renderSummary(result({
    verdict: {
      taskCompletable: false, summary: "s", confidence: 0.9,
      findings: [finding("minor", "least"), finding("blocker", "worst"), finding("moderate", "middle")],
    },
  }));
  assert.ok(out.indexOf("worst") < out.indexOf("middle"), "blocker must precede moderate");
  assert.ok(out.indexOf("middle") < out.indexOf("least"), "moderate must precede minor");
  // The evidence IS the product: a rule scanner can say a control is unnamed; only this can say what a
  // user would actually hear.
  assert.match(out, /`button`/);
});

test("truncation is STATED, never silent", () => {
  const many = Array.from({ length: 25 }, (_, i) => finding("serious", `issue ${i}`));
  const out = renderSummary(result({
    verdict: { taskCompletable: false, summary: "s", findings: many, confidence: 0.9 },
  }), { limit: 5 });
  assert.match(out, /25 lived-experience finding\(s\)/, "the true total must be reported");
  assert.match(out, /and 20 more, omitted/, "a truncated report that looks complete is how a finding gets missed");
});

test("the default (isTaskClaim false) renders a COUNT, never a bare yes/no -- #796's own defect", () => {
  // report.ts's own incident, reproduced here: "**No blocking findings** Yes" printed directly above six
  // SERIOUS findings, because taskCompletable really means "no BLOCKER-severity finding" for the shipped
  // local scorer, and a bare "Yes" reads as "nothing is wrong" to anyone who does not read the table below
  // it. verdictHeadline() in report.ts already made this split; this pins summary.ts to the same one.
  const out = renderSummary(result({
    verdict: {
      taskCompletable: true, summary: "s", confidence: 0.9,
      findings: [finding("serious", "a"), finding("serious", "b")],
    },
  }));
  assert.match(out, /No blocking findings:\*\*\s+none;\s+2 finding\(s\) below that severity/);
  assert.doesNotMatch(out, /\*\*Yes\*\*|\*\*No\*\*|\*\*\s+Yes\b/,
    "a bare yes/no must never appear for a backend whose taskCompletable is not really an answer to a "
    + "question about the task");
  assert.doesNotMatch(out, /complete the task/,
    "the default renderer must not ask a task question the local scorer cannot answer");
});

test("the default (isTaskClaim false) with zero findings at all still reads as a count, not a claim", () => {
  const out = renderSummary(result({
    verdict: { taskCompletable: false, summary: "s", findings: [], confidence: 0.9 },
  }));
  assert.match(out, /No blocking findings:\*\*\s+none$/m);
});

test("an LLM backend CAN state the task verdict, so the option is not decorative", () => {
  // The anthropic/openai judges do read the task and answer it, so the wording is theirs to pass --
  // isTaskClaim: true is what tells this renderer taskCompletable really answers that question.
  const out = renderSummary(result({
    verdict: { taskCompletable: false, summary: "s", findings: [], confidence: 0.9 },
  }), { taskQuestion: "Could a screen-reader user complete the task?", isTaskClaim: true });
  assert.match(out, /complete the task\?\*\*\s+\*\*No\*\*/);
});

test("pipes and newlines in a finding cannot break the table", () => {
  // NVDA announcements contain commas and, on some pages, characters that would end a Markdown cell.
  const out = renderSummary(result({
    verdict: {
      taskCompletable: true, summary: "s", confidence: 0.9,
      findings: [{ ...finding("serious"), issue: "a | b", evidence: "line one\nline two" }],
    },
  }));
  assert.match(out, /a \\\| b/, "a pipe must be escaped");
  assert.doesNotMatch(out.split("| 🔴")[1] ?? "", /\n.*line two/, "a newline must not split the row");
});

test("the marker is emitted so a PR comment can be UPDATED rather than duplicated", () => {
  const out = renderSummary(result(), { marker: "a11ign" });
  assert.ok(out.startsWith("<!-- a11ign -->"), "the marker must be findable at the top");
  assert.doesNotMatch(renderSummary(result()), /<!--/, "and absent when not asked for");
});

test("an empty findings list says so rather than rendering an empty table", () => {
  assert.match(renderSummary(result()), /No lived-experience findings/);
});

test("an ABSTAINED verdict does not render the clean-page headline (2026-W40, run 37134253796)", () => {
  // gov.uk: nearest training similarity 0.6476 against a 0.6557 floor, zero findings, `taskCompletable` true. The summary
  // sentence said NOT scored, and the bold line under it said "No lived-experience findings".
  const abstained = {
    taskCompletable: true, confidence: 0, findings: [], abstained: true,
    summary: "This page is unlike anything the trained scorer was validated on, so it was NOT scored. These criteria are unchecked, not clean.",
  };
  for (const isTaskClaim of [false, true]) {
    const out = renderSummary(result({ verdict: abstained }), { isTaskClaim });
    assert.match(out, /\*\*Not scored: no lived-experience verdict for this page\.\*\*/);
    assert.match(out, /nothing was assessed, not that nothing was found/);
    assert.doesNotMatch(out, /No lived-experience findings/, "the clean-page headline must not appear");
    assert.doesNotMatch(out, /No blocking findings:\*\* none/, "nor a blocker count of none");
    assert.doesNotMatch(out, /\*\*Yes\b|\*\* Yes/, "nor a task answer built from a constant");
  }
  // The positive control: the same empty list WITHOUT abstention is still the real clean read.
  assert.match(renderSummary(result({ verdict: { ...abstained, abstained: false } })), /No lived-experience findings/);
});

test("an UNVERIFIED capture reports no findings at all", () => {
  // On gov.uk the capture read Edge's image-magnifier overlay ("Image Magnify, document"), the retry fired
  // three times and warned — and the run still reported a 4.1.2 finding about the browser's own Zoom In and
  // Rotate buttons, as though the site were at fault. A stderr warning is not a signal; the verdict has to
  // travel with the result and be honoured.
  //
  // Blaming a page for its browser is worse than saying nothing, so nothing is what gets said.
  const out = renderSummary(result({
    captureVerified: false,
    verdict: {
      taskCompletable: false, summary: "s", confidence: 0.9,
      findings: [{ ...finding("serious"), issue: "Zoom In, button", evidence: "Rotate, button" }],
    },
  }));
  assert.match(out, /could not read this page/i);
  assert.match(out, /No findings are reported/i);
  assert.doesNotMatch(out, /Rotate, button/, "a chrome finding must not reach the reader");
  assert.doesNotMatch(out, /lived-experience finding\(s\)/, "no findings table at all");
});

test("a verified capture is unaffected, and so is one that never reported verification", () => {
  // `captureVerified` is optional: an older result, or a caller that does not set it, must not be treated
  // as unverified — that would suppress every finding from anything that predates the field.
  assert.match(renderSummary(result({ captureVerified: true })), /what a screen reader actually experienced/);
  assert.match(renderSummary(result()), /what a screen reader actually experienced/);
});

test("a capture held inside a consent modal is explained as such, not as browser chrome", () => {
  // theregister.com: the page exposes 463 headings and the sweep reached 1, because the consent dialog
  // traps focus. Telling that team their page "read browser chrome" sends them hunting in the wrong place
  // — the cause is a modal inside their own page, and the fix is theirs.
  const out = renderSummary(result({
    captureVerified: false,
    captureUnverifiedReason: "contained",
    verdict: { taskCompletable: false, summary: "s", confidence: 0.9, findings: [finding("serious", "Accept-additional-cookies-button-unnamed")] },
  }));
  assert.match(out, /reached almost none of this page/i);
  assert.match(out, /consent/i);
  // A11-1244: a sealing dialog that takes no focus is refused too, so nothing may say the dialog was what was read.
  assert.match(out, /of any size, is refused\./);
  assert.match(out, /what we captured does not describe your content/);
  assert.match(out, /would not be about your page/);
  assert.doesNotMatch(out, /read from inside|describes? the dialog/);
  // A11-955: a sealed dialog is refused on a page of any size, so nothing may be claimed about how many headings it has.
  assert.doesNotMatch(out, /many headings/i);
  assert.doesNotMatch(out, /did not contain the page's own title/i, "that is the OTHER failure");
  // A distinctive title, because the explanatory prose now legitimately contains the words "consent
  // dialog" — asserting on those could not tell the finding from the explanation.
  assert.doesNotMatch(out, /Accept-additional-cookies-button-unnamed/, "the finding itself must still not be shown");
  assert.doesNotMatch(out, /lived-experience finding\(s\)/, "no findings table at all");
});

test("the original wrong-content wording survives for results that carry no reason", () => {
  // Older results have no `captureUnverifiedReason`. They must keep the explanation they always had
  // rather than silently acquiring the consent-dialog one.
  const out = renderSummary(result({ captureVerified: false }));
  assert.match(out, /did not contain the page's own title/i);
});

/**
 * THE PR COMMENT COULD NOT SAY "cantTell", and it is the most public thing this tool produces.
 *
 * `cli.ts --json` has emitted `outcomes` all along; `RunResult` did not declare the field, so this
 * renderer dropped it. A page where six of the ten covered criteria came back undetermined rendered
 * identically to one where all ten passed — an empty findings table under a bold "No blocking findings".
 * The CLI report prints the tally with "Neither is clean"; this could not.
 */
const withOutcomes = (outcomes: { criterion: string; outcome: string; reason: string; assessor?: string }[]) => ({
  url: "https://example.com", task: "Book a ticket", screenReader: "NVDA 2026.1",
  ruleBased: [], verdict: { taskCompletable: true, summary: "", findings: [], confidence: 1 },
  outcomes,
}) as never;

test("UNDETERMINED CRITERIA ARE STATED, not left to an empty findings table", () => {
  const md = renderSummary(withOutcomes([
    { criterion: "1.3.1", outcome: "cantTell", reason: "the landmark sweep was short" },
    { criterion: "2.4.4", outcome: "cantTell", reason: "the link sweep was short" },
    { criterion: "1.4.3", outcome: "untested", reason: "no assessor covers it" },
    { criterion: "4.1.2", outcome: "passed", reason: "examined in full" },
  ]));
  assert.match(md, /Not determined/);
  assert.match(md, /2 criteria we cover were referred/);
  assert.match(md, /1 are not covered/);
  assert.match(md, /Neither is a pass/, "the caveat is the point, not the numbers");
});

/**
 * #254: `summary.ts` renders on a STRANGER'S pull request -- no legend, no chance to ask, and worse than
 * #242's `report.ts` instance (which at least reaches someone who ran the CLI and can scroll up to one).
 * `cantTell` is ACT's own vocabulary term; a reviewer who has never read the ACT spec reads it as a typo
 * or an accusation. Uses #242's own wording (`ceo`'s ruling, PR #252) -- "referred" -- and unlike
 * report.ts's legend, the ACT term does not appear at all here, since there is no legend to house even
 * one parenthetical mention.
 */
test("#254: the rendered comment never contains the raw ACT token `cantTell`", () => {
  const md = renderSummary(withOutcomes([
    { criterion: "1.3.1", outcome: "cantTell", reason: "the landmark sweep was short" },
    { criterion: "1.4.3", outcome: "untested", reason: "no assessor covers it" },
  ]));
  assert.doesNotMatch(md, /\bcantTell\b/,
    "a stranger with no legend must never meet ACT's own machine vocabulary term");
  assert.match(md, /referred/, "the count must still be stated in words a reviewer can read -- silence "
    + "is not the fix, per this row's own acceptance");
});

test("AN OLDER RESULT WITH NO OUTCOMES SAYS NOTHING, rather than a tally of zeroes", () => {
  // Absent must not render as "0 undetermined". That would turn "we did not record this" into "nothing
  // was undetermined" — the substitution this entire file exists to prevent.
  const md = renderSummary({
    url: "https://example.com", task: "t", screenReader: "NVDA", ruleBased: [],
    verdict: { taskCompletable: true, summary: "", findings: [], confidence: 1 },
  } as never);
  assert.doesNotMatch(md, /Not determined/);
});

/**
 * #1387: A CAPTURE THAT SPANS MORE THAN ONE DOCUMENT SAYS SO ON THE REPORT, not only in the JSON.
 *
 * Rehearsals 3 and 5 ran the documented page and task. The probe submitted W3C's search form and followed a
 * link, and the result's conformance Requirement 2 said "THIS CAPTURE NAMED MORE THAN ONE DOCUMENT" -- which
 * the job summary never showed, so the outside user found it only by opening the artifact.
 *
 * The sentence is taken from `@a11ign/evidence`'s real `conformanceScope`, never retyped: if its wording
 * changes, the positive control below goes red here rather than the summary quietly going silent.
 */
const SENTENCE = /THIS CAPTURE NAMED MORE THAN ONE DOCUMENT.*?more than one page\./;

/** Conformance as the producer writes it, for a capture whose title marks read `titles` in order. */
function conformanceFor(titles: string[]): NonNullable<RunResult["conformance"]> {
  const diagnostics = titles.map((title) => ({ event: "titleSource", title, source: "document" }));
  return conformanceScope({
    assessedCriteria: [], screenReader: "NVDA", ruleLayerRan: true,
    documentIdentity: documentIdentity({ diagnostics } as never),
  });
}

const producerSentence = (conformance: NonNullable<RunResult["conformance"]>) =>
  conformance.map((requirement) => requirement.limitation.match(SENTENCE)?.[0]).find(Boolean);

test("#1387: a capture that named two documents LEADS the summary with the producer's own sentence", () => {
  const conformance = conformanceFor(["Search | WAI", "How to Change Text Size | WAI"]);
  const sentence = producerSentence(conformance);
  assert.ok(sentence, "the positive control: the producer writes the sentence for two titles");
  const out = renderSummary(result({ conformance }));
  assert.ok(out.includes(sentence), `the summary must carry the sentence: ${out}`);
  assert.ok(out.indexOf(sentence) < out.indexOf("## a11ign"), "near the top: before the summary's own heading");
});

test("#1387: one stable document renders no such lead -- the control for the absence", () => {
  const conformance = conformanceFor(["Search | WAI", "Search | WAI"]);
  assert.equal(producerSentence(conformance), undefined, "one title is one document, so the producer is silent");
  assert.doesNotMatch(renderSummary(result({ conformance })), /more than one document/i);
  assert.doesNotMatch(renderSummary(result()), /more than one document/i, "and a result with no conformance says nothing");
});

/**
 * #1387 ACCEPTANCE: rehearsal 3's real `a11ign-result.json` (run 34774183433, committed verbatim under `fixtures/`),
 * which named "Search Web Accessibility Initiative (WAI) W 3C" then "How to Change Text Size or Colors …".
 */
test("#1387: rehearsal 3's real result leads its summary AND its log with the two documents", () => {
  const file = new URL("../fixtures/rehearsal3-34774183433-a11ign-result.json", import.meta.url);
  const rehearsal3 = JSON.parse(readFileSync(file, "utf8")) as RunResult;
  const out = renderSummary(rehearsal3);
  const heading = out.indexOf("## a11ign");
  for (const title of ["Search Web Accessibility Initiative (WAI) W 3C", "How to Change Text Size or Colors"]) {
    assert.ok(out.indexOf(title) !== -1 && out.indexOf(title) < heading, `${title} must be named above the heading`);
  }
  const [first] = logLines(rehearsal3, "never");
  assert.match(first, /more than one document/i, "the log is what a reader sees without opening the summary");
});

/**
 * #3293, weekly review W40: run 37134253796 on `https://www.gov.uk/`. The transcript is the home page, but the default
 * `probe-forms` submitted the search form (`navigatedOnSubmit` to `/search/all`) and the one title mark was read after
 * it ("Search - GOV dot UK"), so every component had a single value and the sentence above stayed silent over
 * evidence from two pages. The capture below has that run's shape; the sentence comes from the real producer.
 */
const govUkRun = {
  diagnostics: [
    { event: "domCensus", targetUrl: "https://www.gov.uk/", targetMatch: "matched", formField: 4 },
    { event: "titleSource", title: "Search - GOV dot UK", source: "spoken" },
  ],
  interaction: { navigatedOnSubmit: {
    checked: true, navigated: true, from: "https://www.gov.uk/search/all?keywords=", to: "https://www.gov.uk/search/all?" } },
};

test("#3293: a run whose probe submitted the search form leads its summary AND its log with the two documents", () => {
  const conformance = conformanceScope({
    assessedCriteria: [], screenReader: "NVDA", ruleLayerRan: true, documentIdentity: documentIdentity(govUkRun as never),
  });
  const sentence = producerSentence(conformance);
  assert.ok(sentence, "the positive control: the producer writes the sentence for this run's shape");
  assert.match(sentence, /https:\/\/www\.gov\.uk\/search\/all/, "and names the page the submit went to");
  const gov = result({ conformance });
  assert.ok(renderSummary(gov).includes(sentence), "the comment carries it");
  assert.match(logLines(gov, "never")[0], /more than one document/i, "and so does the log");
});

/**
 * #3617, weekly review W41 (run 37273212707, `sqlite-docs` and `python-org`): AN ASSERTED FINDING'S ROW MUST LET A READER FIND
 * THE CONTROL. 4.1.2 was asserted on evidence `edit` (sqlite) and `main landmark, section, edit` (python.org), and from the
 * finding alone nobody could say which of a page's inputs it was, nor, on python.org's two-document capture, which page.
 *
 * What the result can honestly say is where in ITSELF the entry sits: the sweep walks controls and PRESSES them (a submit moves
 * the document mid-walk), and an entry records no document, so the row names the JSON path, the neighbours, every identical
 * entry, and that the capture does not record which of its documents the control was read on. The spanned conformance is the
 * real producer's, on the gov.uk shape above.
 */
const spannedConformance = () => conformanceScope({
  assessedCriteria: [], screenReader: "NVDA", ruleLayerRan: true, documentIdentity: documentIdentity(govUkRun as never),
});
const unnamedEdit = (evidence: string): RunFinding => ({
  issue: "Control announced with a role but no accessible name", wcag: "4.1.2 Name, Role, Value",
  severity: "serious", evidence, confidence: 1, mapping: "conformance",
});
/** `split("|")` of a four-cell row: the four cells and the two edges. */
const PIECES_OF_A_FOUR_CELL_ROW = 6;
const rowFor = (out: string, evidence: string): string => {
  const rows = out.split("\n").filter((line) => line.startsWith("|") && line.includes(`\`${evidence}\``));
  assert.equal(rows.length, 1, `exactly one table row quotes ${evidence}: ${out}`);
  return rows[0];
};
const w41 = (over: Partial<RunResult> = {}) => result({
  conformance: spannedConformance(),
  transcript: ["heading, level 1, SQLite Documentation", "section, combo box, collapsed, Search Documentation, edit, , button, Go"],
  structure: { formFields: ["Search Documentation, edit", "edit", "Go, button", "edit"] },
  verdict: { taskCompletable: true, summary: "A summary.", findings: [unnamedEdit("edit")], confidence: 0.9 },
  ...over,
});

test("#3617: an asserted finding read from the form-field sweep names its entries, neighbours and that no document is recorded", () => {
  assert.ok(producerSentence(spannedConformance()), "the positive control: the producer says this capture spans documents");
  const row = rowFor(renderSummary(w41()), "edit");
  assert.match(row, /structure\.formFields\[1\]/, "the first entry that reads exactly this");
  assert.match(row, /structure\.formFields\[3\]/, "and the second: the finding stands for BOTH, as sqlite's two inputs do");
  assert.match(row, /after `Search Documentation, edit`, before `Go, button`/, "the neighbours that say which control");
  assert.match(row, /not a line of the transcript/i, "the sweep and the transcript are different channels");
  assert.match(row, /does not record which/i, "the document is stated as UNKNOWN, never guessed");
});

test("#3617: an asserted finding read from the transcript names its index, and a single document claims nothing about documents", () => {
  const line = "section, combo box, collapsed, Search Documentation, edit, , button, Go";
  const one = w41({ conformance: undefined, structure: undefined,
    verdict: { taskCompletable: true, summary: "A summary.", findings: [unnamedEdit(line)], confidence: 0.9 } });
  const row = rowFor(renderSummary(one), line);
  assert.match(row, /transcript\[1\]/);
  assert.match(row, /after `heading, level 1, SQLite Documentation`/);
  assert.doesNotMatch(row, /more than one document|does not record/i, "one document, so there is no document to say is unrecorded");
});

test("#3617: a referral's row is unchanged, and an entry found nowhere on one document invents no place", () => {
  const referred = { ...unnamedEdit("edit"), mapping: "secondary" as const };
  const referral = renderSummary(w41({ verdict: { taskCompletable: true, summary: "A summary.", findings: [referred], confidence: 0.9 } }));
  assert.doesNotMatch(rowFor(referral, "edit"), /formFields|transcript\[|more than one document/i, "scoped to ASSERTIONS, the one thing a person acts on");
  const nowhere = renderSummary(w41({ conformance: undefined, structure: undefined,
    verdict: { taskCompletable: true, summary: "A summary.", findings: [unnamedEdit("edit")], confidence: 0.9 } }));
  assert.equal(rowFor(nowhere, "edit").split("|").length, PIECES_OF_A_FOUR_CELL_ROW, "four cells and the table's two edges, nothing appended");
  assert.doesNotMatch(rowFor(nowhere, "edit"), /formFields|transcript\[|more than one document/i);
});

/** python-org's shape in run 37273212707: the sweep pressed a submit at entry 0, and the run's submit moved the document. */
const submitAt = (control: string, over: object = {}) => ({
  formChanges: [{ control, kind: "submit", after: "", baselineQuiet: true, baselineWaitedMs: 300 }],
  navigatedOnSubmit: { checked: true, navigated: true, from: "https://example.com/", to: "https://example.com/search/?q=", ...over },
});

test("#3617: an entry read AFTER a submit that moved the document says it MAY have been read on either, and never which", () => {
  const out = renderSummary(w41({ structure: { formFields: ["Go, button", "edit"] }, interaction: submitAt("Go, button") as never }));
  const row = rowFor(out, "edit");
  assert.match(row, /pressed a submit at `structure\.formFields\[0\]`/);
  assert.match(row, /from `https:\/\/example\.com\/` to `https:\/\/example\.com\/search\/\?q=`, so it may have been read on either/);
  assert.doesNotMatch(row, /was read on (the )?(first|second|search)/i, "it never picks one");
});

test("#3617: no such sentence when the submit came LATER in the list, did not move the document, or was never pressed", () => {
  const control = { structure: { formFields: ["Go, button", "edit"] }, interaction: submitAt("Go, button") as never };
  assert.match(rowFor(renderSummary(w41(control)), "edit"), /pressed a submit/, "the positive control: this shape says it");
  const later = w41({ structure: { formFields: ["edit", "Go, button"] }, interaction: submitAt("Go, button") as never });
  assert.doesNotMatch(rowFor(renderSummary(later), "edit"), /pressed a submit/, "pressed after this entry, so it cannot have followed it");
  const stayed = w41({ ...control, interaction: submitAt("Go, button", { navigated: false }) as never });
  assert.doesNotMatch(rowFor(renderSummary(stayed), "edit"), /pressed a submit/, "a submit that stayed put moved nothing");
  assert.match(rowFor(renderSummary(stayed), "edit"), /does not record which/, "and the document is still stated as unrecorded");
  assert.doesNotMatch(rowFor(renderSummary(w41()), "edit"), /pressed a submit/, "no submit recorded, none claimed");
});

test("#3617: a neighbour containing a pipe or a backtick cannot break the table row", () => {
  const out = renderSummary(w41({ structure: { formFields: ["Sort | Filter `x`, combo box", "edit"] } }));
  const row = rowFor(out, "edit");
  assert.match(row, /structure\.formFields\[1\]/, "the positive control: the entry is located, so there is a note to break the row with");
  assert.equal(row.replace(/\\\|/g, "").split("|").length, PIECES_OF_A_FOUR_CELL_ROW, `the pipe is escaped and the row stays four cells: ${row}`);
  assert.ok(!row.includes("`x`"), "the backtick is neutralised, as the pressed list does");
});

/**
 * #3295: AN INCOMPLETE EXAMINATION AND AN ABSTENTION BOUND THE COUNT, so the log says so before it.
 *
 * Weekly review W40 (run 37134253796, gov.uk): the result's `conformance` said "Examination was INCOMPLETE" and the
 * scorer abstained on every criterion, and the log read `0 finding(s) (none)` -- a clean zero to a CI-only reader.
 * The conformance is built by the real producer, never retyped, so a reworded sentence fails here.
 */
const incompleteConformance = () => conformanceScope({
  assessedCriteria: [], screenReader: "NVDA", ruleLayerRan: true,
  sweeps: [{ type: "focusOrder", stop: "cap" }] as never,
});

test("#3295: an INCOMPLETE Full-pages entry prints a bounding line before the count", () => {
  const conformance = incompleteConformance();
  assert.ok(conformance.some((r) => /Examination was INCOMPLETE/.test(r.limitation)), "the positive control: the producer says it");
  const lines = logLines(result({ conformance }), "never");
  assert.equal(lines.length, 2, lines.join("\n"));
  assert.match(lines[0], /examination INCOMPLETE.*focusOrder \(cap/);
  assert.match(lines[1], /^a11ign: 0 finding\(s\)/, "the count stays the last line");
});

test("#3295: an abstention prints a bounding line before the count", () => {
  const abstaining = result({ verdict: { ...result().verdict, abstained: true } });
  const lines = logLines(abstaining, "never");
  assert.equal(lines.length, 2, lines.join("\n"));
  assert.match(lines[0], /ABSTAINED/);
  assert.match(lines[1], /^a11ign: 0 finding\(s\)/);
});

test("#3295: a complete examination that did not abstain adds no line -- the control for the absence", () => {
  const complete = conformanceScope({ assessedCriteria: [], screenReader: "NVDA", ruleLayerRan: true });
  assert.ok(!complete.some((r) => /INCOMPLETE/.test(r.limitation)), "the producer is silent for a complete examination");
  const lines = logLines(result({ conformance: complete, verdict: { ...result().verdict, abstained: false } }), "never");
  assert.equal(lines.length, 1, lines.join("\n"));
});

/**
 * #1563: AN EXAMINATION KNOWN TO BE PARTIAL IS COUNTED IN THE LOG AND THE SUMMARY, not only in the JSON.
 *
 * Rehearsal 2's real result carries eight `cantTell` reasons saying the examination was partial, and its log read
 * `a11ign: 1 finding(s) (1 serious)` with no word of them. The sentences come from `@a11ign/judge`'s real
 * `criterionOutcomes`, never retyped: if the producer's wording changes, the positive control goes red here rather
 * than the count going quietly to zero.
 */
const outcomesFrom = (over: Partial<Parameters<typeof criterionOutcomes>[0]>) =>
  criterionOutcomes({ capture: {} as never, findings: [], ...over });

test("#1563: both of the producer's partial-examination sentences are counted", () => {
  // A link sweep that ended having reached less than the census, and a formField sweep that stopped before the page.
  const outcomes = outcomesFrom({ completeness: { link: "elsewhere" }, truncatedSweeps: [{ type: "formField" }] });
  const held = outcomes.find((o) => o.criterion === "2.4.4")!;
  const stopped = outcomes.find((o) => o.criterion === "3.3.2")!;
  assert.equal(held.outcome, "cantTell", held.reason);
  assert.equal(stopped.outcome, "cantTell", stopped.reason);
  assert.notEqual(held.reason, stopped.reason, "the two producer sentences, not one of them twice");
  assert.equal(partialExaminationCount([held]), 1, `the held sweep's sentence: ${held.reason}`);
  assert.equal(partialExaminationCount([stopped]), 1, `the stopped sweep's sentence: ${stopped.reason}`);
});

test("#1563: the producer's OTHER undetermined reasons are not counted -- the control for the absence", () => {
  const outcomes = outcomesFrom({
    ruleLayer: { "1.4.3": { verdict: "clean", rules: [] } }, abstained: false,
    notExamined: { control: "YouTube Home, link", channels: ["link"] },
  });
  const undetermined = outcomes.filter((o) => o.outcome === "cantTell");
  assert.ok(undetermined.length >= 2, "the population is not empty: the rule layer's and the left-site reasons");
  assert.equal(partialExaminationCount(outcomes), 0, undetermined.map((o) => o.reason).join("\n"));
  const result = withOutcomes(outcomes);
  assert.equal(logLines(result, "never").length, 1, "no partial line in the log");
  assert.doesNotMatch(renderSummary(result), /known to be partial/);
  assert.equal(partialExaminationCount(undefined), 0, "and a result with no outcomes counts nothing");
});

/**
 * #1563 ACCEPTANCE: rehearsal 2's real `a11ign-result.json` (run 34767932873, committed verbatim under `fixtures/`):
 * 55 outcomes, 19 referred, 8 of them resting on an examination known to be partial.
 */
/** Every WCAG 2.2 A/AA success criterion gets an outcome, so a whole result carries this many. */
const WCAG_22_AA_CRITERIA = 55;

test("#1563: rehearsal 2's real result counts its eight partial criteria in the log AND the summary", () => {
  const file = new URL("../fixtures/rehearsal2-34767932873-a11ign-result.json", import.meta.url);
  const rehearsal2 = JSON.parse(readFileSync(file, "utf8")) as RunResult;
  assert.equal(rehearsal2.outcomes?.length, WCAG_22_AA_CRITERIA, "the fixture as committed");
  // #1366 MOVED THE SECOND LINE: rehearsal 2's one finding is mapped `secondary` (its 2.4.2 outcome is `cantTell`),
  // so it is counted as a referral, never as "1 serious" -- the reading the rehearsal's reader took as a failure.
  assert.deepEqual(logLines(rehearsal2, "never"), [
    "a11ign: 8 criteria rest on an examination known to be partial -- see the artifact",
    "a11ign: 1 finding(s) (1 referred); fail-on=never",
  ]);
  const md = renderSummary(rehearsal2);
  assert.match(md, /\*\*Not determined:\*\* 19 criteria we cover were referred/);
  assert.match(md, /\*\*8 of the referred criteria rest on an examination known to be partial:\*\*/);
});

// #4091: the WCAG 2.2 criteria rehearsal 3 records `untested` (2.5.7, 3.2.6, 3.3.7, 3.3.8 and, by its own outcomes, 2.4.11) are named in the summary, not only counted.
const REHEARSAL3 = new URL("../fixtures/rehearsal3-34774183433-a11ign-result.json", import.meta.url);
const rehearsal3 = (): RunResult => JSON.parse(readFileSync(REHEARSAL3, "utf8")) as RunResult;
const NEW_IN_22_UNTESTED = ["2.4.11 Focus Not Obscured (Minimum)", "2.5.7 Dragging Movements", "3.2.6 Consistent Help", "3.3.7 Redundant Entry",
  "3.3.8 Accessible Authentication (Minimum)"];
const notCoveredLine = (md: string) => md.split("\n").find((line) => line.includes("Not covered, and new in WCAG 2.2 AA"));
const assessedAs = (result: RunResult, criteria: string[]): RunResult => ({
  ...result,
  outcomes: result.outcomes?.map((o) => criteria.includes(o.criterion) ? { ...o, outcome: "passed" } : o),
});

test("#4091: the summary names the untested WCAG 2.2 criteria of rehearsal 3 (the row's four, plus 2.4.11 which the run also records untested), by number and name", () => {
  const line = notCoveredLine(renderSummary(rehearsal3()));
  assert.ok(line, "no 'Not covered' line for a run with four untested 2.2 criteria");
  for (const criterion of NEW_IN_22_UNTESTED) assert.ok(line.includes(criterion), `${criterion} missing from: ${line}`);
  assert.doesNotMatch(line, /2\.5\.8/, "2.5.8 reads cantTell in that run, so it was assessed and is not uncovered");
});

test("#4091 control: a criterion rewritten to an assessed outcome leaves the summary's list, and the others stay", () => {
  const line = notCoveredLine(renderSummary(assessedAs(rehearsal3(), ["3.3.8"])));
  assert.ok(line);
  assert.doesNotMatch(line, /3\.3\.8/);
  for (const criterion of NEW_IN_22_UNTESTED.filter((c) => !c.startsWith("3.3.8"))) assert.ok(line.includes(criterion));
  assert.equal(notCoveredLine(renderSummary(assessedAs(rehearsal3(), ["2.4.11", "2.5.7", "3.2.6", "3.3.7", "3.3.8"]))), undefined,
    "with none of the 2.2 criteria untested there is no line at all");
});

test("#4091: a result with no outcomes prints no 'Not covered' line", () => {
  assert.equal(notCoveredLine(renderSummary({ ...rehearsal3(), outcomes: undefined })), undefined);
});

test("#4091: an untested criterion that is NOT new in WCAG 2.2 is not listed", () => {
  const md = renderSummary(withOutcomes([{ criterion: "1.4.3", outcome: "untested", reason: "no assessor covers it" }]));
  assert.equal(notCoveredLine(md), undefined);
  assert.match(md, /1 are not covered by any assessor/, "the existing count wording is unchanged");
});

test("a run where everything WAS determined adds no noise", () => {
  const md = renderSummary(withOutcomes([
    { criterion: "4.1.2", outcome: "passed", reason: "examined in full" },
    { criterion: "1.1.1", outcome: "inapplicable", reason: "no images" },
  ]));
  assert.doesNotMatch(md, /Not determined/);
});

// #1388: rehearsal 3's committed artifact, read in place: its three axe findings all sit inside the embedded YouTube player
// on w3.org/WAI (targets ["iframe", …]), and the result records no frame origin.
const rehearsal3Rules = (): RunResult => JSON.parse(readFileSync(
  new URL("../fixtures/rehearsal3-34774183433-a11ign-result.json", import.meta.url), "utf8")) as RunResult;
const ruleRow = (rule: string, target: unknown[]) =>
  ({ impact: "serious", wcag: ["4.1.2"], rule, help: `${rule} help`, nodes: [{ target }] });
const ruleLayer = (out: string): string => out.slice(out.indexOf("**Rule layer (axe-core)"));
/** The three axe findings on rehearsal 3's committed artifact, every one inside the YouTube player's frame (measured). */
const REHEARSAL3_FRAME_ROWS = 3;

test("#1388: rehearsal 3's frame-hosted axe findings are counted, marked and caveated as inside a frame", () => {
  const out = ruleLayer(renderSummary(rehearsal3Rules()));
  const n = REHEARSAL3_FRAME_ROWS;
  assert.match(out, new RegExp(`^\\*\\*Rule layer \\(axe-core\\): ${n} violation\\(s\\), ${n} inside a frame\\*\\*`));
  assert.equal(out.split("\n").filter((line) => line.includes("_(in a frame; origin not examined)_")).length, n,
    "every frame row is marked");
  assert.match(out, /A row marked \*\*in a frame\*\* concerns content inside an embedded frame/);
  assert.match(out, /may be third-party content/, "it says MAY be: the result records a frame, never whose");
});

test("#1388: a top-level axe finding renders unmarked, with no split count and no caveat", () => {
  const out = ruleLayer(renderSummary(result({ ruleBased: [ruleRow("color-contrast", ["#main > p"])] })));
  assert.match(out, /^\*\*Rule layer \(axe-core\): 1 violation\(s\)\*\*/);
  assert.doesNotMatch(out, /in a frame/);
});

test("#1388: a mixed table splits the count and marks only the frame row", () => {
  const out = ruleLayer(renderSummary(result({ ruleBased: [
    ruleRow("button-name", ["iframe", ".player"]), ruleRow("color-contrast", ["#main > p"]),
  ] })));
  assert.match(out, /^\*\*Rule layer \(axe-core\): 2 violation\(s\), 1 inside a frame\*\*/);
  const rows = out.split("\n").filter((line) => line.startsWith("| serious"));
  assert.deepEqual(rows.map((line) => line.includes("in a frame")), [true, false]);
  assert.match(out, /A row marked \*\*in a frame\*\*/);
});

test("#1388: a shadow-DOM target is one element, not a frame, and is not marked", () => {
  const out = ruleLayer(renderSummary(result({ ruleBased: [ruleRow("label", [["#host", "input"]])] })));
  assert.match(out, /^\*\*Rule layer \(axe-core\): 1 violation\(s\)\*\*/);
  assert.doesNotMatch(out, /in a frame/);
});

test("#1388: a row with no nodes (an older result) cannot be told, and is not marked", () => {
  const out = ruleLayer(renderSummary(result({ ruleBased: [{ impact: "minor", wcag: [], rule: "region", help: "h" }] })));
  assert.doesNotMatch(out, /in a frame/);
});

// --- #1391: a state change announced correctly is shown as evidence observed, never as a pass ---

/** A real capture's pair: the tutorial disclosure the lab's eval corpus records as GOOD. */
const DISCLOSURE_GOOD = (() => {
  const file = new URL("../../../judge/src/fitness/fixtures/tutorials/disclosure-good.json", import.meta.url);
  const [pair] = (JSON.parse(readFileSync(file, "utf8")) as { interaction: { stateChanges: { control: string; after: string }[] } })
    .interaction.stateChanges;
  return pair;
})();

test("#1391: an observed state change is shown with BOTH announcements quoted verbatim", () => {
  assert.equal(DISCLOSURE_GOOD.control, "How do I reset my password?, button, collapsed", "the fixture as committed");
  const md = renderSummary(result(), { stateChangesObserved: [{ ...DISCLOSURE_GOOD, from: "collapsed", to: "expanded" }] });
  assert.match(md, /\*\*Evidence observed: 1 state change\(s\) the screen reader announced after activation\*\*/);
  assert.ok(md.includes(`\`${DISCLOSURE_GOOD.control}\` → \`${DISCLOSURE_GOOD.after}\` (collapsed → expanded)`), md);
});

test("#1391: the section is EVIDENCE, never a pass -- no criterion is named and nothing is said to pass", () => {
  const md = renderSummary(result(), { stateChangesObserved: [{ ...DISCLOSURE_GOOD, from: "collapsed", to: "expanded" }] });
  const section = md.slice(md.indexOf("**Evidence observed"), md.indexOf("</sub>", md.indexOf("**Evidence observed")));
  assert.ok(section.length > 0, "the positive control: the section is there to read");
  assert.doesNotMatch(section, /\b\d\.\d\.\d{1,2}\b|\bpass(ed|es)?\b|conform/i,
    "ADR 0021 gives the rule the right to conclude; one clean control is not a result for the page");
});

test("#1391: no list and an EMPTY list render exactly today's report -- the control for the absence", () => {
  const today = renderSummary(result());
  assert.equal(renderSummary(result(), { stateChangesObserved: [] }), today);
  assert.equal(renderSummary(result(), { stateChangesObserved: undefined }), today);
  assert.doesNotMatch(today, /Evidence observed/);
});

/** Two code spans open and close with four backticks, which split a line into five pieces. */
const PIECES_AROUND_TWO_CODE_SPANS = 5;

test("#1391: a pipe, a newline or a backtick in an announcement cannot break the markdown", () => {
  const md = renderSummary(result(), { stateChangesObserved: [
    { control: "A | B, button,\ncollapsed", after: "A `x` B, button, focused, expanded", from: "collapsed", to: "expanded" },
  ] });
  const line = md.split("\n").find((l) => l.startsWith("- `A")) ?? "";
  assert.ok(line.includes("A \\| B, button, collapsed"), line);
  assert.ok(line.includes("A 'x' B, button, focused, expanded"), line);
  assert.equal(line.split("`").length, PIECES_AROUND_TWO_CODE_SPANS, `exactly two code spans on the line: ${line}`);
});

/**
 * #3297, weekly review W40: the default run submitted gov.uk's search form empty twice and toggled two sort radios,
 * and the comment listed none of it. A non-authenticated run now names what its probes pressed, by control name,
 * under a heading that claims no completeness (the authenticated list is "the whole list"; this one is not).
 */
const rehearsal3Real = () => JSON.parse(
  readFileSync(new URL("../fixtures/rehearsal3-34774183433-a11ign-result.json", import.meta.url), "utf8"),
) as RunResult;
const PRESSED_HEADING = "What this run pressed on its own";
const probed = (formChanges: { control: string; kind?: string; after: string }[], extra: Partial<NonNullable<RunResult["interaction"]>> = {}) =>
  result({ interaction: { formChanges, ...extra } });

test("#3297: rehearsal 3's real result lists the controls its probes pressed, by name, with the verb the probe recorded", () => {
  const real = rehearsal3Real();
  assert.equal(real.pressed, undefined, "the positive control: this is a non-authenticated result");
  assert.ok((real.interaction?.formChanges?.length ?? 0) >= 5, "and it pressed controls");
  const out = renderSummary(real);
  assert.ok(out.includes(PRESSED_HEADING));
  assert.match(out, /- submitted `Submit Search, graphic, button`/);
  assert.match(out, /- followed `Change Text Size or Colors, link`/);
  assert.match(out, /- pressed `Making the Web Accessible, region, Hide Section, –, button, expanded`/);
});

test("#3297: the heading says the probes pressed unprompted, and never claims the authenticated list's completeness", () => {
  const out = renderSummary(probed([{ control: "Search, button", kind: "submit", after: "x" }]));
  assert.match(out, /`probe-forms`, when you set it, submits forms with no valid input/);
  assert.match(out, /`probe-navigation: false` stops the link/);
  assert.ok(!out.includes("set either to"), "probe-forms is off by default, so `false` is not how you stop it");
  assert.ok(!out.includes("presses only what its files name"));
});

const NOT_PROBED = /\*\*Not probed:\*\* no form was submitted \(`probe-forms` is off\), so 3\.3\.1 and 4\.1\.3 were not assessed\. That is not a pass\./;

test("#4089: a run that submitted no form says 3.3.1 and 4.1.3 were NOT assessed, and a probing run does not", () => {
  const change = [{ control: "Search, button", kind: "submit", after: "x" }];
  assert.match(renderSummary(probed([]), { formsProbed: false }), NOT_PROBED);
  assert.match(renderSummary(probed(change), { formsProbed: false }), NOT_PROBED);
  assert.doesNotMatch(renderSummary(probed(change), { formsProbed: true }), /Not probed/);
  // Absent says nothing: an older caller and an authenticated run cannot say, and "not probed" would be a claim.
  assert.doesNotMatch(renderSummary(probed(change)), /Not probed/);
});

test("#4089: the not-probed line is ONE line, placed under the pressed list and above the verdict", () => {
  const out = renderSummary(probed([]), { formsProbed: false });
  assert.equal(out.split("\n").filter((line) => line.includes("Not probed")).length, 1);
  assert.ok(out.indexOf("Not probed") > out.indexOf(PRESSED_HEADING));
  assert.ok(out.indexOf("Not probed") < out.indexOf("Two layers, deliberately"));
});

test("CONTROL: the not-probed line is a function of the flag, so a renderer that ignored it would fail the assertion above", () => {
  assert.deepEqual(notProbedLines(true), []);
  assert.deepEqual(notProbedLines(undefined), []);
  assert.notDeepEqual(notProbedLines(false), []);
});

test("#3297: a submit that left the page says where it went; one that stayed says nothing of the kind", () => {
  const change = [{ control: "Search, button", kind: "submit", after: "x" }];
  const left = renderSummary(probed(change, { navigatedOnSubmit: { checked: true, navigated: true, from: "https://a.test/?q=", to: "https://a.test/search" } }));
  assert.match(left, /A submit took the run from `https:\/\/a\.test\/\?q=` to `https:\/\/a\.test\/search`/);
  const stayed = renderSummary(probed(change, { navigatedOnSubmit: { checked: true, navigated: false } }));
  assert.ok(!stayed.includes("A submit took the run"));
});

test("#3297: past the limit the rest is COUNTED and pointed at, never dropped silently", () => {
  const many = Array.from({ length: 5 }, (_, index) => ({ control: `Control ${index}, button`, kind: "submit", after: "x" }));
  const out = renderSummary(probed(many), { limit: 3 });
  assert.ok(out.includes("Control 2, button") && !out.includes("Control 3, button"));
  assert.match(out, /and 2 more\. The full list is `interaction\.formChanges` in `result-json`/);
});

test("#3297: a run whose probes pressed nothing says so; one with no probe record prints no section -- the control for the absence", () => {
  assert.match(renderSummary(probed([])), /What this run pressed on its own.*\n- nothing pressed/);
  assert.ok(!renderSummary(result()).includes("What this run pressed"));
  assert.ok(!renderSummary(result({ interaction: null })).includes("What this run pressed"));
});

test("#3297: an authenticated result still renders its own `pressed` list, not the probes' list", () => {
  const out = renderSummary(result({ pressed: ["Sign in"], interaction: { formChanges: [{ control: "Search, button", kind: "submit", after: "x" }] } }));
  assert.match(out, /\*\*What this run pressed\*\* \(an authenticated run presses only what its files name\):\n- Sign in/);
  assert.ok(!out.includes(PRESSED_HEADING) && !out.includes("Search, button"));
});

test("#3297: a backtick, pipe or newline in a control name cannot break the markdown, and the same control is listed once", () => {
  const out = renderSummary(probed([
    { control: "Save `draft` | now\nbutton", kind: "submit", after: "x" },
    { control: "Save `draft` | now\nbutton", kind: "submit", after: "x" },
  ]));
  assert.equal(out.split("Save 'draft'").length - 1, 1);
  assert.ok(!/Save 'draft' \| now\nbutton/.test(out));
});

test("#3297: a result holding ONLY stateChanges (a disclosure, no form probe) still lists the disclosure it pressed", () => {
  const out = renderSummary(result({ interaction: { stateChanges: [{ control: "Disclosure, button", after: "open" }] } }));
  assert.match(out, /What this run pressed on its own.*\n- pressed `Disclosure, button`/);
  assert.ok(!out.includes("nothing pressed"));
});

test("#3297: a stateChanges entry is listed beside the form entries, and once when both channels name the control", () => {
  const out = renderSummary(probed(
    [{ control: "Search, button", kind: "submit", after: "x" }, { control: "Hide Section, button", kind: "taskButton", after: "y" }],
    { stateChanges: [{ control: "Hide Section, button", after: "z" }, { control: "Menu, button", after: "open" }] },
  ));
  assert.equal(out.split("`Hide Section, button`").length - 1, 1);
  assert.match(out, /- submitted `Search, button`/);
  assert.match(out, /- pressed `Menu, button`/);
});

test("#3297: a toggle reads as toggled; the limit is exclusive, so exactly `limit` entries say nothing more", () => {
  const toggled = renderSummary(probed([{ control: "Most viewed, radio button", kind: "toggle", after: "x" }]));
  assert.match(toggled, /- toggled `Most viewed, radio button`/);
  const exact = Array.from({ length: 3 }, (_, index) => ({ control: `Control ${index}, button`, kind: "submit", after: "x" }));
  const out = renderSummary(probed(exact), { limit: 3 });
  assert.ok(out.includes("Control 2, button") && !out.includes("more. The full list"));
});

test("#3297: the section stands apart from the line above it (a blank line before the heading)", () => {
  const out = renderSummary(probed([{ control: "Search, button", kind: "submit", after: "x" }]));
  assert.match(out, /\*\*Screen reader:\*\*[^\n]*\n\n\*\*What this run pressed on its own\*\*/);
});

test("#3297: an interaction holding neither channel is no probe record, so no section -- the control for the absence", () => {
  assert.ok(!renderSummary(result({ interaction: {} })).includes("What this run pressed"));
});

/**
 * W41 (#3616): the consumer-check run's `wikipedia-article` job logged `0 finding(s) (none)` while its outcomes held three
 * criteria `failed` by axe-core. The count is the screen-reader layer's alone, so the rule layer gets a line before it.
 */
const RULE_FAILED_LINE = /^a11ign: (\d+) criteri(?:a|on) FAILED by the rule layer \(axe-core\)/;
const axeFailed = (criterion: string) => ({ criterion, outcome: "failed", reason: "axe-core: violated", assessor: "axe-core" });

test("#3616: the log says how many criteria the rule layer failed, before a count that leaves them out", () => {
  const lines = logLines(withOutcomes([axeFailed("1.4.3"), axeFailed("2.4.4"), axeFailed("2.5.8")]), "never");
  assert.equal(lines.length, 2);
  assert.match(lines[0], RULE_FAILED_LINE);
  assert.equal(lines[0].match(RULE_FAILED_LINE)?.[1], "3");
  assert.equal(lines[1], "a11ign: 0 finding(s) (none); fail-on=never", "the count line is unchanged and stays last");
  assert.match(logLines(withOutcomes([axeFailed("1.4.3")]), "never")[0], /^a11ign: 1 criterion FAILED/);
});

test("#3616: a result with no axe-core failure prints no rule-layer line", () => {
  const screenReaderFailed = { criterion: "4.1.2", outcome: "failed", reason: "unnamed control" };
  const axePassed = { criterion: "1.4.3", outcome: "passed", reason: "no violation", assessor: "axe-core" };
  const axeUndetermined = { criterion: "2.4.4", outcome: "cantTell", reason: "?", assessor: "axe-core" };
  for (const outcomes of [undefined, [], [screenReaderFailed, axePassed, axeUndetermined]]) {
    const result = outcomes ? withOutcomes(outcomes) : { ...(withOutcomes([]) as object), outcomes: undefined } as never;
    assert.equal(logLines(result, "never").some((line) => RULE_FAILED_LINE.test(line)), false);
  }
  assert.equal(ruleLayerFailedCount(undefined), 0);
});

/**
 * #3629: THE DOCUMENT THE FORM-FIELD SWEEP BEGAN ON. The worker fingerprints the document at the start of every sweep and
 * `cli.ts --json` now carries those as `sweepStarts`, so the note can say where the sweep BEGAN and keep "may" for what it cannot
 * know: an entry after a pressed submit was read on the page the submit left or the one it reached.
 */
const formFieldStart = (url: string) => ({ sweepStarts: [{ sweep: "link", url: "https://example.com/other" }, { sweep: "formField", url }] });

test("#3629: a result carrying the form-field sweep's start names it beside the existing 'does not record' sentence", () => {
  const row = rowFor(renderSummary(w41(formFieldStart("https://example.com/") as never)), "edit");
  assert.match(row, /form-field sweep began on `https:\/\/example\.com\/`/);
  assert.match(row, /does not record which one this control was read on/, "the existing sentence stays: a start is not the entry's page");
  assert.doesNotMatch(row, /other/, "only the form-field sweep's start, never another sweep's");
});

test("#3629: a result without a start renders exactly as it does today, whether the key is absent, empty or names only other sweeps", () => {
  const today = renderSummary(w41());
  assert.match(rowFor(today, "edit"), /does not record which/, "the positive control: this shape renders the note");
  assert.equal(renderSummary(w41({ sweepStarts: [] } as never)), today);
  assert.equal(renderSummary(w41({ sweepStarts: [{ sweep: "link", url: "https://example.com/" }] } as never)), today);
});

test("#3629: an entry after a pressed submit still says MAY, and the sweep's start does not pick a page for it", () => {
  const after = w41({ ...formFieldStart("https://example.com/"), structure: { formFields: ["Go, button", "edit"] }, interaction: submitAt("Go, button") as never });
  const row = rowFor(renderSummary(after), "edit");
  assert.match(row, /form-field sweep began on `https:\/\/example\.com\/`/);
  assert.match(row, /so it may have been read on either/);
  assert.doesNotMatch(row, /was read on (the )?(first|second|search)/i);
});

test("#3629: no start is named on one document, where there is nothing to be unsure of", () => {
  const one = w41({ ...formFieldStart("https://example.com/"), conformance: undefined });
  assert.doesNotMatch(rowFor(renderSummary(one), "edit"), /began on|more than one document/i);
});

test("#3629: a finding found only in the transcript, or nowhere, is not attributed to the form-field sweep's start", () => {
  const line = "heading, level 1, SQLite Documentation";
  const transcriptOnly = w41({ ...formFieldStart("https://example.com/"), verdict: { taskCompletable: true, summary: "A summary.", findings: [unnamedEdit(line)], confidence: 0.9 } });
  assert.match(rowFor(renderSummary(transcriptOnly), line), /transcript\[0\]/, "the positive control: it is located");
  assert.doesNotMatch(rowFor(renderSummary(transcriptOnly), line), /began on/);
});

/** The capture's own marks as the worker writes them (`markPageState`, #758); only the keys the reader looks at. */
const sweepMark = (label: string, targetUrl: string, over: object = {}) =>
  ({ event: "pageState", beforeProbe: `sweep:${label}`, tookMs: 4, targetUrl, targetMatch: "matched", ...over });

/** What `printJson` writes for a capture carrying `diagnostics`, parsed back as a consumer of `result-json` would. */
function emittedFor(diagnostics: unknown[] | undefined): Record<string, unknown> {
  let written: Record<string, unknown> = {};
  printJson({
    url: "https://example.com/", task: "t", cap: { screenReader: "NVDA", transcript: [], diagnostics } as never,
    verdict: { taskCompletable: true, summary: "", findings: [], confidence: 1 } as never, ruleFindings: null, captureVerified: true,
    conformance: [], outcomes: [], leftSite: null, artifactPath: null,
  }, (value) => { written = JSON.parse(JSON.stringify(value)); });
  return written;
}

test("#3629: --json carries each sweep's starting document, the served origin and path and never the query", () => {
  const out = emittedFor([
    sweepMark("link", "https://example.com/?nonce=abc"),
    sweepMark("formField", "https://example.com/search/?q=secret#frag"),
    { event: "pageState", beforeProbe: "focus", targetUrl: "https://example.com/focus" },
  ]);
  assert.deepEqual(out.sweepStarts, [
    { sweep: "link", url: "https://example.com/" }, { sweep: "formField", url: "https://example.com/search/" },
  ], "the sweep marks only, in order, with the query and fragment dropped");
});

test("#3629: a mark that is no reading is left out, and a capture with none emits no key", () => {
  const readable = sweepMark("link", "https://example.com/");
  assert.ok(emittedFor([readable]).sweepStarts, "the positive control: a readable mark is emitted");
  const unreadable = [
    sweepMark("formField", "https://example.com/x", { targetMatch: "fallback" }),
    sweepMark("heading", "https://example.com/x", { error: "not counted" }),
    sweepMark("landmark", undefined as never),
  ];
  assert.ok(!("sweepStarts" in emittedFor(unreadable)), "fallback target, failed count and no URL: nothing to say");
  assert.ok(!("sweepStarts" in emittedFor(undefined)), "an older capture has no marks, so no key rather than []");
});

test("#3629: end to end, what printJson emits is what renderSummary names", () => {
  const out = emittedFor([sweepMark("formField", "https://example.com/")]);
  const row = rowFor(renderSummary(w41({ sweepStarts: out.sweepStarts } as never)), "edit");
  assert.match(row, /form-field sweep began on `https:\/\/example\.com\/`/);
});

// --- A11-955: the Action's outputs and its evidence pack, read from `action.yml` itself ---
const actionYml = readFileSync(new URL("../../../../action.yml", import.meta.url), "utf8");

/** Run the Report step's own output script over a result, and read what it wrote to `$GITHUB_OUTPUT`. */
function actionOutputs(result: object): Record<string, string> {
  const script = /\n {8}node -e '\n([\s\S]*?)\n {8}' "\$\{\{ steps\.capture\.outputs\.result-json \}\}"/.exec(actionYml)?.[1];
  assert.ok(script, "action.yml no longer holds the output script");
  const dir = mkdtempSync(join(tmpdir(), "a11ign-outputs-"));
  try {
    writeFileSync(join(dir, "result.json"), JSON.stringify(result));
    execFileSync(process.execPath, ["-e", script, join(dir, "result.json")], { env: { GITHUB_OUTPUT: join(dir, "out") } });
    return Object.fromEntries(readFileSync(join(dir, "out"), "utf8").trim().split("\n").map((line) => line.split("=")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const judged = (captureVerified: boolean) => ({ captureVerified, verdict: { taskCompletable: true, findings: [{}, {}] } });

test("the Action's outputs count nothing from a page it could not read", () => {
  assert.deepEqual(actionOutputs(judged(false)), { findings: "0", "task-completable": "false" });
  assert.deepEqual(actionOutputs(judged(true)), { findings: "2", "task-completable": "true" });
  const list = { multiPage: true, pages: [{ status: "captured", results: [judged(true)] }, { status: "captured", results: [judged(false)] }] };
  assert.deepEqual(actionOutputs(list), { findings: "2", "task-completable": "false" });
});

/**
 * The Capture step's own lines from `pack=` to its last output, run under bash as the runner runs them, over a pack an earlier
 * use of the action left behind. A stub `node` stands in for the CLI, writing a pack only when `writes` says so.
 */
function captureStepOverAStalePack({ writes }: { writes: boolean }): { outputs: string; pack: string | null } {
  const step = /\n {8}pack="\$RUNNER_TEMP[\s\S]*?echo "capture-status=\$status" >> "\$GITHUB_OUTPUT"/.exec(actionYml)?.[0];
  assert.ok(step, "action.yml no longer holds the lines from `pack=` to the capture-status output");
  const dir = mkdtempSync(join(tmpdir(), "a11ign-stale-pack-"));
  const pack = join(dir, "a11ign-evidence-pack.md");
  try {
    writeFileSync(pack, "an earlier page");
    writeFileSync(join(dir, "node"), `#!/bin/bash\necho '{}'\n${writes ? `echo "this page" > "${pack}"` : ""}\n`, { mode: 0o755 });
    execFileSync("bash", ["-eo", "pipefail", "-c", `args=(--json)\nout="${dir}/result.json"\n${step}`], {
      env: { PATH: `${dir}:${process.env.PATH}`, RUNNER_TEMP: dir, GITHUB_OUTPUT: join(dir, "out"), URLS: "", FORMS: "" },
    });
    return { outputs: readFileSync(join(dir, "out"), "utf8"), pack: existsSync(pack) ? readFileSync(pack, "utf8") : null };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("the Action publishes no earlier run's evidence pack when this run writes none", () => {
  const run = captureStepOverAStalePack({ writes: false });
  assert.equal(run.pack, null);
  assert.doesNotMatch(run.outputs, /evidence-pack=/);
});

test("the Action publishes the pack this run writes", () => {
  const run = captureStepOverAStalePack({ writes: true });
  assert.equal(run.pack, "this page\n");
  assert.match(run.outputs, /evidence-pack=.*a11ign-evidence-pack\.md/);
});

test("finding the two-documents sentence takes linear time on text that only keeps opening it", () => {
  const limitation = "THIS CAPTURE NAMED MORE THAN ONE DOCUMENT".repeat(20_000);
  const started = performance.now();
  assert.equal(documentsSpannedSentence([{ limitation }] as never), null);
  assert.ok(performance.now() - started < 1_000, "the search backtracks over every opening");
});
