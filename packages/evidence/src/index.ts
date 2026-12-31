/**
 * The capture backend interface.
 *
 * A capture backend drives ONE real screen reader through real navigation and
 * returns what it announced. Backends are operating-system-bound (NVDA on
 * Windows, VoiceOver on macOS, Orca on Linux) and run as network services, so
 * the portable core can talk to any of them the same way. The design rationale
 * is in docs/adr/0001-capture-architecture.md.
 *
 * `evidence` has more workspace dependents than any other package (cli, judge, lab, nvda-worker, scorer,
 * worker-fleet all depend on it, transitively), so a change scoped to this file is the MANY-DEPENDENTS
 * case for `ci.yml`'s `testPackages` scoping (#175) -- the widest fan-out `testPackages` can produce from
 * a single-package diff.
 */

/** A navigation strategy hint. Backends pick a sensible default if omitted. */
export type NavigationStrategy =
  | "read-through" // browse-mode read from the top, the way a user first explores
  | "by-heading" // jump heading to heading
  | "by-landmark" // jump region to region
  | "forms"; // move through form fields and controls

/**
 * ONE declared form state to submit during the capture (ADR 0024), with the schema already checked by the
 * caller. One per capture and never several: an error submission leaves a dirty form and an error banner,
 * and a success submission may navigate away, so a second state cannot start from the first — the host
 * issues a capture per state rather than the worker looping.
 */
export interface CaptureFormState {
  state?: string;
  submit: string;
  /**
   * The accessible name of a button that shows the form, such as "Show search". The worker presses it once, before any
   * field is filled, and reports what became of it as `interaction.formFill.open`. A worker that predates this field
   * IGNORES it, so a host that sent it looks for that record.
   */
  open?: string;
  fields: { field: string; within?: string; nth?: number; value?: string; choose?: string; check?: boolean }[];
}

/**
 * A login to perform before the capture (ADR 0038). The steps are the flows file's, resolved: `goto`, `fill`, `choose`,
 * `check`, `press`, `expect` and `capture` and nothing else (the closed vocabulary), and a `fill`'s secret is an
 * environment-variable NAME (`fromEnv`), **never a value** — the worker reads the variable from its own environment.
 * Typed loosely here on purpose: the worker validates the shape again on arrival, because the request reaches it over
 * plain HTTP from anywhere, and a second copy of the schema in a type would be a second thing to keep equal to it.
 *
 * A worker that predates this field IGNORES it and captures the login page, so a host must require the answer's
 * `authApplied: true` and treat its absence as a failure, never as a clean page.
 */
export interface CaptureAuth {
  /** The login flow: `fromEnv` fills only, no `capture`, and it ends in an `expect`. */
  login: ReadonlyArray<Readonly<Record<string, unknown>>>;
  /** Steps to replay after the login, up to a capture point. Absent: the login alone. */
  flow?: ReadonlyArray<Readonly<Record<string, unknown>>>;
  /** How many of `flow`'s steps to replay. Absent: all of them. */
  upTo?: number;
}

export interface CaptureRequest {
  url: string;
  /** The task the user was attempting, in their own words. */
  task: string;
  strategy?: NavigationStrategy;

  /**
   * The fields below are the NVDA worker's own `POST /capture` wire body, not a cross-backend abstraction
   * — this package has exactly one real backend today, and `CaptureResult`'s `environment` already
   * documents that backend's specifics the same way. Declared here because nothing else does: until
   * 2026-09-05 (architecture-audit.md §5, item 1) this interface named `url, task, strategy?` while the
   * worker accepted 20 fields, so a consumer typing against `@a11ign/evidence` could not have known
   * a single probe flag, `formState`, `captureId` or `async` existed.
   *
   * A future VoiceOver or Orca backend is free to ignore every field below; they are all optional for
   * exactly that reason, the same way `strategy` already was.
   */

  /** The read-through's step budget; unset means the worker's own default. */
  steps?: number;
  /**
   * A navigation-instrumentation detail, NOT the `strategy` hint above — `"object"` or `"line"`, read by
   * `capture-core.mjs` alone. Named separately because the two are unrelated despite the similar name:
   * `strategy` is an abstract cross-backend hint this package declared and nothing on the wire implements,
   * while `nav` is a real, narrow NVDA-worker option.
   */
  nav?: "object" | "line";

