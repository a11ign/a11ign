// WHERE THE EXAMINATION ENDED (#1363): the pure half, over captures built from rehearsal 2's own strings.
// The real artifacts are driven through the real producer in `packages/cli/src/left-site-acceptance.test.ts`.
import { test } from "node:test";
import assert from "node:assert/strict";

import type { CaptureResult } from "./index.js";
import { announcesANewWindow, leftSite, leftSiteReason, withinTheSite, type SiteBoundCapture } from "./left-site.js";

// Quoted from run 34767932873's `a11ign-result.json` (#915's rehearsal 2).
const EMBED = "main landmark, Web Accessibility Perspectives: Video Captions, region, Video, frame, clickable, "
  + "thumbnail-image, graphic, button";
const YOUTUBE_TAB = "W 3C Web Accessibility Initiative (WAI) - You Tube - Memory usage - 293 MB, tab, focused, "
  + "selected, youtube dot com, 1 of 1";
const ADDRESS_BAR = "Address and search bar, search landmark, focused, collapsed, Search or enter web address, Ctrl "
  + "plus, L, selected https: slash slash www dot youtube dot com slash channel slash UCU 6ljj 3m 1fgl I Pj Sjs 2Dp RA";

/** The rehearsal's shape: the embed is the first form field, and everything after it ran on youtube.com. */
function rehearsalShape(overrides: Partial<SiteBoundCapture> = {}): SiteBoundCapture {
  return {
    url: "https://www.w3.org/WAI",
    structure: {
      headings: ["W 3C Web Accessibility Initiative Home, heading, level 1"],
      landmarks: ["main landmark"],
      formFields: [EMBED, "Search, button", "Subscribe, button"],
      links: ["You Tube Home, link"],
      graphics: [],
      lists: [],
      frames: [],
      tableCells: [],
    },
    interaction: {
      controls: [EMBED, "Search, button", "Subscribe, button"],
      stateChanges: [],
      formChanges: [
        { control: EMBED, kind: "taskButton", after: "Opening new window" },
        { control: "Subscribe, button", kind: "submit", after: "Want to subscribe to this channel?" },
        { control: "You Tube Home, link", kind: "route", after: "same page" },
      ],
      postSubmitFields: ["Search, button"],
      postSubmitNames: ["YouTube"],
      navigatedOnSubmit: { checked: true, navigated: false },
      focusOrder: ["You Tube Home, link, focused, linked", YOUTUBE_TAB, ADDRESS_BAR],
      routeChange: { control: "You Tube Home, link", navigated: true },
    },
    ...overrides,
  };
}

test("#1363: an older capture's excursion is DERIVED from the activation that announced a new window", () => {
  assert.deepEqual(leftSite(rehearsalShape()), {
    control: EMBED,
    kind: "taskButton",
    phase: "sweep",
    from: "https://www.w3.org/WAI",
    to: "https://www.youtube.com",
    source: "derived",
    evidence: "Opening new window",
  });
});

test("#1363: a capture whose activations all stayed on the page has no excursion", () => {
  const stayed = rehearsalShape();
  stayed.interaction!.formChanges = [{ control: "Search, button", kind: "submit", after: "dialog" }];
  assert.equal(leftSite(stayed), null);
});

test("#1363: Edge's own New Tab BUTTON is not an activation opening a tab", () => {
  assert.equal(announcesANewWindow("New Tab, button, focused, New tab (Ctrl plus T), Ctrl plus, T"), false);
  assert.equal(announcesANewWindow("Opening new tab"), true);
});

test("#1363: the cut keeps what ran before the excursion and names everything after it", () => {
  const capture = rehearsalShape();
  const before = JSON.stringify(capture);
  const left = leftSite(capture)!;
  const { capture: within, notExamined } = withinTheSite(capture, left);

  assert.deepEqual(within.structure!.headings, capture.structure!.headings, "headings were swept on the page");
  assert.deepEqual(within.structure!.landmarks, capture.structure!.landmarks);
  assert.deepEqual(within.structure!.formFields, [EMBED], "fields up to and including the control that left");
  assert.deepEqual(within.interaction!.controls, [EMBED]);
  assert.deepEqual(within.interaction!.formChanges, [capture.interaction!.formChanges![0]],
    "the activation that left is the page's own behaviour; nothing after it is");

  for (const gone of ["links", "graphics", "lists", "frames", "tableCells"]) {
    assert.equal(gone in within.structure!, false, `${gone} ran on the other site`);
  }
  for (const gone of ["postSubmitFields", "postSubmitNames", "navigatedOnSubmit", "focusOrder", "routeChange"]) {
    assert.equal(gone in within.interaction!, false, `${gone} ran on the other site`);
  }
  // #1377: every channel of a step after the excursion, present or not -- the list used to name only the keys this
  // shape happened to carry, which is how the focus pass's opt-in channels went missing on a live capture.
  assert.deepEqual(notExamined, ["formFields", "graphics", "links", "lists", "frames", "tableCells",
    "navigatedOnSubmit", "postSubmitNames", "postSubmitFields", "focusContext", "focusReveal", "focusOrder",
    "focusEvents", "dialogEscape", "arrowNavigation", "typedFeedback", "routeChange"]);
  assert.deepEqual(within.observed!.links, { asked: false, why: leftSiteReason(left) });
  assert.equal(leftSiteReason(left), `left the site at "${EMBED}"`);
  assert.equal(JSON.stringify(capture), before, "the input is not modified");
});

