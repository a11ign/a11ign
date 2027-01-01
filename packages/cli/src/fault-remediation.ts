import type { AuthFault } from "./auth/auth-faults.js";

/**
 * A stranger meeting `nvda.start failed: NVDA cannot be started` learns nothing from the bare message —
 * that knowledge lives in `docs/nvda-worker-runbook.md` and in the heads of whoever has debugged this
 * before. An error a user cannot act on is a support request, and there is nobody to answer it.
 *
 * Every fault code the worker can report over the wire (`FAULT` in `a11ign/screenreader-worker`'s
 * `src/capture-faults.mjs`) gets an entry here naming three things: WHAT happened, WHAT TO TRY, and WHERE TO LOOK for
 * more. #81 extended this table to a JUDGE-layer fault too — `packages/scorer/python/score.py`'s
 * `ArtifactSchemaMismatch.FAULT`, which reaches this table via `local-judge.ts`'s `scoreCapture` reading
 * a parseable line the Python process prints on stdout, not over HTTP — the shape differs but the reason
 * for having a table at all does not: a caller must not have to parse a message to act on a failure.
 *
 * DUPLICATED, deliberately: `@a11ign/screenreader-worker` is not a dependency of this package.
 * `isolation-smoke.ts` asserts it must not be — the CLI speaks HTTP to a worker, and importing that
 * package once already broke the published bundle (it reaches guidepup, which throws at import wherever
 * there is no screen reader; see `cli.ts`'s own comment on `no-win32-imports.test.ts`'s finding). So the
 * worker's fault-code STRINGS below are copied rather than imported, and pinned equal to the installed
 * package's `FAULT` values by `fault-remediation.test.ts`, which imports them in a TEST only, never as a
 * production import. A code of a release this repository does not pin yet is listed there as ahead of the pin.
 *
 * #398 EXTENDED THIS TABLE TO CLIENT-SIDE DOUBTS, NOT ONLY WORKER FAULTS: `wrong-content` and
 * `contained` are `CaptureDoubt`'s two values (`@a11ign/evidence/verify`) — a capture the worker
 * returned as a 200, that this tool nonetheless doubts describes the page. They share this table
 * because a caller meeting either one needs the identical WHAT/TRY/WHERE shape a worker fault gets, not
 * a bare hand-written sentence — `formatDoubtMessage` gives them their own preamble so "This capture may
 * not describe the page" is never confused with "The worker's capture failed", which would misdescribe a
 * successful HTTP response this tool merely doubts the CONTENT of.
 */
export interface FaultRemediation {
  /** What the fault code means, in plain language. */
  readonly what: string;
  /** What a caller of this CLI can actually try — not "read the source". */
  readonly tryThis: string;
  /** Where the deeper reference lives, for whoever operates the worker. */
  readonly whereToLook: string;
}

const ADR = "docs/adr/0038-authenticated-capture.md";

/**
 * ADR 0038's named errors (`auth/auth-faults.ts`): the ways an authenticated run is refused or fails. They are
 * CLIENT-SIDE like the two doubts, raised by this CLI before or after a worker answers, and each carries the
 * what / try / see shape the worker's codes do (ADR 0028). Kept in their own const so the eleven are visibly one
 * population; `fault-remediation.test.ts` reads the code list from `auth-faults.ts` and asserts both ways.
 */
