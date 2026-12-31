# Why each `CAPTURE_PROTOCOL_VERSION` bump happened

`CAPTURE_PROTOCOL_VERSION` (`packages/nvda-worker/src/capture-core.mjs`) is what the capture cache keys
on for evidence *meaning*, as distinct from the worker's code hash: the hash changes on every edit
including a reworded comment, which would invalidate the whole corpus for nothing, so the cache keys on
this instead. It moves only when the same page would now produce **different** evidence than it did
before — never for a refactor, and never for compatibility alone (an additive field an older consumer
ignores does not need a bump on its own).

This is the record of why each bump happened: what was measured, what broke without it, and what a
recapture bought. It exists so the reasoning behind a specific version number survives, without every
future reader of `capture-core.mjs` having to scroll past it to get to the constant.

## 2 → 3: browse mode is restored after every activation

Before this, `operateControl` activating a control left NVDA in focus mode, so the quick-navigation sweeps
that followed **typed their own letters into the page**. Measured on the corpus this bump invalidates:
`links`/`graphics`/`lists` came back empty on 353 captures, and 125 pairs carried the typed-letter artefact
on exactly ONE variant — always the conformant one, since only an accessible form focuses the field it
rejected. That is a pair differing by the measuring tool, and a shortcut feature sitting in the trained
scorer's input.

The recapture is therefore not a cost of this change, it is the point of it: those 125 pairs are the ones
whose evidence was wrong. `formChanges` entries also gain `kind`, and a submit now records
`postSubmitNames`, both of which criteria read.

## 3 → 4

Speech is settled before an activation's baseline is read, and after the browse-mode Escape.

## 4 → 5: the `list` sweep anchors to the top first

It reported `lists: 0` on every page whose links sit in a `<ul>` — both directions `exhausted` with empty
phrases, indistinguishable from no list at all. A field that was systematically empty now populates, so
cached captures must not be mixed with new ones: the worker's code hash is deliberately not in the cache
key, so without this bump a revert of the page sizes would silently reuse `lists: 0` evidence alongside
fresh `lists: 1` evidence.

Protocol 3's corpus carried ONE contaminated record out of ~125 activation captures —
`filter-status-silent/bad` recorded `after: "Energy results, document"` instead of the empty delta that is
the finding — and that single record was the false negative that made the retrained scorer fail its
release gate. A 1-in-125 race cannot be recaptured away, so the fix is the race and the bump is what makes
the corpus uniform afterwards.

Protocol 5 bumped for that race and did NOT fix it. Measured again on 2026-08-17, on a bare-metal fleet:
one capture in five of `filter-status-silent-solar/bad` recorded the same
`after: "Energy results, document"`, and the diagnostics say why. The contaminated capture is the one
carrying `browserRecycle` — a cold Edge start at the 25-capture boundary — while the four clean ones carry
`browserReused`. So it was never a 1-in-125 chance; it is ~1-in-25 and tied to a cadence.

Protocol 5's remedy — `waitForSpeechQuiet` before the baseline — was reachable and ran. It just gave up: a
5 s budget against a cold browser's document announcement, returning `quiet: false` to a caller that
discarded it, at all ten call sites. The guard could only fail one way and that way was unobservable, so
on the slow path it degraded into the fixed sleep it had replaced.

## 5 → 6: raises the baseline ceiling to 20 s and CONSUMES the result

The bump is not for the new `baselineQuiet` field, which no signal reads yet — it is because the same page
can now produce different evidence than it did under 5, which is the definition this file gives for a
bump.

## 6 → 7: capture-integrity-plan C1–C6

See [`capture-integrity-plan.md`](./capture-integrity-plan.md) for the plan itself; the SECOND reason
below is why it is a bump rather than an additive change.

What is new: `census.distinct` (distinct NAMES per type, because the sweep dedupes announcements while the
census counted elements — measured across 106 real pages, 75% of named elements share a name with another,
so the two were never comparable); `formControl` in that census, counting the roles NVDA's `f` quick-nav
actually visits; and `truncatedAnnouncements` marked UNCONDITIONALLY.

FIRST, it meets this file's own criterion — "a new field a signal reads". `completeness` and
`assertableSweep` read all three, and 2.1.1 and 4.1.2 now decline to assert on a sweep the census
contradicts.

SECOND, and this is the decisive half: WITHOUT the bump the recapture is a no-op. `workerCode` is
deliberately not in `environmentKey` — "it changes when a comment changes, and invalidating 1,061 pairs
over a reworded comment is how a cache gets switched off" — so nothing in C1–C6 moves a cache key.
`training:capture` would serve every cached capture unchanged, the new fields would never appear,
`completeness` would read `unknown` for ever, C2's guard would abstain on every page, and every gate would
stay green. A cache correctly serving stale-shaped evidence raises no error at all. That is the memoised
`browserVersion` again, which stamped five days of captures with a build they were not taken under and
defeated the fleet-consistency check written for exactly that.

And it meets the strict definition too: the same page now produces different evidence. A capture that
previously carried no truncation mark now carries one reading `{ truncated: [], checked: true }`, so
"nothing was truncated" and "nothing checked" stop being the same silence.

## 7 → 8: two evidence changes, bundled deliberately

