# ADR 0038: A run is authenticated by a login the machine that drives the browser performs, and no credential crosses the worker's channel

## Status

**Accepted, 2026-09-24, with the amendments of #2275.** `ceo` reviewed it whole against the ruling on #2262
("c. Auth", comment 5810424410) and accepted it with six amendments that are requirements on the build row
(#2275, comment "ADR 0038: ACCEPTED, WITH SIX AMENDMENTS THAT ARE REQUIREMENTS ON THE BUILD ROW"). Row #2269
wrote the design; **row #2359 builds it, in seven pull requests**, and this text is the first of them.

**It is still a design until PR 7 merges.** No flag reaches the flows code before then, and the SECURITY.md
edit and the known-gaps entry land with that last pull request and not before.

**The amendments are written into the text where they apply, and each one is marked** ("Amendment 1" to
"Amendment 6", the numbers `ceo` gave them), so a reader of the clause finds the change beside the sentence
it changes, and can find all six by searching for the word. Amendment 6 is this Status line and the paragraphs
beside it.

**Where a quotation below and the ruling differ, the ruling's words govern** (`ceo`, amendment 6: "Constraint
1-7 quotes are the #2269 row's clauses, which paraphrase my ruling in places"). PR 1 restored the seven
quotations to the ruling's own words, so they no longer differ; the ADR's own gloss stays outside the quote,
marked as such.

**Seven clauses are FIXED INPUTS.** They are quoted below in the ruling's own words, under one heading each,
and this ADR does not re-argue them. What it decides is everything the ruling handed it by name: the
mechanisms' input surface, the override (or absence of one) on clause 5, the named navigation script, how a
list of URLs composes with it, what an authenticated run presses, and an estimate of the build.

**Read before quoting anything here as found.** The two research digests (#2262, comments 5810424674 and
5810424916) are the evidence for the mechanism survey and were not re-run. Every item they marked unverified
is still marked unverified where this file uses it, and the list is at the end. Every claim about NVDA's
behaviour under typing is **unmeasured** and says so, except the one reading in Constraint 4.

## Context

**The chairman's first outside user could not run the tool on a product that sits behind a login, and nothing
in the product can log in.** Checked at `3301b804c`: no ADR mentions a login, `packages/cli` has no way to
log in to a page under test, and the one hit for `login` in the CLI source is about a `codex` login.

**Two problems share the word "authenticated", and the design turns on which one it is.**

| | where NVDA and the browser run | who else can reach the channel | so a secret in the request |
|---|---|---|---|
| **the GitHub Action** | a throwaway GitHub-hosted runner; the worker is started by the Action itself (`A11Y_WORKER: http://127.0.0.1:8765`) | nobody: one job, one VM | never leaves the machine, and a secret held in GitHub Secrets is read from that machine's environment |
| **a remote worker** | a fleet machine or a person's box, reached with `--worker http://host:8765` | anyone on the segment: plain HTTP, no authentication, no TLS, every interface (SECURITY.md, "The capture worker has no authentication") | hands a session to whoever listens |

**Four facts about the current tree make this harder than "add a login step".** Each was read from the
source, not assumed.

1. **The worker's request boundary ignores unknown fields on purpose** (`captureOptions`, `server.mjs`: "an
   unknown field must be ignored rather than obeyed"). That is what lets an older worker take a newer host's
   request, and it is also the exact shape of the defect clause 1 names: **an `auth` field sent to a worker
   that predates it is dropped, the login page is captured, and the report describes a login page as though
   it were the product.**
2. **The rule layer logs in separately.** `captureAndScan` runs the capture and axe-core concurrently, and
   axe loads the URL in the CLI's own Playwright browser (`pageContext`). A login performed only inside the
   worker's Edge would leave axe examining the login wall.
3. **The browser is reused across captures** (`browser-session.mjs`: "a persistent renderer keeps session
   state", on by default). On a fleet worker a session left in that browser is the next capture's session.
4. **The evidence leaves the machine.** The CLI writes the whole capture to `runs/witness/*.json`
   (`writeWitnessArtifact`), the Action prints it to `--json`, tells the user to upload it as an artifact
   (`result-json`), renders a summary that quotes announcements, and **by default posts that summary as a
   pull-request comment**. On a failed worker start the Action prints the worker's stdout and stderr into
   the job log.

## Decision

**A run is authenticated by a scripted login that the machine driving the browser performs, reading its
secrets from that machine's own environment. The request to the worker carries the script, with the NAMES of
the environment variables, and never a value.** That is clause 3, and it is also the only shape that makes
clause 1 structural rather than policed: a request with no secret in it cannot leak one over HTTP, so the
refusal below is a second lock and not the only one.

The seven clauses follow, each with what the design does with it. The decisions the clauses do not cover
come after them, under "The design calls beyond the seven".

## Constraint 1: credentials never cross the worker's HTTP channel

> **Credentials never cross the worker's HTTP channel, and a session is a credential.** Cookies and storage state
> count. **Remote-worker mode REFUSES an auth request with a named error until that channel is authenticated and
> encrypted** — it does not silently drop the login and report a page as clean.

**What crosses.** A login flow (selectors-free steps, see the primitive below) whose secrets are
`from-env: NAME` references; for saved state, a **path** on the worker's own machine. Never a value, never a
cookie, never a file's contents. Nothing derived from a session (cookies, storage state) is ever exported from
the worker to the CLI either: that is the same channel in the other direction, and it is why the rule layer
logs in for itself ("The design calls beyond the seven").

**What "remote" means.** A worker address whose host is `localhost`, a `127.0.0.0/8` address or `[::1]` is
local; every other address is remote. This is decided from the address the CLI was given, before a socket
opens. **An SSH tunnel to a shared worker presents as loopback and is not distinguished**, and the design
tolerates that because of the first sentence above: such a run carries no value, the tunnelled worker's
environment holds no such secret, and the run ends in `auth-credential-missing`, not in a session.

**Amendment 5: what that tolerance does NOT cover.** The reasoning holds only while the tunnelled worker's
environment holds no such secret. **The same tunnel to a worker whose environment DOES hold the variable yields
a real session on a shared machine**: the run finds the value, performs the login, and a browser holding that
session sits on a machine other people can reach. **A worker that holds a customer's variable is a credential
custodian (clause 2), and those variables are not to be exported into a shared fleet worker's environment.**
SECURITY.md says so in the pull request that makes the flags reachable (PR 7), in those words, and states what
the tolerance covers (a tunnelled worker that holds nothing) and what it does not (one that holds the variable).

**The refusal, verbatim, and where it is raised.**

```
The worker at <host> is remote, and this run needs to log in. The worker takes plain HTTP with no
authentication and no TLS, so anything sent to it can be read by anyone on the network, and a session is
a credential. Nothing was sent and no page was examined. (fault: auth-refused-remote-worker)
  What happened: the run asked for authentication and its worker is not on this machine.
  Try: run the capture on the same machine as the browser (the GitHub Action does this), or point
       --worker at http://127.0.0.1:8765.
  See: docs/adr/0038-authenticated-capture.md, Constraint 1.
```

Raised **in the CLI, in `captureViaWorker`, before the request body is built**, and again on the axe path
before Playwright launches, so that neither layer can proceed. It is a fault code with a
`FAULT_REMEDIATION` entry in `packages/cli/src/fault-remediation.ts`, in the shape the existing codes use
(what / try / where), because ADR 0028 says recovery and messages are keyed on codes and never on wording.
**A run in remote-worker mode with an auth request produces THAT error and never a report**: exit status
non-zero, no `runs/witness` file, no summary, no PR comment.

**The worker refuses too, and an older worker cannot be trusted to.** A worker that knows `auth` answers `403
auth-refused-remote-worker` to an auth request whose socket peer is not loopback. A worker that does not know
it ignores the field (fact 1), so **the CLI requires a positive acknowledgement**: the response to an auth
request must carry `authApplied: true`, and a response without it is `auth-not-applied` and no report. Absence
of the acknowledgement is a failure and never a clean page, which is ADR 0020's rule ("unexamined is not
failing") applied to the login.

**A failed login is an error and not a finding about the page.** Wrong credentials, a login page that
changed, or a field the script cannot address by accessible name end in `auth-login-failed` with the reason
(`expect-not-met`, `unbindable-field`, `left-origin`), the step, and no report of the target. The `expect:`
step at the end of a login flow is **required by the schema**: a login with no post-condition would report the
login wall as a page.

**A session that does not hold is `auth-session-lost`, a fault of its own (#2563).** Each capture logs in fresh, so a
bounce can only happen between the login and the read of ONE capture. After the requested page loads on the pinned origin
and before `authApplied` is marked, both interpreters read the page's accessibility tree; if **every** control the login
flow FILLS (by accessible name, `within:` honoured) is on it, the run was shown the login wall and ends in
`auth-session-lost`, with the same sentence from either layer. The signal is the form and not the flow's `expect:`,
which holds on the dashboard and on no other page. It is a fault and not a fourth `auth-login-failed` reason, because the
login itself succeeded. **What it does not do:** it reads the main frame's tree only (both drivers call
`Accessibility.getFullAXTree` with no `frameId`), so a login form inside an iframe is not seen; it reads once, so a wall
rendered after that read is not seen; a page carrying only some of the login's fields is not the wall, by design; and
**one-session-per-account invalidation of the rule layer's concurrent login is NOT MEASURED in this repo and is not claimed.**

**The channel is not designed here.** Making the worker's channel authenticated and encrypted is a separate
decision with its own ADR, and until it exists the refusal stands. **Even then, shipping secrets to a shared
fleet worker is Clause 2's custodianship**, so the ADR that opens the channel must answer that first.

## Constraint 2: we do not become a credential custodian

> **We do not become a credential custodian.** The vendor-hosted vault is ruled OUT. It contradicts SECURITY.md's
> "nothing leaves the machine by default", and it is the one mechanism that ships secrets to a third party.

**What the design does with it.** The tool has no place to store a secret and no command that would write
one. There is no `--password`, `--token`, `--cookie` or `--header` flag and no `password:` input on the
Action, **on purpose**: argv is readable in process listings and shell history, and an input is interpolated
into the workflow's shell text. A secret enters the run only as an environment variable of the machine that
drives the browser (`env:` on the workflow step that calls the Action), and the flow file names the variable.
The flows schema has no field for a literal secret in a login flow (see "The primitive"), so a password cannot
be committed by typing it into the file the tool reads.

**Nothing is persisted.** The scrub set (Constraint 4) exists only in the process's memory. A saved storage
state is the user's file, on the user's machine; the tool reads it and never copies it.

## Constraint 3: the chosen direction, and the input surface for it

> **Chosen direction: a scripted login run on the machine that drives the browser, secrets read from that machine's
> environment** (GitHub Secrets on the throwaway runner). Form login over token injection (Lighthouse's own
> recommendation). Saved storage state second. Attaching to a person-signed-in browser is the third, for interactive
> use, and it is the only one that handles MFA/SSO.

*Outside the quote:* the source for Lighthouse's recommendation is under "Cookie or header injection" in
Alternatives rejected.

**The input surface, in `ceo`'s order.** At most one mechanism per run; two given is `auth-ambiguous`.
Nothing is discovered implicitly: every path is named, as ADR 0024 decided for `--forms`.

| | CLI | Action input | Secrets |
|---|---|---|---|
| **1. form login** | `--flows <file> --login-flow <name>` | `flows:` and `login-flow:` | environment of the step: `env: { APP_TEST_USER: ${{ secrets.X }}, ... }`; the flow names them |
| **2. saved storage state** | `--flows <file> --login-flow <name> --auth-state <path>`: the state is loaded, then the flow runs, and its `expect:` step is what decides the state is still good | `flows:`, `login-flow:` and `auth-state:` | the state file is the secret; the Action reads a path a previous step wrote to `$RUNNER_TEMP` |
| **3. attach to a signed-in browser** | `--auth-attach <http://127.0.0.1:PORT>`, a debugging endpoint of a browser the person launched and signed in | **none, on purpose** | none: the person's browser holds the session |

Three notes, each a decision.

- **Mechanism 3 is CLI-only, loopback-only, and not unattended.** It is the only route through MFA and SSO
  and it needs a person present, which a throwaway runner does not have. **Its feasibility is unverified**:
  the worker owns the browser it launches (`--app` window, a debugging port it opens, and it kills stray
  browsers), so attaching the worker to somebody else's Edge conflicts with that ownership. It is therefore
  **a spike row first, before any build**, and the estimate below does not cover it.
- **`env:` reaching a composite action's steps: VERIFIED on a real runner, 2026-09-24** (`windows-2022`, run 36021132344 of a
  throwaway workflow on a scratch branch, since deleted): `env: APP_TEST_USER: …` on the step that calls a composite action
  reached that action's own `bash` step (`ENV-INHERITED: yes`), and a `::add-mask::` added from inside the composite action for
  a value derived from it printed as `***` in the log. The same run showed the real Action refuse an authenticated run on this
  (public) repository at its own check step, `auth-refused-public-repository`, with every later step skipped, so before
  anything was installed. **What that run is not:** a full authenticated capture on a runner, which needs a PRIVATE
  repository (the Action refuses this one by design) and NVDA; that run is still owed. If a runner ever stops passing the
  step's `env:` through, the fallback is an input mapped into the step's `env:` and **never** into `run:` text.
  Interpolating `${{ inputs.x }}` into the shell is what the Action does today for `url` and `task`, and a
  secret must not go that way.
- **The Action masks more than GitHub does.** GitHub masks a secret's exact value in logs and nothing derived
  from it. The Action adds `::add-mask::` for the URL-encoded and base64 forms of every `from-env` value at
  the start of the step, and the masks do not apply to files, which is why Constraint 4's command exists.

## Amendment 7 (#2566): mechanism 2, storage state, decided before it is built

**Status: DECIDED, and BUILT: the containment by #2631 and the loading by #2632.** `ceo`'s row 4 (#928, 2026-09-25) ruled that a person signs in by hand once, in their
own browser, and the run loads that state, ending in `auth-state-expired` when it no longer holds. The ruled text left six
places open, where the shipped code and the done-when disagree or are silent. **Each is answered here, in a sentence with its
basis, before any code, so that the reviewer reads the decision and not the diff.** The build is two pull requests (the row's
item 7): the containment first (choices 4 and 5's writing half, and the guard that the tool writes no state), then the loading
(choices 1, 2, 3 and the wire). **Until the second merged nothing below was reachable:** measured 2026-09-26 at `fc4a23121`, `git grep
'storageState|--auth-state|Network.setCookie'` over the package sources, tests excluded, printed nothing. `--auth-state`,
the wire's `auth.state` and the Action's `auth-state:` now exist, and what each choice says is what they do; where the build
differs from the sentence, the difference is named below.

1. **Which steps run under `--auth-state`: the login flow's steps are skipped except its final `expect:`, and the flow's
   `flow:`/`upTo:` steps still run.** The state stands in for the sign-in, so `goto /login`, `fill` and `press` are never
   executed: against a valid state the login page has redirected away, and a `fill` on it would end `unbindable-field`, a
   failure of the mechanism and not of the page. The final `expect:` is what the ruling says decides the state is good, so it
   runs, **on the page the run requested**, after the state is loaded. Two consequences are stated and not hidden. **First,
   the `expect:` must hold on every page the run requests**, because each capture loads the state afresh and asks it of the
   requested URL. A flow written for form login whose `expect` is `heading "Dashboard"` reads a valid state on `/settings` as
   expired; the remedy names the fix (a control every signed-in page carries, such as "Sign out"). This is the price of
   keeping the ruled signal instead of inventing a second one. **Second, a post-condition that holds on a login wall would
   read an expired state as good;** the existing `auth-session-lost` check (every field the login fills is on the page) still
   runs afterwards and still catches that case. Basis: read from `interpreter.ts` `signIn` (login steps, flow steps, then the
   requested page) and `landedOnLoginForm`; not run against a real site.
2. **`auth-state-expired` is a new fault, raised ONLY on a state run.** On a state run, the `expect:` not being met, or the
   page having left the pinned origin at that step (an expired single-sign-on session redirects to the identity provider,
   which on the form path is `left-origin`), ends `auth-state-expired` with the same sentence from both interpreters. **A
   CAPTCHA widget on the page still ends `auth-challenge-detected`**, since that names a different cause. The form-login path
   keeps `expect-not-met` and `left-origin` **unchanged**, and a wrong password is `auth-login-failed` as today. The fault is a
   fault and not a fourth `LoginFailureReason`, for the reason `auth-session-lost` gives: the login did not fail, there was
   none. Basis: `auth-faults.ts` and `refusals.test.ts`'s `AUTH_FAULT_COUNT` (12 today, 13 with the fault, moved by the second pull request).
3. **How a state is loaded, in each layer, and what it does not carry.** The state file is Playwright's (`cookies[]` and
   `origins[].localStorage[]`, read from `playwright-core` 1.61.1's own type declarations). Both interpreters load it the same
   way over the browser protocol, so one parity table holds them equal: `Network.setCookies` for the cookies whose domain
   matches the pinned origin's host, then a navigation to the requested page (`localStorage` needs a document on the
   origin), then the pinned origin's `localStorage` entries through a FIXED function handed the entries as data (nothing in
   the file is ever spliced into script text), then the page is loaded again. **Cookies for other hosts and `localStorage`
   for other origins are not loaded**, and the count skipped is disclosed: a state file made in a browser holds every
   site's sessions, and loading them would put a session for a site the run never named into a browser on a shared machine.
   **`sessionStorage` is not in the file** (Playwright's own guidance: it "is not persisted"; the type has no field for it),
   and **IndexedDB is in it only if the person asked for it and is not loaded here**. A site that keeps its session in
   either is one a state cannot carry: the run ends `auth-state-expired`, and its remedy says why that may be so and offers
   the form login. The rule layer's Playwright page takes the state through the same protocol calls and not through
   `storageState:`, so there is one implementation of the loading to keep equal and not two.
4. **What "the state's contents are in the scrub set" means.** Every cookie value and every `localStorage` value the run
   LOADED joins the scrub set, in the four forms `leak-detector.ts` knows, and **a `localStorage` value that parses as JSON
   contributes each string leaf of it as well**, because a page echoes a token and never the JSON object that held it. The
   names are positional and never the file's own: `state cookie 3`, `state localStorage 5` (a storage key can itself carry an
   identifier, and a hit names a place and never a value). **A value shorter than `MIN_SCRUBBED_LENGTH` is SKIPPED, and the
   run says how many: it does not refuse.** This differs from a `from-env` value on purpose. A login variable is one the
   person chose to be at least eight characters; a real state file holds dozens of values that are `1`, `true`, `en` or
   `dark`, and refusing the run for them would make every state unusable, while the floor's own reasons (amendment 2) say
   hiding them rewrites the page's words and cannot be proven. **The skip is not silent** (the run prints "N values in the
   state are shorter than 8 characters and are not scrubbed") **and it is the state's honest limit**: a session token shorter
   than eight characters would echo unhidden and unproven, which no real session identifier is. **One more exclusion, also
   counted:** a state value that is a substring of the run's own URLs or task is not scrubbed, because those arguments are
   the caller's and are already public to the run (a `localStorage` value `dashboard` would otherwise refuse every URL
   containing `/dashboard`); the argument refusal of `refuseIfAnArgumentCarriesAValue` stays for every other value. Basis:
   `scrub.ts` `buildScrubSet`, which refuses below the floor and so cannot take a state as it stands.