const AUTH_REMEDIATION: Record<AuthFault, FaultRemediation> = {
  "auth-refused-remote-worker": {
    what: "the run asked for authentication and its worker is not on this machine.",
    tryThis: "run the capture on the same machine as the browser (the GitHub Action does this), or point "
      + "--worker at http://127.0.0.1:8765.",
    whereToLook: `${ADR}, Constraint 1.`,
  },
  "auth-not-applied": {
    what: "the run asked to log in, and the worker's answer did not confirm that it did. A worker that predates "
      + "authenticated capture ignores the request and captures the login page.",
    tryThis: "update the worker to a build that supports authenticated capture, then run again. Do not use the "
      + "capture that came back: it may describe the sign-in wall and not your product.",
    whereToLook: `${ADR}, Constraint 1, "The worker refuses too".`,
  },
  "auth-login-failed": {
    what: "the login could not be completed, so nothing behind it was examined. The reason is one of "
      + "expect-not-met (the page after the login was not the one the flow expects, OR a page never loaded at "
      + "all: the message's step and its \"could not be loaded (...)\" line say which, and an expect: is only "
      + "at fault in the first case), unbindable-field (a control the flow names could not be found by its "
      + "accessible name) or left-origin (the login went to another site, such as an identity provider).",
    tryThis: "check the credentials belong to a working test account, and that the flow's last expect: names "
      + "something only the signed-in page shows. An unbindable-field is a real 4.1.2 finding about the login "
      + "form. left-origin means SSO or an outside identity provider: use a dedicated test account without MFA "
      + "or SSO.",
    whereToLook: `${ADR}, Constraint 1 ("A failed login is an error") and Constraint 6.`,
  },
  "auth-credential-missing": {
    what: "a value the login flow reads from the environment (from-env:) is not set, or is empty, on the machine "
      + "that drives the browser.",
    tryThis: "export the variable named in the message on that machine (in the Action, under env: on the step "
      + "that calls it, from a secret). On a worker reached through an SSH tunnel it is the WORKER's environment "
      + "that is read, and it should not hold your variables.",
    whereToLook: `${ADR}, Constraint 2.`,
  },
  "auth-ambiguous": {
    what: "the run named more than one way to authenticate, and a run uses at most one.",
    tryThis: "keep one of --login-flow, --auth-state and --auth-attach and remove the others.",
    whereToLook: `${ADR}, Constraint 3, "The input surface".`,
  },
  "auth-refused-judge-backend": {
    what: "the run logs in and JUDGE_BACKEND names a vendor, which would send the transcript of a page behind a "
      + "login to that vendor.",
    tryThis: "unset JUDGE_BACKEND to keep the transcript on this machine, or pass "
      + "--send-authenticated-transcript-to-judge-vendor on the command if you mean to send it with your own key "
      + "(it cannot be set from the environment).",
    whereToLook: `${ADR}, Constraint 5, and SECURITY.md, "What it sends where".`,
  },
  "auth-credential-in-artifact": {
    what: "after redaction, a value from your login was still in what the run was about to write or print, so "
      + "nothing was written and nothing was printed. A run of one-character announcements spelling part of the "
      + "credential counts: the login reached the transcript.",
    tryThis: "do not use this run's output. Report it with the variable names in the message and NO values; if "
      + "the credential is a short or ordinary word, use a dedicated test account with a distinctive login.",
    whereToLook: `${ADR}, Constraint 4 and amendment 1.`,
  },
  "auth-literal-secret": {
    what: "a flow types a literal value into a password field. A password is never written in a flows file.",
    tryThis: "replace value: with from-env: NAME in that fill step, and set NAME in the environment of the "
      + "machine that drives the browser.",
    whereToLook: `${ADR}, "The primitive".`,
  },
  "auth-credential-too-short": {
    what: "a value the login reads from the environment is shorter than the floor for a value the run can hide. "
      + "Hiding a short value such as admin or test would rewrite the page's own words, and its absence from the "
      + "output could not be proven.",
    tryThis: "use a dedicated test account whose login and password are each at least 8 characters, and not an "
      + "ordinary word, such as a11y-audit-7f3c.",
    whereToLook: `${ADR}, Constraint 4, amendment 2.`,
  },
  "auth-refused-public-repository": {
    what: "the run logs in, and this repository is not private: the pull-request comment, the job log, the "
      + "uploaded artifact and the job summary would all show text from behind the login to anyone.",
    tryThis: "run the authenticated capture from a private repository, or with the CLI on a machine of your own, "
      + "where nothing is published unless you publish it.",
    whereToLook: `${ADR}, "The Action's pull-request comment", amendment 3.`,
  },
  "auth-session-lost": {
    what: "the login succeeded, and the page the run then asked for showed the login form again: every field the "
      + "login fills was on it. The session did not hold, or the page bounced to the login wall, so no page was "
      + "examined as the product.",
    tryThis: "run again; if it repeats, check that the test account may hold a session (a site that allows one "
      + "session per account ends it when another login starts, and that is not measured here), that the "
      + "requested URL is reachable when signed in, and that the login form is not inside an iframe. Do not use "
      + "a capture of this page: it describes the sign-in wall.",
    whereToLook: `${ADR}, Constraint 1, "A session that does not hold is auth-session-lost".`,
  },
  "auth-challenge-detected": {
    what: "a login step failed, and a CAPTCHA widget (reCAPTCHA, hCaptcha or Cloudflare Turnstile) is on the page that "
      + "failed it. A CAPTCHA is there to stop automated sign-ins, so this run names it and never answers one: it "
      + "does not click it, wait it out or work around it.",
    tryThis: "use a dedicated test account without MFA, or one your site exempts from the challenge (an allow-list "
      + "for the runner's address, or a staging environment with the challenge switched off), and run again. "
      + "This is read from the page's iframes only where a step already failed, so a widget on a page that passed "
      + "does not trigger it; if the step failed for another reason and the page merely carries a widget, fix that step.",
    whereToLook: `${ADR}, Constraint 6, and docs/known-gaps.md, "A CAPTCHA is detected only where a login step failed".`,
  },
  "auth-state-expired": {
    what: "the run loaded your saved state (--auth-state) instead of logging in, and the page it asked for was not the signed-in "
      + "page: the login flow's final expect: was not met, or the page went to another origin (an expired single-sign-on "
      + "session redirects to the identity provider). No login was performed, so nothing behind it was examined.",
    tryThis: "sign in by hand again and save a fresh state. If a state you have just saved reads as expired, check "
      + "three things: that flow's final expect: holds on EVERY page this run requests (a heading only the dashboard shows "
      + "reads a valid state on /settings as expired; name a control every signed-in page carries, such as Sign out); that "
      + "the site does not keep its session in sessionStorage or IndexedDB, which a state file does not carry (sessionStorage "
      + "is not persisted, and IndexedDB is not loaded here); and that the cookies were made for this origin. A site whose "
      + "session a state cannot carry can still be tested with --login-flow and a dedicated test account.",
    whereToLook: `${ADR}, amendment 7 (#2566), choices 1, 2 and 3.`,
  },
  "auth-state-refused-by-rule-layer": {
    what: "the run loaded your saved state (--auth-state), and the screen-reader worker's browser was signed in by it, but the "
      + "rule layer's browser (axe-core) was not. The state is not expired: a site that ties a session to the browser that made "
      + "it (its User-Agent and language) accepts the state in one browser and sends the other to sign in. Nothing was reported, "
      + "because a run whose rule layer examined a login page and not the product would read as clean where it did not look.",
    tryThis: "do not sign in again: a fresh state gives the same fault. Run with --no-axe (the Action's axe: false) to keep the "
      + "screen-reader layer alone, its rule-layer criteria then reported as unchecked and not clean, or use --login-flow with "
      + "a dedicated test account, which signs each browser in for itself. The rule layer already presents itself as the "
      + "worker's Edge (its User-Agent without the headless marker, Accept-Language en-US,en;q=0.9), so a site that still "
      + "refuses it is checking something more than those two headers.",
    whereToLook: `${ADR}, amendment 8 (#2788).`,
  },
};

