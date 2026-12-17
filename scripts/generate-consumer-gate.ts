#!/usr/bin/env node
// @ts-check
// command: regenerate .github/workflows/consumer-gate.yml from README.md's own documented workflow
// #494: `action-smoke` IS GREEN AND COULD NEVER HAVE CAUGHT #491/#492/#493 -- IT HAS REPO KNOWLEDGE.
//
// `action-smoke.yml` runs `uses: ./` inside this repo's own checkout: it needs no `actions/checkout`
// step because the workspace already IS the repository, it never reads the public documents, and it
// never forms an expectation the output could disappoint. The V1 rehearsal (#324) proved that gap three
// times on a real windows-2022 runner: a fresh reader following only the public docs got an empty
// workspace (no `actions/checkout` in any of them), the build died on Windows, and the failure message
// lied about where the report was.
//
// This generates a workflow whose STEPS are the ones a reader would actually copy -- extracted from
// README.md's own Quickstart fence, not hand-retyped, so it cannot silently drift from what the README
// says. Two rules keep it honest:
//
//   1. NOTHING IS ADDED THE DOCUMENT DOES NOT GIVE. If README.md's fence has no `actions/checkout` step,
//      the generated workflow has none either, and the gate must fail on windows-2022 for the identical
//      reason a reader's own workflow would -- `setup-node`'s `cache: npm` dying on "lock file not
//      found" (#491). Adding a checkout step here "to make it pass" is `action-smoke` with more steps.
//   2. ONLY the `url`/`task` VALUES are substituted, never a key added or removed. The README's own
//      values are illustrative placeholders (`https://example.com/checkout`, `https://your-site.example`)
//      that cannot actually be captured; a real, stable public page is substituted so the gate can
//      produce a genuine report, exactly as `action-smoke.yml` substitutes a real W3C page for "your
//      site". Every other line — whether a checkout step exists, the exact `uses:` ref — passes through
//      unedited.
//
// PINNED TO THIS COMMIT, NOT `@main` -- #494's own acceptance. A tag that moves makes the test's subject
// change under it.
//
// PINNED AS A LITERAL SHA, NOT AN EXPRESSION -- `uses:` steps do not accept `${{ }}` at all ("no context
// is available here", verified with `actionlint` before trusting it). `release.yml` gets its "runs
// against the exact sha this workflow was dispatched at" property from a DIFFERENT mechanism --
// `uses: ./.github/workflows/action-smoke.yml` calls another workflow in this SAME repo, which GitHub
// always resolves at the calling workflow's own ref; that mechanism does not extend to an ACTION
// reference inside a step. So the sha is resolved HERE, at generation time (`git rev-parse HEAD`), and
// baked in as a literal string -- the same MECHANISM `docs/commands.md` (A6b, #478) established for a
// generated-and-tracked file, but see #558 immediately below for where the analogy stops: unlike a plain
// markdown doc, this file EMBEDS a reference to its own future commit, which changes what `--check` can
// actually prove.
//
// #558, PART 1: `--check` USED TO ALSO REQUIRE THE PIN TO EQUAL HEAD, AND THAT IS UNSATISFIABLE IN ANY
// COMMITTED TREE. Regenerate at HEAD `X` and the file pins `X`; commit that file and HEAD becomes the NEW
// commit `Y` (the one containing the change) -- the committed pin can never equal HEAD by the time
// anything reads it back. Measured directly: `release.yml`'s own `--check` gate step failed on a freshly
// cloned `main`, on a commit that had JUST regenerated correctly. `main()`'s `--check` mode now compares
// everything BUT the sha (see its own comment); asserting pin-equals-HEAD is not this script's job any
// more, because nothing could ever have satisfied it.
//
// #558, PART 2: `--check` RUNS AT RELEASE TIME, AND NOTHING EQUIVALENT RAN AT DISPATCH TIME -- which is
// the gap that actually needed a fix, not the unsatisfiable comparison above. Three of five live
// dispatches on 2026-09-08 were RED purely because the pin was stale -- one against `main` before #492
// merged, and (the clearest case) one against a branch that had forked before its OWN fix was regenerated
// in, producing the IDENTICAL sha and the IDENTICAL error as the run before it. A stale pin makes a
// dispatch fail on whatever defect the OLD sha happened to carry, which reads exactly like a new bug and
// cost a round trip each time.
//
// So the generated workflow now carries its own `check-pin` job, gating `a11y` via `needs:`, that
// compares the pinned sha against `${{ github.sha }}` -- THE COMMIT THIS RUN IS ACTUALLY EXECUTING AT,
// not a query against `main` specifically. That is deliberate: `github.sha` for a `workflow_dispatch`
// resolves to the tip of whatever ref was dispatched, so the same check is correct whether the dispatch
// is against `main` (the release path) or a feature branch whose pin was just regenerated to its own HEAD
// (the corroboration path used to prove a fix before it merges) -- a literal "must equal main" check would
// refuse the second, legitimate case. `check-pin` runs on `ubuntu-latest`, before `a11y`'s `windows-2022`
// spin-up, so a stale pin now fails in seconds rather than burning a real capture run to say so. This is
// the question `--check`'s removed comparison was reaching for and could never answer at rest: whether
// the pin was regenerated for the commit actually running is only answerable AT dispatch, not in storage.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { realpathSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { refuseUnknownFlags } from "@a11ign/screenreader-fleet/cli-flags";
import { sandboxGitEnv } from "../packages/guards/src/git-env.ts";
import { REPO as ACTION_REPO, PRODUCT_REPO } from "./repo-identity.ts";

