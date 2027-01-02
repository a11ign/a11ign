// #1363 ACCEPTANCE: rehearsal 2's two real artifacts, driven through the real producer.
//
// Runs 34767932873 and 34768529975 in DanBeckDev/a11ign-v1-rehearsal ran the documented page and task,
// `https://www.w3.org/WAI` with "Learn about web accessibility". The probe opened the W3C's embedded YouTube
// player, the tab became youtube.com, and the report attributed what it then found to w3.org. Both
// `a11ign-result.json` files are committed verbatim under `fixtures/`.
//
// WHAT CAN BE DRIVEN FROM AN ARTIFACT, and what cannot: the Action's JSON carries the capture's transcript,
// structure and interaction, so the CLI's own cut (`examineWithinTheSite`), the rules layer (`ruleFindings`), the
// per-criterion outcomes (`criterionOutcomes`), the conformance scope (`conformanceFor`), the log line and the
// summary run on it for real. The trained scorer's half of the verdict needs its model runtime, and the capture's
// diagnostics were never uploaded, so neither is re-run here.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { leftSite, withinTheSite } from "@a11ign/evidence";
import { stripComments } from "@hey-proxie/toolchain/lib/source-text";
import { oracleCounts } from "@a11ign/evidence/verify";
import { sweepOutcomes, truncatedSweeps } from "@a11ign/evidence/conformance";
import { ruleFindings } from "@a11ign/judge/rules";
import { criterionOutcomes } from "@a11ign/judge/outcomes";
import { conformanceFor, examineWithinTheSite, type CaptureResponse } from "./cli.js";
import { logLines, renderSummary, type RunResult } from "./action/summary.js";

const RUNS = ["34767932873", "34768529975"] as const;
const EMBED = "main landmark, Web Accessibility Perspectives: Video Captions, region, Video, frame, clickable, "
  + "thumbnail-image, graphic, button";

function resultOf(run: string): RunResult & { structure: unknown; interaction: unknown; environment: unknown } {
  const file = new URL(`./fixtures/rehearsal2-${run}-a11ign-result.json`, import.meta.url);
  return JSON.parse(readFileSync(file, "utf8"));
}

/** The capture half of an Action result: exactly the fields the CLI copied out of the capture. */
function captureOf(result: ReturnType<typeof resultOf>): CaptureResponse {
  return {
    url: result.url, screenReader: result.screenReader, transcript: result.transcript ?? [],
    structure: result.structure, interaction: result.interaction, environment: result.environment,
  } as CaptureResponse;
}

/** The rules layer, given exactly what `cli.ts` gives `judge()`. */
function rulesOn(capture: CaptureResponse) {
  return ruleFindings({
    url: capture.url, screenReader: capture.screenReader, transcript: capture.transcript,
    structure: capture.structure, interaction: capture.interaction, ...oracleCounts(capture),
  } as Parameters<typeof ruleFindings>[0]);
}

/** The per-criterion outcomes as `runWitness` computes them, with the rules layer's findings standing in for the verdict. */
function outcomesOn(capture: CaptureResponse, notExamined: { control: string; channels: readonly string[] } | null) {
  return criterionOutcomes({
    capture, findings: rulesOn(capture), abstained: false,
    truncatedSweeps: truncatedSweeps(sweepOutcomes((capture as { diagnostics?: unknown[] }).diagnostics ?? [])),
    completeness: oracleCounts(capture).completeness, notExamined,
  } as Parameters<typeof criterionOutcomes>[0]);
}

const mentionsYouTube = (finding: unknown): boolean => /you ?tube/i.test(JSON.stringify(finding));
const outcomeOf = (outcomes: { criterion: string; outcome: string; reason: string }[], criterion: string) =>
  outcomes.find((o) => o.criterion === criterion)!;