/** The `own-nvda-*` faults come only from a capture read by the worker's own NVDA build: its default from 0.46.0 (A11-933). */
const OWN_BACKEND = "This only happens on a capture read by the worker's own NVDA build, the default from worker 0.46.0. ";
const OWN_LOG = "the worker's message, which says what was missed. If you operate the worker, its log for that capture.";

/** The retry made for a page that was not there to read. The worker skips it for either of the two reasons named here. */
const PAGE_LOAD_RETRIED = "The worker has already tried once more on a new browser, unless too little of its time was left "
  + "or it had retried several captures in a row. ";

export const FAULT_REMEDIATION: Record<string, FaultRemediation> = {
  ...AUTH_REMEDIATION,
  "screen-reader-mute": {
    what: "NVDA on the worker is running and answering keystrokes, but has stopped speaking.",
    tryThis: "The worker already retries this once on a fresh NVDA before reporting it, so a second "
      + "attempt from here is unlikely to help by itself — retry the capture anyway (a cold NVDA start "
      + "clears most cases), and if it keeps happening on a worker you operate, see the runbook.",
    whereToLook: "docs/nvda-worker-runbook.md, \"What degrades is NVDA's speech channel\" — or ask "
      + "whoever operates that worker to read it.",
  },
  "screen-reader-start-failed": {
    what: "NVDA would not start on the worker at all.",
    tryThis: "Retry the capture — this is usually a guest still settling after auto-logon and clears on "
      + "its own. If it persists on a worker you operate, read the worker's message above. \"NVDA is not "
      + "installed\" means the NVDA that guidepup expects is missing: run `npx @guidepup/setup install nvda` "
      + "there, from the worker's own directory, which is what picks the matching NVDA. \"NVDA cannot be "
      + "started\" and \"timed out\" do not give the reason: check that no other guidepup driver is running "
      + "on that machine, and whether NVDA wrote an `nvda.log` (in the worker user's %TEMP%); if repeated "
      + "failures leave none, reinstall NVDA.",
    whereToLook: "docs/nvda-worker-runbook.md, \"Debugging: error string → real cause\" — or ask "
      + "whoever operates that worker to read it.",
  },
  "page-unreachable": {
    what: "The browser on the worker could not reach the requested page at all.",
    tryThis: "Check the URL loads in an ordinary browser from wherever the WORKER sits, not just from "
      + "this machine — a `localhost` URL only works if the worker itself is local, and a page server "
      + "that stopped running produces exactly this fault.",
    whereToLook: "the URL you passed, and whether the worker can reach it — this is rarely a worker-side "
      + "problem to escalate.",
  },
  "wrong-page": {
    what: "The browser on the worker reached A page, but it was not the one requested.",
    tryThis: "Check for a redirect, a consent/cookie interstitial the site added, or a cached response "
      + "from a page server serving stale content.",
    whereToLook: "the target site's own behaviour for the URL you passed — compare what it does in an "
      + "ordinary browser.",
  },
  "foreign-window": {
    what: "Another window, such as Edge's Copilot or Microsoft 365 Copilot, held the worker's foreground, so "
      + "what the screen reader read was, in whole or in part, that window's and not the page's. The worker's "
      + "message names the window.",
    tryThis: "Run the capture again. The worker minimises such a window and retries when it meets it as the "
      + "page opens, but not one that takes over later, and not a window of the browser's own (such as \"Restore "
      + "pages\"), which it refuses at once. If it repeats on a worker you operate, close that window on the "
      + "worker's desktop, or stop it opening there.",
    whereToLook: "the worker's desktop. If you operate the worker, the `diagnostics` in its error response "
      + "carry the `foreignWindow` and `foreignWindowCheck` marks; this tool does not print them.",
  },
  "renderer-over-limit": {
    what: "The browser on the worker grew past its memory limit, or its memory could not be read, so the worker "
      + "ended it before the page was fully read. One page must not take the whole machine.",
    tryThis: "Run the capture again. If it repeats for the same page, the page itself is heavy (many large "
      + "images, a runaway script): capture a smaller part of the flow first to see where it grows.",
    whereToLook: "the worker's message, which names the process and the memory it held against the limit. If you "
      + "operate the worker, the limit is set on the worker, and not by this tool.",
  },
  "low-memory": {
    what: "The worker did not start the capture because the machine it runs on had too little free memory.",
    tryThis: "Wait and run the capture again. The worker tries to recover memory before it refuses, so a "
      + "repeat means something else on that machine is holding it.",
    whereToLook: "the worker's response, which gives the free memory it found and the floor it needs. If you "
      + "operate the worker, look at what else is running on it.",
  },
  "browser-state-not-cleared": {
    what: "The worker could not delete the earlier visits (history, cookies, storage, cache) from its browser "
      + "profile, so it refused to capture a page that would carry them.",
    tryThis: "Run the capture again. If it repeats, the profile is held open by another process on the worker: "
      + "close that browser, or restart the worker.",
    whereToLook: "the worker's message, which names the files it could not delete. If you operate the worker, "
      + "the browser profile directory on its disk.",
  },
  "browser-lost": {
    what: "The page's browser on the worker stopped answering while the worker read the page (during the Tab "
      + "walk, or just before it), so the screen reader would have read another window. The worker retook "
      + "the capture once and it ended the same way, so it refused the capture instead of returning a walk "
      + "that is not the page's.",
    tryThis: "Run the capture again. If it repeats for the same page, the page crashes or hangs the browser "
      + "(a heavy script, a very large page): capture a smaller part of the flow first to see where it fails.",
    whereToLook: "the worker's message, which gives how many stops the walk made before the browser stopped "
      + "answering, and what the screen reader was reading. If you operate the worker, whether Edge is still "
      + "running on its desktop.",
  },
  "page-typed-into": {
    what: "A key press reached a form field of your page during the capture, outside the moments the worker "
      + "types on purpose (a quick-navigation key typed into the page, which happens when the screen reader is "
      + "not in browse mode), so it stopped rather than read a page it had changed.",
    tryThis: "Run the capture again. If it repeats for the same page, an input is taking focus while the screen "
      + "reader reads (an autofocus search box, a restored form draft): the capture's state of that field is what to look at.",
    whereToLook: "the worker's message, which names the text and the field it went into.",
  },
  "page-js-dialog": {
    what: "The page opened a JavaScript dialog (an alert, a confirm, a prompt or a \"leave this page?\" prompt) "
      + "during the capture, so the worker stopped at once rather than record the screen reader reading the "
      + "dialog instead of your page.",
    tryThis: "Running the capture again will not help: the same page opens the same dialog. Find what raises it "
      + "(a consent prompt, an unload handler) and capture a state of the page where it is not raised.",
    whereToLook: "the worker's message and the capture's `jsDialog` mark, which names the dialog's type and message.",
  },
  "page-never-answered": {
    what: "The browser on the worker could not ask the page anything while it loaded: the page's renderer crashed, "
      + "or it gave no reply, or the server had not answered. The worker's message says which.",
    tryThis: PAGE_LOAD_RETRIED
      + "Run the capture again, because a crash comes and goes on the same page. If the message says the server had "
      + "not answered, check the URL from where the worker sits.",
    whereToLook: "the worker's message.",
  },
  "page-never-drew": {
    what: "The page did not finish arriving (its HTML was still coming when the load limit passed), or the browser "
      + "shows nothing of it.",
    tryThis: PAGE_LOAD_RETRIED
      + "Run the capture again; if it repeats, open the URL in an ordinary browser from where the worker sits and "
      + "look for a response that never ends or a page that stays blank.",
    whereToLook: "the worker's message, and the page's own server.",
  },
  "page-not-read": {
    what: "The screen reader read nothing of the page: no line, or only its title, its address or `blank`. The browser did not say "
      + "that the page has nothing else to hear.",
    tryThis: "Run the capture again: the worker treats this as recoverable, and a fresh screen reader is the known cure. If it repeats, "
      + "open the URL in an ordinary browser from where the worker sits and check that the page has something to read.",
    whereToLook: "the worker's message, and the page itself.",
  },
  "read-through-uia": {
    what: "NVDA read the page through Windows' UI Automation instead of the browser's own interface, so it read other lines and lists "
      + "than a person's NVDA does. The worker refused the capture.",
    tryThis: "Run the capture again. It depends on which of NVDA and the browser is ready first, and the worker treats it as recoverable.",
    whereToLook: "the worker's message.",
  },
  "edge-frozen": {
    what: "The browser on the worker froze: its process was running and it answered nothing.",
    tryThis: "Run the capture again. The worker treats this as recoverable, and a retry starts a new browser.",
    whereToLook: "the worker's message. If you operate the worker, how busy the machine was at that moment.",
  },
  "focus-walk-deadline": {
    what: "The Tab walk reached its wall-clock safety limit before it came back to where it began, so the worker "
      + "refused the capture: a walk the clock cut short differs in length from one that finished, and the two "
      + "could not be told apart.",
    tryThis: "Run the capture again. If it repeats for the same page, the page has more tab stops than the walk "
      + "can read in its time, or the screen reader is slow on it: capture a smaller part of the page first.",
    whereToLook: "the worker's message. If you operate the worker, how busy the machine was while the walk ran.",
  },
  "structure-sweeps-skipped": {
    what: "The page has headings or links, and the capture found none of its structure (the screen reader never "
      + "entered browse mode, or every sweep came back empty), so the worker refused it: an empty structure "
      + "agrees with any other empty one, and agreement is not correctness.",
    tryThis: "This is not retried automatically, because a fresh screen reader is not known to restore browse "
      + "mode. If it affects many pages, the worker's screen reader is at fault: tell whoever operates it. If "
      + "it affects one page, look at whether the page holds focus in a widget.",
    whereToLook: "the worker's message. If you operate the worker, whether the screen reader is running normally on its desktop.",
  },
  "ended-on-error-page": {
    what: "The page was reached, and then its own script sent the window to the browser's error page (or the "
      + "document it ended on was not served: a status of 0, or outside 200 to 299), so the worker refused the "
      + "capture rather than return a read of an error as your page.",
    tryThis: "Running the capture again will not help: the page's own script does the same on every load. Look at "
      + "what the page does after it loads (a retry redirect, a failing request that navigates away).",
    whereToLook: "the worker's message and the capture's `endDocument` mark.",
  },
  "page-not-calmed": {
    what: "The page kept moving (an animation that would not pause, or scrolling that would not settle), so the "
      + "worker refused to read it, because two reads of a moving page would disagree.",
    tryThis: "Run the capture again. If it repeats for the same page, the page animates without end (a "
      + "carousel, a video, a ticker): there is nothing to change in this tool, and the page's own "
      + "animation is what to look at.",
    whereToLook: "the worker's message, which says what did not calm.",
  },
  "hard-timeout": {
    what: "The capture ran too long and the worker abandoned it before your page was fully read. This "
      + "is the documented failure mode of a heavy page (many images and headings, a form, a consent "
      + "banner) — the same shape docs/try-it.md tells a first reader to point this at.",
    tryThis: "Retrying will not help by itself — the worker already spent its whole budget. If the page "
      + "has a lot of content, try narrowing the task to a smaller flow first (a single form, not a "
      + "whole checkout) to see whether the tool completes at all on that site; if it does, the full "
      + "page may simply need a longer budget than this worker is configured for.",
    whereToLook: "the `reachedPhase` this message names, if one is given — that is how far the capture "
      + "got before it ran out of time, not a guess. docs/nvda-worker-runbook.md if you operate this "
      + "worker and want to raise the timeout.",
  },
  "artifact-schema-mismatch": {
    what: "The shipped scorer weights and the code running them disagree about the evidence format "
      + "(schema version, encoder hash, feature order, feature scale, or feature multipliers). This is a "
      + "known state of the current release, not a problem with your machine or your install.",
    tryThis: "There is nothing to try locally — retrying will not help, because the mismatch is between "
      + "two things this tool ships together and did not this time. Wait for a new release; if none has "
      + "been announced, file an issue naming this fault code.",
    whereToLook: "this is expected while a model migration is in progress — check the project's release "
      + "notes or open issues for a note about it before assuming it is new.",
  },
  // #398: the two `CaptureDoubt` values (`@a11ign/evidence/verify`) -- CLIENT-SIDE judgements about a
  // capture the worker returned successfully, never a worker-reported `fault`. They share this table
  // because a caller meeting either one needs the identical WHAT/TRY/WHERE shape, not a bare sentence --
  // and `formatDoubtMessage` below gives them their own preamble rather than borrowing
  // `formatFaultMessage`'s "The worker's capture failed", which would misdescribe a 200 OK response this
  // tool merely doubts the CONTENT of.
  "wrong-content": {
    what: "After retrying, the capture still does not appear to be about the page you asked for -- most "
      + "likely a stale browser window showing chrome or a previous page rather than the one requested.",
    tryThis: "Check the URL loads correctly in an ordinary browser, and that nothing (a redirect, a "
      + "geofence, a login wall) sends it somewhere else before the page you expect appears.",
    whereToLook: "the target URL's own behaviour -- this is rarely something to fix in this tool.",
  },
  "contained": {
    what: "The screen reader read almost none of the page -- the documented shape of opening on a cookie or "
      + "consent overlay that the capture could not get past. A page sealed by a modal dialog, of any size, "
      + "is refused the same way, whether or not anything in the dialog takes focus. "
      + "Reporting no findings rather than describing the dialog is deliberate: an overlay's own text is "
      + "not a finding about your page.",
    tryThis: "Run again against a URL that skips the banner -- a staging build, or a page reached with "
      + "the cookie already set -- or tell us: the report should say what the overlay is, and reading "
      + "no further is this tool's limit, not a defect in your page.",
    whereToLook: "docs/try-it.md, \"The consent banner is the real risk\" -- the same guidance a first "
      + "reader is sent before they run this at all.",
  },
  "own-nvda-not-installed": {
    what: "The worker has no build of its own NVDA, so it refused the capture before starting anything.",
    tryThis: OWN_BACKEND
      + "Install that build on a worker you operate, or start the worker with `A11Y_SCREEN_READER_BACKEND=guidepup` to use guidepup's NVDA.",
    whereToLook: OWN_LOG,
  },
  "own-nvda-no-document": {
    what: "NVDA was asked twice where its focus was and named something outside any web page, so what it read would not be your page.",
    tryThis: OWN_BACKEND
      + "Run the capture again. The worker treats this as recoverable.",
    whereToLook: OWN_LOG,
  },
  "own-nvda-socket-closed": {
    what: "The connection to the NVDA add-on closed, failed or went silent, so the capture was ended.",
    tryThis: OWN_BACKEND
      + "Run the capture again. The worker treats this as recoverable.",
    whereToLook: OWN_LOG,
  },
  "own-nvda-no-gesture": {
    what: "NVDA did not press a key the worker sent, or the add-on refused it.",
    tryThis: OWN_BACKEND
      + "Run the capture again. If it repeats on a worker you operate, check that the NVDA build matches the worker's release.",
    whereToLook: OWN_LOG,
  },
  "own-nvda-no-script-done": {
    what: "NVDA pressed a key and the command behind it never finished.",
    tryThis: OWN_BACKEND
      + "Run the capture again. The worker treats this as recoverable.",
    whereToLook: OWN_LOG,
  },
  "own-nvda-frozen": {
    what: "NVDA stopped answering the worker, although its add-on was still running.",
    tryThis: OWN_BACKEND
      + "Run the capture again. The worker treats this as recoverable.",
    whereToLook: OWN_LOG,
  },
  "own-nvda-events-lost": {
    what: "The add-on lost some of what NVDA reported, so the record of a step would not be whole.",
    tryThis: OWN_BACKEND
      + "Run the capture again. The worker treats this as recoverable.",
    whereToLook: OWN_LOG,
  },
  "own-nvda-build-outdated": {
    what: "The NVDA build on the worker is older than the worker expects.",
    tryThis: OWN_BACKEND
      + "Do not retry: a second capture meets the same build. Install the build this worker's release was made for, or start the worker with `A11Y_SCREEN_READER_BACKEND=guidepup`.",
    whereToLook: OWN_LOG,
  },
  "own-nvda-focus-mode": {
    what: "NVDA stayed in focus mode, so the page could not be read line by line.",
    tryThis: OWN_BACKEND
      + "Look at whether the page puts focus into an editor or other field as it loads. A retry is not known to help.",
    whereToLook: OWN_LOG,
  },
  "browse-mode-not-proven": {
    what: "After trying a dialog, the arrow keys or a field, NVDA did not show it was back in browse mode, so the capture ended before any further key.",
    tryThis: "Look at whether the page keeps focus in a field or dialog after it is left. A retry is not known to help: the same page leaves the same field focused.",
    whereToLook: "the worker's message, which names the probe and the field.",
  },
  "read-only-blank": {
    what: "Every line the screen reader read was `blank`, twice, with the right window in front: it was never in the page's content.",
    tryThis: "Check the URL in an ordinary browser: a page with nothing to read, or one that puts focus in an empty editor as it loads, does this. A retry is not known to help.",
    whereToLook: "the worker's message, and the page itself. If you operate the worker, the `readOnlyBlank` mark in the `diagnostics` of its error response.",
  },
};

