# What every probe in `capture-probes.ts` DOES, not just what it reads

The probes live in `screenreader-worker`'s `src/capture-probes.ts`. The dated sections below name them by
the paths they had when they were written.

Every probe here is scoped and documented by what it *reads* — `docs/screenreader-coverage.md` is exactly
that map. Nothing states what each one *does* to the page, to NVDA's mode/caret, or to DOM focus that a
LATER probe can then observe. That absence is where two real defects lived: §43 (`probeFocusReveal`
reading a starting position an earlier probe silently established) and the §42/`focus-reset-not-logged`
interaction (a diagnostic action becoming evidence to a listener that started watching earlier than the
action assumed). Both were found by capturing, not by reading this file — because there was nothing here
to read.

This is that map, built by reading the whole file once, in order. **It is an audit, not a refactor**: it
changes no code and reorders nothing. Where it found something worth fixing, it says so and stops —
per the brief, a reordering is itself an evidence change (`probeOrder` is a wire field with cases
depending on it) and costs a recapture the same way any other capture-path change does.

## Three kinds of state a probe can leave behind

Every side effect below is one of these, and they are **independent** — resetting one does not reset
another, which is the exact mechanism behind every finding in this file:

| state | what resets it | what does NOT reset it |
|---|---|---|
| **NVDA's browse/focus MODE** | `Escape` (`press`, not `perform`), any of `BROWSE_MODE_REMEDIES` | — |
| **NVDA's quick-nav CARET** | `Control+Home` (`anchorToTop`), `Control+End` (`establishBrowseMode`) | mode-only remedies |
| **DOM FOCUS** (`document.activeElement`) | `resetFocusToDocumentStart`'s `blur()`, at the start of `probeFocusContext`, `probeFocusReveal` and `probeFocusOrder`. It empties `document.activeElement`; [whether the next `Tab` then starts at the top is not settled](#the-blur-and-the-tab-start-a11-638-2026-12) | `anchorToTop`, `establishBrowseMode`, `restoreBrowseMode` — **none of these ever touch it** |

`anchorToTop`/`establishBrowseMode`/`restoreBrowseMode` all reset the first two and **none of them ever
reset the third**. Every probe that walks with `Tab` (which moves focus *relative to* whatever
`document.activeElement` currently is, or, after a `blur()`, from where Chromium remembers it was) is exposed to whatever the LAST thing to move DOM focus left
behind — quick-nav-based probes are not, because quick-nav is caret-relative, not focus-relative, and the
caret IS reset between phases. This is the one fact the whole table below is organised around.

## The table

**Up to capture protocol 39.** From protocol 40 (A11-808) rows 1a and 2 do not run inside the sweep: the
form-field sweep presses nothing, and a `press` step runs after both passes (rows 1 to 8, in either `probeOrder`)
and after the Elements List comparison (rows 12 and 12a). It reloads the page first if a probe may have changed it,
walks the form fields again, makes row 1a's activations, then row 2's re-read. So under protocol 40 no sweep or
Tab walk can observe a press, and an activation that leaves the site is recorded as `leftSite.phase: "press"`.

Read top-to-bottom as the order `navigateByStructure` actually runs things. "Resets?" says whether the
probe re-establishes a KNOWN precondition before acting, or inherits whatever the previous phase left.

The `#` is a stable label that other text cites. The row order is the call order under the default
`probeOrder`, so rows 12 and 12a come before row 11 because the code calls them first. Two rows are out of
place: row 10's census is called before all the others, and row 0 runs between the two passes (between rows 2
and 3). Under `focus-first`, rows 3 to 8 run before rows 1 to 2.