[known-gaps §18 and §19](./known-gaps.md). Each needs a full recapture on its own and neither is urgent, so
paying once is the whole point; CLAUDE.md's rule is that the cheap moment for a key change is bundled with
another that was happening anyway.

- **§18** `dedupeKey` strips EVERY container prefix, not just the first. NVDA announces every container it
  entered, so a nested one survived and the same element keyed two ways — "main landmark, Home energy,
  region, Home energy" and "Home energy, region, Home energy" — and `structure.landmarks` reported 3
  landmarks on a page with 2. Measured: 146 of 24,774 sweep announcements, in 34 captures, every one a
  `landmark-*` case; the transcript channel was clean at 0 of 35,647 because `dedupeKey` is never applied to
  it. Verified over all 24,774: 146 keys change and NONE is reduced to empty, which is the over-strip
  signature this would otherwise risk.
- **§19** an accompanying defect declares the probes its evidence needs, and `withAccompanyingDefects`
  unions them over the host's. 69 cases carried the label `1.3.1:unassociated-table` with
  `probeTables: false` inherited from their host, so `structure.tableCells` was empty on every one.
  `grants-audit` passed correctly — the feature it checks reads the TRANSCRIPT — and only a rule would have
  noticed, by finding nothing.

Both are strictly evidence changes: the same page now produces different `structure` content. Neither is a
fix to what a capture MEANS, which is why they waited for a bump rather than causing one.

## 8 → 9 (2026-08-31): `observed` — WHAT THE CAPTURE ASKED, beside what it heard

A channel is a bare array and a bare array cannot say why it is empty. `media` has been alone in getting
this right for the whole project, with a comment saying so. Measured over 6,467 corpus captures:
`formChanges` empty on 4,830 with 3,006 NEVER ASKED, `postSubmitFields` 55%, and `tableCells` empty on 6,095
with not one where the tool could say the page has no table. Ten of the 28 model features read only such
channels, so a `0` they treat as a page fact is usually a fact about the request.

The same page can now produce different evidence than it did under 8 — a new field consumers read — which
is the definition this file gives for a bump. It is additive, so every existing channel keeps its type and
an older consumer ignores it; the bump is for the MEANING, not for compatibility.

## 9 → 10 (2026-08-31): costs NOTHING because no corpus exists under 9

`observed` shipped with eight of its eleven channels: `sweepExtraTypes` was called without the accumulator,
so `links`, `lists` and `graphics` could never say whether anyone asked. Threading it in is not a meaning
change and correctly did not move the key — which is exactly why the 46 captures already taken under 9
were served from CACHE, still carrying eight channels.

That is the split-corpus failure the key exists to prevent, arriving through the fix rather than through
the defect: a consumer reading `observed.links?.asked` gets a fact on some records and `undefined` on
others, and `undefined` is the ambiguity this whole field removes. Bumping makes the corpus provably
homogeneous for the price of 46 captures nobody has used.

## 10 → 11 (2026-09-01): three additions, bundled

Bundling is the whole point of this bump rather than an economy on it. Each of the three is individually
too small to justify ~4.5 h of fleet time, and the register says so about the first one outright; three
together are not, and taking them separately would have cost that time three times over.

- `structure.frames` — a frame sweep. An iframe with no accessible name is a real failure NVDA announces
  ("Radios example, frame") and this tool had no channel for it — CLAUDE.md lists it under what the corpus
  structurally cannot express.
- `interaction.dialogEscape` — focus, Escape, the delta, focus again. 2.1.2 asks whether a modal can be
  left, and nothing here could ask. Observational only: whether focus came back is a judgement about
  announcements and belongs to a rule.
- `formChanges[].baselineWaitedMs` — the settle MARGIN. `baselineQuiet` reads `true` on 1,117 of 1,117, so
  the verdict is a constant carrying no information while the margin still separates a robust wait from one
  record from the cliff.

All three are additive and an older consumer ignores each. The bump is for the MEANING, as with 9: the same
page now produces evidence it could not produce before, and two captures of one page must never differ by
which build took them.

## 11 → 12 (2026-09-01): the capture OPERATES MORE CONTROLS

`probeKindFor` now returns "toggle" for a check box or radio button under `probeForms`. A live region
updated by a checkbox was structurally unreachable before — real filters and consent toggles are checkboxes
far more often than buttons — and 4.1.3 is the criterion that could not see them. The safety decision, and
the line that draws it (can activating this NAVIGATE?), is in `SECURITY.md`.

BUMPED BEFORE THE CHANGE SHIPS, not after, and that ordering is the whole point. Deploying it at 11 would
put pre-toggle and post-toggle captures under one cache key — the split-corpus failure protocol 10 was
spent on, arriving through a probe instead of through a memo. The constant moving here is what makes that
impossible rather than merely unlikely.

The protocol-11 corpus being captured at the time was unaffected: it ran from an earlier commit and was
internally homogeneous. It was superseded by the next capture run rather than invalidated as evidence — the
gates it fed still ran against real captures.

## 12 → 13 (2026-09-01): `interaction.arrowNavigation`

The observation 2.1.1 abstains without. `SHARES_ONE_TAB_STOP` refuses to decide on a radio group, tab list
or menu, because a native one and a broken one both present ONE tab stop and the tab ring cannot separate
them. That refusal is correct and it leaves a criterion partly unanswered. Pressing the arrow is the only
thing that can answer it.