for (const run of RUNS) {
  test(`#1363 ACCEPTANCE (run ${run}): the excursion is found, at the embedded player`, () => {
    const left = leftSite(captureOf(resultOf(run)));
    assert.ok(left, "an activation that opened a new window must end the examination");
    assert.equal(left.control, EMBED);
    assert.equal(left.source, "derived");
    assert.equal(left.to, "https://www.youtube.com");
  });

  test(`#1363 ACCEPTANCE (run ${run}): nothing observed after the excursion is attributed to w3.org`, () => {
    const capture = captureOf(resultOf(run));
    // POSITIVE CONTROL: on the whole capture the rules layer reproduces the rehearsal's attribution, so the
    // absence below is the cut's doing and not a rules layer that simply never fires on this page.
    const uncut = rulesOn(capture);
    assert.ok(uncut.some(mentionsYouTube),
      `the uncut capture must reproduce a finding about youtube.com; got ${JSON.stringify(uncut.map((f) => f.wcag))}`);

    const { capture: within, notExamined } = withinTheSite(capture, leftSite(capture)!);
    const cut = rulesOn(within);
    assert.deepEqual(cut.filter(mentionsYouTube), [], "no finding after the cut is about youtube.com");
    for (const channel of ["links", "focusOrder", "routeChange", "postSubmitFields"]) {
      assert.ok(notExamined.includes(channel), `${channel} ran after the excursion and must be NOT EXAMINED`);
    }
    assert.deepEqual(within.structure?.formFields, [EMBED], "w3.org's census counts one form field: this one");
  });

  test(`#1363 ACCEPTANCE (run ${run}): the CLI's own cut is the one it builds the report from`, () => {
    const { left, notExamined, examined } = examineWithinTheSite(captureOf(resultOf(run)));
    assert.equal(left?.control, EMBED);
    assert.deepEqual(rulesOn(examined).filter(mentionsYouTube), [], "the CLI's examined capture carries no youtube.com");
    assert.ok(notExamined.includes("links"));
  });

  test(`#1363 ACCEPTANCE (run ${run}): a criterion whose evidence was cut is NOT EXAMINED -- never empty, never examined in full`, () => {
    const { left, notExamined, examined } = examineWithinTheSite(captureOf(resultOf(run)));
    const reported = outcomesOn(examined, { control: left!.control, channels: notExamined });
    for (const criterion of ["2.4.4", "3.3.2", "2.4.2", "2.1.1", "1.1.1", "4.1.2"]) {
      const outcome = outcomeOf(reported, criterion);
      assert.equal(outcome.outcome, "cantTell", `${criterion}: ${outcome.reason}`);
      assert.ok(outcome.reason.includes(`left the site at ${JSON.stringify(EMBED)}`), `${criterion} names where it ended`);
    }
    assert.ok(!outcomeOf(reported, "1.4.2").reason.includes("left the site"),
      "a criterion read before any probe -- the DOM's media census -- is not withdrawn by the excursion");
    // THE CONTROL, and the defect it guards: the same cut capture WITHOUT the not-examined record reads its removed
    // channels as EMPTY -- worker-judge's reading of `5ef1a854` on #1376, a page of 42 links "exposing none".
    const unmarked = outcomesOn(examined, null);
    assert.equal(outcomeOf(unmarked, "2.4.4").outcome, "inapplicable");
    assert.equal(outcomeOf(unmarked, "1.1.1").outcome, "passed");
  });

  test(`#1363 ACCEPTANCE (run ${run}): Requirement 2 says where the examination ended`, () => {
    const capture = captureOf(resultOf(run));
    const left = leftSite(capture)!;
    const { capture: within, notExamined } = withinTheSite(capture, left);
    const fullPages = conformanceFor(within, null, { control: left.control, notExamined })
      .find((r) => r.number === 2)!;
    assert.match(fullPages.limitation, /The examination ENDED when activating/);
    assert.ok(fullPages.limitation.includes(EMBED), "the control is named");
    assert.match(fullPages.limitation, /NOT EXAMINED, because they would have run afterwards: [^.]*\blinks\b/);
    assert.doesNotMatch(fullPages.establishes, /examined in full/);
  });

  test(`#1365 (run ${run}): the two navigation instruments that disagreed are both NOT EXAMINED, and the stale-title finding goes with them`, () => {
    const capture = captureOf(resultOf(run));
    const interaction = capture.interaction as {
      navigatedOnSubmit?: { navigated?: boolean }; routeChange?: { navigated?: boolean; titleBefore?: string; titleAfter?: string };
    };
    // THE POSITIVE CONTROL: the whole capture carries rehearsal 2's contradiction, and the rules read its stale title.
    assert.equal(interaction.navigatedOnSubmit?.navigated, false, "the submit instrument read w3.org");
    assert.equal(interaction.routeChange?.navigated, true, "the route instrument followed the screen reader to YouTube");
    assert.equal(interaction.routeChange?.titleBefore, interaction.routeChange?.titleAfter, "a stale title, read after the tab change");
    const routeTitleFindings = (findings: ReturnType<typeof rulesOn>) =>
      findings.filter((finding) => String((finding as { wcag?: unknown }).wcag).startsWith("2.4.2"));
    assert.equal(routeTitleFindings(rulesOn(capture)).length, 1, "the uncut capture reports the stale-title 2.4.2 finding");

    const { examined, notExamined } = examineWithinTheSite(capture);
    for (const channel of ["navigatedOnSubmit", "routeChange"]) {
      assert.ok(notExamined.includes(channel), `${channel} ran after the excursion and must be NOT EXAMINED`);
      assert.equal(channel in ((examined.interaction ?? {}) as object), false, `the examined capture carries no ${channel}`);
    }
    assert.deepEqual(routeTitleFindings(rulesOn(examined)), [], "no 2.4.2 finding rests on a title read on the other site");
  });

  test(`#1363 ACCEPTANCE (run ${run}): the one-line log and the summary say so, over the cut pipeline's own findings`, () => {
    const result = resultOf(run);
    // TODAY'S LINE, from the artifact as it was published: the control for the wording below. Since #1563 it is the
    // LAST line, after the count of criteria resting on an examination known to be partial -- eight on this run.
    // #1366 MOVED IT from "(1 serious)" to "(1 referred)": the one finding is mapped `secondary` and its criterion's
    // outcome is `cantTell`, so the log counts it as a referral rather than as a failure of its severity.
    assert.deepEqual(logLines(result, "never"), [
      "a11ign: 8 criteria rest on an examination known to be partial -- see the artifact",
      "a11ign: 1 finding(s) (1 referred); fail-on=never",
    ]);

    // The findings come from the CUT capture, not from a filter on the word "YouTube": a post-excursion finding
    // that never names YouTube would pass such a filter (worker-judge's should-fix on #1376).
    const { left, examined } = examineWithinTheSite(captureOf(result));
    const findings = rulesOn(examined);
    assert.deepEqual(findings.filter(mentionsYouTube), []);
    const fixed: RunResult = {
      ...result,
      verdict: { ...result.verdict, findings: findings as unknown as RunResult["verdict"]["findings"] },
      leftSite: { control: left!.control, to: left!.to, source: left!.source },
    };
    const lines = logLines(fixed, "never");
    // The early end LEADS; the count of findings is always the LAST line, whatever #1387's or #1563's lines add between.
    const [first] = lines;
    const count = lines[lines.length - 1];
    assert.equal(first, `a11ign: examination ENDED -- left the site at ${JSON.stringify(EMBED)} `
      + "(to https://www.youtube.com); everything after it was NOT EXAMINED");
    assert.match(count, new RegExp(`^a11ign: ${findings.length} finding\\(s\\) \\([^)]*\\) in what was examined; fail-on=never$`));
    assert.match(renderSummary(fixed), /\*\*The examination ended early\.\*\* Activating/);
  });
}