const REPO = fileURLToPath(new URL("..", import.meta.url));
export const README_PATH = `${REPO}README.md`;
export const OUT = `${REPO}.github/workflows/consumer-gate.yml`;

/**
 * The Action's published identities, either side of the transfer -- #1555. This was one constant,
 * `"a11ign/a11ign"`, used to find README's fence and to pin and read back its `uses:` line; the transfer (#63)
 * rewrites that line to `a11ign/a11ign`, and the generator and its `--check` would then refuse README outright. README's
 * own fence now decides which name is found and pinned, from `repo-identity.ts`'s two answers.
 */
/**
 * The name this repository had BEFORE #63 moved it, BUILT rather than written, so a transfer sweep of
 * repository literals cannot rewrite it into agreeing with the new one -- `generate-consumer-gate.test.ts` states
 * the same reason for its own fixture. It has to stay recognised: a consumer's README, and a pinned
 * `uses:` in somebody else's workflow, still carry it.
 */
const PRE_TRANSFER_REPO = ["DanBeckDev", "a11y-witness"].join("/");

/** Both published identities. `REPO` and `PRODUCT_REPO` agree since the transfer; the old name does not. */
// CURRENT NAME FIRST. Messages that name only the first one or two entries must name the identity a
// reader is expected to write today; the pre-transfer name is accepted, not recommended.
const ACTION_IDENTITY_NAMES = [...new Set([ACTION_REPO, PRODUCT_REPO, PRE_TRANSFER_REPO])];

/** `uses: <either identity>`, with the identity captured as group 1 -- a RegExp SOURCE, matched case-insensitively. */
const ACTION_USES = `uses: (${ACTION_IDENTITY_NAMES.map((name) => escapeRegExp(name)).join("|")})`;

/** Top-level keys `buildWorkflowHeader` wraps itself -- a fence carrying either of its own produces a
 *  DUPLICATE key once spliced in. */
const WRAPPED_TOP_LEVEL_KEYS = ["on", "name"];

/** The line `buildConsumerGateWorkflow` splices `check-pin` in after. The fence must BEGIN with it. */
const JOBS_ROOT = "jobs:\n";

/**
 * #796: A DUPLICATE on:/name: DID NOT ERROR -- IT SILENTLY DROPPED A WHOLE JOB. Measured live: this
 * repo's own README.md briefly carried a top-level `on: pull_request` above its `jobs:` line, and
 * `buildConsumerGateWorkflow`'s splice anchors to the STRING's own start -- a fence that does not
 * literally BEGIN "jobs:\n" made that splice a silent no-op, so `check-pin` vanished from the generated
 * file with no error at all. A guard that produces nothing where it should refuse is worse than no guard,
 * so this is checked here, before any splicing, rather than left for a diff to eventually notice.
 *
 * #1256: A LIST OF TWO KEYS WAS THE WRONG SHAPE FOR THIS GUARD. It named `on` and `name`, the keys that
 * also DUPLICATE, but the splice fails for anything above `jobs:`: measured on `9a6c3c6e`, a fence
 * opening `permissions:`, `env:` or a bare `# comment` was extracted with no error, and generated a
 * workflow with no `check-pin` job and a `needs: [check-pin]` still pointing at it. So the rule is now
 * the splice's own precondition -- the fence opens with `jobs:` -- plus no other top-level line below
 * it, where a trailing `permissions:` would land in the generated workflow as a block the reader never
 * wrote into their job (this file adds no `permissions:` of its own, for the reason
 * `buildConsumerGateWorkflow` gives).
 * @param {string} jobsYaml
 */