Bundled with 12 rather than deployed separately: neither had shipped, the fleet was mid-recapture, and two
bumps against one recapture is the waste this file's own rule about bundling exists to prevent.

## 13 → 14 (2026-09-02): the last two screen-reader-reachable criteria, bundled

- `interaction.focusContext` — the page title either side of FOCUSING the first control. 3.2.1 On Focus
  asks whether a control changes the user's context merely by receiving focus, and nothing here could ask
  it.
- `typedFeedback.title*` — the same pair either side of TYPING. 3.2.2 is 3.2.1 on change rather than focus,
  which is how `criterion-coverage.ts` has described it since long before either was built.

Taken together because 11's note is explicit that a bump should carry more than one addition: each is
individually too small to justify ~4.5 h of fleet time and taking them separately pays it twice. These two
were the whole of what `known-gaps.md` §23 listed as remaining, so the bundle was also the end of it.

The MEANING changes, which is what makes this a bump rather than an additive field: a page that renames
itself on focus now produces evidence it could not produce before, and two captures of one page must never
disagree about whether that question was asked. `observed.focusContext` appears on every capture taken from
here, and `undefined` on every one before — the split the key exists to prevent.

## 14 → 15 (2026-09-05): three evidence channels shipped and the cache could not see them

**Written retrospectively on 2026-09-06, because 15 shipped with no entry here at all** — the constant
moved and this file stopped at 14. Recovered from `5aecbec` rather than from memory. A changelog with a
hole in it is worse than a short one: a reader checking whether a shape changed under 15 would have found
nothing and concluded nothing changed.

`focusEvents`, `focusReveal` and the census/focus `candidates` field were all new fields a RULE reads —
this constant's own stated trigger — and none of them bumped it. `workerCode` is deliberately outside the
cache key, correctly, so every case whose PAGE had not changed was served its pre-probe capture.

**It presented as partly working, which is the worst way.** A case with no cache entry captures fresh, so
1.4.13's cases — added the same day — got the new probe and its rule fired 15 times, while the older 2.4.7
F55 cases came from cache and their rule reported `NEVER FIRED ANYWHERE`. A probe that reaches only the
cases nobody had captured before is indistinguishable from a probe that works.

## 15 → 16 (2026-09-06): four shape changes landed under 15, so 15 names more than one shape

The bump is a DISCRIMINATOR here rather than a lever. Everything below already forces a full recapture by
another route — `screenReaderSettings` joined the same bundle and is itself in `environmentKey` — so the
recapture is bought either way. What a bump buys that nothing else does is that a capture's own stamp says
which shape it is. Without it, `15` names captures from before tonight and after it, and `corpus:snapshot`
exists precisely so an old corpus can come back.

- **`navigatedOnSubmit` gained a `checked` discriminant.** It is `{checked, navigated, from, to}` now.
  Previously its ABSENCE conflated "the submit did not navigate", "`currentPageUrl()` could not be read"
  and "the probe never ran". Measured on `w3.org/WAI/demos/bad/after/survey.html`: the submit DID navigate
  and the field was null anyway. This is the one that most deserves the bump on the old rule too — a
  load-bearing field's PRESENCE stopped meaning what it meant.
- **The focus-event listener installs from document load** (`known-gaps.md` §42), so a log now witnesses
  what already held focus. `log[0]` was previously an unmatched `focusout` on most captures, and 2.4.7's
  F55 rule carried an `i === 0` exception for it, now deleted. Two captures of one page must never
  disagree about whether the first event was witnessed.
- **`focusReveal` carries `startedFrom` and `focusReset`** (§43). `probeFocusReveal` walked from wherever
  the previous probe left DOM focus, so `revealed: false` meant "nothing found FROM HERE"; it now blurs
  first and records where it started. The same page produced `revealed: true` on one path and `false` on
  the other before this.
- **The census carries `candidateUrls`** when the CDP target choice was ambiguous. `candidates: 2` was a
  count with no identity, and 30 real-page censuses were refused on it with no way to say which other
  document was on offer.

Deployed with `--allow-protocol-change` stated deliberately. The deploy refusal that guards this constant
is doing its job: it exists so a bump is never shipped as a side effect of an unrelated change.

## 16 → 17 (2026-09-11): `formInputs`, a new field a rule and a signal read

1.3.5's `addUnidentifiedInputPurpose` (`packages/judge/src/rules.ts`) and the `inputPurposeInvalid` signal
have read `capture.formInputs` since #869. Until #170, no worker populated it, so every capture on disk
lacks it, and both readers correctly treat that as not checked. #170 adds the worker-side census
(`formInputCensus`, `packages/nvda-worker/src/browser-session.mjs`): each form control's `autocomplete`
**attribute**, read at the same moment as `mediaCensus`.

