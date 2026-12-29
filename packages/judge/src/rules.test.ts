import { test } from "node:test";
import assert from "node:assert/strict";
import { ruleFindings, repeatedStructureContainers, focusLossVerdict } from "./rules.js";

const criteria = (findings: { wcag: string }[]): string[] =>
  findings.map((f) => f.wcag.match(/(\d+\.\d+\.\d+)/)?.[1] ?? f.wcag);

test("flags a control announced with a role but no name (￼ marker)", () => {
  // An unnamed INPUT is both: 4.1.2 has no accessible name, and 3.3.2 has no label — the user is asked
  // to enter something and not told what. An unnamed BUTTON stays 4.1.2 alone, because there is no label
  // to be missing, only a name.
  assert.deepEqual(criteria(ruleFindings({ transcript: ["edit, ￼"] })), ["4.1.2", "3.3.2"]);
});

test("does not flag a control that has an accessible name", () => {
  assert.equal(ruleFindings({ transcript: ["Subscribe, button"] }).length, 0);
});

test("flags an image announced with no text alternative (￼)", () => {
  assert.deepEqual(criteria(ruleFindings({ transcript: ["graphic, ￼"] })), ["1.1.1"]);
});

test("flags an image NVDA announces as 'Unlabelled graphic'", () => {
  assert.ok(criteria(ruleFindings({ transcript: ["link, Unlabelled graphic, nav home"] })).includes("1.1.1"));
});

test("flags a file name used as alt text", () => {
  assert.deepEqual(criteria(ruleFindings({ transcript: ["graphic, IMG 4821 dot JPG"] })), ["1.1.1"]);
});

test("does not flag a descriptive image", () => {
  assert.equal(ruleFindings({ transcript: ["graphic, A red sunset over the Blue Ridge mountains"] }).length, 0);
});

test("does not flag a bare role with no ￼ marker (line-wrapping guard)", () => {
  // A labelled field's role can land on its own transcript line, its label on the
  // previous one. Without the empty-name marker this is ambiguous and must NOT fire.
  assert.equal(ruleFindings({ transcript: ["edit"] }).length, 0);
});

test("flags a bare role token in the sweep — no ￼ needed (real NVDA capture)", () => {
  // In the structural sweep each entry is one control's full announcement, so a
  // bare role with no name is unambiguously unnamed even without the ￼ marker.
  // NVDA announced an unnamed icon button as just "button" (verified 2026-06-29).
  assert.deepEqual(criteria(ruleFindings({ transcript: [], interaction: { controls: ["button"] } })), ["4.1.2"]);
});

test("does not flag a named control in the sweep", () => {
  assert.equal(
    ruleFindings({ transcript: [], interaction: { controls: ["Save changes, button", "Search, button"] } }).length,
    0,
  );
});

test("reads unlabelled fields from structure.formFields too", () => {
  assert.deepEqual(
    criteria(ruleFindings({ transcript: [], structure: { formFields: ["￼, radio button, not checked"] } })),
    ["4.1.2", "3.3.2"],
  );
});

test("a clean page yields no findings", () => {
  const clean = { transcript: ["heading, level 1, Welcome", "link, Read the documentation", "Subscribe, button"] };
  assert.equal(ruleFindings(clean).length, 0);
});

/**
 * NVDA's "unlabeled" prefix is NOT dependable, so 1.1.1 must not hang on it alone.
 *
 * Measured on one unchanged page across three captures: "unlabeled graphic, to get missing image
 * descriptions, open the context menu." twice, and "graphic, to get missing image descriptions, open
 * the context menu." once. The rule keyed on "unlabeled", so it MISSED 1.1.1 on a third of captures of
 * an image with no alt text at all — a silent false negative in a criterion the rule layer owns
 * outright, on the layer that had never been measured against real captures.
 *
 * Edge only emits that hint because there is no description, and unlike the word "unlabeled" it was
 * present in every capture. The stable token is the one to key on.
 */
test("flags a missing text alternative when NVDA omits its 'unlabeled' prefix", () => {
  const withPrefix = "unlabeled graphic, to get missing image descriptions, open the context menu.";
  const withoutPrefix = "graphic, to get missing image descriptions, open the context menu.";
  assert.deepEqual(criteria(ruleFindings({ transcript: [withPrefix] })), ["1.1.1"]);
  assert.deepEqual(
    criteria(ruleFindings({ transcript: [withoutPrefix] })),
    ["1.1.1"],
    "the same image, announced without the unstable prefix, must still fail 1.1.1",
  );
});

test("the missing-description hint does not make described images fail 1.1.1", () => {
  // The guard has to be shown NOT to over-fire, or it trades a false negative for a false positive:
  // a described image mentioning descriptions in its alt text must stay clean.
  for (const line of [
    "graphic, Map showing the east entrance beside the lake",
    "graphic, Chart of image descriptions published per month",
  ]) {
    assert.equal(ruleFindings({ transcript: [line] }).length, 0, line);
  }
});

// --- 2.4.4 and 1.3.1: two findings axe structurally cannot make ---
//
// Both come from the University of Washington "Accessible University" before/after demo, which is a real
// good/bad pair in the wild. On the inaccessible version NVDA announced `"click here, link"` and found ZERO
// headings, and axe reported neither 2.4.4 nor 1.3.1 — its link rule asks whether a link has a name, and
// "click here" has one.

test("a link announced as 'click here' fails 2.4.4", () => {
  assert.deepEqual(criteria(ruleFindings({ transcript: ["click here, link"] })), ["2.4.4"]);
});

test("a descriptive link does not", () => {
  assert.equal(ruleFindings({ transcript: ["Apply to the university, link"] }).length, 0);
});

test("'read more' is deliberately NOT reported", () => {
  // 2.4.4 is Link Purpose *In Context*, so a link may take its meaning from the paragraph around it, and
  // "read more" almost always sits beside the text that supplies it. Reporting it would flag a large share
  // of the web on a criterion that explicitly permits context.
  for (const name of ["read more, link", "Learn more, link", "more, link"]) {
    assert.equal(ruleFindings({ transcript: [name] }).length, 0, `${name} must not be reported`);
  }
});

test("1.3.1 fires on a content page the TREE confirms has no headings", () => {
  const noHeadings = {
    transcript: Array.from({ length: 20 }, (_, i) => `line ${i} of body copy on this page`),
    structure: { headings: [], formFields: [], links: [] },
    census: { heading: 0 },
  };
  assert.deepEqual(criteria(ruleFindings(noHeadings)), ["1.3.1"]);
});

test("1.3.1 does NOT fire when the sweep found nothing but the tree says there ARE headings", () => {
  // This is the whole reason the rule needs an oracle. A sweep returns nothing both when a page has no
  // headings and when this pipeline left NVDA in focus mode typing its own keys into the page — which it
  // did, on 353 captures. Without the tree these two are the same input, and the rule would invent a
  // finding out of our own bug.
  const stuckSweep = {
    transcript: Array.from({ length: 20 }, (_, i) => `line ${i} of body copy on this page`),
    structure: { headings: [], formFields: [], links: [] },
    census: { heading: 38 },
  };
  assert.equal(ruleFindings(stuckSweep).length, 0);
});

test("1.3.1 makes no claim without an oracle at all", () => {
  const noCensus = {
    transcript: Array.from({ length: 20 }, (_, i) => `line ${i}`),
    structure: { headings: [], formFields: [], links: [] },
  };
  assert.equal(ruleFindings(noCensus).length, 0);
});

test("1.3.1 does not fire on a fragment or error page", () => {
  // A page with three lines and no headings is unremarkable; the rule is about content pages.
  assert.equal(ruleFindings({ transcript: ["Not found", "blank"], structure: { headings: [] }, census: { heading: 0 } }).length, 0);
});

test("the UW inaccessible page produces the findings a rule scanner cannot", () => {
  // Exactly what NVDA announced, from a real capture of projects.accesscomputing.uw.edu/au/before.html.
  const uwBefore = {
    transcript: [
      "graphic, au123456789.gif", "click here, link",
      ...Array.from({ length: 18 }, (_, i) => `line ${i} of the enrollment page`),
    ],
    structure: { headings: [], formFields: ["edit", "check box, not checked"], links: ["click here, link"] },
    census: { heading: 0 },
  };
  const found = criteria(ruleFindings(uwBefore)).sort();
  // 1.1.1 the logo's alt text is its own filename; 2.4.4 "click here"; 1.3.1 no headings; 4.1.2 bare roles.
  assert.deepEqual(found, ["1.1.1", "1.3.1", "2.4.4", "3.3.2", "4.1.2"]);
});

/**
 * Which rules may ASSERT non-conformance, pinned.
 *
 * ACT distinguishes a rule mapped to a criterion as a conformance requirement — failed means the criterion
 * is not satisfied — from one mapped as secondary, which correlates but is stricter or looser. Getting this
 * wrong in the permissive direction turns a heuristic into an accusation, which for an accessibility tool
 * is the expensive kind of wrong. So the classification is asserted, not left to whoever edits next.
 */
test("only the rules whose evidence IS the failure assert non-conformance", () => {
  // NVDA saying "Unlabeled graphic" and a control announced as a bare role are the two cases where the
  // announcement is not a proxy for the criterion — it states it.
  //
  // THE SET IS NAMED RATHER THAN "EVERY FINDING FROM THIS FIXTURE", and that is the correction of
  // 2026-09-05. This asserted `conformance` for every finding the fixture produced, so 3.3.2 rode along as
  // a third asserting rule while the comment above named only two — and nothing said so until 3.3.2 was
  // downgraded and the failure read as a regression rather than as the fix it was. A test that says "all
  // of these" cannot notice one joining.
  //
  // 3.3.2 is NOT here on purpose: the criterion is satisfied by a label OR an instruction, W3C is explicit
  // that neither need be associated with the control, and a bare role proves only that the accessible NAME
  // is absent. 4.1.2 keeps the assertion because that clause IS about the name.
  const ASSERTING = new Set(["1.1.1", "4.1.2"]);
  const asserted = ruleFindings({
    transcript: ["Unlabeled graphic"],
    structure: { formFields: ["combo box, collapsed"] },
  } as never);
  assert.ok(asserted.length >= 2, "the fixture must produce both asserting rules");
  const seen = new Set<string>();
  for (const finding of asserted) {
    const criterion = String(finding.wcag).split(" ")[0];
    seen.add(criterion);
    const expected = ASSERTING.has(criterion) ? "conformance" : "secondary";
    assert.equal(finding.mapping ?? "secondary", expected,
      `${finding.wcag} — ${finding.issue}: expected ${expected}`);
  }
  for (const criterion of ASSERTING) {
    assert.ok(seen.has(criterion),
      `${criterion} asserts and this fixture no longer produces it, so the check examines less than it claims`);
  }
});