test("#1365 CONTROL: rehearsal 3 left no site, keeps both navigation instruments, and its route genuinely navigated", () => {
  // Run 34774183433, after #1376: the route probe and the submit probe are two different activations, so their two
  // answers are not a contradiction -- the link navigated (title and heading both changed), the empty search did not.
  const record = JSON.parse(readFileSync(new URL("./fixtures/rehearsal3-34774183433-a11ign-result.json", import.meta.url), "utf8"));
  const capture = captureOf(record);
  const interaction = capture.interaction as {
    navigatedOnSubmit?: { navigated?: boolean }; routeChange?: { titleBefore?: string; titleAfter?: string; control?: string };
  };
  assert.equal(leftSite(capture), null, "nothing left the site");
  const { examined, notExamined } = examineWithinTheSite(capture);
  assert.deepEqual(notExamined, []);
  assert.equal(examined, capture, "an examination that never left the site is reported whole");
  assert.equal(interaction.navigatedOnSubmit?.navigated, false);
  assert.notEqual(interaction.routeChange?.titleBefore, interaction.routeChange?.titleAfter, "the route genuinely changed the title");
  assert.deepEqual(rulesOn(capture).filter((finding) => String((finding as { wcag?: unknown }).wcag).startsWith("2.4.2")), [],
    "a real navigation with a changed title is not a stale-title finding");
});

/**
 * THE CLI'S WIRING, READ FROM THE SOURCE with comments stripped. `runWitness` needs a live capture worker, so no
 * test can call it; what this pins is the one fact that decides the defect -- every consumer after the cut is
 * handed `examined`, never the whole capture, and the outcomes are told what was not examined.
 */
test("#1363 WIRING: runWitness judges, scopes, scores and reports the CUT capture, never the whole one", () => {
  const source = stripComments(readFileSync(new URL("./cli.ts", import.meta.url), "utf8"));
  const start = source.indexOf("async function runWitness(");
  assert.ok(start >= 0, "cli.ts no longer declares runWitness");
  const body = source.slice(start, source.indexOf("\n}\n", start));
  assert.match(body, /const \{ left, notExamined, examined \} = examineWithinTheSite\(cap\);/);
  assert.match(body, /await judge\(\{\s*url: examined\.url,[\s\S]*?structure: examined\.structure,\s*interaction: examined\.interaction,/);
  assert.match(body, /\.\.\.oracleCounts\(examined\),\s*\}\)\.catch\(rejectedScorer\);/, "the scorer's rejection, and only that, is recorded as a ScorerFailure (#3657)");
  assert.match(body, /conformanceFor\(examined, ruleFindings, left && \{/);
  assert.match(body,
    /criterionOutcomes\(\{\s*capture: examined, notExamined: left && \{ control: left\.control, channels: notExamined \},/);
  assert.match(body, /printJson\(\{[^}]*cap: examined,[^}]*leftSite: left,/);
});