**This is the constant's own trigger, and 14 → 15 is what skipping it looks like.** #869's five 1.3.5 cases
were captured fresh under 16 on 2026-09-11 (#957; product-manager's reading on #170), before the census existed. Without a bump the cache
would keep serving them without `formInputs`, and they would stay BLIND while any case captured later
fired. A corpus half on one shape and half on another is the mixed-dataset rule in another currency.
`ceo` ruled for the bump on #170.

The recapture is paid in orchestrator's fleet window, alongside #953's half 2. Deploy uses
`--allow-protocol-change` there and nowhere else.

**#972 rides the same 17**, by `ceo`'s ruling: the 17 deploy was held until 09:00Z for it, so that one
recapture covers both changes. It changes what a capture *does*. #953 measured focus already inside the
chat widget's frame before the first probe on 6 of 6 collapsed captures of #951's page. So before the sweeps,
focus is now returned to the top document when it sits inside a frame nothing of ours put it there
(`focusRestore` mark, `observed.headings.focusRestored`). A sweep that still starts inside a frame is marked
incomplete (`heldBy`). Had #972 missed the window it would have been 18.

## 17 → 18 (2026-09-13): the capture stops where an activation leaves the page's site

Rehearsal 2 (#915) ran the documented page and task, `https://www.w3.org/WAI` and "Learn about web
accessibility". The form-field sweep's first field was the W3C's embedded YouTube player, the task word matched
it, and activating it replaced the tab with youtube.com. Every probe after that read Google's page, and the
capture filed it under w3.org's key.

**#1363 changes what a capture *does*, which is #972's reason for riding 17.** The probe no longer activates a
control announced inside a frame or embedded object. After every activation it asks whether the browser is still
on the page's origin, or whether a new window or tab opened. When it is not, the capture records
`interaction.leftSite` and ends: nothing more is pressed, the sweep stops with what it read, and the later probes
are skipped and marked with the reason.

**A v17 capture whose probe pressed an embed holds another site's evidence under this page's key.** Served beside
v18 captures, it would be wrong data kept valid rather than merely a mixed corpus: `ceo`'s ruling for the bump on
#1376. The recapture rides orchestrator's #914 fleet batch, and the deploy uses `--allow-protocol-change` there
and nowhere else. The Action path never reads the capture cache, so rehearsal 3 is unaffected.

## 21 → 22 (2026-09-26): the focus-event log records what already held focus

`focusEvents.log` opened on whatever the page did NEXT, never on what already held focus when the
listener attached. **#2550 read 100 protocol-21 real-page captures: 8 open on a `focusout`** (every one a
`focusout id 0` then a `focusin id 1` on a DIFFERENT control; 7 of the 8 involve a cookie-consent widget; in
6 the `focusin` follows within 1 ms). The log alone cannot separate "a consent widget held focus before the
listener was watching" from `case-matrix.mjs`'s `focus-removed-on-receipt` shape, so 2.4.7's rule
(`focusLossVerdict`, `packages/judge/src/rules.ts`) must call it `unpairable`, and any F55 among the 8 is
silent (`known-gaps.md` §42, "half 2").

**#2587 changes what a capture *records*.** The install (`INSTALL_FOCUS_EVENT_LOG_EXPRESSION`,
`browser-session.mjs`) pushes `document.activeElement`, when it is not `body`/`documentElement`, as the log's
first entry: `type: "focusin"`, an `id` from the same per-page map as every later event, its `name` through
the same `nameOf`, and `initial: true`. Focus on the body pushes nothing, so that log is byte-identical to
v21's. **`initial`'s `atMs` is the install moment, not the moment focus arrived**, so the rule reads no hold
time off it: an `initial` focusin followed by its own `focusout` is `clear` when focus lands on a different
control inside `FOCUS_SCRIPT_WINDOW_MS`, and `unpairable` otherwise.

**Why it is a bump and not an additive field**, §42's own protocol-16 reason: two captures of one page must
never disagree about whether the first event was witnessed, and the cache would keep serving v21 captures
that open on a bare `focusout` beside v22 captures of the same kind of page that open on the control.

**The cost is a real-page recapture, and it is `ceo`'s to see:** the claimant posts the count and the
`Fleet-hold-until:` on #2587 and sets `answer:ceo`; nothing deploys before that answer, and the deploy uses
`--allow-protocol-change`. **The `i === 0` carve-out in `rules.ts` stays** until `orchestrator`'s reading at
protocol 22 (`npm run corpus:focus-log-first-event`) shows `focusout`-first at 0 with the `initial: true`
count beside it.

## 22 → 23 (2026-10-09): password fields report whether paste is cancelled

`RuleInput.formInputs[].pasteCancelled` is read by `addPasteCancelledPassword` (3.3.8, #4259) and no capture
populated it, so on a real page the criterion read `untested`; the rule was built against hand-made evidence
shaped like the corpus pair `paste-allowed-good.html` / `paste-blocked-bad.html`. **#4314 changes what a
capture *records*:** `FORM_INPUT_CENSUS_EXPRESSION` (`src/browser-session.mjs`, now in
`a11ign/screenreader-worker`) dispatches a cancelable `paste` event at each `input[type=password]` and records
`!dispatchEvent(...)` as `pasteCancelled`. The dispatch reads the OUTCOME of `onpaste="return false"` and of
`addEventListener("paste", …)` alike, where a markup scan sees only the first. No clipboard data is sent and no
text is inserted. Other controls carry no key: absent means not examined, never `false`.

**Why it is a bump and not an additive field**, #170's and 16 → 17's reason: a v22 capture lacks the field and a
reader treats that as "not asked", which is correct, but the cache would keep serving v22 captures, so a page
captured before reads blind while any page captured later reads the field.

**The cost is a recapture, and it is `orchestrator`'s window:** it rides any other pending bump (none was open on
2026-10-09), and the PR (`a11ign/screenreader-worker#36`) deploys nothing.