/** The remediation for a fault code, or `undefined` for one this file does not yet know about. */
export function remediationFor(fault: string): FaultRemediation | undefined {
  return FAULT_REMEDIATION[fault];
}

/**
 * The WHAT/TRY/WHERE tail shared by every message this file formats, regardless of the sentence in front
 * of it — split out so `formatFaultMessage` (a worker-reported failure) and `formatDoubtMessage` (a
 * client-side doubt about an otherwise-successful capture, #398) can each supply their own framing
 * without duplicating the "no remediation recorded yet" fallback or the field-by-field formatting.
 */
function remediationTail(code: string): string {
  const remediation = remediationFor(code);
  if (!remediation) {
    return `\n  No remediation is recorded for this code yet — please file an issue naming it.`;
  }
  return `\n  What happened: ${remediation.what}\n  Try: ${remediation.tryThis}\n`
    + `  See: ${remediation.whereToLook}`;
}

/**
 * The full message a person sees for a worker-reported fault — never the bare `(fault: <code>)`
 * `describeWorkerError` used to stop at. A fault this file has not been taught yet still says so
 * explicitly, rather than silently falling back to nothing: "no remediation recorded" is itself
 * information, and a NEW fault shipping with no entry here is exactly the gap this file exists to close.
 */
export function formatFaultMessage(fault: string, message: string | undefined,
  /**
   * How far a PARTIAL capture got before the fault, when the worker reported one — issue #336. "We ran
   * out of time after N marks" and "we could not read your page at all" are different findings, and
   * only one of them invites a retry; bundled into one object rather than two more parameters, per this
   * repo's own rule against growing positional argument lists.
   */
  progress?: { reachedPhase?: string; markCount?: number }): string {
  const base = `The worker's capture failed: ${message ?? "no message given"} (fault: ${fault}).`;
  const progressLine = progress?.reachedPhase
    ? `\n  Got as far as: "${progress.reachedPhase}"`
      + (typeof progress.markCount === "number"
        ? ` (${progress.markCount} progress mark(s) recorded before stopping)` : "")
    : "";
  return `${base}${progressLine}${remediationTail(fault)}`;
}