test("the heuristic rules report as INDICATORS, never as assertions", () => {
  // 2.4.4 permits the link's context to supply its purpose, so "click here" can conform; 1.3.1 is about
  // visual structure this layer cannot see. Both are worth reporting and neither is proof.
  const vague = ruleFindings({ transcript: [], structure: { links: ["click here, link"] } } as never);
  assert.equal(vague.length, 1);
  assert.equal(vague[0].mapping, "secondary", "2.4.4 is stricter here than the criterion itself");

  const headless = ruleFindings({
    transcript: Array.from({ length: 20 }, (_, i) => `line ${i} of ordinary page content`),
    structure: { headings: [] },
    census: { heading: 0 },
  } as never);
  assert.equal(headless.length, 1);
  assert.equal(headless[0].mapping, "secondary", "1.3.1 needs the visual layer to be proof");
});

test("the census count is an INDICATOR, because it already produced one false positive", () => {
  // CSS list bullets were counted as unnamed images and accused a page W3C publishes as AA conformant.
  // Fixed at the census, but the rule reads a COUNT rather than an announcement, so it stays an indicator.
  const census = ruleFindings({
    transcript: [], structure: { graphics: [] }, census: { graphic: 4, graphicUnnamed: 2 },
  } as never);
  assert.equal(census.length, 1);
  assert.equal(census[0].mapping, "secondary");
});

test("every finding declares a mapping, so none defaults by accident at the type level", () => {
  const findings = ruleFindings({
    transcript: ["Unlabeled graphic"],
    structure: { links: ["click here, link"], formFields: ["combo box, collapsed"] },
    census: { graphic: 2, graphicUnnamed: 1 },
  } as never);
  assert.ok(findings.length >= 3);
  for (const finding of findings) {
    assert.ok(finding.mapping === "conformance" || finding.mapping === "secondary",
      `${finding.issue} has no requirement mapping`);
  }
});

/**
 * 1.4.2 Audio Control — one of WCAG's four NON-INTERFERENCE criteria, which apply to ALL content on a page
 * whether or not it is relied upon for anything else. Autoplaying audio is worse for this tool's users than
 * the criterion's wording suggests: it competes directly with the synthetic speech they are listening to.
 */
test("audio that starts on its own with no controls is reported", () => {
  const findings = ruleFindings({
    transcript: [],
    media: [{ tag: "audio", autoplay: true, muted: false, controls: false, loop: true }],
  } as never);
  assert.equal(findings.length, 1);
  assert.match(findings[0].wcag, /^1\.4\.2/);
  assert.match(findings[0].evidence, /<audio autoplay loop>/);
  assert.equal(findings[0].mapping, "secondary",
    "we cannot see the 3-second threshold or a custom pause control elsewhere on the page");
});

test("muted or controllable media is not a 1.4.2 finding", () => {
  // Muted media makes no sound, so there is nothing to control; `controls` IS the pause/stop mechanism the
  // criterion asks for. Flagging either would be a false accusation on ordinary, correct markup.
  const findings = ruleFindings({
    transcript: [],
    media: [
      { tag: "audio", autoplay: true, muted: true, controls: false, loop: false },
      { tag: "video", autoplay: true, muted: false, controls: true, loop: false },
      { tag: "audio", autoplay: false, muted: false, controls: false, loop: false },
    ],
  } as never);
  assert.equal(findings.length, 0);
});

test("a capture with NO media field makes no 1.4.2 claim at all", () => {
  // The field arrived with a probe, so every capture taken before it has none. Treating absence as "no
  // autoplaying audio" would turn all of them into silent passes — the unchecked-is-not-clean rule, in the
  // one place where the evidence is a DOM query rather than something the screen reader said.
  const findings = ruleFindings({ transcript: ["heading, level 1, News"] } as never);
  assert.equal(findings.filter((f) => f.wcag.startsWith("1.4.2")).length, 0);
  const probed = ruleFindings({ transcript: [], media: [] } as never);
  assert.equal(probed.filter((f) => f.wcag.startsWith("1.4.2")).length, 0,
    "an empty probe result is also not a finding — it is a page with no media");
});

/**
 * 1.3.5 Identify Input Purpose — #869 (issue #79; PR #89 closed unmerged and never wrote this rule).
 *
 * Written against `RuleInput.formInputs` as #869 re-declared it (no worker-side census populates this on
 * any real capture yet — issue #170), so every test here is a HAND-BUILT fixture, the same shape 1.4.2's
 * own tests use for `media`. This is the "the wiring is already proven" test dispatcher asked for: the day
 * #170 lands, only the capture is open, not whether the rule fires on real data shaped like this.
 */
test("#869: a form field whose autocomplete value is not a real Autofill token is reported", () => {
  const findings = ruleFindings({
    transcript: [],
    formInputs: [{ tag: "input", type: "text", autocomplete: "fname" }],
  } as never);
  assert.equal(findings.length, 1);
  assert.match(findings[0].wcag, /^1\.3\.5/);
  assert.match(findings[0].evidence, /<input type="text" autocomplete="fname">/);
  assert.equal(findings[0].mapping, "secondary",
    "F107 also asks whether the purpose is communicated some other way, which this census cannot see");
});

test("#869: a valid Autofill token, including composite forms, is silent", () => {
  const findings = ruleFindings({
    transcript: [],
    formInputs: [
      { tag: "input", type: "text", autocomplete: "given-name" },
      { tag: "input", type: "email", autocomplete: "email" },
      { tag: "input", type: "tel", autocomplete: "shipping home tel" }, // shipping + contact prefixes
      { tag: "input", type: "text", autocomplete: "given-name webauthn" }, // the webauthn suffix
    ],
  } as never);
  assert.equal(findings.filter((f) => f.wcag.startsWith("1.3.5")).length, 0);
});

test("#869: empty, `on` and `off` are not this rule's claim", () => {
  // Neither says anything about the field's PURPOSE (or explicitly opts out) -- asserting from either
  // would accuse a page for using the attribute correctly.
  const findings = ruleFindings({
    transcript: [],
    formInputs: [
      { tag: "input", type: "text", autocomplete: "" },
      { tag: "input", type: "text", autocomplete: "on" },
      { tag: "input", type: "text", autocomplete: "off" },
    ],
  } as never);
  assert.equal(findings.filter((f) => f.wcag.startsWith("1.3.5")).length, 0);
});

test("#869: a field with NO autocomplete attribute at all is not this rule's claim", () => {
  // Deciding whether it OUGHT to have one needs a word-sense judgement over the field's label -- see the
  // rule's own comment. `autocomplete: null` is what a real DOM query returns for an absent attribute.
  const findings = ruleFindings({
    transcript: [],
    formInputs: [{ tag: "input", type: "text", autocomplete: null }],
  } as never);
  assert.equal(findings.filter((f) => f.wcag.startsWith("1.3.5")).length, 0);
});

test("#869: a capture with NO formInputs field makes no 1.3.5 claim at all", () => {
  // No worker census populates this on any capture that exists today (issue #170) -- absence means NOT
  // CHECKED, matching `media`'s own established pattern, never a silent pass.
  const findings = ruleFindings({ transcript: ["heading, level 1, News"] } as never);
  assert.equal(findings.filter((f) => f.wcag.startsWith("1.3.5")).length, 0);
  const probed = ruleFindings({ transcript: [], formInputs: [] } as never);
  assert.equal(probed.filter((f) => f.wcag.startsWith("1.3.5")).length, 0,
    "an empty probe result is also not a finding — it is a page with no form inputs");
});

test("#869 MUTATION TARGET: two invalid tokens on the same page are both reported", () => {
  const findings = ruleFindings({
    transcript: [],
    formInputs: [
      { tag: "input", type: "text", autocomplete: "fname" },
      { tag: "input", type: "text", autocomplete: "lname" },
    ],
  } as never).filter((f) => f.wcag.startsWith("1.3.5"));
  assert.equal(findings.length, 2, "two genuinely distinct invalid fields must both be reported");
});

/**
 * 3.3.8 Accessible Authentication (Minimum) — #4259 (#4084 outcome 2). Hand-built evidence shaped like the
 * corpus pair in a11ign/lab#33: `paste-allowed-good.html` and `paste-blocked-bad.html` are identical except
 * `onpaste="return false"` on the password input, so the two fixtures below differ ONLY in `pasteCancelled`.
 */
const PASTE_PAIR_FIELDS = [
  { tag: "input", type: "text", autocomplete: "username" },
  { tag: "input", type: "password", autocomplete: "current-password" },
];
const pasteEvidence = (pasteCancelled: boolean) => ({
  transcript: [],
  formInputs: PASTE_PAIR_FIELDS.map((field) => (field.type === "password" ? { ...field, pasteCancelled } : field)),
}) as never;
const on338 = (findings: ReturnType<typeof ruleFindings>) => findings.filter((f) => f.wcag.startsWith("3.3.8"));

test("#4259: a password field that cancels paste is a REFERRED 3.3.8 finding (paste-blocked-bad)", () => {
  const findings = on338(ruleFindings(pasteEvidence(true)));
  assert.equal(findings.length, 1);
  assert.match(findings[0].evidence, /<input type="password" autocomplete="current-password"> cancels the paste event/);
  assert.equal(findings[0].mapping, "secondary",
    "'unless an alternative is provided' is the criterion's own exception, which this evidence cannot see");
});