| # | phase / probe | reads (precondition) | does (side effect) | resets before acting? | who can observe the side effect |
|---|---|---|---|---|---|
| 0 | `runProbeSequence` boundary (`establishBrowseMode`, between the sweep/focus pair only) | — | presses the full `BROWSE_MODE_REMEDIES` ladder + `Control+End`, unconditionally | n/a — this IS the reset | resets MODE + CARET for whichever phase runs next in the pair. **Never resets DOM focus.** |
| 1 | `sweepEveryStructuralType` (headings/landmarks/formFields/graphics/links/lists/frames, `probeTableCells` opt-in) | caret position (quick-nav is caret-relative) | quick-nav only, EXCEPT: `formFields`' `onItem` callback is `operateControl`, which may ACTIVATE a disclosure/submit/task/toggle control | no explicit reset at sweep start (relies on read-through's own trailing caret position, `CLAUDE.md`'s documented accident) | any LATER Tab-based probe, if the activation moved DOM focus (see row 1a) |
| 1a | `operateControl`'s activation (disclosure/form/task/toggle), inside the sweep | — | **moves DOM FOCUS** whenever the activated control is an accessible form rejecting input (focus to the invalid field) or a disclosure moving focus into what it opened — stated explicitly in `operateControl`'s own comment. Runs UNCONDITIONALLY for disclosures, not gated on an opt-in flag, **except that a capture with a configured `formState` never reaches it in the sweep: the form-field callback returns first (A11-596, `screenreader-worker#114`)**. Ends with one `Escape` (mode only) + a speech-quiet wait — **never blurs DOM focus**. **Since protocol 25 (A11-589) a disclosure is then pressed a second time** when focus reports an expanded button, and `stateChanges[].restored` records whether focus then read it collapsed. Form, task and toggle activations are still not undone | no | every later `Tab` walk: `probeFocusContext`, `probeFocusReveal` and `probeFocusOrder` each blur first, and [whether that returns `Tab` to the top is not settled](#the-blur-and-the-tab-start-a11-638-2026-12) (see also "New findings" below) |
| 2 | `rescanFormFieldsAfterSubmit` (end of `runSweep`) | — | `anchorToTop()` (caret+mode) then a quick-nav re-sweep of form fields | yes, but caret/mode only | none — quick-nav, unaffected by DOM focus |
| 3 | `probeFocusContext` (3.2.1, opt-in) | **inherits DOM focus** from whatever ran before it (the sweep's activation by default; no sweep has run under `focus-first`); reads it as `startedFrom`, which is recorded on the mark and steers nothing | `anchorToTop()` (caret+mode), `resetFocusToDocumentStart()` blurs the focused element, then a `Tab` walk of up to `FOCUS_CONTEXT_STOPS` (8) stops, ending early at the first title change. `restoreBrowseMode` runs in a `finally` | **YES at the start** for caret, mode and `document.activeElement`; [where the first `Tab` lands is not settled](#the-blur-and-the-tab-start-a11-638-2026-12). Not at the end: DOM focus stays on the last stop reached | `probeFocusReveal` (next), or `probeFocusOrder` if that is off: each blurs first, and [whether that returns `Tab` to the top is not settled](#the-blur-and-the-tab-start-a11-638-2026-12). With `probeFocusReveal` on, it runs second, so this walk may already have changed its baseline (title or census) |
| 4 | `probeFocusReveal` (1.4.13, opt-in) | **inherits DOM focus** from `probeFocusContext` (if it ran) or the sweep | `anchorToTop()` (caret+mode), reads `startedFrom`, calls `resetFocusToDocumentStart()` to blur, THEN Tab-walks up to 8 stops, pressing `Escape` twice at the stop it reached (the first leaves NVDA's focus mode, the second reaches the page). `restoreBrowseMode` runs in a `finally` | **YES, at the start** (§43's fix) for `document.activeElement`, with [the first `Tab` not settled](#the-blur-and-the-tab-start-a11-638-2026-12) — and **not at the end**: after the walk, DOM focus sits wherever the last successful Tab landed, unreset | `probeFocusOrder` (next): it blurs first, and [whether that returns `Tab` to the top is not settled](#the-blur-and-the-tab-start-a11-638-2026-12) |
| 5 | `probeFocusOrderWithEventLog` / `probeFocusOrder` (2.1.1/2.1.2/2.4.1/2.4.3, the most widely-read channel in this file) | **inherits DOM focus** from `probeFocusReveal`'s walk (or `probeFocusContext`'s, or the sweep's); records it as `startedFrom`, and the document about to be walked as `walkedUrl` (#863) | `anchorToTop()` (caret+mode), `resetFocusToDocumentStart()` blurs the focused element (its own `focusout` is kept out of the focus-event log), then Tabs up to 150 stops or until the ring cycles (it also ends on a stall, a silent read or the deadline). No `restoreBrowseMode` of its own | **YES at the start** for caret, mode and `document.activeElement` (§43's fix, applied here too); [where the first `Tab` lands is not settled](#the-blur-and-the-tab-start-a11-638-2026-12) | `probeDialogEscape` (deliberately, by design — see below); potentially every consumer of `focusOrder`, if the walk's first stop is not the document's true first tab stop. With `probeDialog`, `probeArrows` and `probeTyping` all off, nothing in the focus pass restores the mode the walk leaves before row 12. **Records `leftOpen` on `observed.focusOrder`** (`capture-probes.ts`, `walk.leftOpen`): every disclosure not shown closed when the walk started |
| 6 | `probeDialogEscape` (2.1.2, opt-in) | **deliberately relies on** NVDA being left in focus mode by `probeFocusOrder`'s walk — its own comment states this: *"the first press pays NVDA's toll and the second reaches the application"* | `Escape` twice (the first leaves NVDA's focus mode, the second reaches the page), then `restoreBrowseMode("dialogEscape")` in a `finally`, as `probeFocusContext`, `probeFocusReveal`, `probeArrowNavigation` and `probeTypedFeedback` do | none needed for its own read | nothing inherits its mode. `landOnControl`'s own `anchorToTop()` is no longer the only thing that protects `probeArrowNavigation` |
| 7 | `probeArrowNavigation` (2.1.1, opt-in) | — | `landOnControl` (`anchorToTop` + quick-nav to a radio + focus-mode toggle), then Down/Right arrows | yes (via `landOnControl`) | `probeTypedFeedback` (next) |
| 8 | `probeTypedFeedback` (3.3.1/3.2.2, opt-in) | — | `landOnControl` + **types 6 digits into a real page field** — the only probe here that changes the PAGE'S OWN CONTENT, and its own comment states it must run last for exactly that reason | yes (via `landOnControl`) | nothing within `runFocus` (it is last); leaves a typed value in a field for anything after `runProbeSequence` to read |
| 9 | `runConfiguredForm` / `openBeforeFilling` / `probeConfiguredForm` / `fillFormState` | — | fills every declared field (typing/toggling/choosing), submits the named control. With `open:` in the config (A11-639, worker 0.14.4), first **presses the named button once** and **leaves it open**, so the page stays changed even when nothing is then filled. A control that is not a button, or already reads expanded or pressed, is not pressed. `openBeforeFilling` ends in `restoreBrowseMode` in a `finally` | `anchorToTop()` at `fillFormState`'s start, and again after EVERY field (`applyFill` ends in `restoreBrowseMode`) | quick-nav-based throughout, so DOM-focus-safe; but its OWN submit may move DOM focus (accessible-form rejection) and nothing blurs it afterward |
| 10 | `censusBeforeNavigating` (structural/DOM/media census) | — | none — pure reads over CDP | n/a | — |
| 12 | `crossCheckAgainstElementsList` / `probeElementsListCounts` (opt-in) | `structure` counts captured **at sweep time** | opens NVDA's Elements List — a MODAL dialog that blocks input — reads counts, closes it unconditionally (2×`Escape`). The next capture depends on that close (F2 below), and so now do `refuseForeignWindow` and `probeRouteChange`, which run after it | n/a (its own read is self-contained) | runs **before** `probeRouteChange`, so a route-change navigation can no longer reach it. A change of page before it still can: during the sweep (the #685/#691 correction below), from a configured form's submit (row 9), or set off by the focus pass's `Tab` or typing (rows 3 to 8, which `recordIfLeftTheSite` does not watch). Once an activation has left the page's site it is skipped (#1363). `refuseForeignWindow` (next) does nothing to the page |
| 12a | `refuseForeignWindow` (A11-589; `capture-setup.ts`, called from `capture-probes.ts` after `crossCheckAgainstElementsList` and before `probeRouteChange`) | three titles: NVDA's spoken title, the document's over CDP, and the foreground window's when the first two disagree | **nothing to the page.** Throws the `foreign-window` fault when another window holds the foreground, and marks `foreignWindowCheck` either way. The arrival retake, which minimises a foreign window and returns to the page, is a different step: it runs in `waitForDocument` before any probe | n/a | the capture itself: a refused capture records no evidence. Placed before `probeRouteChange` because that is the last moment the browser is still on the requested document. |
| 11 | `probeRouteChange` (2.4.2, opt-in) | — | `anchorToTop()`, quick-nav to first link, **activates it — the one probe that can leave the page under measurement entirely**; then `focusedAfterTab` presses **Tab**, which moves DOM FOCUS on whatever page the activation landed on | yes for the caret; **NO for DOM focus** — this row said "DOM-focus-safe" and that was wrong, see F1 | nothing later in `navigateByStructure`; `watchTheRouteChange` only checks whether it left the page's site (#1363) |

### The blur and the Tab start (A11-638, 2026-12)

`resetFocusToDocumentStart` calls `document.activeElement.blur()`. That leaves `document.activeElement` on
`<body>`, but Chromium remembers where focus was, and its own next `Tab` carries on from there. Measured with
the page script `@a11ign/screenreader-worker` 0.14.0 runs, in headless Chromium 159 with no screen reader, on
five controls reached by `Tab`: blurred on the second, the next `Tab` landed on the third, not the first;
blurred on the third, on the fourth; blurred on the fifth, on none of them.

**Not settled under NVDA.** Each walk calls `anchorToTop()` first, which puts NVDA's caret at the top
(`Control+Home`), and NVDA's browse mode can move focus from its own caret on `Tab`, so a walk may well start
at the first stop. No clean capture shows it either way. One capture that [`known-gaps.md`
§43](./known-gaps.md) calls degraded (a new window, both sweeps stopped `silent`) has `startedFrom: "Daytime
telephone, …"` and `focusReset.applied: true`, and read `tabs 8, revealedAt −1`, which is what a walk carrying
on from there would give. `focusReset.applied: true` means "blurred" or "nothing held focus"; it does not say
where the first `Tab` landed.

## SECOND PASS, 2026-09-06 — the question re-asked of every probe, and of the CLEANUPS

The first pass asked what each probe DOES. This one asks the sharper question today's two findings both
came out of: **is any probe's cleanup load-bearing for something else, and is that dependency deliberate or
an accident of what happens to run next?** `orchestrator`'s note on the elements-list move is the template
— relocating that call made its single-`Escape` cleanup load-bearing for the first time, and it is safe
only because `probeRouteChange` and `landOnControl` each anchor themselves.

### FIRST: THIS DOCUMENT HAD GONE STALE, WHICH IS THE FINDING IT KEEPS RECORDING ABOUT OTHER FILES

**Status, A11-638 (2026-12):** on `screenreader-worker` `main`, `probeFocusContext`, `probeFocusReveal` and
`probeFocusOrder` call `resetFocusToDocumentStart` (see [what that blur does not
do](#the-blur-and-the-tab-start-a11-638-2026-12)), `probeDialogEscape` calls `restoreBrowseMode` in a
`finally` (commit `bc6c6a7`), and `navigateByStructure` calls `crossCheckAgainstElementsList` before
`probeRouteChange`. So F1's "the only thing downstream is the cross-check" no longer holds, and neither do the
later mentions of `probeDialogEscape`'s missing restore: F3, and "What I checked and did NOT find a problem".
"Rows 3, 5 and 6 above" means those rows as they read before A11-638. F2's "No probe depends on that cleanup"
was written for the other order (row 12). The A11-589 section's "That is the job of
`resetFocusToDocumentStart()`" is [not shown to be done by it](#the-blur-and-the-tab-start-a11-638-2026-12).

Rows 3, 5 and 6 above describe defects that are FIXED, and row 12 describes an ordering that is not on
`main`. Checked rather than assumed:

```
$ for f in probeFocusContext probeFocusOrder probeDialogEscape; do
    awk "/^async function $f\(/,/^}/" capture-probes.mjs | grep -c "resetFocusToDocumentStart()\|restoreBrowseMode("
  done
  probeFocusContext: 2      probeFocusOrder: 1      probeDialogEscape: 0

$ grep -n "crossCheckAgainstElementsList({\|probeRouteChange({" capture-probes.mjs
  530:    ? await probeRouteChange({ interaction, deadline, diag })
  532:  if (probeElementsList) await crossCheckAgainstElementsList({ structure, deadline, diag });
```

So on `main` today: `probeFocusContext` and `probeFocusOrder` DO reset DOM focus (rows 3 and 5 are closed);
**`probeDialogEscape` still does not**, and **the cross-check still runs AFTER `probeRouteChange`**. Both of
those fixes exist and are committed on `agent/route-change-order-and-dialog-restore`, which is **not
merged**. A reader taking rows 3/5/6/12 at face value would have believed three fixes had landed and one
had not, with the truth being the reverse for two of them.

**A record that stopped being current while nobody was looking at it** — the same shape as
`case-matrix.mjs`'s settled hypothesis, in the document written to catch that shape elsewhere.

### F1 — `probeRouteChange` MOVES DOM FOCUS, and this audit said it did not

Row 11 read *"quick-nav-based, DOM-focus-safe"*. It is not: after activating the link it calls
`focusedAfterTab`, whose whole job is to press Tab.

```
$ awk '/^async function focusedAfterTab/,/^}/' capture-probes.mjs
async function focusedAfterTab(kind) {
  try {
    await withTimeout(nvda.press("Tab"), NAV_TIMEOUT_MS, kind).catch(() => undefined);
```

That is deliberate and correct for its own purpose — where the next Tab lands is the only way to tell a
working skip link from an inert one, which is 2.4.1's whole question. The defect was in the AUDIT, not the
probe: a row that says a probe cannot affect DOM focus is exactly the claim a later reader builds on.

**Consequence today: none, and that is why it is worth writing down rather than fixing.** `probeRouteChange`
runs last among the position-dependent probes, so the only thing downstream is the cross-check, which
drives NVDA through its own dialog gesture rather than through Tab. **The exposure is entirely positional**
— it becomes real the moment anything Tab-based is added below it, and nothing in the code says so.

### F2 — A CLEANUP WHOSE DEPENDENT IS THE NEXT CAPTURE, NOT A LATER PROBE

`probeElementsListCounts` closes NVDA's Elements List in a `finally`, twice, unconditionally. Its own
comment names the stake: *"This is a MODAL dialog: leaving it open blocks input on the guest and wedges the
next capture, which is a fault that once took two days to attribute correctly."*

**No probe depends on that cleanup. The NEXT CAPTURE does.** NVDA is reused for up to
`MAX_CAPTURES_PER_NVDA = 25` captures, so a leaked modal outlives the capture that opened it and blocks a
different page's evidence — and from outside, a wedged worker is indistinguishable from a dead machine.

This is a class the first pass did not have: **cleanup whose blast radius is the NVDA instance rather than
the probe sequence.** Every other cleanup in this file is scoped to the capture. Two things follow:
its `finally` can never become conditional, and a future probe that opens anything modal inherits the same
obligation without anything reminding it.

### F3 — `probeTableCells` leaves the caret in a grid, and is saved by the next phase anchoring

It is the LAST thing in `sweepEveryStructuralType`, and it walks Ctrl+Alt+Arrow through a grid, leaving the
caret inside a table. Quick navigation cannot reach the element the caret occupies, so a sweep starting
from inside a grid loses at least the element under it.

Nothing breaks today because `rescanFormFieldsAfterSubmit` opens with `anchorToTop()` and the focus pass
re-establishes its own state. **That is protection by successor, not by design** — the same shape as
`probeDialogEscape` being saved by `landOnControl`, and it holds only while the sweep's last step remains
something that anchors.

### REFUTED, and these are the majority — checked, not assumed

- **`probeDisclosure` / `probeFormSubmit` / `probeTaskButton` / `probeToggle`** all reach the page through
  `operateControl`, whose `finally` presses Escape and waits for speech to settle. Their cleanup is
  deliberate, documented at length, and load-bearing for the REST OF THE SWEEP — which is the 353-capture
  contamination, already the most-documented dependency in the file. Nothing new.
- **`applyFill`** (configured forms) ends every field in `restoreBrowseMode`, and `fillFormState` re-anchors
  after each one and restarts the walk. Belt and braces, deliberate, commented.
- **`censusBeforeNavigating`** performs no keystrokes at all — three CDP reads. It cannot leave state behind.
- **`landOnControl`** anchors before it lands, so it is insensitive to whatever preceded it. It is the
  reason two of the accidental saves above hold; that makes it a dependency, not a defect.
- **`firstHeadingFromTop`** anchors first, same reasoning.

### What this pass did NOT do

**No code change, deliberately.** F1 is a documentation defect in this file. F2 and F3 describe dependencies
that are real and currently safe; making either explicit means editing
`packages/nvda-worker/src/capture-probes.mjs`, which is `orchestrator`'s and is mid-recapture. The audit
records them so the next person changing the order finds them before the capture does.

## New findings — §43's shape, unaddressed elsewhere

**1. `probeFocusContext` and `probeFocusOrder` have the identical defect §43 fixed in `probeFocusReveal`,
and neither has the fix.** Both walk `Tab`, which moves focus relative to `document.activeElement`; both
call only `anchorToTop()` beforehand, which resets the CARET and MODE and never DOM focus. Both therefore
start their walk from wherever the LAST thing to move DOM focus left it — the sweep's own disclosure/form
activation (row 1a, which runs UNCONDITIONALLY for disclosures, not gated on an opt-in flag) if nothing
else ran first, or `probeFocusContext`'s/`probeFocusReveal`'s own walk if they ran before it.

`probeFocusOrder` is the more consequential of the two: it is the channel `docs/screenreader-coverage.md`
lists against **2.1.2, 2.1.1, 2.4.1 and 2.4.3**, and its own comment says its evidence is read by many
downstream consumers. If its Tab walk starts mid-ring rather than at the document's true first tab stop,
`stops[0]` is not the page's first focusable element — the tab order is a cycle (the code already accounts
for detecting when it wraps), so the SET of elements found is very likely still complete, but the
**order is rotated**, and any consumer comparing tab order against READING order (2.4.3's whole subject) is
comparing a rotated list against one that starts at the true top. That is the identical shape as
`§43`'s own finding and as the historical "tab order is a cycle" defect this file's sibling docs already
record for a different cause.

Not yet measured on a real page — I have not captured, per the resource ban, and the peer's own capture is
the only way to know whether this is `§43`'s exact size (15 corpus positives resting on one starting
position) or smaller. Recorded here because the MECHANISM is provably present by reading the code, which is
what an audit can establish without a capture.

**Status, A11-638 (2026-12):** `probeFocusContext` and `probeFocusOrder` now call `resetFocusToDocumentStart`
before their walk. [Whether that blur returns `Tab` to the top
is not settled](#the-blur-and-the-tab-start-a11-638-2026-12), so the rotated order this item describes is not shown to be closed.

**2. `crossCheckAgainstElementsList` runs after `probeRouteChange`, and nothing moved it — this is `§40`'s
own defect, in the one place `§40`'s fix did not reach.** `censusBeforeNavigating`'s three CDP-based
censuses were moved to run BEFORE `probeRouteChange` specifically because `probeRouteChange` "is the only
probe below that can leave the page under measurement" and reading them after it silently described
wherever the activated link led rather than the page under test (`known-gaps.md` §40, byte-identical
post-navigation censuses on two GOV.UK pages differing by 11 headings and 136 links). `structure`'s counts
are captured much earlier (during the sweep), but `crossCheckAgainstElementsList` reads NVDA's live
Elements List **after** `probeRouteChange`, comparing against `structure` regardless. If `probeRouteChange`
navigated, this cross-check is now comparing the sweep's original-page counts against the NEW page's
Elements List — the exact "two things compared that describe different moments" shape §40 already named,
left in the one place that predates §40's own fix (this cross-check call site did not move when the
censuses did).

> **CORRECTED, #685/#691: the premise quoted above — "probeRouteChange is the only probe below that can
> leave the page under measurement" — is wrong, and a real capture proved it.** The opportunistic FORM
> probe, running INSIDE the sweep (`onFormField` → `operateControl`) and therefore well before
> `probeRouteChange` gets a turn, activated a real calendly page's own "Continue with Google" button and
> navigated to `accounts.google.com`'s sign-in screen. The census — still placed just above
> `probeRouteChange` at the time this note was written — described Google's page (`heading:1`) while
> NVDA's sweep, moments earlier, had genuinely read calendly's real 44 headings.
> `censusBeforeNavigating` now runs before `runProbeSequence` (the sweep and the focus probe) as well, so
> it precedes every probe this function calls, not a named subset. **`crossCheckAgainstElementsList`'s own
> exposure, described in this same finding, is unchanged by that fix and stays open** — it still cannot
> move ahead of the sweep, for the reason already stated (it reads `structure`, which the sweep populates),
> so a sweep-time navigation reaching it is still live. Recorded here so this finding is not read as closed
> by a fix that only closed the census's half of it.

Severity depends on how often `probeNavigation` and `probeElementsList` are requested together — I did not
find a fixture or call site forcing both on at once, so this may be rare in practice today. Recorded
regardless, because the mechanism is the same one §40 already paid to discover once.

**Status, A11-638 (2026-12):** `navigateByStructure` now calls `crossCheckAgainstElementsList` before
`probeRouteChange`, so a route change no longer reaches it. The exposure to a navigation during the sweep
stays open, as the #685/#691 correction above says.

## A11-589, 2026-12-14 — the disclosure probe presses twice

Row 1a used to end with the disclosure left open. `probeDisclosure` now presses an opened button a second time
(`mayPressToClose`: the pressed control and the focus read-back both announce a button, and the read-back says
expanded), and `restored` records whether focus then names the pressed control collapsed (`disclosureRestore`).
`restored: false` says which did not close, and `observed.focusOrder.leftOpen` carries those into the Tab walk.

**What the second press does not close:** a form, task or toggle activation, which are not undone at all, and
any disclosure the read-back did not call an expanded button. **It does not close "New findings", item 1 (Tab walks inherit DOM focus), and does not touch DOM focus.** That is the
job of `resetFocusToDocumentStart()` at the start of the walk (`probeFocusOrder` calls it, as its comment says), which
the second press neither replaces nor depends on. This entry does not claim where focus sits after the second press.

## Already load-bearing by accident, and DOCUMENTED as such (nothing new here — named so the table is complete)

These are not new findings; they are in the code's own comments, and are listed so the table is a complete
answer to "what does ordering do here", not a partial one that only names what I found.

- **The default probe order (`sweep` before `focus`) "does not work by design, it works by accident"** —
  `establishBrowseMode`'s own comment, quoting the CLAUDE.md lesson: the read-through leaves the caret past
  the last heading, which is what makes the backward sweep able to reach the `h1`. `Control+Home` was tried
  and made it worse.
- **`probeDialogEscape` "rides with" `probeFocusOrder` by design** — it needs NVDA left in focus mode by the
  Tab walk immediately before it, and its own comment states this outright. Reordering it away from
  `probeFocusOrder` would silence it (a real dialog handler would never see its Escape).
- **`probeTypedFeedback` must run last of the four focus-riding probes** — it is the only one that changes
  the page's own content, and its comment says a later probe reading the field it typed into would be
  "measuring our own input".
- **`probeTableCells`' `anchorFirst` sweeps (`lists`, `frames`)** — a list or frame CONTAINS the elements
  swept before it, so quick-nav cannot find the container the caret is standing inside without an anchor.
  Costs ~3s, paid deliberately once rather than before all six sweeps.

## What I checked and did NOT find a problem

- **`probeRouteChange` itself is DOM-focus-safe.** It quick-navs to the first link rather than Tabbing, so
  inherited DOM focus (from anything upstream) does not affect it — only the caret, which `anchorToTop()`
  resets at its own start.
- **`runConfiguredForm`'s fill walk is DOM-focus-safe for the same reason** — `advanceToNextField` is
  quick-nav, not Tab.
- **`probeArrowNavigation` and `probeTypedFeedback` both self-protect via `landOnControl`'s own
  `anchorToTop()`**, so `probeDialogEscape`'s missing restore (finding above) happens not to leak past them
  — but that is `landOnControl`'s own precondition step doing the work, not anything `probeDialogEscape`
  provides, which is why it is listed as an accident rather than a guarantee.
- **The sweep's own six quick-nav types are unaffected by DOM focus**, only by the CARET, which nothing
  resets before the sweep starts by design (see "already load-bearing by accident" above).

## Whether anything should change

**Status, A11-638 (2026-12):** both changes below have landed: the reset calls in `probeFocusContext` and
`probeFocusOrder`, and the cross-check call before `probeRouteChange`. Whether the reset does what item 1
wanted is open: see [the blur and the Tab start](#the-blur-and-the-tab-start-a11-638-2026-12).

Per the brief: this is the audit, not the fix, and a reordering is itself an evidence change. Two things
follow from what is above, and neither is a reorder:

1. **If finding 1 is real on a real page, the fix is the SAME PATTERN §43 already used** — call
   `resetFocusToDocumentStart()` (or a shared helper wrapping it) at the start of `probeFocusContext` and
   `probeFocusOrder`, exactly as `probeFocusReveal` now does. That is a code change to two more probes, not
   a reorder, and it is a `packages/nvda-worker/src/` change like every fix in this bundle — it queues
   behind the same recapture window.
2. **Finding 2's fix, if pursued, is moving `crossCheckAgainstElementsList`'s call site to before
   `probeRouteChange`**, mirroring exactly what `known-gaps.md` §40 already did for the census. That IS an
   ordering change to this specific pair, but it is not a change to `probeOrder` (the wire field governing
   sweep/focus) — `probeElementsList` and `probeNavigation` have no such gate today.

Neither is built here. Both are candidates for their own units, each with its own acceptance test — the
same discipline every other unit in this bundle has used.