  /** Ten opt-in probes, each paying for evidence only when asked — `PROBE_FLAGS` in
   *  `@a11ign/screenreader-worker/capture-pure` is the worker's own copy of this exact list. */
  probeForms?: boolean;
  probeFocus?: boolean;
  probeTables?: boolean;
  probeNavigation?: boolean;
  probeElementsList?: boolean;
  probeArrows?: boolean;
  probeTyping?: boolean;
  probeFocusContext?: boolean;
  probeDialog?: boolean;
  probeFocusReveal?: boolean;

  formState?: CaptureFormState;

  /**
   * Which order the two position-dependent probes run in — a NAME, never a caller-supplied list. Absent
   * means the order that has always run, so no cached capture is affected by adding this field.
   */
  probeOrder?: "focus-first";

  /**
   * Log in first (ADR 0038). Refused with `403 auth-refused-remote-worker` unless the request comes from the worker's own
   * machine, and `reuseBrowser` is forced off for it whatever the request says: the session must not outlive the capture.
   */
  auth?: CaptureAuth;

  /** Edge stays alive between captures unless overridden per request (see `A11Y_REUSE_BROWSER`). */
  reuseBrowser?: boolean;
  /** Per-request browser choice, e.g. `"chrome"` — evidence, not configuration (CLAUDE.md). */
  browser?: string;
  /** Per-request override of the fleet's NVDA-reuse default. */
  reuseScreenReader?: boolean;

  /**
   * Which NVDA session reads the page (A11-814). `"own"` is the worker's own NVDA build, refused with
   * `own-nvda-not-installed` on a worker without it. Absent means the worker's default: `"own"` from worker 0.46.0 (A11-933), unless
   * its `A11Y_SCREEN_READER_BACKEND` names `"guidepup"`, and `"guidepup"` on an older worker.
   */
  screenReaderBackend?: "guidepup" | "own";
  /** A pause in milliseconds after each key of the `"own"` session (A11-903); refused for `"guidepup"`. */
  ownStepPauseMs?: number;
  /** With the `"own"` session: press without resting after a scroll (A11-969). */
  ownPressAtOnce?: boolean;
  /** With the `"own"` session, for measuring only: `false` presses without waiting for the page and NVDA's buffer to catch up (A11-1091). */
  ownCatchUp?: boolean;
  /** With the `"own"` session: record where the browser has the focus before each NVDA+Tab. Off when absent (A11-1124). */
  ownFocusPlace?: "off" | "record";
  /** With the `"own"` session, for measuring only: the moments its keys are held to (A11-1126). */
  ownPace?: { checkpoints: object[] };
  /** With the `"own"` session: end the wait after a press on the browser's and NVDA's signals (A11-1049). */
  pressEnd?: "signals";
  /** For measuring only: how long to listen on after a press's wait, in milliseconds (A11-1049). */
  pressEndCheckMs?: number;
  /** For measuring only: record how long each part of NVDA's start took (A11-1046). */
  timeStart?: boolean;
  /** For measuring only: load the page before every probe that depends on its position, not only where it has to be (A11-1046). */
  loadBeforeEveryProbe?: boolean;

  /**
   * Client-minted, so it can be asked about again after a lost response — the id has to come from the
   * caller, since a worker-minted one would be returned in the very response that went missing.
   */
  captureId?: string;
  /** `true` returns 202 `{captureId}` at once and delivers the result to the store; requires `captureId`. */
  async?: boolean;
}

/** Screen-reader-derived structural quick-navigation results. These are
 * announcements produced by NVDA's heading, landmark, and form-field commands,
 * not DOM queries. */