test("#4259: the same page with paste allowed makes no 3.3.8 finding (paste-allowed-good)", () => {
  assert.equal(on338(ruleFindings(pasteEvidence(false))).length, 0);
});

test("#4259: the pair's evidence differs only in the paste outcome", () => {
  const [good, bad] = [pasteEvidence(false), pasteEvidence(true)] as unknown as
    { formInputs: Record<string, unknown>[] }[];
  const differing = good.formInputs.flatMap((field, i) =>
    Object.keys({ ...field, ...bad.formInputs[i] }).filter((key) => field[key] !== bad.formInputs[i][key]));
  assert.deepEqual(differing, ["pasteCancelled"]);
});

test("#4259: not checked is not a finding -- no formInputs, or a password field with no paste outcome", () => {
  assert.equal(on338(ruleFindings({ transcript: [] } as never)).length, 0);
  assert.equal(on338(ruleFindings({
    transcript: [], formInputs: [{ tag: "input", type: "password", autocomplete: null }],
  } as never)).length, 0, "absence of a paste outcome must not read as 'paste is cancelled'");
});

test("#4259: a cancelled paste on a non-password field is not this rule's claim", () => {
  assert.equal(on338(ruleFindings({
    transcript: [], formInputs: [{ tag: "input", type: "text", autocomplete: null, pasteCancelled: true }],
  } as never)).length, 0, "the Understanding text is about passwords and one-time codes, not every field");
});

/**
 * 3.3.7 Redundant Entry — #4355 (#4084 outcome 2). Hand-built evidence shaped like the corpus trio in
 * a11ign/lab#43 (`src/eval/pages/redundant-entry/`). `email-confirm-bad.html` and `email-once-good.html` differ
 * ONLY in the second field, and `password-confirm-exception.html` pairs up by label exactly as the bad page
 * does (so a label rule trips on it) while its fields are `type="password"`.
 */
const EMAIL_FIRST = { tag: "input", type: "email", autocomplete: null, form: 0, required: false };
const emailSecond = { tag: "input", type: "email", autocomplete: null, form: 0, required: true, populatedFromEarlier: false };
const PASSWORD_PAIR = [
  { tag: "input", type: "password", autocomplete: "new-password", form: 0, required: true },
  { tag: "input", type: "password", autocomplete: "new-password", form: 0, required: true, populatedFromEarlier: false },
];
const redundantEvidence = (formInputs: object[]) => ({ transcript: [], formInputs }) as never;
const on337 = (formInputs: object[]) =>
  ruleFindings(redundantEvidence(formInputs)).filter((f) => f.wcag.startsWith("3.3.7"));

test("#4355: a second required email field that stayed empty is a REFERRED 3.3.7 finding (email-confirm-bad)", () => {
  const findings = on337([EMAIL_FIRST, emailSecond]);
  assert.equal(findings.length, 1);
  assert.match(findings[0].evidence, /<input type="email" required> stayed empty after an earlier type="email" control in form 0 was filled/);
  assert.equal(findings[0].mapping, "secondary",
    "ESSENTIAL, NO-LONGER-VALID and 'available to select' are judgements this evidence cannot make");
});

test("#4355: the same form asking for the email once makes no 3.3.7 finding (email-once-good)", () => {
  assert.equal(on337([EMAIL_FIRST]).length, 0);
});

test("#4355: NEGATIVE CONTROL -- a password and its confirmation make no finding though the labels pair up (password-confirm-exception)", () => {
  assert.equal(on337(PASSWORD_PAIR).length, 0,
    "the SECURITY exception names password re-validation; the rule reads the type, not the label");
});

test("#4355: the bad page's evidence differs from the exception page's in the type, which is what the rule reads", () => {
  // Positive control for the negative above: give the password pair the email type and the SAME flags, and the
  // rule fires. Without this the negative would pass for any reason at all, including a rule that never fires.
  const asEmail = PASSWORD_PAIR.map((field) => ({ ...field, type: "email" }));
  assert.equal(on337(asEmail).length, 1);
});

test("#4355: a second email field that WAS populated is auto-populated, so no finding", () => {
  assert.equal(on337([EMAIL_FIRST, { ...emailSecond, populatedFromEarlier: true }]).length, 0);
});

test("#4355: an OPTIONAL second email field is not 'required to be entered again'", () => {
  assert.equal(on337([EMAIL_FIRST, { ...emailSecond, required: false }]).length, 0);
});

test("#4355: two email fields in DIFFERENT forms are two questions", () => {
  assert.equal(on337([EMAIL_FIRST, { ...emailSecond, form: 1 }]).length, 0);
});

test("#4355: not checked is not a finding -- no formInputs, no form, no auto-population outcome", () => {
  assert.equal(ruleFindings({ transcript: [] } as never).filter((f) => f.wcag.startsWith("3.3.7")).length, 0);
  const without = (key: string) => Object.fromEntries(Object.entries(emailSecond).filter(([name]) => name !== key));
  assert.equal(on337([EMAIL_FIRST, without("form")]).length, 0, "an unknown form pairs nothing");
  assert.equal(on337([EMAIL_FIRST, without("populatedFromEarlier")]).length, 0,
    "absence of an outcome must not read as 'stayed empty'");
});

test("#4355: a generic text field is not claimed, whatever it is labelled", () => {
  const text = { ...EMAIL_FIRST, type: "text" };
  assert.equal(on337([text, { ...emailSecond, type: "text" }]).length, 0, "type=text names no kind of information");
});

/**
 * 2.1.2 No Keyboard Trap — a non-interference criterion, and the only failure here that is TOTAL: a
 * keyboard user who cannot leave a control cannot use the rest of the page at all.
 *
 * The capture probe has always recorded the evidence and deliberately refused to judge it ("which one it
 * is, is the judge's call"). These are that call, and they are mostly about NOT making it too eagerly.
 */
test("focus repeating while most controls were never reached is a trap", () => {
  const findings = ruleFindings({
    transcript: [],
    structure: { formFields: ["a, edit", "b, edit", "c, edit", "d, button", "e, button"] },
    interaction: { focusOrder: ["a, edit", "b, edit", "b, edit", "b, edit"] },
  } as never);
  const trap = findings.filter((f) => f.wcag.startsWith("2.1.2"));
  assert.equal(trap.length, 1);
  // WAS `/reaching 2 of 5 controls/`, and that was correct HERE and wrong elsewhere. `reached` counts
  // distinct raw stops and `total` counts swept controls, while the DECISION is a name-based set
  // difference — so on a disjoint modal (sweep sees the page behind the dialog, Tab sees inside it) both
  // were 4 and the message read "never reached the other 0 of 4 controls" beside a trap finding. The
  // evidence now reports the number the decision was actually made on.
  assert.match(trap[0].evidence, /3 of 5 controls the page announced were never reached/);
  assert.equal(trap[0].mapping, "secondary",
    "WCAG permits an escape by other standard means if the page says so, which we cannot see");
});

test("reaching the END of a short tab order is NOT a trap", () => {
  // The ambiguity the probe's own comment names. Focus repeating at the last control of a page whose
  // controls it all visited is the end of the document, not a trap — and reporting it would fire on
  // ordinary pages, which is how a rule like this gets switched off.
  const findings = ruleFindings({
    transcript: [],
    structure: { formFields: ["a, edit", "b, button"] },
    interaction: { focusOrder: ["a, edit", "b, button", "b, button"] },
  } as never);
  assert.equal(findings.filter((f) => f.wcag.startsWith("2.1.2")).length, 0);
});

test("focus that keeps moving is never a trap, however short", () => {
  const findings = ruleFindings({
    transcript: [],
    structure: { formFields: ["a", "b", "c", "d"] },
    interaction: { focusOrder: ["a", "b", "c"] },
  } as never);
  assert.equal(findings.filter((f) => f.wcag.startsWith("2.1.2")).length, 0);
});

test("no focus probe means no 2.1.2 claim, which was every capture until now", () => {
  // `probeFocus` was reachable from no CLI flag and no Action input, so `focusOrder` is absent from the
  // entire corpus. Treating that as "no trap" would have made 2.1.2 a silent pass everywhere.
  const findings = ruleFindings({
    transcript: [], structure: { formFields: ["a", "b", "c"] }, interaction: {},
  } as never);
  assert.equal(findings.filter((f) => f.wcag.startsWith("2.1.2")).length, 0);
});

test("a trap claim needs corroboration from the sweep, not just a repeat", () => {
  // Without the second signal this fires on a single stale announcement — and stale announcements are
  // frequent enough in this pipeline to have their own section in CLAUDE.md.
  const findings = ruleFindings({
    transcript: [], structure: { formFields: [] },
    interaction: { focusOrder: ["a", "a", "a"] },
  } as never);
  assert.equal(findings.filter((f) => f.wcag.startsWith("2.1.2")).length, 0);
});

/**
 * Container context, found on a real website — the THIRD instance of NVDA's prefix trap.
 *
 * `beginsWithRole`'s comment already records this twice: a leading landmark is context, not the control's own
 * role, and matching it "reported three conformant W3C pages as 4.1.2 failures, which is the worst error this
 * tool can make". It stripped landmarks. It did not strip CONTAINERS, and every navigation bar on every real
 * site is a list inside a landmark — so a named button reported as unnamed, ASSERTED, on the first real page
 * this tool was ever aimed at. Zero captures in the 2,122-record corpus can express it, because generated
 * announcements have no container nesting.
 */
test("does NOT flag a named control behind landmark AND container context (real site)", () => {
  const line = "banner landmark, navigation landmark, list, with 6 items, Community, button";
  assert.deepEqual(ruleFindings({ transcript: [], interaction: { controls: [line] } } as never), [],
    "the button is named 'Community'; asserting 4.1.2 here is a false accessibility accusation");
});