test("#1363: a RECORDED excursion in the route-change probe removes that probe and nothing before it", () => {
  const capture = rehearsalShape();
  capture.interaction!.formChanges = [];
  capture.interaction!.leftSite = {
    control: "You Tube Home, link", kind: "route", phase: "routeChange",
    from: "https://www.w3.org/WAI", to: "https://www.youtube.com/", evidence: "https://www.youtube.com/",
  };
  const left = leftSite(capture)!;
  assert.equal(left.source, "recorded");
  const { capture: within, notExamined } = withinTheSite(capture, left);
  assert.deepEqual(notExamined, ["routeChange"]);
  assert.deepEqual(within.structure!.links, capture.structure!.links);
  assert.deepEqual(within.interaction!.focusOrder, capture.interaction!.focusOrder);
});

test("#1363: with the focus pass FIRST, a sweep excursion leaves the focus pass standing", () => {
  const capture = rehearsalShape({ diagnostics: [{ event: "probeOrder", order: "focus,sweep" }] });
  const { capture: within, notExamined } = withinTheSite(capture, leftSite(capture)!);
  assert.deepEqual(within.interaction!.focusOrder, capture.interaction!.focusOrder, "it ran before the sweep");
  assert.equal(notExamined.includes("focusOrder"), false);
  assert.equal(notExamined.includes("links"), true);
});


/**
 * #1377: A SKIPPED STEP'S CHANNELS ARE NAMED WHETHER OR NOT THEIR KEYS ARE PRESENT.
 *
 * The worker's `interactionEvidence` writes `routeChange`, `typedFeedback`, `focusContext`, `focusReveal` and
 * `focusEvents` only when truthy (capture-probes.mjs), so on a LIVE capture whose excursion happened in the sweep the
 * skipped focus pass leaves those keys ABSENT. `removeStep` named a channel only `if (key in interaction)`, so they
 * never reached `notExamined`, and 1.4.13, 3.2.1 and 3.2.2 read `inapplicable` ("the page exposed nothing of the
 * kind") where they must read NOT EXAMINED (worker-judge's re-review of #1376, 5655101732).
 *
 * The worker's own `observed` marks cannot be the source: `CHANNELS_OF_A_SKIPPED_STEP.focus` (capture-pure.mjs) is
 * `focusOrder` plus `FOCUS_DEPENDENT_PROBES` -- dialogEscape, arrowNavigation, typedFeedback, focusContext -- and
 * names neither `focusReveal` nor `focusEvents`. So the step table here, which lists what each step writes, decides.
 */
const FOCUS_PASS = ["focusContext", "focusReveal", "focusOrder", "focusEvents", "dialogEscape", "arrowNavigation",
  "typedFeedback"];

/** A LIVE sweep excursion: recorded, and the skipped steps' opt-in keys ABSENT, as `interactionEvidence` leaves them. */
function liveSweepExcursion(): SiteBoundCapture {
  const shape = rehearsalShape();
  const interaction = { ...shape.interaction } as Record<string, unknown>;
  for (const key of ["routeChange", "typedFeedback", "focusContext", "focusReveal", "focusEvents"]) delete interaction[key];
  interaction.leftSite = { control: EMBED, kind: "taskButton", phase: "sweep", from: shape.url, to: "https://www.youtube.com",
    evidence: "Opening new window" };
  return { ...shape, interaction: interaction as SiteBoundCapture["interaction"] };
}

test("#1377: on a live sweep excursion, the skipped focus pass is NOT EXAMINED even where its keys were never written", () => {
  const capture = liveSweepExcursion();
  const omitted = ["routeChange", "typedFeedback", "focusContext", "focusReveal", "focusEvents"];
  const absent = omitted.filter((key) => !(key in (capture.interaction ?? {})));
  assert.deepEqual(absent, omitted, "the positive control: the capture really lacks the keys interactionEvidence omits");
  const left = leftSite(capture)!;
  assert.equal(left.source, "recorded");
  const { notExamined } = withinTheSite(capture, left);
  for (const channel of ["focusReveal", "focusContext", "typedFeedback"]) {
    assert.ok(notExamined.includes(channel), `${channel} feeds 1.4.13/3.2.1/3.2.2 and never ran: ${notExamined.join(",")}`);
  }
  for (const channel of [...FOCUS_PASS, "routeChange"]) {
    assert.ok(notExamined.includes(channel), `${channel} belongs to a step after the excursion`);
  }
});