export interface CaptureStructure {
  headings: string[];
  landmarks: string[];
  formFields: string[];
  /**
   * The other four sweeps, all of which a real capture carries and none of which this type declared until
   * 2026-08-29.
   *
   * `@a11ign/evidence`'s `.` subpath IS the published wire description, so a consumer typing against
   * it would have concluded a capture exposes no links, graphics, lists or table cells. Verified against a
   * live protocol-7 capture, whose `structure` keys are exactly the seven below.
   *
   * OPTIONAL, which is both backward-compatible and true: an older capture predating a sweep carries none,
   * and absence there means "this capture has no such field", never "the page has none of them" — the
   * distinction `sweepCompleteness` exists to make.
   */
  links?: string[];
  graphics?: string[];
  lists?: string[];
  tableCells?: string[];
  /**
   * The iframe sweep, capture-protocol 11 — optional for the same reason as the four above, and here the
   * reason is live rather than historical: every capture taken before protocol 11 carries no `frames`,
   * and absence means "this capture did not sweep for frames", never "the page has none".
   *
   * `@a11ign/evidence`'s `.` subpath IS the published wire description, so a consumer typing
   * against it would otherwise conclude a capture cannot expose frames at all — which is what happened to
   * links, graphics, lists and table cells until 2026-08-29.
   */
  frames?: string[];
}

/** Screen-reader-derived results of operating controls. Empty `after` strings
 * are meaningful: they record that activation produced no announcement. A `null`
 * `stateChanges[].after` means something else: the re-read failed (#1616). */