test("does NOT flag a named control behind a table container", () => {
  // The item count sits on the other side of the comma for tables ("table with 3 rows") than for lists
  // ("list, with 6 items"), and handling only one form is what silenced the guard below for the wrong reason.
  assert.deepEqual(ruleFindings({ transcript: [], interaction: { controls: ["table with 3 rows, Read the docs, link"] } } as never),
    []);
});

test("STILL flags a genuinely unnamed control behind that same context", () => {
  // The pair that matters. Stripping context must not become "never fire": the first fix to this consumed
  // "list," and left "with 6 items," behind, which silenced the false positive AND this true positive at once.
  for (const line of [
    "banner landmark, navigation landmark, list, with 6 items, button",
    "table with 3 rows, link",
  ]) {
    assert.deepEqual(criteria(ruleFindings({ transcript: [], interaction: { controls: [line] } } as never)), ["4.1.2"], line);
  }
});

/**
 * A landmark's NAME is not the control's role — the FOURTH instance of NVDA's prefix trap.
 *
 * The first three were: a leading landmark read as a role (three conformant W3C pages reported as 4.1.2
 * failures), a leading container read as one (a named button on the first real site this tool was aimed at),
 * and the item count sitting on either side of the comma. This one is the landmark's own accessible NAME,
 * which the prefix pattern did not consume — so when that name begins with a role word, the leftover reads as
 * a control announced by role alone.
 *
 * Measured on 3,082 real announcements: three distinct cases (six occurrences) were reported as unnamed while
 * every one was named. Zero of the 2,122 generated captures can express it, because generated announcements
 * carry no landmark nesting — which is why every member of this family has been found on a real page and
 * never by the corpus.
 *
 * Naming a landmark is best practice as soon as a page has more than one of a type, so `<name>, <role>
 * landmark,` is the COMMON shape out there and the bare `<role> landmark,` the exception.
 */
test("does NOT flag a named control when the LANDMARK's name begins with a role word", () => {
  // "edit consent" is the landmark; `edit` is a role token. The button is named "accept all".
  assert.deepEqual(ruleFindings({
    transcript: [], interaction: { controls: ["edit consent, complementary landmark, form, accept all, button"] },
  } as never), [], "the button is named 'accept all'; asserting 4.1.2 here is a false accusation");

  // "Navigation menu" is the landmark; `navigation` is a role token. The button is named "Show search menu".
  assert.deepEqual(ruleFindings({
    transcript: [],
    interaction: { controls: ["banner landmark, Navigation menu, navigation landmark, Show search menu, button, collapsed"] },
  } as never), [], "the button is named 'Show search menu'");
});

test("DOES flag a genuinely unnamed control behind a NAMED landmark", () => {
  // The other half, and the half that makes the fix more than a suppression: stripping the landmark's name is
  // what makes this case reachable at all. Before, the name stood in for the control's and the failure was
  // missed — a rule that stops firing for the wrong reason looks fixed and is not.
  const findings = ruleFindings({
    transcript: [], interaction: { controls: ["Main, navigation landmark, list, with 3 items, button"] },
  } as never);
  assert.equal(findings.length, 1, "an unnamed button is an unnamed button, whatever encloses it");
  assert.match(findings[0].wcag, /4\.1\.2/);
});

test("the unnamed cases the rule already caught still fire", () => {
  // Guarding against a fix that buys its false-positive reduction by going quiet. Each of these was caught
  // before the landmark-name change and must still be.
  for (const line of [
    "button",
    "navigation landmark, list, with 3 items, button",
    "banner landmark, navigation landmark, list, with 6 items, button",
  ]) {
    const findings = ruleFindings({ transcript: [], interaction: { controls: [line] } } as never);
    assert.equal(findings.length, 1, `should still flag: ${line}`);
  }
});

test("a combo box that stays collapsed after Enter is CORRECT, not a state-change failure", () => {
  // Verbatim from GOV.UK Design System captures. Enter is not the key that opens a search autocomplete, so
  // one that is still `collapsed` afterwards is behaving properly — the evidence is identical to a broken
  // disclosure's, character for character apart from the role.
  //
  // `screenreader_features.py` learned this as `TOGGLE_ROLE` at a cost of 3 false positives, and this rule
  // reproduced the identical bug at a cost of 12 wrong ASSERTIONS on conformant pages. The corpus cannot
  // express it: 69 conformant and 69 failing disclosures against six combo-box records, and no corpus page
  // has a search autocomplete.
  const comboBox = {
    transcript: [],
    interaction: {
      stateChanges: [{
        control: "banner landmark, Search Design system, combo box, collapsed, has auto complete, editable",
        after: "Search Design system, combo box, focused, collapsed, has auto complete, editable",
      }],
    },
  };
  assert.equal(ruleFindings(comboBox).length, 0,
    "a combo box unchanged after Enter is correct behaviour; asserting from it is this tool's worst error");
});

test("a disclosure BUTTON that stays collapsed after activation still fails", () => {
  // The other direction, so the role gate cannot be widened into silence. This is the flagship finding.
  const disclosure = {
    transcript: [],
    interaction: {
      stateChanges: [{
        control: "aquarium rules, button, collapsed",
        after: "aquarium rules, button, focused, collapsed",
      }],
    },
  };
  const found = ruleFindings(disclosure);
  assert.equal(found.length, 1, "the flagship 4.1.2 finding stopped firing");
  assert.match(found[0].wcag, /^4\.1\.2/);
  assert.equal(found[0].mapping, "conformance", "it must ASSERT — reporting it as a maybe is what this move fixed");
});

test("a disclosure button that DOES change state is silent", () => {
  const working = {
    transcript: [],
    interaction: {
      stateChanges: [{ control: "aquarium rules, button, collapsed", after: "aquarium rules, button, focused, expanded" }],
    },
  };
  assert.equal(ruleFindings(working).length, 0);
});

test("a combo box whose NAME was not repeated is not an unnamed control", () => {
  // Verbatim from caselaw.nationalarchives.gov.uk, and the markup was checked rather than inferred:
  //   <label for="order_by" class="result-controls__label">Order results by</label>
  //   <select class="result-controls__select" id="order_by" name="order">
  //     <option>Sort by: Most relevant</option>
  // So the control IS named, NVDA did not repeat the name in this sweep entry, and "Sort by: Newest" is the
  // selected VALUE. An empty name beside content the grammar could not place is not evidence of anything.
  //
  // Six false 4.1.2/3.3.2 ASSERTIONS across six government search pages came from treating it as such. The
  // corpus cannot express it: all 106 of its genuinely unnamed fields announce as a bare "edit".
  const searchPage = {
    transcript: [],
    structure: { formFields: ["combo box, collapsed, Sort by: Newest"] },
  };
  // REPORTED, never ASSERTED. Silence was the first fix and it was wrong: it lost three real corpus
  // positives (`field-followup-select*`), which `rules:gate` caught by noticing the rule no longer covered
  // every record it owns. The evidence is ambiguous, so the claim must be too.
  const found = ruleFindings(searchPage);
  assert.ok(found.length > 0, "the finding must still be reported — a human should look at this select");
  for (const f of found) {
    assert.equal(f.mapping, "secondary",
      `${f.wcag} was ASSERTED on a select whose markup carries <label for="order_by">. A conformance `
      + "mapping here accuses a publisher of a failure their own markup disproves");
  }
});

test("a genuinely unnamed field still fails — bare role, nothing trailing", () => {
  // The other direction, and the 106 corpus positives all look like this.
  const unlabelled = { transcript: [], structure: { formFields: ["edit"] } };
  const found = ruleFindings(unlabelled);
  assert.ok(found.length >= 1, "the corpus's own unnamed-field shape stopped being reported");
  assert.ok(found.some((f) => f.wcag.startsWith("4.1.2")));
});

test("A TRAP'S EVIDENCE COUNTS THE CONTROLS IT MISSED, not a subtraction on a different basis", () => {
  // The disjoint modal: the sweep announces the page BEHIND the dialog and Tab visits what is INSIDE it,
  // so both sets hold four and `swept - reached` is zero. `channelRelation` already had to become a set
  // difference for exactly this reason — the decision was fixed and the MESSAGE was not, so this printed
  // "never reached the other 0 of 4 controls" while asserting a keyboard trap.
  //
  // A number computed on a different basis from the claim it accompanies, in the sentence a human reads.
  const findings = ruleFindings({
    transcript: ["Checkout, document"],
    structure: { formFields: ["Full name, edit", "Email, edit", "Phone, edit", "Notes, edit"] },
    interaction: { focusOrder: ["Card number, edit", "Expiry, edit", "CVC, edit", "Postcode, edit",
      "Card number, edit"] },
  } as never).filter((f) => f.wcag.startsWith("2.1.2"));
  assert.equal(findings.length, 1, "the disjoint modal is a real trap and must still be reported");
  assert.doesNotMatch(findings[0].evidence, /reached (the other )?0 /,
    "an evidence string that says zero controls were missed contradicts the finding it is evidence for");
  assert.match(findings[0].evidence, /never reached 4 of the 4 controls/,
    "the missed count is the set difference, which is what the decision was made on");
});

test("2.4.2 MAKES NO CLAIM when the probe could not read a heading", () => {
  // `headingAfter` is `string | null` and null means the read FAILED, not that the page has no heading.
  // The title guard one line above already required both to be present; this one did not, so
  // `"Welcome" -> null` differed and the rule fired quoting `the page moved to null`.
  //
  // The rule's entire premise is that the VIEW MOVED. A failed read does not establish that.
  const route = (headingAfter: string | null) => ({
    transcript: ["Home, document"], structure: {},
    interaction: { routeChange: { control: "News, link", navigated: true,
      titleBefore: "Home", titleAfter: "Home", headingBefore: "Welcome", headingAfter } },
  } as never);
  assert.equal(ruleFindings(route("Latest news")).filter((f) => f.wcag.startsWith("2.4.2")).length, 1,
    "a heading that really changed is still a finding, or this passes by breaking the rule");
  assert.equal(ruleFindings(route(null)).filter((f) => f.wcag.startsWith("2.4.2")).length, 0,
    "an unread heading is 'cannot say', never 'the page moved to null'");
});