test("#1377: an ABSENT sweep key is not named -- an older capture whose code had no such sweep was not cut short of it", () => {
  const shape = liveSweepExcursion();
  const structure = { ...shape.structure } as Record<string, unknown>;
  delete structure.frames;
  delete structure.tableCells;
  const capture = { ...shape, structure: structure as SiteBoundCapture["structure"] };
  const { notExamined } = withinTheSite(capture, leftSite(capture)!);
  assert.equal(notExamined.includes("frames"), false, "no frames sweep existed to be cut short");
  assert.equal(notExamined.includes("tableCells"), false);
  assert.ok(notExamined.includes("links") && notExamined.includes("focusReveal"),
    "the positive control: present sweeps and the skipped probes are still named");
});

test("#1377: the cut still names nothing twice, and still leaves what ran before the excursion", () => {
  const { capture: within, notExamined } = withinTheSite(liveSweepExcursion(), leftSite(liveSweepExcursion())!);
  assert.equal(new Set(notExamined).size, notExamined.length, `no channel is named twice: ${notExamined.join(",")}`);
  assert.deepEqual(within.structure?.headings, ["W 3C Web Accessibility Initiative Home, heading, level 1"],
    "the headings sweep ran before the excursion and is kept");
  assert.equal(notExamined.includes("headings"), false);
});

/** A capture that pressed last (protocol 40): a recorded excursion from the `press` step, after every reading. */
function pressExcursion(order: string): SiteBoundCapture {
  const shape = rehearsalShape({ diagnostics: [{ event: "probeOrder", order }] });
  shape.interaction!.stateChanges = [{ control: "Menu, button" }];
  shape.interaction!.formChanges = [
    { control: EMBED, kind: "taskButton", after: "Opening new window" },
    { control: "Subscribe, button", kind: "submit", after: "Want to subscribe to this channel?" },
  ];
  shape.interaction!.leftSite = { control: EMBED, kind: "taskButton", phase: "press", from: shape.url,
    to: "https://www.youtube.com/", evidence: "Opening new window" };
  return shape;
}

for (const order of ["sweep,focus,press", "focus,sweep,press"]) {
  test(`A11-808: under ${order}, a press excursion keeps every reading and drops what came after`, () => {
    const capture = pressExcursion(order);
    const left = leftSite(capture)!;
    assert.equal(left.phase, "press");
    const { capture: within, notExamined } = withinTheSite(capture, left);

    assert.deepEqual(within.structure, capture.structure, "every list was read before the first press");
    assert.deepEqual(within.interaction!.focusOrder, capture.interaction!.focusOrder);
    assert.deepEqual(within.interaction!.controls, capture.interaction!.controls);
    assert.deepEqual(within.interaction!.stateChanges, capture.interaction!.stateChanges);
    assert.deepEqual(within.interaction!.formChanges, [capture.interaction!.formChanges![0]]);
    assert.deepEqual(notExamined, ["navigatedOnSubmit", "postSubmitNames", "postSubmitFields", "routeChange"]);
    for (const gone of notExamined) assert.equal(gone in within.interaction!, false, `${gone} came after`);
  });
}

test("A11-808: a route-change excursion in a press-last capture keeps the presses", () => {
  const capture = pressExcursion("sweep,focus,press");
  capture.interaction!.leftSite = { control: "You Tube Home, link", kind: "route", phase: "routeChange" };
  const { capture: within, notExamined } = withinTheSite(capture, leftSite(capture)!);
  assert.deepEqual(notExamined, ["routeChange"]);
  assert.deepEqual(within.interaction!.postSubmitFields, capture.interaction!.postSubmitFields);
});

test("A11-808: a mark naming no press step cuts a sweep excursion as it always did", () => {
  const marked = rehearsalShape({ diagnostics: [{ event: "probeOrder", order: "sweep,focus" }] });
  const unmarked = rehearsalShape();
  assert.deepEqual(withinTheSite(marked, leftSite(marked)!).notExamined,
    withinTheSite(unmarked, leftSite(unmarked)!).notExamined);
  assert.ok(withinTheSite(marked, leftSite(marked)!).notExamined.includes("postSubmitFields"));
});

test("A11-808: the exported capture type carries a `press` excursion, and the reader takes it as it is", () => {
  // The typecheck is half of this test: a `CaptureResult` whose union lacks `press` does not compile.
  const capture: CaptureResult = {
    screenReader: "NVDA",
    url: "https://www.w3.org/WAI",
    transcript: [],
    interaction: {
      controls: [], formChanges: [], stateChanges: [], postSubmitFields: [],
      leftSite: { control: "Search, button", kind: "submit", phase: "press", from: "https://www.w3.org/WAI", to: null, evidence: "" },
    },
  };
  assert.equal(leftSite(capture)?.phase, "press");
});