export interface CaptureInteraction {
  controls: string[];
  stateChanges: {
    control: string;
    /**
     * What the screen reader said when the control was re-read after activation. `null` when that re-read FAILED: the
     * disclosure probe's catch (`capture-probes.mjs:2343`) records the entry with `after: null` and `error` set rather
     * than dropping it. So `null` means "we did not measure", never "nothing was heard" -- that is `""`. A reader must
     * handle it explicitly, because a template string renders it as the word "null", as if the screen reader said it
     * (#1616).
     */
    after: string | null;
    /**
     * Which question `after` answers. `"focus"` -- the only value written today -- means it is a read of whatever
     * held focus after activation, not a re-read of the activated element, so the two sides can describe two
     * controls (#812). Written on every entry, `capture-probes.mjs:2328` and `:2343` at `01290c2c` (#1603); absent on
     * captures from before it was added.
     */
    afterSource?: string;
    /**
     * Set when the read after activation failed -- a failed measurement, never silence -- `capture-probes.mjs:2343`
     * at `01290c2c` (#1603). That entry also writes `after: null`, declared above (#1616).
     */
    error?: string;
    /**
     * Was the opened disclosure closed again before the Tab walk (A11-589)? The probe presses it a second time.
     * `true`: focus then reported the pressed control, collapsed. `false`: it did not, or the press failed
     * (`restoreError`). `null`: no second press was tried. Absent on captures from worker releases before 0.14.0,
     * which left every disclosure as pressed.
     */
    restored?: boolean | null;
    /** Why the second press failed. Present only beside `restored: false`. */
    restoreError?: string;
  }[];
  formChanges: {
    control: string;
    after: string;
    /**
     * What kind of activation produced the entry -- a submit, a task button, a toggle -- because criteria mean
     * different things per activation (3.3.1 is about a SUBMIT rejected silently, never a disclosure opened).
     * The producer writes it on every entry: `const entry = { control: phrase, kind, after, ... }` then
     * `interaction.formChanges.push(entry)`, `capture-probes.mjs:2531-2532` at `01290c2c` (#1603). Optional
     * because captures made before it travelled carry none, and a reader must treat `undefined` as "this
     * capture cannot say", never as "not a submit".
     */
    kind?: string;
    /**
     * Whether the page was quiet before the activation, and how long that wait took -- a consumer deciding what the
     * entry proves needs to know the measurement was sound. Written with `kind`, `capture-probes.mjs:2531` at
     * `01290c2c` (#1603); optional for the same reason.
     */
    baselineQuiet?: boolean;
    baselineWaitedMs?: number;
    /**
     * Set when `after` still reads as NVDA's "unknown" placeholder once `waitPastUnresolvedTitle`'s retry has
     * run (#1105) -- a submit that navigated whose destination title had not resolved. Present only when
     * `true`; absent means either resolved or not a case this retry applies to, and a reader must never build
     * a finding on `after` when this is set, since it is not yet known whether it names a real announcement.
     * Written conditionally, `capture-probes.mjs`'s `activateAndCaptureDelta`, `CAPTURE_PROTOCOL_VERSION` 20.
     */
    afterUnresolved?: boolean;
    /**
     * #1918: whether the activation dispatched a form `submit` event, measured by a capture-phase listener on
     * the page (`installSubmitEventLog`, `browser-session.mjs`), because `kind` is only the button's NAME.
     * Absent when it could not be said (no listener, a navigation replaced the document, an unconfirmed
     * target) and on every capture before `CAPTURE_PROTOCOL_VERSION` 21. Read through `isSubmitActivation`.
     */
    submitted?: boolean;
  }[];
  postSubmitFields: string[];
  /**
   * What each Tab press announced, in order — present when `probeFocus` was asked for.
   *
   * Optional because it is opt-in over the wire, and its ABSENCE is load-bearing: a page nobody tabbed and
   * a page with no tab stops are different facts, and 2.1.1, 2.1.2 and 2.4.3 all decline rather than guess
   * when it is missing.
   */
  focusOrder?: string[];
  /**
   * What the screen reader said the page was called, and what its first heading was, before and after
   * activating a navigation control (`probeNavigation`) — 2.4.1's inert-skip-link and 2.4.2's
   * route-changed-but-title-did-not failures. Absent unless the probe was asked for; absence must make no
   * claim, because a page nobody probed and a page that navigated silently are different facts.
   *
   * Added 2026-09-05 (architecture-audit.md §5, item 2): this evidence has existed on the wire since
   * `probeNavigation` shipped, and this type described a capture as though it did not.
   */
  routeChange?: {
    control?: string | null;
    titleBefore?: string | null;
    titleAfter?: string | null;
    headingBefore?: string | null;
    headingAfter?: string | null;
    navigated?: boolean;
    /** What one Tab landed on immediately after the activation, before anything rewound the caret. */
    nextFocusAfter?: string | null;
    /**
     * What was said when the link was pressed. `""` is silence: the press ended and nothing was heard. `null` is NOT
     * MEASURED (the press timed out or threw), with the reason in `error`, and must never be read as silence.
     * A capture from a worker released before A11-1105 may hold such a press as `""`.
     */
    announced?: string | null;
    error?: string;
  };
  /**
   * Set once `probeFormSubmit` runs — `probeForms`'s own oracle for the difference between "the form
   * failed silently" and "the form worked and moved on", which look identical to a probe that only asks
   * whether anything was announced afterwards. `checked: false` means `currentPageUrl()` returned falsy
   * on at least one side (we could not ask), a DIFFERENT fact from `navigated: false` (we asked, and it
   * stayed on the same document) — collapsing those two into one absence is exactly what let
   * `w3.org/.../survey.html`'s submit navigate away with this field absent anyway. Absence of the whole
   * field now means only that this probe never ran. `submitNavigatedTheDocument` (verify.ts) still reads
   * the OLD `{ from, to }`-present-only-when-navigated shape correctly, for captures on disk before this.
   */
  navigatedOnSubmit?: { checked: boolean; navigated?: boolean; from?: string; to?: string };
  /**
   * What the page's accessibility tree shows AFTER a form submit, by name only, never counts — a
   * diagnostic-grade oracle for 3.3.1/4.1.3, not model-visible evidence (`docs/local-model.md` bars the
   * accessibility tree as a model feature). Present only alongside `postSubmitFields`, from the same probe.
   */
  postSubmitNames?: string[];
  /**
   * Where the examination ENDED because an activation took the browser off the page's site (#1363) —
   * recorded by the worker, which reads the browser's URL after every activation and stops there. Absent
   * means no activation left the site, or the capture predates the check; `leftSite()` in `left-site.ts`
   * derives the same fact from an older capture's own announcements.
   */
  leftSite?: {
    control: string;
    kind: string | null;
    /** `press` from capture protocol 40 (A11-808): a press made after every reading. `ProbePhase` is this union. */
    phase: "sweep" | "focus" | "press" | "configuredForm" | "routeChange";
    from: string;
    to: string | null;
    evidence: string;
  };
}

/** What a screen reader announced, plus capture metadata. `task` is request
 * metadata for task-completion probing; it is not part of the accessibility
 * model's evidence boundary. */