5. **The wire.** The CLI sends the worker a PATH and nothing else: `auth.state: { path }`, a string, absolute, on the worker's
   own machine (Constraint 1's own words: "never a value, never a cookie, never a file's contents"). The worker reads and
   validates the file itself, so a request cannot make it load a value the CLI did not show it, and **a file that is not valid
   JSON, or is the wrong shape, is refused naming the path and the reason and never quoting the file** (a parser's message
   quotes a fragment of the text it choked on). `validateAuthRequest`'s key list gains `state`; a worker that predates it
   refuses the unknown key, which is what fails closed. **A remote worker still refuses any authentication**
   (Constraint 1, and Constraint 6's SSO stays unsupported: a state is how a person who has signed in through SSO by
   hand gets a run past it, and the tool still never signs in through a provider). `--auth-state` without `--flows` and
   `--login-flow` beside it is refused as `--login-flow` alone is, since the `expect:` that decides the state lives in the flow.
6. **The Action.** `auth-state:` is an input and names a path. On a runner the file has to exist there, so the workflow
   author's own step decodes it from a secret into `$RUNNER_TEMP`, and `docs/github-action.md` says exactly that with an
   example. **The Action does not write the file and has no way to,** by construction and by test (below); GitHub masks the
   secret's exact value in logs and nothing derived from it, and the decoded file's contents are not a secret to GitHub, so
   the Action masks nothing for a state and the containment (choice 4) is the only defence, which the docs say in those words.

**The tool writes no state file, and that is a test and not a promise.** `Constraint 2`'s "no command that would write one"
becomes an enumeration: every file-writing call under `packages/cli/src/auth/` (tests excluded) and in the worker's
`auth-flow.mjs` and `capture-auth.mjs` is listed against an allowlist of ONE (`leak-check.ts`, which writes its own scrubbed
output into a temp directory it was handed), and a scratch module that writes a state is caught by the same scan, so the guard
demonstrably can fail.

**The two controls, restated for a state, and which is which.** The ADR's "positive control 1 and 2" (Constraint 4's command)
are the raw stage exiting exactly `1` against the echoing fixture, and the written stage exiting `0` with a redaction count of
at least one. `auth-leak-detector.test.ts` reuses the words for different controls (the spelled-out transcript and the
one-character run). For a state, **control 1 is `examineRaw` over a transcript that echoes a state cookie's value, exit `1`,
and control 2 is `examineWritten` over the same transcript with the state's credentials, exit `0` and at least one
redaction**, pinned in `leak-check.test.ts`.