function refuseAnythingButJobsAtTopLevel(jobsYaml: string) {
  const [first, ...rest] = jobsYaml.split("\n");
  const offender = jobsYaml.startsWith(JOBS_ROOT) ? rest.find((line) => /^[^\s#]/.test(line)) : first;
  if (offender === undefined) return;
  throw new Error(`${README_PATH}'s Quickstart fence carries ${describeTopLevelLine(offender)} -- `
    + `${whyTopLevelLineIsRefused(offender)}. The fence must be a bare \`jobs:\`-rooted fragment -- what `
    + "a reader adds to a workflow they already have, never a standalone one.");
}

/** @param {string} line @returns {string | null} the key a column-0 `key:` line declares */
function topLevelKeyOf(line: string): string | null {
  return /^([^\s:#]+):/.exec(line)?.[1] ?? null;
}

/** @param {string} line */
function describeTopLevelLine(line: string) {
  const key = topLevelKeyOf(line);
  return key ? `its own top-level "${key}:" key` : `the top-level line ${JSON.stringify(line)}`;
}

/** @param {string} line */
function whyTopLevelLineIsRefused(line: string) {
  const splice = "check-pin is spliced in directly after the fence's opening `jobs:` line, so a line above "
    + "it drops check-pin silently and a top-level key below it lands in the generated workflow unreviewed";
  const key = topLevelKeyOf(line);
  return key && WRAPPED_TOP_LEVEL_KEYS.includes(key)
    ? `this generator wraps "on:" and "name:" itself (buildWorkflowHeader), so a second one is a duplicate `
      + `YAML key; and ${splice}`
    : splice;
}

/**
 * Extracts the first fenced ```yaml block in `markdown` that contains a `uses:` line of the Action, under either identity --
 * the documented consumer workflow, not any other yaml example the document happens to carry.
 *
 * @param {string} markdown
 * @returns {string}
 */
export function extractDocumentedJobsBlock(markdown: string): string {
  const fences = markdown.matchAll(/```yaml\n([\s\S]*?)```/g);
  for (const m of fences) {
    if (new RegExp(`${ACTION_USES}(?=@|\\s|$)`, "im").test(m[1])) {
      const jobsYaml = m[1].trimEnd();
      refuseAnythingButJobsAtTopLevel(jobsYaml);
      return jobsYaml;
    }
  }
  throw new Error(`no \`\`\`yaml fence containing "uses: ${ACTION_IDENTITY_NAMES.join("\" or \"uses: ")}" found in ${README_PATH} -- `
    + "the Quickstart section may have moved or been reworded");
}

/**
 * Pins the Action's `uses: <identity>@<ref>` step to `sha`, keeping the identity the fence carries (#1555) -- and ONLY that line. A workflow snippet may
 * carry other `uses:` steps (`actions/checkout@v7`) that must not be touched.
 *
 * @param {string} yamlText
 * @param {string} sha
 * @returns {string}
 */
export function pinActionRef(yamlText: string, sha: string): string {
  const pattern = new RegExp(`${ACTION_USES}@[^\\s]+`, "i");
  if (!pattern.test(yamlText)) {
    throw new Error(`no "uses: ${ACTION_IDENTITY_NAMES[0]}@<ref>" line (nor "uses: ${ACTION_IDENTITY_NAMES[1]}@<ref>") found `
      + "to pin -- the extraction may have captured the wrong fence");
  }
  return yamlText.replace(pattern, (_whole, identity) => `uses: ${identity}@${sha}`);
}

/**
 * What the generated `uses:` line says its sha IS (#4153). README's fence carries a comment for ITS pin, "the commit of the release
 * tagged a11ign@0.3.0", and that is true of README's sha and false of this file's, which is `git rev-parse HEAD` at regeneration and
 * has been since #558; the comment rode through `pinActionRef` unedited and was false for every regenerated pin.
 *
 * A step of its own, NOT part of `pinActionRef`: `scripts/outsider/generate.ts` imports that and pins README's own release sha,
 * for which README's comment is the true one.
 */
export const PIN_COMMENT = "the commit this file was regenerated at, not a release tag (node scripts/generate-consumer-gate.ts)";

/**
 * README's sentence under the pin, "Pinned to the full 40-character commit of release x.y.z,": the same claim as the trailing comment, and
 * false of this file's pin for the same reason (#5686). It named a release this file's sha is not, in every regeneration since #4153 fixed
 * only the line above it.
 *
 * Restated rather than dropped: the release is what changes in this sentence when `docs-pin-write.yml` re-pins README, and the sha is masked
 * by `consumerGateIsStale`, so it is the writer's only signal that the committed gate is stale (#5468, `docs-pin-write.test.ts`). It now
 * says whose release it is.
 */
const PIN_SENTENCE = /(Pinned to the full 40-character commit) of (release \d+\.\d+\.\d+(?:-[\w.]+)?),/;

/**
 * Replaces the trailing comment on the Action's `uses:` line with `PIN_COMMENT`, and the sentence under it with one that says whose release it names; a line with no comment gains none.
 *
 * @param {string} yamlText
 * @returns {string}
 */
export function restatePinComment(yamlText: string): string {
  return yamlText
    .replace(new RegExp(`(${ACTION_USES}@[^\\s]+[ \\t]+)#[^\n]*`, "i"), (_whole, head) => `${head}# ${PIN_COMMENT}`)
    .replace(PIN_SENTENCE, "$1 this file was regenerated at (README's is the commit of $2),");
}

/**
 * Replaces the `url:`/`task:` VALUES only, preserving every key, every other line, and all indentation.
 * The README's own values are placeholders (`https://example.com/checkout`, "Complete the checkout")
 * that no real page answers to -- this is the one deliberate substitution #494 allows, so the gate can
 * produce a genuine report rather than timing out against a domain nothing serves.
 *
 * @param {string} yamlText
 * @param {{ url: string, task: string }} target
 * @returns {string}
 */
export function substituteTarget(yamlText: string, target: { url: string; task: string; }): string {
  let out = yamlText.replace(/^(\s*url:\s*).*$/m, `$1${target.url}`);
  if (!/^(\s*url:\s*)/m.test(yamlText)) {
    throw new Error("no \"url:\" line found to substitute -- the extraction may have captured the wrong fence");
  }
  out = out.replace(/^(\s*task:\s*).*$/m, `$1${target.task}`);
  if (!/^(\s*task:\s*)/m.test(yamlText)) {
    throw new Error("no \"task:\" line found to substitute -- the extraction may have captured the wrong fence");
  }
  return out;
}

/**
 * The job key README's own snippet declares under `jobs:` (currently `a11y`) -- read rather than assumed,
 * so a rename in the document does not silently leave the verify step referencing a job that no longer
 * exists (which would fail as "invalid needs" rather than the real defect, this repo's own "a wrong
 * answer that looks like the right kind of failure" shape).
 *
 * @param {string} jobsYaml
 * @returns {string}
 */
export function extractJobName(jobsYaml: string): string {
  const jobs = jobsUnder(jobsYaml);
  if (jobs.length === 0) {
    throw new Error("no job key found under \"jobs:\" -- the extraction may have captured the wrong fence");
  }
  if (jobs.length === 1) return jobs[0].name;
  // #1305: WITH MORE THAN ONE JOB, THE ACTION'S JOB, NEVER THE FIRST. This took the first key under `jobs:`, so a
  // fence listing any job above the Action's made check-pin a dependency of that other job and pointed verify-report
  // at it. The Action is matched by IDENTITY (`repo-identity.ts`'s REPO, imported as PRE_TRANSFER_REPO beside this file's own REPO root, and PRODUCT_REPO), not one literal owner:
  // the transfer (#63) rewrites README's `uses:` line from one to the other, and a literal would refuse the document.
  const carrying = jobs.filter((job) => job.carriesAction);
  if (carrying.length === 1) return carrying[0].name;
  throw new Error(`the documented fence lists ${jobs.length} jobs (${jobs.map((j) => j.name).join(", ")}) and `
    + (carrying.length === 0
      ? `none carries \`uses: ${PRE_TRANSFER_REPO}\` or \`uses: ${PRODUCT_REPO}\``
      : `${carrying.length} carry the Action (${carrying.map((j) => j.name).join(", ")})`)
    + ", so there is no single job for check-pin to gate and verify-report to judge (#1305)");
}

/** Owners/names the Action is published under, either side of the transfer, matched case-insensitively. */
const ACTION_IDENTITIES = ACTION_IDENTITY_NAMES.map((identity) => identity.toLowerCase());

/**
 * The jobs a `jobs:`-rooted block declares, in order, each with whether one of its lines is a `uses:` of the Action.
 * A job key is a two-space-indented key, optionally followed by spaces or a comment (#1304's shapes).
 * @param {string} jobsYaml
 * @returns {Array<{ name: string, carriesAction: boolean }>}
 */
function jobsUnder(jobsYaml: string): Array<{ name: string; carriesAction: boolean; }> {
  /** @type {Array<{ name: string, carriesAction: boolean }>} */
  const jobs: Array<{ name: string; carriesAction: boolean; }> = [];
  for (const line of jobsYaml.split("\n")) {
    const key = /^ {2}([^\s#:][^\s:]*):(?:[ \t]|$)/.exec(line);
    if (key) { jobs.push({ name: key[1], carriesAction: false }); continue; }
    const uses = /^\s+(?:-\s+)?uses:\s*([^@\s]+)@/.exec(line);
    const current = jobs.at(-1);
    if (uses && current && ACTION_IDENTITIES.includes(uses[1].toLowerCase())) current.carriesAction = true;
  }
  return jobs;
}

/**
 * The sha `pinActionRef` already baked into `jobsYaml`'s own `uses:` line -- READ back rather than
 * threaded through as a second parameter, so `check-pin`'s comparison and the `a11y` job's own `uses:`
 * step can never independently drift (#558's "derive one from the other", the same reason `extractJobName`
 * reads the job key instead of assuming `a11y`).
 *
 * @param {string} jobsYaml
 * @returns {string}
 */
export function extractPinnedSha(jobsYaml: string): string {
  const m = new RegExp(`${ACTION_USES}@(\\S+)`, "i").exec(jobsYaml);
  if (!m) {
    throw new Error(`no "uses: ${ACTION_IDENTITY_NAMES.join("@<sha>\" or \"uses: ")}@<sha>" line found -- `
      + "pinActionRef may not have run yet");
  }
  return m[2];
}

/**
 * Re-indents a `jobs:`-rooted snippet under a two-space workflow envelope and wraps it with the minimal
 * top-level keys a standalone workflow needs (`name`, `on`) that README's own snippet deliberately omits
 * (it assumes a reader is adding a job to a workflow they already have).
 *
 * NO `permissions:` BLOCK ADDED. `action.yml`'s own docs state the report always lands in the job
 * summary regardless of permissions; only the optional PR-comment step needs `pull-requests: write`, and
 * #494's acceptance is "produces a report", not "posts a comment" -- adding a permission the README
 * never mentions would be exactly the kind of help this gate exists to refuse.
 *
 * #558: `needs: [check-pin]` IS INSERTED INTO THE EXTRACTED JOB, deliberately, and this is not the same
 * kind of addition rule #1 (above) forbids. That rule is about the job's own STEPS -- what a reader would
 * actually copy -- and neither `check-pin` nor this `needs:` line touches them; it is job-level
 * orchestration the generator already adds for `verify-report` below. A reader copying just the steps
 * from README still gets exactly what README shows.
 *
 * @param {string} jobsYaml
 * @returns {string}
 */
export function buildConsumerGateWorkflow(jobsYaml: string): string {
  const jobName = extractJobName(jobsYaml);
  const pinnedSha = extractPinnedSha(jobsYaml);
  const header = buildWorkflowHeader();
  const checkPin = buildCheckPinJob(pinnedSha);

  // `jobsYaml` already starts with its own "jobs:" line (README's fence is rooted there). The check-pin
  // job is spliced in right after it, and `needs: [check-pin]` right after the extracted job's own name
  // line -- both string operations, never a re-wrap of the whole block, which is the double-key bug this
  // comment exists to stop being reintroduced.
  //
  // #1256: THE SPLICE REFUSES A BLOCK IT CANNOT ANCHOR. It was `replace(/^jobs:\n/, ...)`, which succeeds
  // on zero matches, so a block that did not open with `jobs:` generated a workflow with no check-pin and
  // no error -- a caller that skipped `extractDocumentedJobsBlock`'s guard met the silent drop directly.
  if (!jobsYaml.startsWith(JOBS_ROOT)) {
    throw new Error("buildConsumerGateWorkflow: the block does not open with `jobs:`, so check-pin has "
      + `nowhere to be spliced in -- it starts ${JSON.stringify(jobsYaml.split("\n")[0])} (#796, #1256)`);
  }
  // #1304: AND THE `needs:` SPLICE REFUSES A JOB LINE IT CANNOT ANCHOR -- the second anchor in this function, with
  // the identical zero-match `replace`. `extractJobName` reads `  a11y: # gate` (valid YAML) or `  a11y: ` as the job
  // `a11y`, but the splice anchored on exactly `  a11y:` + newline, matched nothing, and generated a check-pin job
  // that nothing depended on, with no error. The anchor now takes what YAML allows after a block job key -- trailing
  // spaces and a comment -- and a line it still cannot anchor (a flow mapping on the same line) is refused.
  const jobLine = new RegExp(`^(  ${escapeRegExp(jobName)}:[ \\t]*(?:#.*)?\\n)`, "m");
  const blockWithCheckPin = `${JOBS_ROOT}${checkPin}${jobsYaml.slice(JOBS_ROOT.length)}`;
  if (!jobLine.test(blockWithCheckPin)) {
    const line = jobsYaml.split("\n").find((l) => l.startsWith(`  ${jobName}:`)) ?? `  ${jobName}:`;
    throw new Error(`buildConsumerGateWorkflow: the job line ${JSON.stringify(line)} is not a block key `
      + "(only spaces or a comment may follow its colon), so `needs: [check-pin]` has nowhere to be spliced in "
      + "and check-pin would gate nothing (#1304)");
  }
  const withCheckPin = blockWithCheckPin.replace(jobLine, `$1    needs: [check-pin]\n`);

  return `${header}\n${withCheckPin}\n${buildVerifyReportJob(jobName)}\n`;
}

/**
 * A string matched literally inside a RegExp -- a job key is YAML, and YAML allows `.`, `+` and `-` in one.
 * @param {string} text
 * @returns {string}
 */
function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The `name:`/`on:` envelope every generated workflow needs, that README's own snippet omits. */
function buildWorkflowHeader() {
  return [
    "# GENERATED by `node scripts/run.ts consumer-gate` from README.md's own Quickstart fence.",
    "# Do not edit by hand -- packages/guards/src/generate-consumer-gate.test.ts checks this file against",
    "# the document it was generated from. See scripts/generate-consumer-gate.ts's own header for why.",
    "#",
    "# #494: a CONSUMER-shaped gate. Unlike action-smoke.yml (uses: ./, repo knowledge, no checkout",
    "# needed), this workspace starts EMPTY -- no actions/checkout of a11y-witness itself -- and its steps",
    "# are exactly what README.md tells a reader to write, values substituted for a real target only.",
    "# If the documented workflow is missing something a real run needs, this fails for the identical",
    "# reason a reader's own copy would.",
    "name: consumer-gate",
    "",
    "on:",
    "  workflow_call:",
    "  workflow_dispatch:",
    "",
    "# Contents read only by default; a job that needs more names it. Not `read-all`: release.yml calls this file granting only",
    "# `contents: read` and `pull-requests: write`, and a called workflow that asks for more than its caller grants fails to start.",
    "permissions:",
    "  contents: read",
    "",
  ].join("\n");
}

/**
 * #558: a stale pin is diagnosed HERE, on ubuntu-latest, before the windows-2022 job it gates ever
 * starts -- three of five real dispatches on 2026-09-08 were red purely because the pin had not been
 * regenerated for the commit actually running, and each cost a full Windows spin-up to say so.
 *
 * NOT EXACT EQUALITY AGAINST `github.sha` -- THAT HAS THE IDENTICAL UNSATISFIABLE SHAPE `--check`'s OLD
 * sha comparison did (see this file's own top-of-file comment), just moved from commit time to dispatch
 * time. Regenerating at commit `A` bakes a pin of `A`; COMMITTING that regeneration creates commit `B`
 * (parent `A`) that CONTAINS the pin of `A` -- so the commit a dispatch actually runs at (`github.sha`)
 * is `B`, never `A`, for the identical structural reason a committed file can never equal its own HEAD.
 * Exact equality here would refuse every dispatch, forever, which is worse than the gap it replaces.
 *
 * SO: is the pin an ANCESTOR of `github.sha`, AND does the committed file still match what the generator
 * produces now (`--check`, sha aside, #3788) -- rather than "is it identical". That is
 * satisfiable by the normal regenerate-then-commit-then-dispatch sequence (the pin is the immediate
 * parent, an ancestor by definition), tolerates ordinary commits landing on any files between
 * regeneration and dispatch, and still refuses the real defect class:
 * a file left behind while the fence or the generator's output moved on. Two separate refusals, because
 * "not in this history at all" and "in this history but stale relative to a real change" need opposite
 * fixes and must not print the same word.
 *
 * `github.sha`, NOT A QUERY AGAINST `main`. `github.sha` for `workflow_dispatch` is the tip of whatever
 * ref was dispatched; under `workflow_call` (release.yml) it is the caller's own sha. Both are exactly
 * "the commit this pin should have been regenerated against" -- comparing against `main` specifically
 * would refuse a legitimate pre-merge dispatch against a feature branch whose pin was freshly
 * regenerated to ITS OWN head (used to corroborate a fix before it merges), since that commit is real
 * and correct but is not, and should not need to be, on `main`.
 *
 * THIS JOB CHECKS OUT a11y-witness ITSELF -- unlike the extracted `a11y` job below, which deliberately
 * does not (the whole point of a consumer-shaped gate). `check-pin` is generator-added infrastructure,
 * never something a reader copies from README.md, so rule #1 (nothing added the document doesn't give)
 * does not apply to it -- the same reasoning that already justifies `needs: [check-pin]` on the
 * extracted job and `verify-report` existing at all. `fetch-depth: 0` because the ancestry check
 * below needs real history, not the single-commit shallow clone `actions/checkout` defaults to.
 *
 * @param {string} pinnedSha
 * @returns {string}
 */
function buildCheckPinJob(pinnedSha: string): string {
  return [
    "  check-pin:",
    "    runs-on: ubuntu-latest",
    "    steps:",
    "      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1",
    "        with:",
    "          fetch-depth: 0",
    "      - name: Refuse a pin that is not an ancestor of the commit this run is executing at",
    "        run: |",
    `          if ! git merge-base --is-ancestor ${pinnedSha} "\${{ github.sha }}"; then`,
    `            echo "::error::consumer-gate.yml's uses: step is pinned to ${pinnedSha}, which is not an"`,
    `            echo "::error::ancestor of the commit this run is executing at, \${{ github.sha }} (ref"`,
    `            echo "::error::\${{ github.ref_name }}, \${{ github.event_name }}) -- regenerate (node"`,
    `            echo "::error::scripts/generate-consumer-gate.ts) against a commit in this history"`,
    "            exit 1",
    "          fi",
    // #3864: A PIN THAT IS AN ANCESTOR CAN STILL PREDATE A CHANGE TO WHAT IT PINS. The ancestry test above answers "is this
    // sha in the history", and a pin 11 commits behind a fix to `action.yml` is in it. The `a11y` job RUNS the Action at
    // the pin, so it then ran the pre-#3829 definition and failed with the message the fix removed, while `action-smoke`
    // (`uses: ./`) was green at the same sha. #3788 was right that a path is a poor proxy for README's CONTENT; for the
    // Action the path IS the content, because the file at the pin is what executes. So this reads `action.yml` between the
    // pin and the commit running, and only that: an edit elsewhere never re-stales the pin, and one that changes the Action
    // costs one pin-only follow-up, which is exactly the run that should not go ahead on the old definition.
    "      - name: Refuse a pin that predates a change to the Action's own definition",
    "        run: |",
    `          if ! git diff --quiet ${pinnedSha} "\${{ github.sha }}" -- ${ACTION_DEFINITION.join(" ")}; then`,
    `            echo "::error::${ACTION_DEFINITION.join(", ")} changed between the pin, ${pinnedSha}, and the commit"`,
    `            echo "::error::this run is executing at, \${{ github.sha }}: the a11y job would run the OLD Action --"`,
    `            echo "::error::regenerate (node scripts/generate-consumer-gate.ts) at a commit containing the change"`,
    `            git diff --stat ${pinnedSha} "\${{ github.sha }}" -- ${ACTION_DEFINITION.join(" ")}`,
    "            exit 1",
    "          fi",
    // #3788: THE QUESTION IS "WOULD REGENERATING CHANGE THIS FILE", NOT "DID A FILE THAT FEEDS THE GENERATOR
    // CHANGE". This step used to refuse any edit to README.md or the generator since the pin, and it re-staled
    // the pin three times (#3140, #3774, #3788) on edits that moved nothing the file is built from: #3504's was
    // prose outside the Quickstart fence. A path is only a proxy for the content, and an over-broad one cannot be
    // satisfied in one pull request, since the pin names a commit that predates the PR's own edit. `--check` asks
    // the content question directly (sha aside, #558 part 1), so a pull request that changes the fence passes by
    // regenerating in the same commit, and one that does not touch it never needs a pin-only follow-up.
    // It needs the workspace installed (the generator imports `@a11ign/screenreader-fleet`), hence the setup.
    "      - uses: pnpm/action-setup@73e46992e05b19abd31f2f3c20e0e7370d762115 # v6.1.1",
    "      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0",
    "        with: { node-version: 24, cache: pnpm }",
    "      - run: pnpm install --frozen-lockfile",
    // #3828: `--check` imports `repo-identity.ts`, which reads the project declaration through the tool and so needs
    // `$AGENT_ORG_TOOL`. On a runner nothing sets it but this step (the other workflows run it for the same reason), so
    // without it the import died with ERR_MODULE_NOT_FOUND on a host path, in the last two release runs.
    "      - name: The tool at the newest release tag, cloned for this run, so `--check` can read the project declaration",
    '        run: node scripts/agent-org-newest-tag.ts --dest="$RUNNER_TEMP/agent-org"',
    // #3828: NO `if ! ... ; then echo "does not match"` AROUND `--check`. That wrapper turned every non-zero exit, a
    // crash at import included, into a claim about the file that nothing had measured, and sent the reader to
    // regenerate, which cannot help. `--check` prints its own `STALE` line when it HAS measured a mismatch.
    "      - name: Refuse a file that no longer matches what README.md's documented workflow produces",
    "        run: node scripts/generate-consumer-gate.ts --check",
    "",
    "",
  ].join("\n");
}

/** The files the Action RUNS as defined at the pin, so a change to one after the pin makes the pin stale (#3864). */
export const ACTION_DEFINITION = ["action.yml"];

/**
 * The job the generated workflow adds beyond what README shows -- refuses rather than passing on
 * absence when the documented workflow's own job did not succeed.
 * @param {string} jobName
 * @returns {string}
 */
function buildVerifyReportJob(jobName: string): string {
  return [
    "",
    "  verify-report:",
    `    needs: [${jobName}]`,
    "    runs-on: ubuntu-latest",
    "    steps:",
    "      - name: A report must exist -- refuse rather than pass on absence",
    "        run: |",
    `          if [ "\${{ needs.${jobName}.result }}" != "success" ]; then`,
    `            echo "::error::the documented workflow's own job did not succeed (\${{ needs.${jobName}.result }}) --"`,
    "            echo \"::error::a reader following only README.md would have hit exactly this\"",
    "            exit 1",
    "          fi",
  ].join("\n");
}

/**
 * Does `action.yml` differ between two commits? `git diff --quiet` exits 1 for "yes", 0 for "no" and anything else for a question
 * git could not answer (an unknown commit, a shallow clone), which is thrown rather than read as "no".
 *
 * @param {{ from: string, to: string, cwd: string }} range
 * @returns {boolean}
 */
function actionDefinitionDiffers({ from, to, cwd }: { from: string; to: string; cwd: string; }): boolean {
  try {
    execFileSync("git", ["diff", "--quiet", from, to, "--", ...ACTION_DEFINITION], { cwd, env: sandboxGitEnv(), stdio: "pipe" });
    return false;
  } catch (caught) {
    const error = caught as Error & { status?: number; stderr?: Buffer };
    if (error.status === 1) return true;
    throw new Error(`could not compare ${ACTION_DEFINITION.join(", ")} between ${from} and ${to}: ${error.stderr?.toString().trim() || error.message}`,
      { cause: caught });
  }
}

/**
 * The pull-request-time reading of `check-pin`'s second step (#4153). Release runs that step too late: it lives in `consumer-gate.yml`,
 * which no pull request triggers, so #4089's three commits and #4102's one merged green and refused the release afterwards.
 *
 * WHAT A PULL REQUEST CAN SEE, AND WHAT IT CANNOT. The pin must be a commit already on main that contains the `action.yml` change, so a
 * pull request that changes `action.yml` can never carry a pin containing its own change: that commit does not exist until it merges.
 * So there are two cases, and only one of them can be red:
 *   - the pin predates `action.yml` on the BASE (`pin..base`): somebody already merged a change and nobody regenerated. RED, and it
 *     goes green in the regeneration pull request, whose pin is the tip of main.
 *   - the pull request's own change (`base...head`): CANNOT be red, since no pin could satisfy it. `ok` stays true and `message` says
 *     what the merge will do, which is the announcement.
 * The first case wins when both hold: a stale base is red whatever else the pull request touches.
 *
 * @param {{ pin: string, base: string, head: string, cwd?: string }} refs `base` is the branch the pull request merges into
 * @returns {{ ok: boolean, ownChange: boolean, message: string }}
 */
export function actionPinVerdict({ pin, base, head, cwd = REPO }: { pin: string; base: string; head: string; cwd?: string; }): { ok: boolean; ownChange: boolean; message: string; } {
  const files = ACTION_DEFINITION.join(", ");
  const baseSide = actionDefinitionDiffers({ from: pin, to: base, cwd });
  if (baseSide) {
    return {
      ok: false, ownChange: false,
      message: `${files} changed between the pin, ${pin}, and the base, ${base}: the a11y job would run the OLD Action -- `
        + "regenerate (node scripts/generate-consumer-gate.ts) at a commit containing the change",
    };
  }
  // From the MERGE BASE, not the base's tip: commits main gained since the branch point are not this pull request's change.
  const branchPoint = execFileSync("git", ["merge-base", base, head], { cwd, env: sandboxGitEnv(), encoding: "utf8" }).trim();
  const ownChange = actionDefinitionDiffers({ from: branchPoint, to: head, cwd });
  return {
    ok: true, ownChange,
    message: ownChange
      ? `this pull request changes ${files}, which no pin can contain until it merges: the merge will refuse the next release until `
        + "`node scripts/generate-consumer-gate.ts` is run and merged"
      : `${files} at the pin, ${pin}, is ${files} at ${base}`,
  };
}

/** The real, current commit HEAD is on -- what the generated file's `uses:` step gets pinned to. */
export function currentHeadSha() {
  return execFileSync("git", ["rev-parse", "HEAD"], { cwd: REPO, env: sandboxGitEnv(), encoding: "utf8" }).trim();
}

/**
 * The two paths a stale-pin-on-arrival can come from (#1721): `currentHeadSha` bakes `git rev-parse
 * HEAD`, which is necessarily the commit's own PARENT while that commit is being formed -- so an edit to
 * either file, landing in the SAME commit as the regenerated one, is invisible to the pin this write is
 * about to bake.
 */
const GENERATION_INPUTS = ["README.md", "scripts/generate-consumer-gate.ts"];

/** @param {string} path @returns {string | undefined} the `GENERATION_INPUTS` entry `path` names, if any */
function generationInputNamed(path: string): string | undefined {
  return GENERATION_INPUTS.find((input) => path === input || path.endsWith(`/${input}`));
}

/**
 * Refuses when `git status --porcelain -- README.md scripts/generate-consumer-gate.ts`'s own output
 * names either file as modified, staged, or untracked -- the exact shape that produced `2728c8126`'s
 * stale pin (#1721): the edit about to land in the SAME commit as the regenerated file is invisible to
 * the pin regeneration bakes, because `currentHeadSha` reads `git rev-parse HEAD`, not the tree that is
 * about to be committed.
 *
 * A pure predicate over the status text, taking it as a parameter -- the same shape
 * `refuseAnythingButJobsAtTopLevel` and `pinActionRef`'s own pattern check take -- not a second
 * `execFileSync` call buried in `main`.
 *
 * @param {string} porcelainStatus
 */
export function refuseDirtyGenerationInputs(porcelainStatus: string) {
  for (const line of porcelainStatus.split("\n")) {
    if (line.trim() === "") continue;
    // A rename/copy record's own path text is "SRC -> DST" (git's porcelain short format), never a single
    // path -- a generation input renamed AWAY (SRC) or renamed/copied IN (DST) is an uncommitted/staged
    // change to that input either way, so both sides are checked, not just the whole "SRC -> DST" string
    // against a single equality (which matches neither and let a staged rename through silently).
    const paths = line.slice(3).split(" -> ");
    const offender = paths.map(generationInputNamed).find((name) => name !== undefined);
    if (offender === undefined) continue;
    throw new Error(`${offender} has an uncommitted or staged change -- commit it separately, then regenerate `
      + "(node scripts/generate-consumer-gate.ts): the pin this write would bake is `git rev-parse HEAD`, which "
      + "cannot see an edit about to land in the same commit as the regenerated file, so writing now would ship "
      + "a pin already stale on arrival (#1721)");
  }
}

/** `GENERATION_INPUTS`' own dirtiness, read fresh at generation time -- the write path's own precondition. */
function currentGenerationInputsStatus() {
  return execFileSync("git", ["status", "--porcelain", "--", ...GENERATION_INPUTS],
    { cwd: REPO, env: sandboxGitEnv(), encoding: "utf8" });
}

/**
 * Pure end-to-end build: README text + the sha to pin -> the full generated workflow text.
 * @param {string} readmeText
 * @param {string} sha
 * @returns {string}
 */
export function generate(readmeText: string, sha: string): string {
  const jobsBlock = extractDocumentedJobsBlock(readmeText);
  const pinned = restatePinComment(pinActionRef(jobsBlock, sha));
  const targeted = substituteTarget(pinned, {
    url: "https://www.w3.org/WAI/demos/bad/before/home.html",
    task: "Find the main navigation and reach the survey.",
  });
  return buildConsumerGateWorkflow(targeted);
}

/**
 * Whether the COMMITTED file no longer matches what README.md's documented workflow generates, sha aside. The one predicate behind
 * `--check` AND `generate-consumer-gate.test.ts` (#4959), so the test a pull request meets and the step `release.yml` runs cannot
 * drift into asking different questions.
 *
 * #558: THIS USED TO ALSO REQUIRE `current === workflow` -- AN EXACT MATCH INCLUDING THE PIN -- AND
 * THAT IS STRUCTURALLY UNSATISFIABLE IN ANY COMMITTED TREE, not merely a routine staleness. Regenerate
 * at HEAD `X` and the file pins `X`; COMMIT that file and HEAD becomes the new commit `Y` (the one
 * containing the change), so the committed pin can never equal HEAD by the time anything reads it
 * back -- there is no reachable YES. Measured directly: `--check` failed on a freshly cloned `main`,
 * at `release.yml`'s own gate step, on a commit that had JUST regenerated correctly. A gate that
 * cannot pass is one people stop dispatching, so the sha half of this comparison is gone.
 *
 * The question that actually matters -- "was this pin regenerated for the commit actually running" --
 * is answered by `check-pin`, generated INTO the workflow itself (see `buildConsumerGateWorkflow`),
 * at the one moment it is answerable: dispatch, against `${{ github.sha }}`. What remains here is the
 * comparison that CAN be satisfied: does the committed file still match what README.md's documented
 * workflow produces, sha aside -- real drift (README reworded, generator changed) versus the routine
 * "HEAD moved since this was last generated" that regenerating-before-release already handles.
 * @param {string} committed
 * @param {string} generated
 */
export function consumerGateIsStale(committed: string, generated: string): boolean {
  const stripSha = (text: string) => text.replaceAll(/\b[0-9a-f]{40}\b/g, "<sha>");
  return stripSha(committed) !== stripSha(generated);
}

function main() {
  refuseUnknownFlags(["--check"], { entry: import.meta.url, command: "node scripts/generate-consumer-gate.ts" });
  const readme = readFileSync(README_PATH, "utf8");
  const workflow = generate(readme, currentHeadSha());
  if (process.argv.includes("--check")) {
    const current = existsSync(OUT) ? readFileSync(OUT, "utf8") : "";
    if (consumerGateIsStale(current, workflow)) {
      console.error(`STALE  ${OUT} does not match README.md. Run: node scripts/run.ts consumer-gate`);
      process.exitCode = 1;
      return;
    }
    console.log(`OK  ${OUT} matches README.md's documented workflow. Its sha pin will differ from HEAD `
      + "once this check itself is committed -- expected, not a drift; check-pin verifies the pin against "
      + "the commit actually running, at dispatch time.");
    return;
  }
  refuseDirtyGenerationInputs(currentGenerationInputsStatus());
  writeFileSync(OUT, workflow);
  console.log(`WROTE  ${OUT}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ? realpathSync(process.argv[1]) : "").href) main();