export interface CaptureResult {
  /** Which screen reader produced this, e.g. "NVDA", "VoiceOver", "Orca". */
  screenReader: string;
  url: string;
  task?: string;
  /** Ordered log of what the screen reader announced, plus salient events. */
  transcript: string[];
  /** Optional structural navigation output produced by the screen reader. */
  structure?: CaptureStructure;
  /** Optional control-operation output produced by the screen reader. */
  interaction?: CaptureInteraction;
  /** Capture timestamp and structured worker diagnostics, when available. */
  capturedAt?: string;
  diagnostics?: unknown[];
  /** Backend metadata: tool/SR versions, strategy used, timings, etc. */
  meta?: Record<string, unknown>;
  /**
   * Media elements the PAGE declares, from the DOM rather than the accessibility tree — `autoplay` and
   * `muted` are attributes, not accessibility properties, so no screen reader can report them. `null`
   * means the probe did not run, which is NOT the same as an empty array (the page declares no media);
   * a rule reading this makes no claim on `null`.
   *
   * Added 2026-09-05 (architecture-audit.md §5, item 2): on the wire since 1.4.2's rule shipped, and this
   * type described a capture as though the field did not exist.
   */
  media?: { tag: string; autoplay: boolean; muted: boolean; controls: boolean; loop: boolean }[] | null;
  /**
   * The page dialogs that opened or closed while the capture ran (capture protocol 34, A11-743). `null` (never `[]`)
   * when the watch did not run or heard nothing, so a rule reading this makes no claim on `null`. The worker's own
   * `DialogEvent` (`@a11ign/screenreader-worker/capture-events`), copied here because this package is types only.
   */
  dialogEvents?: {
    event: "dialogOpened" | "dialogClosed";
    step: number | null;
    atMs: number;
    role: "dialog" | "alertdialog";
    name: string | null;
    modal: boolean;
    focusMovedIn: boolean | null;
    trigger: "load" | "timer" | "scroll" | "focus" | "key" | "unknown";
  }[] | null;
  /**
   * How this capture started: with a new NVDA and a new browser profile (capture protocol 58, A11-1046). Absent on an older
   * worker's capture, which may carry what an earlier one left behind. The worker's own `CleanStart`, copied here because
   * this package is types only.
   */
  cleanStart?: {
    screenReader: "new";
    browserProfile: "new";
    prepared: boolean;
    /** Why no start made ahead was used; absent when `prepared`. */
    notPreparedBecause?: string;
    startedOn: "about:blank";
    bufferRefreshed: boolean;
    /** How old the start made ahead was; `null` when none was used. */
    preparedAgeMs: number | null;
    /** How long the request waited for the start and for the clean-up before it. */
    waitedMs: number;
    /** Seconds each part took. */
    seconds: Record<string, number>;
  };
  /**
   * Each form control's `autocomplete` ATTRIBUTE, from the DOM — 1.3.5 Identify Input Purpose (#170). Same
   * contract as `media`: `autocomplete` has no accessibility-tree equivalent, `null` means the census did not
   * run (NOT an empty page), and `autocomplete: null` on an entry means that control has no attribute. The
   * attribute as written, never the browser's normalised property, which reads a malformed token as `""`.
   */
  formInputs?: {
    tag: string;
    type: string | null;
    autocomplete: string | null;
    /**
     * 3.3.8 Accessible Authentication (#4259, #4324): did a cancelable `paste` event dispatched at this control
     * come back default-prevented? Absent = not examined (NOT "paste is allowed"), `false` = dispatched and not
     * cancelled. Filled by the worker census (#4314).
     */
    pasteCancelled?: boolean;
    /**
     * 3.3.7 Redundant Entry (#4355, #4362): the index, in document order, of the `<form>` that owns this control.
     * Absent = NOT KNOWN (a control outside any form, or a census that did not record it), never "no form".
     */
    form?: number;
    /** 3.3.7: the `required` ATTRIBUTE. Absent = NOT CHECKED, never "optional". */
    required?: boolean;
    /**
     * 3.3.7: after a value was typed into an EARLIER control of the same form, did this control come to hold a
     * value by itself? Absent = NOT CHECKED, never "stayed empty". Filled by the worker census (#4361).
     */
    populatedFromEarlier?: boolean;
  }[] | null;
  /**
   * What this capture ASKED about each optional channel, beside what it heard — "the probe is opt-in and
   * this case did not request it" and "the page had no control to activate" are different facts, and a
   * consumer that only sees an empty array cannot tell them apart. Keyed by channel name.
   */
  observed?: Record<string, {
    asked: boolean;
    complete?: boolean;
    why?: string;
    /**
     * `focusOrder` (A11-589) and, from capture protocol 40 (A11-808), `postSubmitFields`: each disclosure not shown
     * closed again when that reading started, so it may be of a page the presses changed. `[]` means every one was
     * closed, or nothing had been pressed. Absent means not recorded: no sweep ran before the walk,
     * or the worker release is before 0.14.0.
     */
    leftOpen?: string[];
    /** A11-1122: the step of this probe that failed, so what it would have read was not measured. */
    failed?: { step: string; message: string };
    activated?: number;
    stop?: { prev: string; next: string };
  }>;
  /**
   * The worker's own runtime, reported alongside every result — screen reader and browser versions, the
   * settings digest, OS/architecture, the deployed code and protocol versions, and the provisioning
   * revision. Every field here is a capture-cache-key input; two captures whose `environment`s differ must
   * never be treated as interchangeable evidence.
   *
   * Added 2026-09-05 (architecture-audit.md §5, item 1/2): server.mjs has appended this to every response
   * since the fleet existed, and cli.ts cast around its absence from this type rather than the type
   * describing what actually arrives.
   */
  environment?: {
    measuredAt: string;
    screenReader: string;
    screenReaderVersion: string;
    browser: string;
    browserVersion: string;
    guidepupVersion: string;
    screenReaderSettings: string;
    nodeVersion: string;
    windowsVersion: string;
    architecture: string;
    workerCode: string;
    captureProtocol: number;
    provisionRevision: string;
    /**
     * #1513: the CSS viewport the page was read at, per capture (`innerWidth`/`innerHeight` in CSS pixels). Absent
     * when not measured -- an older worker, or a read that failed -- never zero. STILL NOT a cache-key input now
     * that #1561 has pinned the window: what is keyed is `windowSize` below, the width the worker ASKS for, which
     * a cache lookup can know before the capture exists. These are the OUTCOME of that request -- Edge clamps it
     * to the display work area -- so they CONFIRM the pin rather than identify the capture.
     */
    innerWidth?: number;
    innerHeight?: number;
    devicePixelRatio?: number;
    /**
     * #1953: the SCREEN the capture ran on, as `"<width>x<height>"` (`"unknown"` when the read failed).
     * Optional because a worker before it does not send it.
     *
     * Not the same value as `innerWidth` above and not the same fate: that one is what the page was laid
     * out at, this one is what the desktop holds. `fleet-consistency`'s `MUST_MATCH` compares it -- the
     * fleet was reported CONSISTENT and "interchangeable for capture" while running two display modes,
     * because nothing reported the screen. It is NOT a cache-key input: `environmentKey` is an allowlist
     * and this field is deliberately not on it.
     */
    displayMode?: string;
    /**
     * #1561: the window the worker ASKS the browser for, as `"<width>x<height>"`, or `"maximized"` by absence.
     * Optional because a worker before the pin does not send it, and a capture from such a worker WAS maximized.
     *
     * The third of the three widths, and the only one that is a cache-key input. `displayMode` is what the screen
     * holds, `innerWidth` is what the page was laid out at, and this is what was requested: `--window-size` took
     * over from `--start-maximized`, so the width stopped being a property of whichever box ran the capture.
     * `environmentKey` hashes it and `MUST_MATCH` compares it, because a rolling deploy puts pinned and
     * still-maximized guests on the same `captureProtocol` and the protocol cannot separate them.
     */
    windowSize?: string;
  };
}