**What this amendment does not claim.** No real reading exists: the state made by hand, loaded on row 1's runner, reaching the
signed-in page, and then the same state after the session is ended, is the row's item 6 and is a hand-run on a private
repository with NVDA. **Until it is posted, every statement above about how a real site behaves is read from code and types,
not measured against one, and the expiry reading is fixture-only.**

**Where the build (#2632) says more than the choices above, or reads differently.** Each is a decision the sentences left open, taken at
the smallest reading, and none changes a choice.

- **Cookie attributes are loaded, not only name, value and domain** (choice 3 named the selection and not the call): `path` (default
  `/`), `expires` (a session cookie's `-1` is left off, as Playwright does), `httpOnly`, `secure` and `sameSite` go to
  `Network.setCookies`, because a cookie loaded without its `path` or `secure` is a different cookie. `Network.setCookies`
  refuses a call in which one cookie is invalid, so one bad cookie ends the run rather than being skipped: **not measured on a real
  browser beyond the local fixture.**
- **The `localStorage` step and the reload always run**, even for a state with no `localStorage` entries, so the two layers make
  the same calls in the same order and one table can compare them.
- **The file is read more than once**, and the reads are not one snapshot: the CLI reads it while resolving arguments (to build the
  scrub set), the rule layer reads it for each scan, and the worker reads it for each capture. A file replaced while a run is in
  flight can load a value the scrub set never saw; the containment's own per-character and echo checks are then the defence.
- **A page that will not load at all while loading the state** ends as the form login's `expect-not-met` (at "loading the saved
  state"), not as `auth-state-expired`: nothing was learned about the state.
- **A state file the rule layer cannot read at scan time** (removed after resolution) is not an `AuthError`, so the rule layer reads
  as unchecked (`findings: null`), never clean (ADR 0020), rather than ending the run.
- **The refusal sentence for a state that did not hold is the same fact the form login states** (`the page is on X, not Y`, `no
  heading "Dashboard" appeared within 10 s`) **without the form login's advice**, which is wrong for a state: a redirect to an
  identity provider is what an expired single-sign-on session does, and the remedy is `FAULT_REMEDIATION`'s.

## Amendment 8 (#2788): what a state run's rule layer does on a site whose session the worker's browser can hold and the rule layer's cannot

**Status: DECIDED and BUILT (#2788), and READ on a real runner (2026-09-30, #2566 item 6; the last paragraph of this amendment).** **The answer, in a sentence:
a state run's rule layer presents itself as the worker's browser (the system Edge first, with the worker's `User-Agent` minus
its headless marker and its `Accept-Language`), and where the rule layer's browser is still refused a state the worker's
accepted, the run ends with its own fault, `auth-state-refused-by-rule-layer`, and never `auth-state-expired`.** That is
options (a) and (c) of the row, together, and not (b).

**The basis, measured (the row's own reading, `a11ign/auth-capture-check` PR 7, run 36572094781):** the same state file signed the
worker in (the `valid-state-worker-only` job, `axe: false`, exit 0) and ended `auth-state-expired` with the rule layer on. The
target (`https://the-internet.herokuapp.com/secure`) honours its `rack.session` cookie only for the `User-Agent` and
`Accept-Language` that made it: from one host `curl` with the pair got `200`, another `User-Agent` got `302`, and only
`Accept-Language` changed also got `302`. The runner's headed Edge sends `Chrome/152.0.0.0 Safari/537.36 Edg/152.0.0.0` with
`Accept-Language: en-US,en;q=0.9`; a headless Playwright Edge sends `HeadlessChrome/152...`. **Not measured, and named by the
row: the headers the rule layer's own first request sent.** The elimination (worker only signs in; both layers: expired), and the
same file signing in when loaded in the runner's headed Edge through Playwright, is what points at the rule layer.

**Why (a), and why only for a state run.** A form login makes the session in each browser itself, so the cookie is bound to
whichever browser made it and there is nothing to match. A state is made ONCE, in the person's browser, and both layers load
it, so it is the only mechanism in which the two browsers must agree with a third. The rule layer therefore launches the system
Edge first for a state run (the bundled Chromium is the fallback, and which one answered is printed as before), reads the User-Agent that
browser actually sends, removes its `HeadlessChrome/` marker, and sets the worker's `Accept-Language`. The version is the
machine's own, never a constant: the worker and the rule layer on one runner run one Edge.

**Why (c) as well.** (a) is a reproduction of two headers, and a site may bind a session to more than headers (a TLS
fingerprint, a client hint, an address). When the worker's browser is signed in and the rule layer's is not, the run has learned
something specific and the state is NOT expired: `auth-state-expired`'s remedy ("sign in by hand again and save a fresh state") is
wrong for it, and a person who follows it gets the same fault. `captureAndScan` therefore SETTLES both layers before it reads either
(it threw whichever refused first), and the fault names the layer and offers the two things that work: `--no-axe`, and the form
login. **The worker's error wins wherever the worker failed** (it saw the page the person sees), and a state both layers refuse is
still `auth-state-expired`, which is what keeps that fault meaning the state.

**Why not (b), and no ruling is needed.** Running no rule layer under a state would end the run 0 and narrow what the tool checks
for every state run, the sites that do not bind a session included, to fix the sites that do. It is left to the person: `--no-axe`
is the remedy the new fault names, and the report then says those criteria are UNCHECKED, not clean (ADR 0020). Nothing here
narrows the default, so this is not the `ceo` ruling the row reserves for (b).

**What this does not claim.** No real reading exists yet: the sentence above is read from code and the fakes of both interpreters
(`refusals.test.ts`), and the identity's derivation over a fake browser (`axe.test.ts`); the test that a binding site accepts the
worker's identity and refuses the default one needs a launchable browser, and skips where there is none, as it did where this was
built. The language is the worker's default (`en-US,en;q=0.9`), not read from the worker: a worker whose Edge is set to another
language sends another header. Done-when 3 was `orchestrator`'s hand-run, and is read below.

**The reading (2026-09-30, `a11ign/auth-capture-check` PR 7, `windows-2022`, the same target; posted on #2566).** At a commit
containing #2806 the default run (rule layer ON, `axe-core: ran via the system Edge`) loaded a saved state, reached the signed-in
page and ended 0 with the artifact scan clean, and its positive control fired: **7 of 8 default runs on a fresh state**
(`98d71a53f`, plain `origin/main`: 36702407863, 36702404929, 36702414817; a diagnostic build with one added log line: 36701177194,
36701650160, 36701659730, 36701670527). **One default run FAILED, `auth-state-expired` beside a worker-only job that passed
(36700368154, `786a25590`), and its cause is unknown:** the log does not say which layer refused, it did not recur, and a slow
answer past the flow's 10-second `expect:` would read the same way, which is a hypothesis. **The same state, later, ended
`auth-state-expired`** through the real worker (36699966399, both jobs): the target had stopped honouring a session made about 21
hours earlier, on its own and for a reason not read here, so this is the expiry reading against a real target and not one made on
demand. The state was made by a script over HTTP with the runner Edge's headers, not by a person in a browser; the rule layer's own
request headers were still not printed, so the passes are an elimination, not a header read; and a state both layers refuse still
ends `auth-state-expired` in all four fixture cells, amendment 8's positive control.

## Amendment 9 (#2787): a state run reports no login press and no login performed

**Status: DECIDED and BUILT (#2787), the reading on a real runner owed (#2566, item 6, done-when 3).** **The answer, in a sentence: a
run that loads a saved state performed no login, so its "what this run pressed" list names none of the login's controls and its
`logins` tally reads `performed: 0` against a `minimum` of `0`; a run without `state` is unchanged.**

**The basis, measured:** the real reading on #2566 item 6 (`a11ign/auth-capture-check` PR 7, run 36572094781, job
`valid-state-worker-only`) printed `What this run pressed: Login` and `"logins": {"performed": 1, ...}` beside its own notice, "this run
performs no login". Read from code, `pressedByThisRun` took `auth.login` in full and `captureViaWorker` and the rule layer's scan counted
a login for every authenticated call, whether or not `auth.state` was set.

1. **`pressedByThisRun` skips the login's steps when the plan carries `state`.** Amendment 7's choice 1 already says they are never
   executed (only the final `expect:` runs, and it presses nothing), so the list, which Constraint 7 makes the user's account of what
   the tool did to their session, now says what choice 1 does. **The flow's `press:`/`check:`/`choose:` steps and a forms config's
   state stay listed**, because the flow replays after sign-in.
2. **A state load is NOT a login in the `logins` tally, and the wording follows the notice.** The tally exists to weigh a run against
   an account lockout (`LoginTally`): a login is a credential exchange against a real account, and loading a cookie the person
   already holds is not one, whatever it costs a browser. So neither `workerAttempts` nor `ruleLayerScans` counts a state run's calls,
   and `minimumLogins` is `0` for one, so the result reads `performed: 0, minimum: 0` (explicit, not absent: a reader can tell "none
   performed" from "not reported"). The other choice, counting each state load as a login, was rejected because it would make the
   report contradict the notice ("this run performs no login") and would overstate the lockout risk.
3. **What this does not change.** `refuseAboveLoginCap` still refuses on a state run's capture count, and its message still says
   "logins": a state run is not a lockout risk, so that refusal is stricter than it needs to be. Left for its own row, since it
   refuses runs and this amendment only corrects what a run reports. `docs/github-action.md`'s "The cost" row still describes the
   tally as for a form login only implicitly; it does not mention a state run's zero.

**What this amendment does not claim.** No real reading exists yet: the sentences above are read from code and the tests in
`resolve.test.ts` (`pressedByThisRun` under `state`, with the form login as the positive control) and `multi-page.test.ts` /
`single-url-login-report.test.ts` (the tally). Done-when 3, the `a11ign-summary.md` of a state run on row 1's runner no longer listing
the login's `press`, is `orchestrator`'s hand-run.

## Amendment 11 (A11-61): the CLI and the worker type one-time codes from separate time windows

**Status: DECIDED and BUILT (A11-61), the reading on a real runner owed (the ticket's done-when: three `auth0-e2e` runs in a row).**

**The basis, measured:** a scan signs in twice at the same moment with one seed, in two processes: this one (the rule layer) and the
worker. Each typed the code of the current 30 s window, and a provider refuses a code it has already seen. In
`a11ign/auth-capture-check` run 51368293617 both typed in window 59934656, 7 s apart, and the second was refused; the run ended
`signed-in-check-never-matched`.

1. **A code lane each.** The window number is `floor(unix seconds / period)`. **This package types only codes of even windows and
   `screenreader-worker` only of odd ones** (its 0.30.6 and later). A login whose turn it is not waits for its next window. No message
   passes between the processes, so **both packages must keep this rule**: each `totp.test.ts` holds the same table of start seconds
   and windows, and changing one lane without the other brings the collision back.
2. **One window is typed once per process.** The last window typed is kept by the seed variable's name, so a second page or a retry
   waits for a later one. If the clock was set back past it, the login fails at once rather than hang or send a used code.
3. **The wait does not count against the loop's budget**, and the page's origin is asked again after it.
4. **The trail says it.** Each loop lists `codes`, each with `window`, `typedAt` and `waitedMs`, and never the code.
5. **No retry.** A refused code still fails the run.

**The cost:** with the usual 30 s period, a login waits up to about 33 s for its window, or about 60 s if the same process has just typed a
code (a longer period in an `otpauth://` URI waits in proportion). In the worker the wait also comes out of the capture's time budget (at
least half is kept), and a failed capture with a `login:` block is retried only when 60 s more than it took is left.

**What this does not cover.** Two separate runs using one test account at once share a lane. A worker older than 0.30.6 types the
current window, so only this half applies: a worker an `npm install` gets through `@a11ign/screenreader-fleet` is one until that
package takes the new worker (A11-884 to A11-886).

## Constraint 4: the transcript and the evidence JSON are PROVEN not to contain the credential

> **A screen reader announces what is typed.** The capture transcript and the evidence JSON must be proven **not to
> contain the credential** — a username can be echoed. That is an acceptance the design row must state as a command,
> with a positive control.

*Outside the quote:* read as a requirement on the design, it means this ADR states the command (below) and the
build row runs it.

**Two defences, and the proof of the second is the command.**

1. **Prevention, by construction.** Login steps enter values with the browser protocol's text insertion, which
   produces no key events, and the transcript does not begin until the login flow has ended and the page has
   settled. So the login is not in the transcript to start with. **As of 2026-09-24, that NVDA stays quiet on
   inserted text was UNMEASURED**: NVDA's typed-character setting was one this worker had never called
   (`docs/screenreader-settings-audit.md`, "`speakTypedCharacters` is real and never called"), so it was at
   NVDA's default, and that default was not recorded in the repo. The build was to read it from
   `/diagnostics.screenReaderDefaults` as its first act, and the design did not depend on the answer,
   because of the second defence. Both readings have since been taken, in the two measured paragraphs below.

   **Measured by the build (PR 4), 2026-09-24 ~13:50Z, `a11y-worker-3`, worker code `ce5ba647396883b4`:** NVDA's
   `keyboard.speakTypedCharacters` DEFAULT is `1` (ON) and `speakTypedWords` is `0`, read from the `configSpec` the
   worker extracts from NVDA's own `library.zip` (`found: true`). So a credential typed by KEYSTROKE would be spoken one
   character at a time: the premise of the per-character detector is real and not hypothetical. The design's first
   defence therefore rests entirely on the protocol's text insertion producing no key events for that echo to hear.
   **Measured once by the leak check (PR 6, #2399), 2026-09-25, `a11y-worker-3`, worker code `e19f726ecd7d245e`:** NVDA did not speak the inserted text on the `login-quiet` fixture (raw stage exit `0`, 64 announcements); the positive control `login-echo` exited `1` raw and `0` written with 2 redactions. One run, one box, one fixture, typed-character default ON as read there. The design still does not depend on it, because of the second defence.
2. **Containment, at the one place bytes leave.** Everything the CLI writes or prints passes through one
   function that replaces every occurrence of every `from-env` value, in its raw, JSON-escaped, URL-encoded
   and base64 forms, with `‹credential›`, counts the replacements, and **discloses the count** ("2
   announcements contained a value from your login and were redacted"). After replacing, it scans again, and
   **a remaining hit is `auth-credential-in-artifact`: nothing is written and nothing is printed.** A page
   that legitimately says "Signed in as ada" therefore does not fail the run and does not publish the name.
   The username is scrubbed like the secret, because the ruling puts it in the credential: it is often an
   email address.

   **Amendment 1: the scrub and the leak check are ONE detector, per-character branch included.** As first
   written, the containment replaced the contiguous forms of each value and only the `auth:leak-check`
   command had the "four or more consecutive one-character announcements" branch, so a username that NVDA
   speaks letter by letter would pass the scrub and be caught only in CI, after the run had written it. Now
   `packages/cli/src/auth/leak-detector.ts` is the one module that says what "the transcript contains the
   credential" means, and BOTH the runtime rescan after replacement and the leak check call it. **The runtime
   rescan therefore runs the per-character branch, and a hit is `auth-credential-in-artifact`: nothing is
   written and nothing is printed.** The test that pins this feeds a spelled-out transcript to the RUNTIME
   path, and not only to the detector.

   **Amendment 2: a value below a floor is refused, and the run refuses with a named error.** A username of
   `ada`, `admin` or `test`, replaced everywhere, turns the page's own text into `‹credential›` — and
   the scorer reads that text, so the alteration is not cosmetic. The floor is **8 characters** (Unicode code
   points, counted on the value as the environment holds it), applied to every `from-env` value, username
   and secret alike; a value below it ends the run in `auth-credential-too-short` before any browser opens,
   naming the variable and never the value. **The behaviour chosen is to REFUSE, not to scrub whole-word
   only,** and the reasons are these:
   - **Whole-word scrubbing does not stop the alteration.** `admin` as a whole word is still "Admin" in an
     "Admin panel" heading and `test` is still the word in "Run a test"; the scorer would still read a page
     that says `‹credential›` panel. It narrows the damage and leaves the defect.
   - **The proof cannot be made below the floor.** Constraint 4's own demand is that the artifacts are
     PROVEN not to contain the credential. A three-character value is not even long enough for the
     per-character branch's run of four to be a substring of it, and a five-character one is a word that any
     page may say, so a hit cannot be told from a coincidence. A check that cannot tell an echo from the
     page's own text does not prove anything by staying quiet.
   - **The cost is stated:** the most common test-account names (`admin`, `test`, `demo`) are refused,
     and the refusal says to use a dedicated test account whose username is at least 8 characters and is not
     an ordinary word (`a11y-audit-7f3c`), which is the advice Constraint 6 already gives for MFA. That is a
     one-time setup cost on the account the docs already tell a person to create.
   - **What it does not decide:** a value at or above the floor is still replaced everywhere it occurs. A
     nine-character username that is also a word on the page alters that page, and the count is disclosed.
   The floor is a constant (`MIN_SCRUBBED_LENGTH`) with the test that pins it, so this paragraph and the
   number cannot drift apart.

**Scope of the proof.** Everything that leaves the machine, and not only the two named files: the `--json`
output, `runs/witness/*.json`, the rendered summary (which is posted as a PR comment), and the worker's
stdout and stderr (which the Action prints into the job log when the worker does not start).

**The command.** A build row can run this. `scripts/auth-leak-check.ts`, wired as `npm run auth:leak-check`,
is proposed; it does not exist yet. It drives a real capture in which a login flow types a **known fake
credential**, then searches what was captured and written for it, and fails on a hit.

```bash
export FAKE_USER=canaryuser6d3f2a FAKE_SECRET=canarysecretb81c94   # letters and digits only, see below

# THE REAL RUN. The fixture does not echo the credential. Must exit 0 and print a non-zero examined count.
npm run auth:leak-check -- --fixture login-quiet --stage written --user-env FAKE_USER --secret-env FAKE_SECRET

# POSITIVE CONTROL 1. The fixture DOES echo the credential (its account page pre-fills the username into an
# edit field, which the form-field sweep reads aloud), and --stage raw reads the worker's response before
# the scrub. Must exit EXACTLY 1: exit 2 means the command could not run and is not a pass.
npm run auth:leak-check -- --fixture login-echo --stage raw --user-env FAKE_USER --secret-env FAKE_SECRET; test $? -eq 1

# POSITIVE CONTROL 2. The same echoing fixture, but the artifacts the tool WROTE. The containment must have
# removed it: exit 0, and the printed redaction count is at least 1, so the scrub demonstrably had work to do.
npm run auth:leak-check -- --fixture login-echo --stage written --user-env FAKE_USER --secret-env FAKE_SECRET
```

**The exit code is a contract, and the redaction count is disclosed on every path** (the leak check's
`--stage written` prints it, and so does a normal run). `0` clean, `1` a leak was found, `2` the command could
not examine anything.
Every run prints how many files and announcements it examined, **and examining zero is exit `2`**, so a
capture that produced nothing, or a scan pointed at an empty directory, cannot read as clean. The first
command's exit `0` is an emptiness claim, and it is vacuous unless a **positive control** shows the detector
can fire: that is the second command, and the two are read together.

**The fake credential is letters and digits only, on purpose.** NVDA speaks a typed punctuation character by
its name, and it speaks typed characters one at a time, so **a credential typed by keystroke appears in a
transcript as a run of one-character announcements, and a contiguous-string search misses it.** The detector
therefore also searches for a run of four or more consecutive one-character announcements that spell a
substring of a credential, case-insensitively. That branch has its own positive control, at the level a
Linux CI job can run: a checked-in transcript in which the fake credential is spelled out, fed to the
detector, must be reported. Both live in `auth-leak-detector.test.ts`, which the build row's Acceptance
runs, and which needs no Windows machine.

## Constraint 5: authentication plus a non-local judge backend refuses by default

> **Auth + a non-local judge backend refuses by default**, because SECURITY.md already says a transcript from behind
> authentication reaches the vendor under `JUDGE_BACKEND=codex|anthropic|openai`.

**There is an override, and it is narrow.** A person who authenticates and chooses `anthropic` has made that
choice with their own key and their own data, and refusing forever would only send them to a workaround. So:

- The refusal is `auth-refused-judge-backend`. Its text names the backend that would receive the transcript,
  says what a transcript from behind authentication may contain, and **names the override**, so the refusal
  is remediable without editing code.
- **The override is one flag per run: `--send-authenticated-transcript-to-judge-vendor` (CLI) and
  `send-authenticated-transcript-to-judge-vendor: "true"` (Action).** It is deliberately long and single
  purpose. **It cannot be set from the environment**, so that a variable left in a shared runner cannot turn
  it on for a job that never named it. Given, the run prints on stderr which vendor receives the transcript
  before the judge runs.
- **It does not extend to credentials.** They are scrubbed before the transcript leaves (Constraint 4), and
  the override does not switch that off.

**Where it is raised.** At argument resolution in the CLI, before the capture starts, so that a refused run
does not first spend a 300 second capture. The decision **calls `judgeBackend()` from `@a11ign/judge`**, the
function the judge itself reads `JUDGE_BACKEND` with, and does not re-spell the comparison: that function
lower-cases the value and treats an empty string as `local`, and a second spelling of it would disagree the
first time one of them changed. The Action's *Check the judge is usable* step repeats the check in shell
for the same reason it already exists, which is to fail before NVDA is installed.

<a id="constraint-6-mfa-sso-and-captcha-are-out-of-v1"></a>
## Constraint 6: Sign-in scope: a password form and an authenticator-app code (TOTP) from v3; SSO, push, SMS, a security key and a CAPTCHA are not supported

**A run signs in with a username and password on a form, and, from v3 and on the command line, with an authenticator-app code (TOTP); it does
not get past SSO, a push approval, an SMS or emailed code, a security key or a CAPTCHA, and "use a dedicated test account without MFA" is
the route for all of those.** The TOTP path is not yet in the Action and has been read on one provider (Auth0). The table of statuses, each
no stronger than the run it cites, is in one place: [`docs/try-it.md`, "What sign-in covers"](../try-it.md#what-sign-in-covers). The v1
ruling this constraint began as is kept under [History (v1)](#history-v1) at the end of this section. Authority for the change (amendment 10,
#4976, 2026-10-15): the chairman's direction on #4084 (2026-10-11, "Signing in through a hosted provider WITH MFA is in v3").

- **In scope:** a login whose second factor is a time-based one-time code from an authenticator app (RFC 6238), computed from the
  seed the account was enrolled with. The `login:` block of a flows file names the variable holding it (`totp: AUTH0_TOTP_SEED`).
- **Still out:** push approval, SMS, an emailed code, a security key or passkey, and a CAPTCHA (`auth-challenge-detected` names
  one and never answers it). "Use a dedicated test account without MFA" remains the route for all of them.
- **The seed's handling is Constraint 2's, not a new rule.** It is an environment variable and never a value in the flows file
  (a literal in `totp:` is refused as `login-literal`, and the refusal prints no value); the CLI sends the variable's NAME to the
  worker, which reads the value from its own process environment, so the seed is never on the wire; and a code is made at the moment
  it is typed and never recorded (`assertNoTotpCode`). **The seed is redacted like a password:** its value goes into the same scrub set
  as the username and the password (`planSignIn` names it with them, `resolveAuthentication` and `a11ign login --check` build the set
  from those names), so every spelling of it is replaced in the output and a value that survives ends the run (Constraint 2's
  rescan); the floor is the password's, a value under 8 characters is refused as `auth-credential-too-short`, and
  `totp.test.ts` pins that the seed is a scrub value. What the scrub cannot hide is a six-digit code, below the floor on purpose,
  which is why a code is never recorded rather than scrubbed.
- **"A login that stops at a challenge fails its `expect:`" (below) now holds for every factor not named in scope.** An account
  whose factor is an authenticator code is answered by the run; a prompt for any other factor is still an unmet `expect:`.
- **Evidence, read once, on one provider.** The Auth0 end-to-end run on `a11ign@0.10.8` in the private `a11ign/auth-capture-check`:
  the ordinary run, https://github.com/a11ign/auth-capture-check/actions/runs/38769795554, ended `success` (a real NVDA worker
  signed in through Universal Login and the authenticator-code step and read the page it reached), and the falsifier run, a
  random seed, https://github.com/a11ign/auth-capture-check/actions/runs/38770567987, ended `auth-login-failed` as the workflow
  requires (both read on a11ign#5293, 2026-10-15). **That is one tenant, one provider and one plan (Auth0's Free plan, where MFA is for
  testing only).** Okta's, Entra ID's and any other provider's pages are not read, and the screen loop is a reader of pages it was
  built against.

**What the design does with it.** Nothing to build, and three things to make true.

- **The known-gaps entry is the build's row, filed with the build**, as the ruling says. This ADR does not
  write it and the build row's Region carries it.
- **A login that reaches one of them ends in a named error and never in a capture.** The flows file pins an
  `origin:` (below); a redirect to an identity provider is a `left-origin` `auth-login-failed`, and a login
  that stops at a challenge fails its `expect:`. A CAPTCHA appearing mid-run reads like a broken page, which
  ADR 0024 already records as this repo's most expensive recurring shape, so the error's remedy names the
  dedicated test account. **Since #2564 a CAPTCHA is NAMED, as `auth-challenge-detected`, a fault of its own and not a
  fourth `auth-login-failed` reason** (the twelfth of the ADR's named errors): when a step of the login or of a `flow:`
  has already failed (a control that cannot be bound, an `expect:` not met) and the page that failed it renders an iframe
  served from a reCAPTCHA, hCaptcha or Turnstile host, both interpreters end the run with that fault and the same sentence.
  **It explains a failure and never makes one**: a page that passed its `expect:` passes with a widget on it. **It never
  answers one**: nothing clicks, waits out or works round a challenge, and solving one is refused by design (it defeats a
  site's anti-abuse control). The requested page after the login and the capture proper are not covered, as `ceo` ruled;
  the known-gaps entry (§51) lists what is and is not detected.
- **Mechanism 3 is the only route through them**, for interactive use, and is a spike (Constraint 3).

The evidence is the digests': every hosted tool that supports login excludes or leaves undocumented OTP, SMS,
CAPTCHA and OAuth-only flows, and none is documented as handling them unattended.

### History (v1)

**The ruling this constraint was written as, kept as the ruling it was.** It is v1's scope, superseded by amendment 10 for MFA by an
authenticator-app seed and unchanged for everything else; the current scope is the lead above.

> **MFA, SSO and CAPTCHA are OUT of v1, recorded as a known gap** (`docs/known-gaps.md`), with "use a dedicated test
> account without MFA" as the stated route (the advice BrowserStack and LambdaTest give).

*Outside the quote:* the known-gaps entry is its own row (#2275), filed with the build and not before.

## Constraint 7: `probe-forms` presses buttons, and a login makes the buttons real

> **`probe-forms` presses buttons, and a login makes the buttons real.** The design row must say what an authenticated
> run presses and how a user is told. **The SECURITY.md change lands in the SAME PR as the capability.** SECURITY.md
> already says the tool "is aimed at pages behind an organisation's authentication" while nothing in the product can
> log in; that sentence is a claim ahead of the product.

*Outside the quote:* the ADR states the SECURITY.md change as a requirement on the build row (below).

**What an authenticated run presses.** The inventory is wider than `probeForms`, because a logged-in first
link is as real as a logged-in button. Read from `capture-probes.mjs` and SECURITY.md's operated-controls
table:

| operated today | on an authenticated run |
|---|---|
| a button that is submit-like (`submit`, `sign in`, `save`, `send`) or shares a word with the task (`probeForms`) | **not pressed automatically.** In a logged-in application *Save* and *Send* are real. |
| checkboxes and radio buttons (`probeForms`) | **not toggled automatically**, for the same reason |
| the first link, followed (`probeNavigation`, on by default in the CLI and the Action) | **off.** The first link of a logged-in page is as likely to be *Sign out* as a skip link, and following it ends the session under test. |
| disclosures and combo boxes (Enter) | unchanged: expanding is side-effect free, and this is the rule already shipped |
| Tab (`probeFocus`) | unchanged: it moves focus and activates nothing |
| **what the run's own files name** | **pressed, and only this**: the login flow's steps, a flow's `press:` steps, and the states a forms config (ADR 0024) names |

So an authenticated run presses **only what its files say**, which is ADR 0024's consent rule ("consent
attaches to the specific dangerous operation instead of to forms in general") extended to the whole run. The
Action's `probe-forms` and `probe-navigation` defaults are `"true"`, and an input's default cannot be told
from an explicit `"true"`, so **the narrowing is applied to every authenticated run, and an author who wants
a press writes it as a `press:` step.** Refusing the combination outright was rejected: it would take away
the route to 3.3.1 and 4.1.3 that a forms config already provides.

**How the user is told, in three places.**

1. **At the start**, on stderr and as a `::notice::` on the Action: "authenticated run: automatic pressing
   and link-following are off; this run will press only what your flows and forms config name."
2. **In the report**, a list headed "What this run pressed", from the capture's own `interaction` record,
   with the control's accessible name for each. It does not list values.
3. **In SECURITY.md**, below.

**The sentence that is ahead of the product.** `SECURITY.md`, in "And it will not start collecting,
deliberately" (line 180 at `3301b804c`): *"This tool is aimed at pages behind an organisation's
authentication, and the transcript IS the page's text."* Nothing supports that sentence today. **The
capability's PR must change it in the same diff**: say which mechanisms exist and which do not (MFA, SSO and
CAPTCHA are out), replace the aspiration with the supported claim, add the "what an authenticated run
presses" section above, and add Constraint 5's refusal to "What it sends where". **Requirement on the build
row:** its Acceptance must include a command that fails when the capability PR does not touch that file, for
example `git diff --name-only origin/main...HEAD | grep -c '^SECURITY.md$'` printing at least `1`. Because
the build is several PRs, **the capability is the PR that makes the flags reachable**; every earlier PR is
code no flag can reach, and SECURITY.md changes in that last one.

## The design calls beyond the seven

**The primitive: a flow, designed once.** One file holds named flows, and every use of it (a login, a
complete process, a step before one URL) is the same thing. It is the primitive `ceo`'s ruling asked for, and
it is what ADR 0024 deferred when it said a wizard "turns a declarative file into a script and is where
Playwright ends up. That is v2 and it is a different design."

```yaml
version: 1
origin: https://app.example.test        # every goto is resolved against it, and leaving it fails the run
flows:
  login:
    steps:
      - goto: /login
      - fill: { field: "Email address", from-env: APP_TEST_USER }
      - fill: { field: "Password",      from-env: APP_TEST_PASSWORD }
      - press: "Sign in"
      - expect: { heading: "Dashboard" }          # REQUIRED as the last step of a login flow
  checkout:
    steps:
      - goto: /cart
      - press: "Proceed to checkout"
      - capture: cart-review                      # a capture point; a flow with none captures at its end
      - fill: { field: "Postcode", value: "AB1 2CD" }
      - press: "Continue"
      - capture: delivery
```

- **A closed vocabulary: `goto`, `fill`, `choose`, `check`, `press`, `expect`, `capture`.** No script step, no
  evaluated expression, no fixed sleep (`expect` waits, with a bound). This is a security property and not a
  simplicity one: the file runs with secrets in its environment, and a file that can run code is the "some
  environment variables are executable" class SECURITY.md already warns about.
- **Controls are addressed by accessible name, never by selector**, ADR 0024's decision 1 and for the same
  reason: a control the script cannot address by name is one a screen-reader user cannot address either.
  `within:` and `nth:` disambiguate as they do there. On a *login* this is not a finding to report
  alongside a page: it is `auth-login-failed` with reason `unbindable-field` and the field's name, because
  nothing after it can be examined. **This is a real cost**: an inaccessible login form cannot be tested with
  this tool. It is listed under "What would falsify this".
- **`fill` takes `from-env:` or `value:`, and a login flow's `fill` takes only `from-env:`.** The schema
  refuses a literal in the flow that `--login-flow` names, and the worker refuses a literal typed into a
  password-type input in any flow (`auth-literal-secret`). A value from `from-env:` is a credential wherever
  it appears and joins the scrub set.
- **`origin:` is pinned**, as ADR 0024 pins it, so a flow written for staging cannot be pointed at production.

**The `press:` question (#2268's deferral), answered: `task` does not become a `press:` list.** The
explicit form of "press this control" is the `press:` **step** in a flow, per page, which is what ruling (a)
called the same question as per-page declarations. `task` keeps what ruling (a) gave it: a label for the
report and a word-match guard for the un-scripted, un-authenticated `probeForms` press. It gains no second
meaning, and a flow makes it irrelevant on the pages it covers. Deciding it here once is the point: two
declarations of the same act would disagree.

**How a URL list composes with it.** The URL-list row ships v1 with no flows, and the shape below is what it
must already accept so that nothing is undone.

```yaml
urls:
  - https://app.example.test/pricing                          # v1: a plain string
  - { url: https://app.example.test/login, auth: none }       # the login page itself, unauthenticated
  - { url: https://app.example.test/orders }                  # authenticated by the run's --login-flow
  - { url: https://app.example.test/cart, flow: checkout }    # flow runs after the login, from this URL
```

- **The login is run-level and a per-entry `auth: none` opts one entry out.** WCAG-EM's sample includes
  authentication pages, and the login page examined **while logged out** is one of them.
- **A flow yields one capture per `capture:` step**, or one at its end. Each is one capture for the cap and
  for the "N captures, about X minutes" line, which for an authenticated run also states its login
  MINIMUM (#2562): "at least N logins", one per capture and one per capture for the rule layer, and says a
  repeated capture raises it. The run then REPORTS the logins it performed (`logins` in `--json`, a line in the
  roll-up), counted where a login is sent, because a repeated capture makes a page-derived figure wrong.
- **Not built (#2562 checked it against the shipped code):** the YAML list above is a shape, not the shipped
  form. `--urls` is a whitespace-split string with no per-entry keys, so there is nothing to refuse and
  `auth: none` is not implemented. `--urls` and `--login-flow` DO compose: every page runs the run-level login.
- **A failed login stops the list (#2562).** After an authentication fault the remaining pages are recorded
  `notAttempted`, naming the fault, and no further login is made. Any other per-page failure still continues.
  Without this a wrong password was retried on every remaining page, which is how an account is locked.
- **v1 of the URL-list row must REFUSE `flow:` and `auth:` by name** ("flows arrive with the authenticated
  capture build"), and never ignore them. A v1 that skipped an unknown key would capture the page unscripted
  and report it as the scripted one, which is Constraint 1's defect arriving through the list.

**On the wire and per capture.** A capture request carries `{ url, flow: <the resolved steps>, upTo: <index> }`
and the worker replays the login and then the flow to that point. **The login runs once per capture** and
the session is destroyed after it. Holding a session across captures in the worker was rejected for v1: it
makes the worker stateful with a credential-equivalent that any client of that port could reuse, which is
Constraint 1's exposure in a new place. The price is named: N captures are AT LEAST N logins (a
capture repeated because it did not read the page logs in again, up to 3 attempts), and a flow with k
capture points replays its prefix each time. That can trip a lockout or bot detection, which ADR 0024
already recorded for repeated submissions, and it is a falsifier below.

**The rule layer logs in for itself.** The CLI runs the same flow in its own Playwright context before axe
scans, from the same environment, on the same machine. That is two logins per capture AT LEAST: the
floor, since a repeated capture adds one (#2562: "pages x 2" is a floor and not a count). The flow interpreter
is written over a small driver interface with two implementations (the browser protocol in the worker,
Playwright in the CLI). Exporting the worker's session to Playwright was rejected because it is Constraint 1's
channel. **If the second driver proves the largest part of the build, the cut is to skip axe on an
authenticated run in v1**, reporting the rule layer as *unchecked* and never as clean (ADR 0020), which
takes one PR out of the estimate.

**A session does not outlive its capture.** After every authenticated capture the worker clears cookies and
storage for the origin, **closes that browser**, and evicts the capture's stored response.

**Amendment 4: the debugging port of a browser holding a session is asserted, not believed.** A browser
launched with `--remote-debugging-port` is reachable, by anything that can reach the port, with the session
inside it. Chrome and Edge bind the port to loopback by default, and the design does not trust the default: **a
test asserts that the arguments the worker launches the browser with carry no non-loopback
`--remote-debugging-address`**, so a change that opened the port to the segment fails the suite instead of
shipping. Closing the browser after each authenticated capture is the other half: a port nobody closed would
outlive the capture it served. An authenticated
request is never served from a reused browser (`reuseBrowser` is forced off for it), and the worker's
in-memory result history (`RESULT_HISTORY`, the last eight responses, replayable by id) never holds an
authenticated transcript after it has been delivered once.

**The Action's pull-request comment, and every other place a public repository shows a run's output.** The
summary quotes announcements, and `comment-on-pr` defaults to `true`. **On a public repository that would
publish text from behind a login.** `ceo` confirmed the refusal (#2275, the four calls the ADR left to it).

**Amendment 3: the comment is not the only exit, and the row chose to refuse the RUN.** The same run prints
`--json` to the job log and tells the user to upload `result-json` as an artifact, and on a public repository
both are readable by anyone. Reading the Action turns up a fourth: the summary is appended to
`$GITHUB_STEP_SUMMARY`, which is the job page and is public too. `ceo`'s amendment allowed either closing
each exit or refusing the run, and left the choice to the build row. **The choice is: an authenticated run on
a repository whose `event.repository.private` is not `true` is REFUSED, before NVDA is installed, with
`auth-refused-public-repository`.** The reasons:
- **The exits are not a closed list.** The comment, the log, the artifact advice and the step summary are the
  four found by reading the Action today; a fifth output added later would be public on day one unless
  somebody remembered this paragraph. A refusal keyed on the repository's visibility has no list to fall out
  of date.
- **Closing every exit leaves a run with nowhere to put its report.** Take away the comment, the log, the
  artifact and the job summary and the report has no reader on a public repository, so the refusal that
  spends nothing is better than the one that spends a runner and shows nobody.
- **One gate, one error family.** The refusal is decided once, from one input, in one place, and the three
  exits the amendment names are closed by it at once: the test drives a public repository with the comment on,
  with the log print on and with the artifact advice on, and asserts each is refused; and drives a private one
  and asserts none is.
- **The code changes from the ADR's earlier text.** `auth-refused-public-comment` named the comment alone;
  the same code refusing a whole run would mislead the person who reads it, so the run-level refusal is
  `auth-refused-public-repository`, and its remedy says to run the capture on a private repository, or from
  a machine of the person's own with the CLI. **This supersedes the earlier code, and the row records the
  rename for `ceo`.**
- **What it costs:** an open-source project that tests its own logged-in product on a public repository
  cannot use the Action for that. It can use the CLI on the same machine as the browser, where nothing is
  published unless the person publishes it. That is a real limit and it belongs in SECURITY.md (PR 7).

## Consequences

**A login page that changes breaks the run**, and the message names the step. That is right: silence would
be the alternative.

**An authenticated run examines less than an unauthenticated one by default**, because it does not press or
follow anything the author did not name. The report says so, and for the criteria that need a press it says
they were not reachable rather than clean.

**Every authenticated run costs at least two logins per capture**, one per layer, and **a run whose floor passes
`MAX_LOGINS` (20, the default 5-page run's worst case, 5 x (3 capture attempts + 1 scan)) is refused before any
worker is leased (#2562)**. A login is a real
request to somebody's system with a real account. The docs lead with a dedicated test account and staging,
as ADR 0024's do for form states.

**Nothing on the lab side gains an authentication surface.** `training:capture`'s cache key describes
evidence (ADR 0025) and a session cannot be part of a key that is committed, so the calibration corpus stays
public pages, and authenticated capture is a product-path feature only.

**The scrub can alter what the scorer reads**, by replacing a username with a marker. That is the
containment's price. It is why the count is disclosed rather than hidden, and why the first defence (do not
type into the transcript) matters more than the second.

## Alternatives rejected

**A vendor-hosted credential vault** (BrowserStack, LambdaTest, Siteimprove, axe Monitor; Level Access is
**unverified**). Rejected by Constraint 2. The digest's own table says the vendor is the credential holder
and that it is the only mechanism that ships secrets to a third party. Sources: BrowserStack says
credentials are "encrypted and stored securely" and advises sample accounts "not associated with a real
person" (its *test pages behind login* and *sensitive credentials* pages); Siteimprove says credentials are
entered in the platform and held in AWS secrets storage (its *adding and replacing credentials* page); axe
Monitor keeps credentials in scan-level environment variables Deque holds (its *advanced scans* page). Their
limits are the digest's: OTP, SMS, CAPTCHA and OAuth-only flows are excluded or undocumented, which is also
what Constraint 6 records for this tool.

**Cookie or header injection** (pa11y's `headers`, Lighthouse's `extraHeaders`). Rejected: a cookie is a
session and so a credential (Constraint 1) that would sit in a workflow file or an environment variable for
as long as it lives, it expires without saying so, and there is no step to check it still works. Source:
Lighthouse's own authenticated-pages documentation recommends the form-based login and says to "only
directly set the token... as a last resort"; its list notes that a cookie header "will override any other
Cookies you expect to be there".

**Reusing a browser profile** (Lighthouse's Chrome-profile option). Rejected: a profile carries every
session the person has, where the design's whole point is one dedicated test account, and the digest reports
that Lighthouse itself calls the option "still under development". This worker also prunes and replaces its
profile, so the two would fight.

**A declarative `auth:` block with a username selector and a password selector** (the shape of BrowserStack's
and LambdaTest's saved profiles). Rejected: it cannot express a multi-page login, which BrowserStack ships
separately as "Multipage auth", it uses selectors that ADR 0024 rejected, and it would be a second
primitive beside the flow that WCAG-EM's "complete processes" need anyway.

**Sending secrets in the request body once the worker speaks TLS.** Not rejected forever and not decided
here. Clause 1 names the condition (an authenticated and encrypted channel), and a shared fleet worker that
receives a customer's secret is a custodian, which is Clause 2. That is its own ADR.

**Login once per run, with the session held in the worker.** Rejected for v1, above.

**Prevention only, or a scrub only.** Rejected each. Prevention alone is a bet on NVDA's behaviour that this
ADR has not measured and cannot make on a page that legitimately echoes an account name. A scrub alone would
leave a per-character echo in the transcript that the scorer reads.

**Extension in the person's signed-in browser** (WAVE, Evinced's `active_tab`, Siteimprove). Not adopted as
a mechanism; it is the closest cousin of mechanism 3, and the digest's stated limit for it is "manual,
single page".

**Network-side trust** (Siteimprove's IP allowlist or auth proxy). Rejected for v1: the Action runs on
runners whose addresses change, and the change would be to the user's network and not to this tool.

**Making `task` a `press:` list.** Rejected above.

## What would falsify this

- **NVDA echoes text the browser protocol inserted**, so that the login is in the transcript. Then the
  design's first defence is false and the scrub carries the whole load, and the disclosed redaction count on
  real runs is the number to watch. The decision survives; its stated safety margin does not.
- **A real login the chairman's outsider needs cannot be written in the closed vocabulary**, for instance a
  custom widget with no accessible name or a step that must wait on script. Measure it on the second outsider
  run: how many of the first logins written were expressible.
- **An outsider's product signs in with SSO.** Then this tool does not reach them (Constraint 6), and the known gap is the first
  thing they meet and not a footnote. The estimate would have to be redone around mechanism 3.
- **A login form the script cannot address by accessible name.** That is a real 4.1.2 failure of the
  product under test, and a tool that cannot get past it cannot report on anything behind it. If an
  outsider hits it, the amendment to weigh is a selector escape hatch for the *login flow only*.
- **Login per capture locks an account or trips bot detection.** Then the held-session design becomes the
  price of using the tool on that product, and Constraint 1 has to be re-read against it.
- **The composite action does not pass step `env:` through.** Then the fallback in Constraint 3 applies. (Verified that it does, 2026-09-24; see Constraint 3.)
- **A worker that the refusal did not stop.** Any run in remote-worker mode that produces a report has
  falsified Constraint 1's enforcement, and the test that shows it is the first one the build row writes.

## Sources, and what stays unverified

The mechanism claims are from the two digests on #2262 (comments 5810424674 and 5810424916), whose sources
are the vendors' own documentation: Lighthouse authenticated pages and Lighthouse CI configuration; pa11y
and pa11y-ci; Playwright's authentication guide (its `storageState` file "may contain sensitive cookies and
headers that could be used to impersonate you or your test account"; `sessionStorage` is not persisted);
Cypress `cy.session`; BrowserStack; LambdaTest; Siteimprove; axe Monitor; WAVE; Evinced; W3C WCAG-EM Step 3.

**Unverified, and used above only as marked:** axe DevTools Pro limits; Level Access (its help pages
returned 403, snippets only); Accessibility Insights authentication (no authoritative source);
cypress-axe (no primary source); Siteimprove's sources conflict on MFA; every pricing figure except WAVE's.
**Not from the digests and mine:** the default cap numbers (`ceo`'s own, marked as chosen), every claim
about NVDA's typed-character behaviour (unmeasured), and the three unverified assumptions named where they
occur (`env:` reaching a composite action's steps, feasibility of mechanism 3, and that the browser
protocol's text insertion produces no key events for NVDA to speak (measured once, Constraint 4)).

## Estimate of the build row

**What this estimates.** Elapsed working time for one engineering session, from the claim of the build row to
the merge of **the pull request that makes the mechanism 1 flags reachable**, with a fleet worker available
for the acceptance runs. It counts the flows primitive, all seven clauses' enforcement, the leak check and
the SECURITY.md change. **It does not count:** mechanism 2 (storage state), mechanism 3 (a spike, then a
build, and not estimable before the spike), the URL-list row, the capture-cost measurement, the known-gaps
entry (its own filing), or the second outsider run.

| PR | contents | needs a Windows worker to accept |
|---|---|---|
| 1 | flows schema, parser and validator; `origin:`; closed vocabulary; literal refusal | no |
| 2 | scrub, leak detector and `auth-leak-detector.test.ts` with both positive controls | no |
| 3 | named errors and `FAULT_REMEDIATION` entries (the eight of the row, and `auth-credential-too-short`, which amendment 2 adds); the remote-worker refusal; `authApplied`; the judge-backend refusal and override; the public-repository refusal's decision | no |
| 4 | the worker's interpreter over the browser protocol, session purge, `reuseBrowser` off, result eviction | **yes** |
| 5 | the Playwright driver for the rule layer | no |
| 6 | fixtures `login-quiet` and `login-echo`; `auth:leak-check`; its three commands run on the fleet | **yes** |
| 7 | the Action's inputs, masks, notice and public-repository refusal; the flags become reachable; **SECURITY.md**, including amendment 5's paragraph | **yes**, one Action rehearsal |

**Seven pull requests, three needing NVDA. The central figure is three working days, and the range is two to
five.** Confidence is low, and the reasoning is stated so it can be attacked:

- **Measured:** the 40 pull requests merged from 2026-09-23T18:27:25Z to 2026-09-24T10:25:07Z (#2203 to #2311,
  the window `gh pr list --state merged --limit 40` returned when #2311 was the newest) took a median of 24.9
  minutes and a 90th percentile of 71.0 from `createdAt` to `mergedAt`, by linear interpolation between order
  statistics. An earlier reading of the same command, before the newest merges, gave 26 and 76: **a number in
  a body is a reading at a moment**, so re-derive it over a stated window. That is review-and-merge latency
  after a pull request opens, and it says nothing about authoring time.
- **Not measured, and the largest uncertainty:** the authoring time of PR 4 and PR 6, which need NVDA's real
  behaviour under a login (the first unmeasured fact above) and a fleet worker, and the fleet's contention
  for acceptance runs, which nothing here measures. **These two are where five days comes from.**
- **Cuts, if the date matters more than the coverage:** skip the rule layer on authenticated runs (PR 5,
  reported as unchecked), which takes a half day out.

**`ceo`'s proposal was that the chairman's due date attach to the second outsider run.** This estimate is
for the auth build alone. The outsider run also waits on the URL-list row and the cost measurement, and a
date set from this figure alone would omit both.