/**
 * #253: "the first heading changed" is a proxy for "the document moved", and three ordinary page shapes
 * defeat it identically — a consent overlay switching panels, a link opening a new tab, and a modal
 * opening. These two narrow on evidence NVDA itself provides (the link's own announcement; a `dialog`
 * container role), never on inferring a page shape from its content.
 */
test("#253: a link announced as opening elsewhere is not evidence THIS document navigated", () => {
  const route = (control: string) => ({
    transcript: ["Home, document"], structure: {},
    interaction: { routeChange: { control, navigated: true,
      titleBefore: "Home", titleAfter: "Home", headingBefore: "Welcome", headingAfter: "Latest news" } },
  } as never);
  assert.equal(ruleFindings(route("Cookie policy, opens in a new window, link"))
    .filter((f) => f.wcag.startsWith("2.4.2")).length, 0,
    "a link that tells the user it leaves this document cannot be evidence this document navigated");
  assert.equal(ruleFindings(route("Cookie policy, opens in a new tab, link"))
    .filter((f) => f.wcag.startsWith("2.4.2")).length, 0, "the tab wording must be caught too");
  assert.equal(ruleFindings(route("Latest news, link"))
    .filter((f) => f.wcag.startsWith("2.4.2")).length, 1,
    "an ordinary link must still be asserted -- this is a narrowing, not a mute");
});

test("#253: a heading inside a dialog container is not evidence the DOCUMENT navigated", () => {
  const route = (headingBefore: string, headingAfter: string) => ({
    transcript: ["Home, document"], structure: {},
    interaction: { routeChange: { control: "Manage cookies, link", navigated: true,
      titleBefore: "Home", titleAfter: "Home", headingBefore, headingAfter } },
  } as never);
  // A modal just opened: only the AFTER heading carries the container.
  assert.equal(ruleFindings(route("Welcome", "dialog, Manage your cookie preferences, heading, level 1"))
    .filter((f) => f.wcag.startsWith("2.4.2")).length, 0,
    "a heading that just opened inside a dialog is the modal shape, not a route change");
  // A consent overlay switching PANELS: both headings carry the same container, but differ from each
  // other, so the existing headingBefore === headingAfter guard cannot catch this one.
  assert.equal(ruleFindings(route(
    "dialog, Consent, step 1 of 2, heading, level 1", "dialog, Consent, step 2 of 2, heading, level 1"))
    .filter((f) => f.wcag.startsWith("2.4.2")).length, 0,
    "two different panels of the SAME dialog is not a document navigation");
  // A genuine route change, no dialog involved, must still be asserted.
  assert.equal(ruleFindings(route("Welcome", "Latest news"))
    .filter((f) => f.wcag.startsWith("2.4.2")).length, 1,
    "an ordinary heading change must still be asserted -- this is a narrowing, not a mute");
});

/**
 * #1867: `addStaleRouteTitle`'s own applicability guard used to bail on `headingBefore === headingAfter`
 * alone, reading a held-steady SITE-CHROME heading (GOV.UK/mygov.scot's top-of-page heading, which does not
 * change across a real navigation) as "nothing navigated" — even when the title genuinely differed and
 * NVDA's own document-change confirmation (`routeChange.navigated`, real since #1850) said otherwise. A
 * heading that changed is still evidence enough on its own; a heading that didn't now needs `navigated` to
 * say a transition happened at all.
 */
test("#1867: a held-steady heading with NVDA's navigation confirmed reaches the title comparison", () => {
  const route = (titleBefore: string, titleAfter: string, navigated: boolean) => ({
    transcript: ["Home, document"], structure: {},
    interaction: { routeChange: { control: "Vehicle tax, link", navigated,
      titleBefore, titleAfter, headingBefore: "GOV.UK", headingAfter: "GOV.UK" } },
  } as never);
  assert.equal(ruleFindings(route("Home - GOV.UK", "Vehicle tax - GOV.UK", true))
    .filter((f) => f.wcag.startsWith("2.4.2")).length, 0,
    "the title genuinely updated -- a real navigation with the right title is not a finding");
  assert.equal(ruleFindings(route("Home - GOV.UK", "Home - GOV.UK", true))
    .filter((f) => f.wcag.startsWith("2.4.2")).length, 1,
    "a confirmed navigation whose title never changed is exactly what this rule exists to catch -- the "
      + "heading-equality guard used to hide this population entirely");
  assert.equal(ruleFindings(route("Home - GOV.UK", "Vehicle tax - GOV.UK", false))
    .filter((f) => f.wcag.startsWith("2.4.2")).length, 0,
    "no navigation confirmed and the heading held steady -- nothing says a transition happened at all, "
      + "so the guard still returns");
  assert.equal(ruleFindings(route("Home - GOV.UK", "Home - GOV.UK", false))
    .filter((f) => f.wcag.startsWith("2.4.2")).length, 0,
    "same guard: an unconfirmed, held-steady heading must not be read as a stale-title failure either");
});

test("the 2.4.3 suppression counts a `section` container, which is what Edge 152 calls an unnamed form", () => {
  // THE REGRESSION A BROWSER UPGRADE WOULD HAVE CAUSED. `w3c/html-aria#423` made the `form` role
  // conditional on an accessible name, so Edge 152 announces an unnamed <form> as "section". This counter
  // gates 2.4.3: more than one such container means control names repeat by construction, and comparing
  // reading order with tab order across two of them invents a reordering. Counting only "form" returns 0
  // on a page of unnamed forms, the guard stops firing, and 2.4.3 goes back to accusing
  // `w3.org/WAI/tutorials/forms/validation/` — the false positive it was written to stop.
  //
  // TESTED DIRECTLY rather than through `ruleFindings`, and that is the second correction to this test.
  // Two attempts to build a firing 2.4.3 fixture asserted nothing: the first repeated control names so
  // `unambiguous` dropped them all, and the second put the container prefix on every line when NVDA
  // announces it ONCE ON ENTRY. Real captures then showed why a hand-written fixture was the wrong
  // instrument at all — the transcript carries a field's label and role on SEPARATE lines (bare "edit"),
  // so reconstructing one faithfully means reproducing most of the capture shape. The counter is the thing
  // that changed; test the thing that changed.
  const entry = (role: string) => [`${role}, Given name, edit`, "Family name, edit", "Postcode, edit"];

  assert.equal(repeatedStructureContainers(entry("form")), 1, "one form announced on entry");
  assert.equal(repeatedStructureContainers(entry("section")), 1,
    "Edge 152's name for the same thing must count the same");

  // Two containers is what actually suppresses, under EITHER announcement — the old one included, because
  // 3,246 captures on disk carry it and a rule that only reads the current browser cannot read its corpus.
  for (const role of ["form", "section"]) {
    assert.ok(repeatedStructureContainers([...entry(role), `${role}, Telephone, edit`, "Email, edit"]) > 1,
      `two "${role}" containers must exceed the threshold that suppresses 2.4.3`);
  }

  // A page with no such container must not suppress anything.
  assert.equal(repeatedStructureContainers(["heading, level 1, Contact us", "edit"]), 0);
});

test("1.4.13's Dismissable finding fires only on revealed+held+not-dismissed, and always as secondary", () => {
  // `focus-panel-undismissable`, moved from the trained scorer to the rules on 2026-09-05: the evidence is
  // a direct read of `focusRevealVerdict`'s own verdict, not an inference, but Dismissable itself carries
  // two exceptions this evidence cannot rule out ("unless the additional content communicates an input
  // error or does not obscure or replace other content") — so it reports `secondary`, never `conformance`.
  const capture = (focusReveal: unknown) => ({
    transcript: [], structure: {}, interaction: { focusReveal },
  } as never);

  const found = ruleFindings(capture({ revealed: true, focusHeld: true, dismissed: false,
    revealedBy: [["link", 1]] }));
  assert.equal(found.length, 1, "the genuine positive must fire exactly once");
  assert.equal(found[0].wcag, "1.4.13 Content on Hover or Focus");
  assert.equal(found[0].mapping, "secondary",
    "Dismissable's own exceptions (input error; does not obscure) are unruled-out by this evidence");

  // Every tri-state combination that is NOT the genuine positive must stay silent.
  const silent = [
    undefined,
    { revealed: false },                                              // nothing appeared on focus
    { revealed: null },                                                // census unavailable, or nothing focusable
    { revealed: true, focusHeld: true, dismissed: true },              // actually dismissed
    { revealed: true, focusHeld: false, dismissed: false },            // Escape navigated, did not dismiss
    { revealed: true, focusHeld: true, dismissed: null },              // census after Escape unavailable
  ];
  for (const focusReveal of silent) {
    assert.equal(ruleFindings(capture(focusReveal)).filter((f) => f.wcag.startsWith("1.4.13")).length, 0,
      `must make no claim on ${JSON.stringify(focusReveal)}`);
  }
});

// 2.4.7 F55 -- addFocusEventFindings walks the RAW `focusEvents.log` itself as of 2026-09-06 (see that
// function's own doc comment for the two capture-side designs it replaced and why both were wrong).
const focusEventsCapture = (focusEvents: unknown) => ({
  transcript: [], structure: {}, interaction: { focusEvents },
} as never);
const focusFindings = (log: unknown) =>
  ruleFindings(focusEventsCapture({ checked: true, log })).filter((f) => f.wcag.startsWith("2.4.7"));