## 23 → 24 (2026-10-09): the form census reports `form`, `required` and `populatedFromEarlier`

3.3.7's rule (`addRedundantEntry`, #4355) reads `formInputs[].form`, `.required` and `.populatedFromEarlier`, and no
capture carried them, so on a real page it read `untested` (#4361). The census in `a11ign/screenreader-worker`
(`FORM_INPUT_CENSUS_EXPRESSION`) now records `form` (the index of the owning form in `document.forms`, absent with none)
and `required` (the property, which reflects the attribute and not `aria-required`) on every control, and
`populatedFromEarlier` on an `input[type=email]` that has an earlier email in the same form. Other controls carry no
`populatedFromEarlier` key: absent means not examined, never `false`.

**It is the first census key that WRITES to the page.** A sentinel is set on the earlier email through the native value
setter, `input` and `change` are dispatched, one task passes, and the answer is whether the later field's value became
non-empty and differs from what it held (a server pre-filled field does not count). Both fields are restored in a
`finally`. No button is pressed (`probeForms` does that, and is not involved). A page listener runs on the sentinel, so a
page that logs input events logs two. Whether this belongs in the census or inside the opt-in `probeTyping` is a design
question left to `orchestrator`; the rule is silent either way when the key is absent.

**Why it is a bump and not an additive field**, #170's and 22 → 23's reason: a v23 capture lacks the keys and a reader
treats that as "not asked", which is correct, but the cache would keep serving v23 captures, so a page captured before
reads blind while any page captured later reads them.

**The cost is a recapture, and it is `orchestrator`'s window:** it rides any other pending bump, and the PR
(`a11ign/screenreader-worker`, branch `agent/worker-census-populate-forminputs-4361`) deploys nothing.

## 24 → 25 (2026-12-14): the disclosure probe closes what it opened, and a capture another window took over is refused

The sweep pressed the disclosures it passed (within its activation budget) and left them open, so the Tab walk that
followed read a page the capture had changed. **Measured on caselaw.nationalarchives.gov.uk: 43 of 150 Tab stops agree with the emulator,
against 95 of 150 when a passive walk opens the panel first** (fleet job `fj-20261214T185227Z-1fbced`, Edge
156.0.4314.42, NVDA 2026.1.1, found by A11-583). 2.1.1, 2.1.2, 2.4.1, 2.4.3 and 2.1.4 read that walk.

**A11-589 (`a11ign/screenreader-worker#111`) changes what a capture *does* and *records*, and bundles two changes
under one bump**, like 7 → 8 and 10 → 11:

- **The disclosure probe presses an opened button a second time** (`probeDisclosure`, `mayPressToClose`). It does so
  only when the pressed control announces a button role and focus then reports an **expanded** button. A changed name
  is allowed: "Apply filters" reads "Hide filters" once open. Each `interaction.stateChanges[]` entry gains
  `restored`: `true` when focus then names the pressed control as collapsed (`disclosureRestore`), `false` when it
  does not (with `restoreError` when the press threw), and `null` when no second press was tried. A disclosure
  already opened and closed again is not probed twice (`alreadyClosedAgain`).
- **`observed.focusOrder.leftOpen`** lists every disclosure not shown closed when the Tab walk started
  (`leftOpenBeforeWalk`): every `stateChanges` entry whose `restored` is not `true`, so it can list more than is
  actually open. (From A11-601 it leaves out a combo box, edit or tree view item that Enter only focused; see below.)
  It is present only when the sweep ran before the walk and `probeFocus` is on; it is absent under `focus-first` and
  when `probeFocus` is off. The `focusOrder` mark carries it too.
- **The sweep no longer lists what is only inside a disclosure that was closed again** (`restored: true`), because
  it is closed before the rest of the sweep. A disclosure that did not close (`false` or `null`) still leaves its
  contents in the sweep, and is named in `leftOpen`. With `probeForms` it no longer presses those controls either, so a form behind "Show search" can
  give no `formChanges`: that content is not on the page as loaded. Only the disclosure probe presses twice. Form,
  task and toggle activations are still not undone.
- **A new fault, `foreign-window`** (`FAULT.FOREIGN_WINDOW`, `src/capture-faults.ts`), which is not in
  `RECOVERABLE`: a fresh NVDA does not move a window. A window is foreign when NVDA's spoken title disagrees with the
  document's title over CDP and the foreground window's title does not begin with the document's. **On arrival** (`waitForDocument` →
  `retakeFromForeignWindow`) the worker minimises that window (it never closes it), returns to the page and asks
  again; on the last attempt the capture ends `foreign-window`. On that last arrival attempt a shell window
  (console, taskbar, desktop) is the exception and keeps the fresh-NVDA retry; the check after the probes has none. **After the probes** (`refuseForeignWindow`, called after
  `crossCheckAgainstElementsList` and before `probeRouteChange`) the same check runs again, and a window that took
  over part way through is refused. A title that changes while it is being compared (a countdown, an unread count)
  refuses nothing. The trigger was Edge "Copilot" and "Microsoft 365 Copilot" windows on both captures of
  nidirect.gov.uk (a11y-worker-8 and a11y-worker-9).