/**
 * Implemented in-process for local backends and over HTTP for remote workers
 * (POST /capture { url, task } -> CaptureResult). The pipeline depends only on
 * this interface, never on a specific screen reader or transport.
 */
export interface CaptureBackend {
  /** Stable identifier, e.g. "nvda-windows", "voiceover-macos", "orca-linux". */
  readonly id: string;
  capture(request: CaptureRequest): Promise<CaptureResult>;
}

/**
 * The grammar of what NVDA says.
 *
 * Lives here, not in `judge` or `scorer`, because BOTH interpret announcements and this package is what they
 * share. It was seven partial copies across three languages until 2026-08-24; one of them is the whole point.
 */
export {
  parseAnnouncement, nameOf, announces, sameControlAnnounced, annotateCapture, CONTAINER_ROLES, CONTROL_ROLES,
} from "./announcement.js";
export type { Channel, ParsedAnnouncement, ParsedObject } from "./announcement.js";

/** Where the examination ended, when an activation took the browser off the page's site (#1363). */
export { addressBarHost, announcesANewWindow, leftSite, leftSiteReason, withinTheSite } from "./left-site.js";
export type { LeftSite, ProbePhase, SiteBoundCapture } from "./left-site.js";

/** Whether a form change was a form SUBMIT, measured or named (#1918). */
export { isSubmitActivation } from "./submit-activation.js";