test("TRUE POSITIVE FIRST: an ORPHANED focusout -- no matching focusin ever recorded -- is F55 regardless of what follows", () => {
  // The real shape from focus-removed-on-receipt-order.bad's 27-event log (trimmed to what matters): the
  // script intercepts focus so fast the browser's own focusin never fires, so "Delivery instructions"
  // (id 1) appears ONLY as a focusout, immediately followed by a real focusin elsewhere (id 2) -- which a
  // rule that only clears COMPLETED pairs on a destination would wrongly read as this control's own
  // redirect. This is the false negative that made the earlier capture-side designs catch 0 of 9 positives.
  const log = [
    { type: "focusin", id: 0, name: "Contact name", atMs: 3195 },
    { type: "focusout", id: 0, name: "Contact name", atMs: 5097 },
    { type: "focusout", id: 1, name: "Delivery instructions", atMs: 5098 }, // ORPHANED: no focusin for id 1
    { type: "focusin", id: 2, name: "Daytime telephone", atMs: 5098 },
    { type: "focusout", id: 2, name: "Daytime telephone", atMs: 5711 },
  ];
  const found = focusFindings(log);
  assert.equal(found.length, 1, "the orphaned control must be caught, not cleared by id 2's real focusin");
  assert.match(found[0].evidence, /Delivery instructions/);
  assert.match(found[0].evidence, /never fully received/);
  assert.equal(found[0].mapping, "secondary",
    "a focus-event read is evidence the mechanism is absent, not a read of a visible indicator");
});

test("the SAME orphaned control across two laps of a ring reports once PER LAP: two findings, distinct by atMs", () => {
  // The real 27-event log wraps the ring twice. HISTORY: this test asserted ONE finding, and its comment
  // was corrected once (#811) to say why -- id 1's FIRST orphaned focusout sits at index 0, which
  // `focusLossVerdict` then read as `"unpairable"`, so it never reached `add()`. #2602 deleted that
  // exception (protocol 22 records what already held focus, so a bare focusout at `log[0]` is no longer
  // something the capture produces), and the first lap is now an ordinary orphan. Two laps, two genuine
  // events 9484ms apart: `atMs` is in the evidence (#811), so `add()`'s dedup keeps both.
  const log = [
    { type: "focusout", id: 1, name: "Delivery instructions", atMs: 5098 },
    { type: "focusin", id: 2, name: "Daytime telephone", atMs: 5098 },
    { type: "focusout", id: 2, name: "Daytime telephone", atMs: 5711 },
    { type: "focusin", id: 0, name: "Contact name", atMs: 12646 },
    { type: "focusout", id: 0, name: "Contact name", atMs: 14582 },
    { type: "focusout", id: 1, name: "Delivery instructions", atMs: 14582 },
    { type: "focusin", id: 2, name: "Daytime telephone", atMs: 14583 },
  ];
  assert.equal(focusLossVerdict(log, 0).kind, "finding", "the first lap is an orphan like any other");
  assert.equal(focusLossVerdict(log, 5).kind, "finding");
  assert.deepEqual(focusFindings(log).map((f) => f.evidence), [
    "Delivery instructions (id 1, at 5098ms): focus was never fully received before it was removed",
    "Delivery instructions (id 1, at 14582ms): focus was never fully received before it was removed",
  ]);
});

test("#811: two genuinely distinct focusout events on the same control, close together, both survive -- "
  + "the V1 rehearsal's own shape (issue #811), verbatim from its stored log", () => {
  // DanBeckDev/a11ign-v1-rehearsal, run 34364673899, `a11ign-result.json`, `interaction.focusEvents.log`
  // indices 6-13. `BUTTON` (id 2) never receives a witnessed focusin anywhere in this window -- each of
  // its three focusout events is independently unpairable-by-receipt, and NVDA's "Filter headings" (id 1)
  // receives focus for 24-26ms between each one, well under FOCUS_SCRIPT_WINDOW_MS. Before #811's fix,
  // all three produced the byte-identical evidence "BUTTON (id 2): focus was never fully received before
  // it was removed" and `add()`'s `wcag|evidence` key collapsed them to one line; the artifact's own
  // `verdict.findings` confirms it (6 findings total, one BUTTON line, not three).
  const log = [
    { type: "focusin", id: 1, name: "Filter headings", atMs: 77961 },
    { type: "focusout", id: 1, name: "Filter headings", atMs: 82459 },
    { type: "focusout", id: 2, name: "BUTTON", atMs: 82460 },
    { type: "focusin", id: 1, name: "Filter headings", atMs: 82461 },
    { type: "focusout", id: 1, name: "Filter headings", atMs: 82485 },
    { type: "focusout", id: 2, name: "BUTTON", atMs: 82486 },
    { type: "focusin", id: 1, name: "Filter headings", atMs: 82487 },
    { type: "focusout", id: 1, name: "Filter headings", atMs: 82488 },
    { type: "focusout", id: 2, name: "BUTTON", atMs: 82488 },
  ];
  const buttonFindings = focusFindings(log).filter((f) => f.evidence.startsWith("BUTTON"));
  assert.equal(buttonFindings.length, 3,
    "three distinct real focusout events on BUTTON (id 2) must produce three findings, not one collapsed "
    + "by a dedup key blind to which occurrence produced the evidence");
  assert.deepEqual(buttonFindings.map((f) => f.evidence), [
    "BUTTON (id 2, at 82460ms): focus was never fully received before it was removed",
    "BUTTON (id 2, at 82486ms): focus was never fully received before it was removed",
    "BUTTON (id 2, at 82488ms): focus was never fully received before it was removed",
  ]);
});

test("#811 MUTATION TARGET: two genuinely distinct occurrences of identical evidence text, at different "
  + "atMs, must both survive `ruleFindings`' shared dedup -- reverting the evidence to drop `atMs` "
  + "collapses this back to one and must fail", () => {
  // Constructed directly rather than via a real log, to isolate the ONE property this test exists to pin:
  // two `finding`-kind verdicts whose pre-#811 evidence text was byte-identical must still both reach
  // `ruleFindings`'s output. Both are index !== 0 and orphaned (no preceding focusin for their own id), so
  // both independently reach `focusLossVerdict`'s `"finding"` branch -- unlike the two-laps-of-a-ring test
  // above, where only one candidate ever exists.
  const log = [
    { type: "focusin", id: 9, name: "Other", atMs: 1 },
    { type: "focusout", id: 9, name: "Other", atMs: 2 },
    { type: "focusout", id: 4, name: "Coupon", atMs: 100 },
    { type: "focusin", id: 9, name: "Other", atMs: 101 },
    { type: "focusout", id: 9, name: "Other", atMs: 102 },
    { type: "focusout", id: 4, name: "Coupon", atMs: 200 },
  ];
  assert.equal(focusLossVerdict(log, 2).kind, "finding");
  assert.equal(focusLossVerdict(log, 5).kind, "finding");
  const couponFindings = focusFindings(log).filter((f) => f.evidence.startsWith("Coupon"));
  assert.equal(couponFindings.length, 2,
    "two genuinely distinct orphaned focusout events on the same control, id 4, must not collapse to one "
    + "just because the pre-#811 evidence text ('focus was never fully received...') would have matched");
});

test("REDIRECTION IS NOT F55: a completed receipt that lands on a DIFFERENT real control is silent", () => {
  // The real 17-event log from keyboard-trap-modal-escape.good, CONFORMANT: a modal claims focus for its
  // first field (id 0 held 0ms, landed on id 1 within 1ms) and the tab ring wraps (id 5 held 0ms, landed
  // on id 1 within 0ms). F55's own text (w3.org/WAI/WCAG22/Techniques/failures/F55) is explicit that every
  // example is a destination-less `.blur()` -- redirecting to a real control is not this failure.
  const log = [
    { type: "focusin", id: 0, name: "Full name", atMs: 3189 },
    { type: "focusout", id: 0, name: "Full name", atMs: 3189 },
    { type: "focusin", id: 1, name: "House number", atMs: 3190 },
    { type: "focusout", id: 1, name: "House number", atMs: 5105 },
    { type: "focusin", id: 2, name: "Street", atMs: 5106 },
    { type: "focusout", id: 2, name: "Street", atMs: 5718 },
    { type: "focusin", id: 3, name: "Town", atMs: 5719 },
    { type: "focusout", id: 3, name: "Town", atMs: 6328 },
    { type: "focusin", id: 4, name: "County", atMs: 6329 },
    { type: "focusout", id: 4, name: "County", atMs: 7964 },
    { type: "focusin", id: 5, name: "A", atMs: 7965 },
    { type: "focusout", id: 5, name: "A", atMs: 7965 },
    { type: "focusin", id: 1, name: "House number", atMs: 7965 },
    { type: "focusout", id: 1, name: "House number", atMs: 8568 },
    { type: "focusin", id: 2, name: "Street", atMs: 8569 },
    { type: "focusout", id: 2, name: "Street", atMs: 9174 },
    { type: "focusin", id: 3, name: "Town", atMs: 9175 },
  ];
  assert.deepEqual(focusFindings(log), [],
    "this exact 17-event log was the real false positive -- it must stay silent");
});

test("ordinary Tab transitions produce NO finding, however adjacent the pair looks", () => {
  // Per the UI Events spec, a Tab transition from A to B fires focusout(A) THEN focusin(B) as one
  // browser-level change, so A's own focusin is followed, a few entries later, by A's own focusout --
  // exactly the F55 shape by adjacency alone. TIME is what tells them apart: an ordinary transition's
  // focusout is caused by the NEXT Tab press, hundreds of ms away, never single digits.
  //
  // Deliberately starts on a focusin, not a leading focusout: a log opening on a bare focusout is its own,
  // separately-tested shape ("a lone focusout with nothing preceding it at all is still F55" below) and
  // would make THIS fixture assert two different things at once.
  const log = [
    { type: "focusin", id: 0, name: "First name", atMs: 1 },
    { type: "focusout", id: 0, name: "First name", atMs: 850 },
    { type: "focusin", id: 1, name: "Last name", atMs: 851 },
    { type: "focusout", id: 1, name: "Last name", atMs: 1600 },
    { type: "focusin", id: 2, name: "Submit", atMs: 1601 },
  ];
  assert.deepEqual(focusFindings(log), []);
});

test("a completed pair held under the window with NO landing at all is F55 -- the textbook destination-less blur", () => {
  const log = [
    { type: "focusin", id: 1, name: "Promo code", atMs: 851 },
    { type: "focusout", id: 1, name: "Promo code", atMs: 853 },
  ];
  const found = focusFindings(log);
  assert.equal(found.length, 1);
  assert.match(found[0].evidence, /Promo code/);
  assert.match(found[0].evidence, /held 2ms/);
});