**Why it is a bump and not an additive field**, #170's reason with a stronger form: a v24 capture of a page with a
disclosure carries a `focusOrder` walked with the disclosure open, and its sweep lists what was inside. Served beside
v25 captures of the same kind of page, two captures of one page would disagree about which page was walked.

**The cost is a recapture, and it is `orchestrator`'s window.** `a11ign/screenreader-worker#111` and A11-589 deploy
nothing; merging it makes the fleet stale until the fleet driver deploys and recaptures. Each closed disclosure also
costs one more press, wait and focus read out of the activation budget, which was not measured.

**Later changes that kept protocol 25** (none bumped the constant, so a v25 capture does not say which of them its
worker had):

- `screenreader-worker#112` (A11-594): the wrong-window check matches a spoken page title by its words, so "GOV dot
  UK" still matches "GOV.UK".
- `screenreader-worker#113` (A11-600): the foreign-window check skips the window probe when NVDA spells out a symbol
  in the page title.
- `screenreader-worker#114` (A11-596): a test only, with no change to `src/`. It pins that a capture with a
  configured form presses nothing in the sweep: the sweep's form-field callback returns first, so the disclosure
  probe never runs there.
- `screenreader-worker#115` (A11-601): `leftOpen` leaves out a combo box, edit or tree view item that NVDA's Enter
  only focused and that focus then read as collapsed.

**a11ign's Action was pinned to worker 0.14.0** (`a11ign#5776`), which has A11-589 but not A11-601. An Action
capture taken on it can name a collapsed control that is not a button in `leftOpen`; read it as "not shown closed",
which it always was.

**A11-643 moved that pin to 0.15.0**, which has every change above and opens Edge maximised, asking for 1920x1080.
The protocol stays 25, and `windowSize` reads `1920x1080`, so a capture from a 1024x768 window is not reused.
`windowSize` is what the worker asks for, not what the screen gives: the Action does not set a runner's screen
resolution, and a `windows-2022` runner's screen is 1024x768 (`docs/capture-cost.md`).

**Limits, from `#111`'s "Not checked".** Nothing in A11-589 ran on NVDA, Edge or Windows, so whether the second
Enter closes the panel under NVDA is `restored`'s to say, not this entry's. A foreign window whose title begins with
the page's own passes as the page (nidirect's title is "Home"). A takeover during `probeRouteChange` itself is not
detected, and the foreground checks are skipped whenever the document title cannot be trusted or read.

## 25 → 26 (2026-12-17): the Tab walk stays in the page

`screenreader-worker#121` (A11-666, worker `35e9c69`). The Tab walk ends the moment focus leaves the page's document
(`stop: "left-page"`, with `leftPageBy: "cdp" | "phrase"`), so `interaction.focusOrder` holds none of Edge's own controls
(Search tabs, New Tab, the address bar). A lap ends on the first element's identity (backend node id and frame path),
not on the spoken words; the phrase test stays only inside a cross-origin frame, and 150 stays as a safety cap. Every
walk starts from the document start, and the mark's `startCheck` says whether the first Tab landed in the page. An
empty walk is retried once, and a second empty one carries `emptyReason`.

**The cost is a recapture.** A v25 walk may run into the toolbar or round to the 150-stop cap, and two captures of one
page must not disagree about what a walk is. Captures cached at 25 are not reused.

## 26 → 27 (2026-12-17): each capture starts clean and reads a calmed page

`screenreader-worker#122` (A11-667, worker `0c98ae3`). The browser is launched fresh for every capture and the durable
profile's page-state stores (history, visited links, cookies, storage, cache, session files) are cleared first, so a
second pass no longer reads a link as `visited`. `A11Y_REUSE_BROWSER` defaults to off. Edge launches with reduced
motion and smooth scrolling off, the page's CSS animations are paused once it settles and again before the Tab walk,
and the walk waits for scrolling to settle (stable for 100 ms, at most 1 s) after each Tab. New marks:
`browserStateCleared`, `pageCalmed`, and `scrollSettle` on `focusOrder`.

**The cost is a recapture.** A v26 capture may say `visited` because an earlier capture opened the link, and may read a
control `off screen` mid-scroll. Captures cached at 26 are not reused.

## 27 → 28 (2026-12-17): the Tab walk's word-fallback lap ends when the returning stop reads differently