/**
 * The full message for an authenticated run's named error (`auth/auth-faults.ts`, ADR 0038): the raiser's
 * sentence, the code, and the what / try / see block, exactly the shape the ADR prints. Its own function
 * because "The worker's capture failed" would misdescribe a refusal that happens BEFORE any worker is asked.
 * The code is stated once: a message that already carries its own `(fault: <code>)` is not given a second.
 */
export function formatAuthFaultMessage(code: string, message: string): string {
  const stated = message.includes(`(fault: ${code})`) ? "" : ` (fault: ${code})`;
  return `${message}${stated}${remediationTail(code)}`;
}

/**
 * The full message for a `CaptureDoubt` (`@a11ign/evidence/verify`) — a capture the worker returned as a
 * SUCCESS, that this tool nonetheless doubts describes the page. #398: printed only after the whole
 * capture finished, which is why the reporting path matters as much as the wording does — see this row's
 * own issue for the timing half. Deliberately its own function rather than a `formatFaultMessage` call:
 * "The worker's capture failed" would misdescribe a 200 OK response whose CONTENT is merely suspect.
 */
export function formatDoubtMessage(doubt: string, detail: string): string {
  return `This capture may not describe the page: ${detail} (${doubt}).${remediationTail(doubt)}`;
}

/**
 * The early, IN-FLIGHT half of #398's "contained" doubt — #426. `formatDoubtMessage` above is a VERDICT
 * printed once the whole capture has finished; this is an observation from partway through it, and the
 * wording says so rather than reading like the final answer. "A capture is not an instant" (this
 * project's own rule, `verify.ts`'s consent-overlay incident): the overlay was present for some probes
 * and gone for others on a real page, so a notice that does not say WHEN it looked inherits that
 * ambiguity instead of resolving it.
 *
 * **Deliberately NOT consent-specific, corrected before this shipped rather than after.** The first draft
 * named a consent overlay outright; #426's own fleet validation fired the identical notice on hubspot.com,
 * a positive from a different mechanism entirely (#398's own "reached almost none of this page"). A
 * consent-specific sentence would have been wrong on that page while being right on theregister.com's real
 * consent wall — so the wording states only what both mechanisms share and nothing this early reader
 * cannot actually tell apart.
 *
 * Never a rejection, and cannot become one from here — `capture-client.mjs`'s `onProgress` return value
 * is unused, so nothing this prints can touch whether the capture continues. It fires once per capture
 * (`cli.ts`'s `captureViaWorker` tracks that) precisely so five minutes of silence does not read as five
 * minutes of the SAME warning repeating.
 */
export function formatEarlyContainmentNotice(observedAtMs: number): string {
  const seconds = (observedAtMs / 1000).toFixed(1);
  return `NOTICE (as of ${seconds}s into this capture — not the final result): the screen reader has `
    + `reached almost none of this page. The capture is still running; this may still clear.`
    + `${remediationTail("contained")}`;
}