test("landing back on the SAME control does not count as a destination", () => {
  const log = [
    { type: "focusin", id: 1, name: "Promo code", atMs: 851 },
    { type: "focusout", id: 1, name: "Promo code", atMs: 853 },
    { type: "focusin", id: 1, name: "Promo code", atMs: 854 },
  ];
  assert.equal(focusFindings(log).length, 1, "'landing' on itself is not a real destination");
});

test("a landing that arrives too slowly is the probe's OWN next Tab press, not the same script tick", () => {
  const log = [
    { type: "focusin", id: 1, name: "Promo code", atMs: 851 },
    { type: "focusout", id: 1, name: "Promo code", atMs: 853 },
    { type: "focusin", id: 2, name: "Submit", atMs: 1700 }, // ~850ms later -- an ordinary Tab press
  ];
  assert.equal(focusFindings(log).length, 1,
    "a slow landing is an unrelated recovery, not evidence the strip never happened");
});

test("matched by id, never by name -- two DIFFERENT controls sharing a name is not F55", () => {
  const log = [
    { type: "focusin", id: 0, name: "Submit", atMs: 10 },
    { type: "focusout", id: 0, name: "Submit", atMs: 900 },
    { type: "focusin", id: 1, name: "Submit", atMs: 901 },
  ];
  assert.deepEqual(focusFindings(log), [],
    "different ids, same name, ~900ms apart -- an ordinary Tab transition, not F55");
});

test("more than one control can exhibit F55 in the same capture, and both are reported", () => {
  const log = [
    { type: "focusin", id: 0, name: "Coupon", atMs: 10 },
    { type: "focusout", id: 0, name: "Coupon", atMs: 11 },
    { type: "focusin", id: 1, name: "Gift card", atMs: 500 },
    { type: "focusout", id: 1, name: "Gift card", atMs: 501 },
  ];
  const found = focusFindings(log);
  assert.deepEqual(found.map((f) => f.evidence.split(" (")[0]), ["Coupon", "Gift card"]);
});

test("THE LOG'S FIRST EVENT IS NO LONGER SPECIAL: a bare focusout at index 0 is F55 like any other -- reversed a fourth time, by the protocol-22 reading", () => {
  // THIS TEST HAS NOW ASSERTED FOUR ANSWERS, and the history is the useful part (issue #62).
  //
  // ORIGINALLY (before 2026-09-06) it read "a lone focusout with nothing preceding it at all is still
  // F55 -- it is orphaned by definition", correctly for a genuine orphan, but blind to the ambiguity below.
  //
  // THEN (2026-09-06, `known-gaps.md` §42) it flipped to "never F55", when the first real-page recapture
  // showed 37 conformant pages carrying exactly this shape at `log[0]`.
  //
  // THEN it flipped a third time to "F55 like any other", on the premise that
  // `installFocusEventListenerBeforeFirstFocus` (`capture-core.mjs`) makes `log[0]` always a real
  // listener-witnessed focusin -- true of a FRESH capture only. Issue #62 measured the captures already on
  // disk: `rules:real-pages` produced 80 findings at exactly this position, so the premise had not landed
  // for the evidence this rule is actually scored against, and it became UNPAIRABLE.
  //
  // NOW (#2602) it is "F55 like any other" again, reversed a FOURTH time by MEASUREMENT and not by
  // reasoning: protocol 22 (#2587) records what already held focus as an `initial: true` focusin, and
  // #2550's reading of the protocol-22 real-page captures found `focusout`-first in 0 of 98 with a log,
  // beside 9 `initial` entries. The premise the third answer lacked has landed for the evidence in use.
  //
  // WHAT THIS COSTS, said where the history is told: a STORED capture at protocol 21 or below that opens on
  // a bare focusout now yields a `secondary` 2.4.7 finding where it yielded silence. `RuleInput` carries no
  // capture protocol, so the rule cannot tell such a capture apart.
  const log: { type: string; id: number; name: string; atMs: number }[] =
    [{ type: "focusout", id: 0, name: "Whatever held focus when the listener installed", atMs: 5 }];
  assert.deepEqual(focusLossVerdict(log, 0), { kind: "finding",
    evidence: "Whatever held focus when the listener installed (id 0, at 5ms): "
      + "focus was never fully received before it was removed" });
  assert.equal(focusFindings(log).length, 1);
  assert.equal(focusFindings(log)[0].mapping, "secondary",
    "an inferred F55 is a referral, so a stored pre-22 capture reaching this branch yields cantTell, not violated");
});

test("#2602: the same-id REVERSED pair at index 0 is a finding, byte-identical to what it was before the index-0 exception was deleted", () => {
  // `focus-event-order.test.ts`'s mechanism: a synchronous `.blur()` from a `focus` handler runs before the
  // browser's own `focusin` completes, so `focusout(X)` reaches the log ahead of `focusin(X)`. The deleted
  // branch carved this shape OUT of its own exception, so the deletion must not move it. The expected
  // values below were read off the ORIGINAL `rules.ts` (`git show 2f0c77d5b:packages/judge/src/rules.ts`) before the edit.
  const evidence = "A (id 0, at 5ms): focus was never fully received before it was removed";
  const reversed = [
    { type: "focusout", id: 0, name: "A", atMs: 5 },
    { type: "focusin", id: 0, name: "A", atMs: 5 },
  ];
  assert.deepEqual(focusLossVerdict(reversed, 0), { kind: "finding", evidence });
  assert.deepEqual(focusFindings(reversed).map((f) => f.evidence), [evidence]);
  // A reversed pair one index later was never special, and is the same finding.
  const later = [{ type: "focusin", id: 9, name: "O", atMs: 1 }, ...reversed];
  assert.deepEqual(focusLossVerdict(later, 1), { kind: "finding", evidence });
});

test("PRE-PROTOCOL-22 REAL-PAGE SHAPE (nhs.uk): kept as a regression fixture, and it is now a FINDING (#2602)", () => {
  // www.nhs.uk/service-search/find-a-gp, verbatim from its stored log (first five events). This is one of
  // the 80 real-page findings issue #62 closed, and the reason the `i === 0` exception existed until #2602.
  //
  // THE SAME SIGNATURE THE NINE GENUINE POSITIVES SHOW ONE INDEX LATER: `id 0`'s bare focusout at `atMs:
  // 3171` is followed, within the SAME MILLISECOND (3171), by a real focusin on `id 1` -- exactly the
  // "Tab had already moved on" shape `focus-removed-on-receipt-order.bad`'s own fixture shows at index 2.
  //
  // THIS LOG IS EVIDENCE OF THE OLD CAPTURE-SIDE BUG (the listener starting after `id 0` already held
  // focus), and nothing in a `focusin`/`focusout` log records when the LISTENER started. It used to be
  // unpairable for that reason. Protocol 22 records the element that already held focus as `initial: true`,
  // so a capture taken now cannot produce this shape, and the exception was deleted (#2602). What is left
  // is the cost of deleting it: a STORED capture at protocol 21 or below with this shape now reads as a
  // finding. This fixture is kept as the permanent record of that shape, and pins that cost.
  const log = [
    { type: "focusout", id: 0, name: "A", atMs: 3171 },
    { type: "focusin", id: 1, name: "nhsuk-cookie-banner__link_accept_analytics", atMs: 3171 },
    { type: "focusout", id: 1, name: "nhsuk-cookie-banner__link_accept_analytics", atMs: 4663 },
    { type: "focusin", id: 2, name: "nhsuk-cookie-banner__link_accept", atMs: 4663 },
    { type: "focusout", id: 2, name: "nhsuk-cookie-banner__link_accept", atMs: 5298 },
  ];
  assert.deepEqual(focusLossVerdict(log, 0), { kind: "finding",
    evidence: "A (id 0, at 3171ms): focus was never fully received before it was removed" });
  assert.equal(focusFindings(log).length, 1,
    "the one orphan at index 0; the two completed receipts after it (1.5s and 0.6s) are ordinary Tab transitions");
});

test("focusLossVerdict: unpairable, clear and finding are three distinct values, never collapsed to one null", () => {
  // The direct proof that "we could not ask" (unpairable) and "we asked and it was fine" (clear) cannot
  // be silently merged -- the exact defect class this criterion's own history keeps producing one layer
  // in from where it was last fixed (`docs/known-gaps.md` §42, then again here for issue #62).
  // Unpairable is now produced only by an `initial` hold (#2587), no longer by a position (#2602).
  const initialThenLoss = [{ type: "focusin", id: 0, name: "X", atMs: 0, initial: true },
    { type: "focusout", id: 0, name: "X", atMs: 5 }];
  assert.deepEqual(focusLossVerdict(initialThenLoss, 1), { kind: "unpairable" });

  const ordinaryTab = [
    { type: "focusin", id: 0, name: "First name", atMs: 1 },
    { type: "focusout", id: 0, name: "First name", atMs: 850 },
  ];
  assert.deepEqual(focusLossVerdict(ordinaryTab, 1), { kind: "clear" });

  const realStrip = [
    { type: "focusin", id: 0, name: "Promo code", atMs: 851 },
    { type: "focusout", id: 0, name: "Promo code", atMs: 853 },
  ];
  assert.deepEqual(focusLossVerdict(realStrip, 1),
    { kind: "finding", evidence: "Promo code (id 0, at 853ms): focus held 2ms" });
});

// #2587 (protocol 22): the install records what ALREADY held focus as the log's first entry, `initial: true`.
// Its `atMs` is the INSTALL moment, so a `heldMs < FOCUS_SCRIPT_WINDOW_MS` test against it would manufacture
// an F55 from the capture's own timing. The four fixtures below share one shape and differ in ONE thing
// each, so each mutation of the `initial` check turns exactly the fixtures that depend on it red.
const initialHold = { type: "focusin", id: 0, name: "Accept cookies", atMs: 0, initial: true };