/**
 * The declared type alone, off the rest of its line: an inline object through its closing brace and array suffix,
 * anything else up to the next `;`. An inline object's own `;` separators are why it cannot simply stop at the first.
 */
function shapeOf(rest: string): string {
  if (!rest.startsWith("{")) return rest.split(";")[0].trim();
  const close = rest.indexOf("}");
  if (close < 0) return rest;
  return rest.slice(0, close + 1) + (/^\s*\[\]/.exec(rest.slice(close + 1))?.[0].trim() ?? "");
}

/** The change lists of `CaptureInteraction` a consumer restates as `<field>: <shape>`: a property typed inline, as `unknown[]` or as a same-file alias, or a cast. */
function restatedChangeLists(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(/\b(stateChanges|formChanges)\??:\s*([^\n]+)/g)) {
    const type = shapeOf(match[2].trim().replace(/^\(+/, ""));
    const local = /^(\w+)\[\]/.exec(type);
    const localShape = local !== null
      && new RegExp(`\\b(?:interface\\s+${local[1]}\\b|type\\s+${local[1]}\\s*=\\s*\\{)`).test(text);
    if (type.startsWith("{") || /^unknown\b/.test(type) || localShape) found.push(`${match[1]}: ${type}`);
  }
  for (const match of text.matchAll(/\b(stateChanges|formChanges)\s+as\s+(\{[^}]*\}\[\])/g)) {
    found.push(`${match[1]} as ${match[2]}`);
  }
  return found;
}

/** The sweeps of `CaptureStructure`, which an inline `structure` object restates when it names three or more of them. */
const STRUCTURE_SWEEPS = ["headings", "landmarks", "formFields", "links", "graphics", "lists", "tableCells"];

/** One or two sweeps is a local shape (a fixture, a narrow argument); three or more restates the wire type, which is what drifted. */
const STRUCTURE_RESTATEMENT_FLOOR = 3;

/** The places one file's text spells `structure` inline as an object naming the sweeps, as `structure: {<sweeps>}`. */
function restatedStructures(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(/structure\??:\s*\{([^}]*)\}/g)) {
    const names = STRUCTURE_SWEEPS.filter((sweep) => new RegExp(`\\b${sweep}\\??\\s*:`).test(match[1]));
    if (names.length >= STRUCTURE_RESTATEMENT_FLOOR) found.push(`structure: {${names.join(", ")}}`);
  }
  return found;
}

/**
 * Every place one file's TEXT restates a capture's wire type rather than deriving it from this package, as a list of
 * `<field>: <shape>` strings (empty when it derives). It reads `CaptureInteraction`'s `stateChanges` and `formChanges`
 * (a property typed as an inline object, as `unknown[]`, or as an array of an interface or object-literal alias declared
 * in the same file; or a cast to an inline object) and `CaptureStructure`'s `structure` (an inline object naming three
 * or more sweeps). A derived form -- `CaptureInteraction[...]`, `Pick<>`, `Partial<>` -- is none of these, and neither
 * is a string value that merely names a field.
 *
 * Exported so a repository that holds a capture type can scan its OWN tree for a second spelling of it without copying
 * the scan (ADR 0045 rule 2: the producer exports it). The caller walks its files and decides which are exempt: this
 * file, which declares the wire type, is the caller's to skip. A reading of text, not of types, so `tsc` stays the
 * check that a derived declaration names real keys.
 */
export function restatesWireType(text: string): string[] {
  return [...restatedChangeLists(text), ...restatedStructures(text)];
}
