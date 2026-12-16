# 0024 — A form is configured with STATES, not values

**Status:** accepted, 2026-09-02; amended 2026-10-08 (the Action's `probe-forms` default, below)
**Amended 2026-12-16 (A11-639):** a form may name `open:`, the button that shows it, pressed once before its fields are
filled. A configured capture presses nothing on its own (A11-596), so a form behind a closed disclosure could not be
reached; naming the button is the owner's consent to that press, as `submit:` is for the submit.
**Supersedes nothing. Unblocks:** `known-gaps.md` §21 (4.1.3 real-page grounding), and 3.2.2's
`realPageEvidence: false`.

## Context

Four criteria cannot be assessed on a page we do not own, because the evidence only exists once a form has
been submitted or typed into: **3.3.1** Error Identification, **3.3.3** Error Suggestion, **4.1.3** Status
Messages, **3.2.2** On Input. `probeForms` and `probeTyping` are therefore OFF in the CLI and — for
`probeTyping` — off everywhere, since pressing *Book* on somebody's production site is not a review.

That is the right consent line and it has always been stated as a limitation. It is also solvable, because
the thing that makes submitting a form acceptable is **the site's owner telling us what to put in it**.

Two designs were considered and one of them is a trap.

| | |
|---|---|
| **values plus a submit button** — fill these fields, press that button | reintroduces a guess. "Submit empty to hear an error" is a PROXY for producing an error, and on a real form it is often wrong: the field may be optional, the button may be disabled until valid, validation may be client-side and never announce at all. The tool would then report silence without being able to say what it expected to hear |
| **named states** — here are the scenarios this form can be in | the site's owner already knows what their form rejects. Declaring it removes the guess AND makes the destructive act separately consentable |

## Decision

**A form is configured with named states.** Each is a scenario the tool can drive and listen to, and
each carries the author's own statement of why it is that scenario.

```yaml
version: 1
origin: https://booking.example.com     # refuses to apply anywhere else

forms:
  - form: "Book a room"                 # the form's ACCESSIBLE NAME
    # open: "Show booking form"         # only if the form is behind a closed button: pressed once, before filling
    submit: "Confirm booking"
    states:
      - state: error
        because: "no email address"     # what you expect to be rejected, in your words
        fields:
          - field: "Email address"
            value: ""
      - state: success
        fields:
          - field: "Email address"
            value: "ada@example.test"
          - field: "Room type"
            choose: "Double"            # the verb matches the control
          - field: "I accept the terms"
            check: true
```

Five decisions follow, and each was settled deliberately.

**1. Fields are addressed by ACCESSIBLE NAME, never by selector.** This is the decision everything else
rests on. Playwright moved to `getByLabel`/`getByRole` for robustness; here it is also the only choice
consistent with what this tool is, and it pays a dividend no selector-based design can:

> **A field that cannot be addressed by its accessible name is a FINDING, not a configuration error.**
> If the config cannot bind `"Email address"` because the input has no name, that IS the 4.1.2 failure —
> a screen reader user cannot address it either. The binding failure and the accessibility failure are
> the same fact, so the config is a probe in its own right.

`structure.formFields` already carries the announced names, so nothing new has to be measured.

**2. A `success` state is the licence to complete the form.** Its absence is an instruction, not a gap
in the tool, and the report says so rather than assuming. This is the whole answer to form side effects:
consent attaches to the specific dangerous operation instead of to forms in general.

**3. "Properly tested" becomes computable.** Each criterion declares the states it needs, so
configuration completeness is a reported fact:

| criterion | error state | success state |
|---|---|---|
| 3.3.1 Error Identification | required | — |
| 3.3.3 Error Suggestion | required | — |
| 4.1.3 Status Messages | partial | partial — an error status announced does not prove a success status is |
| 3.2.2 On Input | either | either — it needs typing, not submitting |

So a config carrying only an error state reports `4.1.3 PARTIAL`, naming the state that was missing.
Three outcomes stay separate that today collapse into one: **not configured** (the user's to supply),
**configured and observed** (assessed), **configured and unbindable** (a finding about the page).

**4. ONE CAPTURE PER STATE.** Forced, not chosen: an error submission leaves a dirty form and an error
banner, and a success submission may navigate away — which `probeFormSubmit` already records as
`navigatedOnSubmit`. Each state therefore needs a fresh page load. It is also the cheaper option
architecturally, because the evidence channels stay FLAT ARRAYS and none of the 28 files that read
`interaction.*` as a bare array has to change. Nesting per-state evidence inside one capture would
reshape them all.

**5. The config and the state name are CAPTURE-CACHE INPUT.** Filling a form differently produces
different evidence, so the config hash and the state join `captureOptions` — the same reasoning that
keeps `browser` in the key.

## The draft is generated, and that is what makes it easy

Nobody writes this file from scratch. `--emit-form-config` reads `structure.formFields` and emits the
skeleton with values blank — and it is where disambiguation is solved, because **the easiest API for a
name collision is one the user never writes**:

```yaml
      - field: "Address line 1"
        within: "Billing address"   # DRAFTED: two fields share this name
        value: ""                   # TODO

      # UNNAMED FIELD, 3rd in reading order. NVDA announced "edit" with no name.
      # This tool cannot address it and neither can a screen reader user.
      # Reported as 4.1.2 whether or not you configure this form.
```

Scoping by group is how a screen reader user tells two `"Address line 1"` fields apart, so `within:` is
the primary form and `nth:` is the fallback where there is no group to name. **The draft is already an
accessibility report** — a user who never fills it in has still learned something.

## Consequences

**`probeTyping` stops being unreachable, without a separate decision.** 3.2.2 asks whether entering data
changes context, and filling a field IS typing into it. We type the user's own value, into the field they
named, at their instruction — so consent is not a second question and it costs no extra keystrokes.

**An error state is NOT a safe state, and the documentation must not imply it.** A rejected submission
still fires analytics, may rate-limit, may lock an account after N attempts, may alert a human. Less
destructive is not non-destructive.

**CI repeats this forever.** Two states on every push is the number nobody computes in advance. The docs
lead with staging, and `origin:` pinning is what stops a staging config being aimed at production.

**Repeated submissions trip bot detection**, and a CAPTCHA appearing mid-capture reads exactly like a
broken page — this repo's most expensive recurring shape arriving through a new door. It needs its own
diagnostic rather than a mysterious silence.

**Nothing is discovered implicitly.** `--forms <file>`, explicit, no auto-discovery: one implicit config
cannot express more than one scenario, and submitting data should be visible in the workflow file.
`--plan` prints what would be submitted, to which origin, and which state completes the form, without
submitting anything.

**Guards:** values are never logged (field NAMES are evidence, values are not); the schema says this is
not a credential store, or people will put passwords in it; an unbound field name is reported rather than
skipped, because silently ignoring it is the empty-channel defect wearing a new hat.

## Scope

**v1 is single-page forms.** Multi-step flows — a wizard, a checkout — need a step list, which turns a
declarative file into a script and is where Playwright ends up. That is v2 and it is a different design.

## Rejected

**Auto-discovery of `a11ign.forms.yml`.** Friendlier, and it cannot express two scenarios for one
page. Explicitness is also the safer default for an operation that writes to somebody's system.

**Submitting empty as the error case.** The proxy this ADR exists to remove. It stays as the behaviour
when no config is supplied, because it is the only thing available then — but it is no longer what the
tool claims to be testing when a config exists.

---

## Implementation decisions, settled 2026-09-02

Recorded because each one would otherwise stop whoever picks this up, and "go and ask" is how a
ready-looking backlog item turns out not to be one. None of these is a question; they are answers.

**YAML, and `yaml` becomes a dependency of `packages/cli`.** This repo has NO YAML parser today —
`fleet-discover.mjs` says so outright, *"it appends TEXT rather than round-tripping through a YAML
library"* — so this is a new dependency and it is a deliberate one. JSON was rejected because
**comments are load-bearing here**: the generated draft carries `# TODO` on every value and a comment
block naming each field it could not address, and that block is the accessibility finding. A format
that cannot hold it loses the half that makes the draft worth generating. Use `yaml` (eemeli), which has
zero runtime dependencies of its own — this ships to users, so the supply-chain surface is the cost being
weighed.

**The worker NEVER sees the config file.** The CLI parses, validates and resolves exactly one state,
then sends it flat:

```jsonc
{ "formState": { "state": "error", "submit": "Confirm booking",
                 "fields": [ { "name": "Email address", "value": "" } ] } }
```

Two reasons, and the second is the one that matters: YAML stays off the Windows worker, which runs plain
node with no build step — and the wire format stays inspectable, so a capture's request can be read
without a parser. It also keeps the resolution rules in ONE place rather than in both.

**`packages/cli/src/forms/` owns the schema, the validator and the draft emitter.** All three are pure
functions of text and of `structure.formFields`, so they are unit-testable with no worker and no fleet.
That is why they are built first: the whole of the config layer can be proven before any Windows machine
is involved.

**Action input is `forms-config:`, a path, default empty.** Explicit, matching the no-auto-discovery
decision above.

**`--forms` composes with `--probe-forms`; neither implies the other.** A form named in the config runs
its declared states. A form on the page that the config does NOT name falls back to `--probe-forms` if
that flag was given, and is otherwise left alone and reported as unconfigured. Making `--forms` imply
`--probe-forms` would silently submit forms the user did not describe, which is the exact act this
design exists to make deliberate.

**Error states run before success states**, then file order within each. A success submission may
navigate away (`navigatedOnSubmit`), and the less destructive state should have been observed before the
one that completes the form — if the run dies midway, it dies having done the safer thing.

**`state:` is `error` or `success` in v1, and nothing else.** A fixed vocabulary is what makes the
criterion mapping in the table above computable; free-text state names would make "properly tested" a
judgement again. Custom states are v2, alongside multi-step flows.

## Amendment, 2026-10-08 (#4089, part of #4084): the Action's `probe-forms` defaults OFF

**Direction:** the chairman, on #4084 ("ship a safer default: probing off, or an explicit allowlist, or a dry run"),
ruled OFF by `product-manager` and approved by `ceo` on #4089.

**What changed.** This ADR, and `action.yml`, had the Action's `probe-forms` default ON "because you own that app".
That premise holds for a repository pointed at its own throwaway app and fails for an adopter pointing the Action at a
staging app that holds seeded data: a button named like the task (*Save*, *Send*, *Submit*) was pressed on every run.
The default is now `"false"`, equal to the CLI's. `examples/workflow.yml` sets `probe-forms: "true"` explicitly, so a
copied workflow keeps probing, and `action-smoke.yml` sets it on the run that asserts activation and adds a run with no
input that asserts nothing was activated.

**What it costs.** With probing off, 3.3.1 and 4.1.3 are structurally unreachable by default, not clean. A default run
says so as a `::notice::`, and the README, the example and SECURITY.md ("Running it against a staging app") state it.

**What did not change.**

- **The CLI default**: `--probe-forms` was already opt-in there.
- **`probeTyping`**: still off everywhere. Only a forms config types values.
- **A forms config's explicit consent**: `forms` presses exactly the controls it names, with or without `probe-forms`
  (the two still compose, neither implies the other).
- **Disclosures and `probe-navigation`**: still activated by default; this amendment moves `probe-forms` only.
- **The worker's activation guard** (`probeKindFor`): untouched. The allowlist and dry-run alternatives are left for a
  later row, should the chairman want them.