test("#2587 (a): an initial focusin, its focusout, then a landing on a DIFFERENT control in the window is not a finding", () => {
  const log = [initialHold,
    { type: "focusout", id: 0, name: "Accept cookies", atMs: 10 },
    { type: "focusin", id: 1, name: "Search", atMs: 12 }];
  assert.deepEqual(focusLossVerdict(log, 1), { kind: "clear" });
  assert.equal(focusFindings(log).length, 0);
});

test("#2587 (a2): the same, but the landing is OUTSIDE the window -- unpairable, where an unflagged focusin would be a 10ms F55", () => {
  // (a) alone cannot tell the `initial` check from its absence: a landing inside the window clears either way.
  // This is the fixture that goes red when the check is dropped, because the hold time (10ms, read off the
  // install moment) would then be believed and nothing would redirect it.
  const log = [initialHold,
    { type: "focusout", id: 0, name: "Accept cookies", atMs: 10 },
    { type: "focusin", id: 1, name: "Search", atMs: 90 }];
  assert.deepEqual(focusLossVerdict(log, 1), { kind: "unpairable" });
  assert.equal(focusFindings(log).length, 0);
});

test("#2587 (b): an initial focusin, its focusout, then no landing is UNPAIRABLE -- never a finding, never 'clear'", () => {
  const log = [initialHold, { type: "focusout", id: 0, name: "Accept cookies", atMs: 10 }];
  assert.deepEqual(focusLossVerdict(log, 1), { kind: "unpairable" },
    "focus left a control whose arrival nobody witnessed: silence, but not a vindication of the page");
  assert.equal(focusFindings(log).length, 0);
});

test("#2587 (c): a NON-initial focusin/focusout pair in the window still asserts exactly as before", () => {
  const pair = (initial: boolean) => [
    { type: "focusin", id: 0, name: "Promo code", atMs: 0, ...(initial ? { initial } : {}) },
    { type: "focusout", id: 0, name: "Promo code", atMs: 10 }];
  assert.deepEqual(focusLossVerdict(pair(false), 1),
    { kind: "finding", evidence: "Promo code (id 0, at 10ms): focus held 10ms" });
  assert.equal(focusFindings(pair(false)).length, 1);
  // The pair differs from the unpairable one above by the flag alone, so the flag is what decides.
  assert.deepEqual(focusLossVerdict(pair(true), 1), { kind: "unpairable" });
});

test("#2587 (c2): an initial entry on one control does not exempt a witnessed pair on ANOTHER", () => {
  const log = [initialHold,
    { type: "focusin", id: 1, name: "Promo code", atMs: 900 },
    { type: "focusout", id: 1, name: "Promo code", atMs: 905 }];
  assert.equal(focusLossVerdict(log, 2).kind, "finding");
  assert.equal(focusFindings(log).length, 1);
});

test("CORPUS POSITIVE SHAPE: the same orphan one index later IS F55, so the fix cannot go deaf", () => {
  // focus-removed-on-receipt-order.bad, verbatim from its stored log (first four events), and the pairing
  // with the test above is the whole point: the two differ ONLY in whether a focusin precedes them. This
  // is the guard against the failure mode that matters more than the false positives -- "a rule can be
  // clean because it has gone DEAF", where a real-page number looks excellent for the worst reason.
  const log = [
    { type: "focusin", id: 0, name: "Contact name", atMs: 3295 },
    { type: "focusout", id: 0, name: "Contact name", atMs: 5213 },
    { type: "focusout", id: 1, name: "Delivery instructions", atMs: 5214 }, // ORPHANED, and index > 0
    { type: "focusin", id: 2, name: "Daytime telephone number", atMs: 5214 },
  ];
  const found = focusFindings(log);
  assert.equal(found.length, 1, "an orphan the listener was watching for is still F55");
  assert.match(found[0].evidence, /Delivery instructions/);
});

// #1255: THIS TEST'S NAME USED TO CLAIM A DISCRIMINATION ITS ASSERTION CANNOT MAKE.
//
// It read "`checked: false` is 'cannot say', never 'no findings' -- must never read as a clean zero",
// and it asserts ZERO findings. The very next test asserts a confirmed, empty log gives ZERO too.
// Driven against the real recorded artefact, the two are byte-identical here:
//
//   unconfirmed (checked:false + why)  ->  []
//   confirmed, empty log               ->  []      identical
//
// THE BYTES CANNOT CARRY THE DISTINCTION AT THIS LAYER, because findings are this function's only
// output and "cannot say" has no finding to emit. What the assertion below really checks is that an
// unreadable log is not ACCUSED -- which is worth pinning and is not the same claim. The distinction
// lives in `outcomes.ts` (`cantTell` vs `inapplicable`), pinned by `outcomes.test.ts`'s #1255 tests.
//
// A name that claims more than its assertion checks is the same defect one level up from the one this
// family is about: #29 read this layer and concluded nothing separates the two, which is true HERE.
test("`checked: false` is not ACCUSED -- an unreadable log emits no finding (the distinction itself "
  + "lives in outcomes.ts, which this layer cannot express)", () => {
  assert.equal(ruleFindings(focusEventsCapture({ checked: false, why: "no event log", log: null }))
    .filter((f) => f.wcag.startsWith("2.4.7")).length, 0);
  assert.equal(ruleFindings(focusEventsCapture(undefined)).filter((f) => f.wcag.startsWith("2.4.7")).length, 0);
});

test("a real, checked, empty log is a real zero: the oracle ran and found nothing", () => {
  assert.equal(focusFindings([]).length, 0);
});

/**
 * #812 — A BEFORE/AFTER PAIR NAMING TWO DIFFERENT CONTROLS IS NOT EVIDENCE ABOUT EITHER.
 *
 * The V1 rehearsal's only 4.1.2 finding came from `interaction.stateChanges[1]` in `a11ign-result.json`
 * (`DanBeckDev/a11ign-v1-rehearsal`, run 34364673899), quoted verbatim below. `probeDisclosure` activates
 * a control and records `after` from `reportCurrentFocus` — **whatever holds focus afterwards** — so
 * activating a nav button that reveals a submenu recorded the submenu's own button as `after`.
 *
 * The literal `focused` token in that string is `reportCurrentFocus`'s own output: the capture was saying
 * which question it answered, and nothing read it.
 */
const REHEARSAL_PLATFORM =
  "clickable, banner landmark, Global, navigation landmark, list, with 6 items, Platform, button, collapsed";
const REHEARSAL_OUTLINE = "Outline, menu button, focused, collapsed, sub Menu";

const stateChange = (control: string, after: string) =>
  ({ transcript: [], interaction: { stateChanges: [{ control, after }] } });

// #828/#1773 -- THIS is `sameControlAnnounced`'s own mutation coverage, not just #812's regression test.
// Platform and Outline announce the SAME expandable state (`collapsed`), so if the identity gate below were
// deleted, `readDisclosurePair` would return `{from: "collapsed", to: "collapsed"}` -- `pair.from === pair.to`
// -- which `addSilentStateChanges` reads as a silent state change and asserts, against Platform, from
// evidence that is actually about Outline. Verified by hand, 2026-09-19: deleting the
// `if (!sameControlAnnounced(...)) return null;` line turns exactly this test red, by name, with
// `ruleFindings` now returning one 4.1.2 finding quoting Platform's own announcement -- the wrong-control
// assertion #828 measured 82 times in the corpus without ever exercising this gate.
test("#812/#1773 MUTATION TARGET: two different controls announcing the SAME expandable state produce "
  + "NO 4.1.2 finding", () => {
  assert.deepEqual(ruleFindings(stateChange(REHEARSAL_PLATFORM, REHEARSAL_OUTLINE)), [],
    "both sides say `collapsed`, which is a true statement about two strings describing two controls — "
    + "the capture never re-read Platform, so nothing here is evidence about Platform's state");
});

test("#812 MUTATION TARGET: a genuine same-control pair still fails 4.1.2", () => {
  // The guard must not have bought its silence by refusing everything. This is the finding the rule
  // exists for, and it is the flagship one: a control activated and still announcing its old state.
  const found = ruleFindings(stateChange("Platform, button, collapsed", "Platform, button, focused, collapsed"));
  assert.equal(found.length, 1, "a real silent state change stopped being asserted");
  assert.match(found[0].wcag, /^4\.1\.2/);
});

test("#812: a same-control pair whose state DID change stays silent, as before", () => {
  assert.deepEqual(
    ruleFindings(stateChange("Platform, button, collapsed", "Platform, button, focused, expanded")), []);
});

test("#812: two UNNAMED controls do not establish identity by both being unnamed", () => {
  // `parseAnnouncement` returns "" when NVDA announced no name, so comparing "" with "" would establish
  // identity from the absence of the thing that establishes it. An unnamed control is a 4.1.2 finding in
  // its own right (`addUnnamedControls`) and is not evidence about another unnamed control.
  assert.deepEqual(ruleFindings(stateChange("button, collapsed", "button, focused, collapsed")), [],
    "an empty name is not an identity");
});

// A11-1105: the titles, headings and next stop are kept on a press that timed out, so the `error` is all that stops a
// finding. The Enter may never have reached the page.
const PRESSED = { control: "Skip to content, link", titleBefore: "Shop", titleAfter: "Shop", headingBefore: "Shop",
  headingAfter: "Basket", nextFocusAfter: "Home, link" };
const routeFindings = (routeChange: Record<string, unknown>) => criteria(ruleFindings({ transcript: [],
  interaction: { focusOrder: ["Home, link", "Deals, link"], routeChange } } as never));

test("A11-1105: a link press that timed out gives no 2.4.1 and no 2.4.2 finding, where a silent one gives both", () => {
  const silent = routeFindings({ ...PRESSED, announced: "" });
  assert.ok(silent.includes("2.4.1") && silent.includes("2.4.2"), `the positive control: ${silent.join()}`);
  const timedOut = routeFindings({ ...PRESSED, announced: null, error: "not measured: route timed out after 5000ms" });
  assert.equal(timedOut.includes("2.4.1") || timedOut.includes("2.4.2"), false, timedOut.join());
});