`screenreader-worker#124` (A11-682, worker `1b306e8`). A Tab walk that ends on the word fallback (no exact element
identity) now ends when the returning stop has the first stop's control name and the stops after it match word for
word, even if the returning stop's state words differ (crates.io: `required, parser` then `required, selected
parser`). It records the first lap only. Before, such a walk ran to the 150-stop cap.

**The cost is a recapture.** A v27 fallback walk could run to the 150-stop cap, so its length differs. Captures cached at 27 are not reused.

**Worker 0.19.1 to 0.19.4** (A11-679, A11-691, A11-692) kept 28: they refuse a foreground shell or a foreign
window and retake the capture, fail a Tab walk whose browser stopped answering as `browser-lost`, and clear the
browser's state or refuse as `browser-state-not-cleared`.

## 28 → 29 (2026-12-18): the structure sweep starts with the caret at the document's end

`screenreader-worker` A11-693 (#129). `Control+End` runs before the first probe on every capture, so a page whose
read-through did not end at the bottom lists its rows in the order of a walk from the end, not rotated around wherever
the caret stopped. A live region's text no longer replaces a sweep step's element (same version).

**The cost is a recapture.** A v28 capture of a page whose read-through ended `wrap`, `deadline` or `maxSteps` has its
sweep lists rotated. Captures cached at 28 are not reused.

## 29 → 30 (2026-12-18): leaf sweeps walk the page once from its end

`screenreader-worker` A11-695 (#130). The heading, form field, graphic and link sweeps start at the document's end and
walk backwards once, so their rows are in reverse document order; a page with more than 150 elements of a type records
its first and last 150. A sweep that hears nothing at its first step presses Escape and tries once more.

**The cost is a recapture.** Leaf rows change order and a capped page records other rows. Captures cached at 29 are not reused.

## 30 → 31 (2026-12-18): a Tab walk begins inside an open modal dialog

`screenreader-worker` A11-698 (#132). A page with an open modal dialog at walk start is walked from inside it, and
`dialogAtStart` is a new mark on every capture (`focusOrder` carries `dialogAtStart` and `focusReset.scope`).
Worker 0.20.0 added frozen-page mode (A11-697, #131), an opt-in `frozenPage` capture field that does not change the protocol.

**The cost is a recapture.** A v30 `focusOrder` of a page with an open modal starts in the wrong place. Captures cached at 30 are not reused.

**a11ign's Action now takes worker 0.20.1 (A11-696)**, which has all of the changes above, so its captures are
protocol 31. The fleet's pin moves separately, in `a11ign/control`, once the self-agreement gate holds on the trial
boxes (A11-696).

## 31 → 37 (2026-12-20): a11ign's Action takes worker 0.23.8 (A11-771)

`screenreader-worker` 0.23.8 moves the capture protocol from 31 to 37, one bump at a time:

- **31 → 32** (A11-710): the Tab walk ends on the page or at its cap, never on the clock; a walk that reaches its safety limit fails the capture.
- **32 → 33** (A11-737): a page that opens a JavaScript dialog fails the capture at once (`page-js-dialog`).
- **33 → 34** (A11-743): every capture carries `dialogEvents`, the page dialogs that opened or closed while it ran.
- **34 → 35** (A11-749): the configured form's walks end on "no next form field", on silence, or on 25 identical announcements.
- **35 → 36** (A11-762): the Tab walk starts from the page as it loaded; a page whose tab-stop count changed is loaded again first.
- **36 → 37** (A11-763): the structure sweeps end on a step plan from the page's census, not on the clock.

**The cost is a recapture.** Captures cached at 36 or below are not reused. The worker also adds fault codes
(`page-js-dialog`, `focus-walk-deadline`, `structure-sweeps-skipped`, `ended-on-error-page`, `page-typed-into`), each with an
entry in `FAULT_REMEDIATION`. The core has no protocol gate of its own, so nothing else here changes; the fleet's pin
moves separately, in `a11ign/control` (A11-771).

## 37 → 38 (2026-12-21): a11ign's Action takes worker 0.23.11 (A11-793)

`screenreader-worker` 0.23.11 moves the capture protocol from 37 to 38. It adds no fault code, and its runtime
dependencies are 0.23.8's (`@guidepup/guidepup` 0.31.0), so NVDA does not move:

- **0.23.9** records `startMoved` on the focus reset.
- **0.23.10** stops the configured walks typing into a focused field.
- **0.23.11** (A11-782, sw#166): on a frozen page, the reload before the Tab walk prepares the page as the first load did, so the deadline sweeps reach the rest of an infinite feed.

**The cost is a recapture.** Captures cached at 37 or below are not reused. The fleet's pin moves separately, in
`a11ign/control`, once the self-agreement gate holds on the trial boxes (A11-793).

## 38 → 41 (2026-12-22): a11ign's Action takes worker 0.26.0, on guidepup 0.41.1 and NVDA 2026.3.2 (A11-813)

`screenreader-worker` 0.26.0 moves the capture protocol from 38 to 41, and its runtime dependency from `@guidepup/guidepup`
0.31.0 to 0.41.1, so **NVDA moves from 2026.1.1 to 2026.3.2** and Node 24 is required:

- **38 → 39** (A11-804): after a `budget` stop, a heading, graphic or link sweep's forward walk starts at the page's top.
- **39 → 40** (A11-808): nothing is pressed until every sweep and the Tab walk have read the page, in a new `press` step.
- **40 → 41** (A11-810): a walk from the top records the page's first element.

The guidepup move raises no protocol number: `guidepupVersion` and `screenReaderVersion` are already in the cache key.

**The cost is a recapture.** Captures cached at 38 or below, or taken with NVDA 2026.1.1, are not reused. The fleet's pin
moves separately, in `a11ign/control`, once the self-agreement gate holds on the trial boxes (A11-813).

## 41 → 50 (2026-12-23): a11ign's Action takes worker 0.30.0 (A11-906)

`screenreader-worker` 0.30.0 moves the capture protocol from 41 to 50. Its runtime dependency is 0.26.0's
(`@guidepup/guidepup` 0.41.1), so NVDA does not move. It adds nine fault codes: `read-only-blank`, and eight `own-nvda-*`
codes that only a capture asking for `screenReaderBackend: "own"` can meet.

- **41 → 42** (A11-820): a modal dialog open as the capture begins is no longer closed by the worker's own Escapes, unless
  focus is in a field of a dialog that leaves the rest of the page reachable.
- **42 → 43** (A11-820): the three recovery anchors hold their Escape for that dialog too.
- **43 → 44** (A11-820): getting focus out of a field inside an open modal leaves it in that modal.
- **44 → 45** (A11-848): the census's `link` count leaves out links the browser does not render or that are `[inert]`.
- **45 → 46** (A11-819): a page a modal seals is read from inside it, and every capture marks `sealedModal`.
- **46 → 47** (A11-819): a heading, graphic or link sweep that records nothing on a page holding one walks again from the top.
- **47 → 48** (A11-892): the census counts the headings and links the browser's tree holds.
- **48 → 49** (A11-879): a cold launch navigates once the dialog watch is attached, so a page's own dialog fails at once.
- **49 → 50** (A11-867): `dialogEvents` holds the dialogs inside the page's frames as well as the top document's.

**The cost is a recapture.** The protocol is part of the capture cache key, so a client that caches by it does not reuse a
capture taken at 41 or below and takes it again the next time it needs that page. Nothing deletes or rewrites a stored
capture. The fleet's pin moves separately, in `a11ign/control`, once the self-agreement gate holds (A11-906).

**Stored captures.** Foresay's frozen exam and development captures stay valid as evidence. They are committed files in
`a11ign/announcement-emulator`: each record names its protocol and NVDA version, and the NVDA 2026.3.2 ones (protocol 41)
were taken on worker 0.26.0, as their folder's README says. Its `middleware/agreement/measure.py` reads the protocol only
to ask whether a record is 25 or later. They remain what that worker read, and a figure scored on them is a figure against
it. A11-906 does not take them again, and adds none of its own captures to either set. Comparing a protocol 50 capture with
a protocol 41 one mixes the worker's changes with the page's, so a later recapture is a new set in its own folder.

## 50 → 51 (2026-12-24): a11ign's Action takes worker 0.30.6 (A11-61)

`screenreader-worker` 0.30.6 is the release with the one-time-code lanes (ADR 0038, amendment 11). It also carries the releases
since 0.30.1, and one of them, 0.30.2 (A11-910), moves the capture protocol from 50 to 51: a browser window that is not the
page's, at the start of a capture, now refuses it at once as `foreign-window`. NVDA and `@guidepup/guidepup` do not move.
The releases between add one fault code, `browse-mode-not-proven`.

**The cost is a recapture**, as for 41 → 50: a capture cached at 50 is taken again the next time its page is needed. The fleet's
pin moves separately, in `a11ign/control`.

## 51 → 52 (2026-12-24): a11ign's Action takes worker 0.30.7 (A11-932)

`screenreader-worker` 0.30.7 moves the capture protocol from 51 to 52 (A11-918): after a key is cancelled, a sweep goes back
to the place it was at, or ends `placeLost`. NVDA and `@guidepup/guidepup` do not move.

**The cost is a recapture**, as for 41 → 50: a capture cached at 51 or below is taken again the next time its page is needed.
Nothing deletes or rewrites a stored capture, and Foresay's frozen exam and development sets stay valid as evidence of the
worker that took them. The fleet's pin moves separately, in `a11ign/control`, once the self-agreement gate holds (A11-932).

## 52 → 68 (2026-12-31): a11ign's core takes worker 0.46.0, and the Action stays on guidepup (A11-933)

`screenreader-worker` 0.46.0 moves the capture protocol from 52 to 68. `@guidepup/guidepup` stays at 0.41.1 and NVDA at 2026.3.2. From
0.46.0 a worker reads with its own NVDA build unless `A11Y_SCREEN_READER_BACKEND` or the capture's `screenReaderBackend` names guidepup.
The Action installs guidepup's NVDA, so it sets that variable to `guidepup` and its reader does not change. The worker's
`src/protocol-version.ts` has the full reason of each number:

- **52 → 53** (A11-918, A11-903), **55 → 56** (A11-980), **62 → 63** (A11-1080): a sweep goes back to its place whenever the page moved the focus.
- **53 → 54** (A11-943), **56 → 57** (A11-997): NVDA+F5 is pressed only where NVDA can take it, and again when it was not confirmed.
- **54 → 55** (A11-953): a frozen page's window history no longer holds the blank page its launch opened on.
- **57 → 60**, **63 → 65** (A11-1046): each capture starts with a new NVDA and a new browser profile, NVDA first, and later steps load the
  page again only where they have to.
- **60 → 61** (A11-1076, A11-1073): a page that was not read, or never drew, fails instead of passing as an empty one.
- **61 → 62** (A11-1049): a request may end the wait after a press on the browser's and NVDA's signals.
- **65 → 66** (A11-1091), **67 → 68** (A11-1133): with the worker's own NVDA only, each key waits for the page near it and keeps late speech.
- **66 → 67** (A11-1105): a followed link whose press failed is recorded as not measured.

**The cost is a recapture**, as for 41 → 50: a capture cached at 52 or below is taken again the next time its page is needed.
Nothing deletes or rewrites a stored capture. The fleet's pin moves separately, in `a11ign/control`, once the self-agreement gate holds.
