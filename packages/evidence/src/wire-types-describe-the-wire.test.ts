/**
 * THE PUBLISHED WIRE TYPES MUST DESCRIBE WHAT A CAPTURE ACTUALLY CARRIES.
 *
 * `@a11ign/evidence`'s `.` subpath is types only — it IS the published description of a capture, and
 * `public-api.test.ts` pins that the subpath resolves. Until 2026-08-29 `CaptureStructure` declared three
 * fields (`headings`, `landmarks`, `formFields`) while every real capture carries SEVEN, and
 * `CaptureInteraction` omitted `focusOrder` entirely. A consumer typing against them would have concluded
 * a capture exposes no links, graphics, lists or table cells.
 *
 * Nothing in this repo used those types, which is why it went unnoticed — they are the API for somebody
 * else. That makes it worse rather than better: the one audience who cannot check the claim is the one it
 * is written for.
 *
 * TWO CHECKS, AND THEY LIVE IN DIFFERENT PLACES. The type conformance below is `tsc`'s — `npx tsx --test`
 * strips types without checking them, so an undeclared field makes the object literal a compile error and
 * the test runner reports nothing at all. Verified by mutation: deleting `links?` from `CaptureStructure`
 * leaves this file green under tsx and fails `tsc --noEmit` with TS2353, which the pre-push hook and CI
 * both run. The first version of this file claimed the runtime lines "stop it being vacuous"; they did not,
 * and that is the defect these tests exist to catch, committed while quoting the rule against it.
 *
 * So the runtime half does the job tsc cannot: it grounds the hand-written list against a REAL capture on
 * disk, because a list I typed out is a claim about the wire and not the wire itself.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { layerFile } from "../../guards/src/layer-file.ts";
import type { CaptureStructure, CaptureInteraction, CaptureResult } from "./index.js";
import type { OracleCounts } from "./verify.js";

/** The sweep names `capture-core` writes into `structure`, and the probes it writes into `interaction`. */
// `frames` added with capture-protocol 11 — the iframe sweep. This list and the type must move
// together, which is the whole point of the test below.
const EMITTED_STRUCTURE = ["headings", "landmarks", "formFields", "links", "graphics", "lists",
  "tableCells", "frames"];
// `routeChange`, `navigatedOnSubmit` and `postSubmitNames` added architecture-audit.md §5, item 2: all
// three were on the wire (capture-core.mjs's own `CapturedInteraction` typedef already named them) while
// this published type described a capture as though they did not exist.
// `leftSite` added by #1363: the worker records where an activation took the browser off the page's site.
const EMITTED_INTERACTION = ["controls", "stateChanges", "formChanges", "postSubmitFields", "focusOrder",
  "routeChange", "navigatedOnSubmit", "postSubmitNames", "leftSite"];
// The RESULT envelope, same reason: `media`, `observed` and `environment` were all on the wire (the first
// two in capture-core.mjs's own `Capture` typedef, the third appended by every `server.mjs` response)
// while this type omitted them, which is what made `cli.ts` cast around `environment` instead of the
// published type describing it.
const EMITTED_RESULT = ["screenReader", "url", "task", "transcript", "structure", "interaction",
  "capturedAt", "diagnostics", "meta", "media", "formInputs", "observed", "dialogEvents", "cleanStart", "environment"];

test("CaptureStructure declares every sweep a capture emits", () => {
  // Compile-time: naming each key proves it is declared. An undeclared key makes this a type error, which
  // IS the assertion — `tsc` is the check, and the runtime lines below only stop it being vacuous.
  const declared: Required<CaptureStructure> = {
    headings: [], landmarks: [], formFields: [], links: [], graphics: [], lists: [], tableCells: [],
    frames: [],
  };
  assert.deepEqual(Object.keys(declared).sort(), [...EMITTED_STRUCTURE].sort(),
    "the published type and the emitted sweeps must be the same set");
});

test("CaptureInteraction declares every probe a capture emits, focusOrder included", () => {
  const declared: Required<CaptureInteraction> = {
    controls: [], stateChanges: [], formChanges: [], postSubmitFields: [], focusOrder: [],
    routeChange: {}, navigatedOnSubmit: { checked: false }, postSubmitNames: [],
    leftSite: { control: "", kind: null, phase: "sweep", from: "", to: null, evidence: "" },
  };
  assert.deepEqual(Object.keys(declared).sort(), [...EMITTED_INTERACTION].sort());
});

test("CaptureResult declares every field a capture response carries, environment included", () => {
  const declared: Required<CaptureResult> = {
    screenReader: "", url: "", task: "", transcript: [], structure: { headings: [], landmarks: [], formFields: [] },
    interaction: { controls: [], stateChanges: [], formChanges: [], postSubmitFields: [] },
    capturedAt: "", diagnostics: [], meta: {}, media: null, formInputs: null, observed: {}, dialogEvents: null,
    cleanStart: { screenReader: "new", browserProfile: "new", prepared: false, notPreparedBecause: "", startedOn: "about:blank",
      bufferRefreshed: false, preparedAgeMs: null, waitedMs: 0, seconds: {} },
    environment: {
      measuredAt: "", screenReader: "", screenReaderVersion: "", browser: "", browserVersion: "",
      guidepupVersion: "", screenReaderSettings: "", nodeVersion: "", windowsVersion: "", architecture: "",
      workerCode: "", captureProtocol: 0, provisionRevision: "",
      // #1513: the CSS viewport the page was read at, per capture. Optional on the type -- a worker before it
      // does not send them -- and named here so the published type cannot drop them without this failing tsc.
      innerWidth: 0, innerHeight: 0, devicePixelRatio: 0,
    },
  };
  assert.deepEqual(Object.keys(declared).sort(), [...EMITTED_RESULT].sort());
});

// What a `formInputs[]` entry carries: the 1.3.5 pair, 3.3.8's `pasteCancelled` (#4324) and 3.3.7's three (#4362).
const EMITTED_FORM_INPUT = ["tag", "type", "autocomplete", "pasteCancelled", "form", "required",
  "populatedFromEarlier"];

test("formInputs entries declare every key the census writes, in both published types", () => {
  // Compile-time, as above: an undeclared key in an object LITERAL is a tsc error, so each type gets its own
  // literal (assigning one typed variable to the other checks nothing, because extra keys pass). Both types
  // are named because they are declared separately and drifted apart once (#4355 typed one, #4362 the other two).
  const captured: Required<NonNullable<CaptureResult["formInputs"]>[number]> = {
    tag: "input", type: "text", autocomplete: null, pasteCancelled: false, form: 0, required: true,
    populatedFromEarlier: false,
  };
  const counted: Required<NonNullable<OracleCounts["formInputs"]>[number]> = {
    tag: "input", type: "text", autocomplete: null, pasteCancelled: false, form: 0, required: true,
    populatedFromEarlier: false,
  };
  assert.deepEqual(Object.keys(captured).sort(), [...EMITTED_FORM_INPUT].sort());
  assert.deepEqual(Object.keys(counted).sort(), [...EMITTED_FORM_INPUT].sort());
});

test("the emitted lists are not empty, so this cannot pass having declared nothing", () => {
  // The count assertion this repo puts on every discovery walk: an empty expectation would satisfy both
  // tests above in perfect silence.
  assert.ok(EMITTED_STRUCTURE.length >= 7 && EMITTED_INTERACTION.length >= 5 && EMITTED_RESULT.length >= 10);
});

test("THE EMITTED LISTS MATCH A REAL CAPTURE, not just each other", () => {
  // The runtime half. `EMITTED_STRUCTURE` is a list I typed; a capture on disk is the wire. Without this
  // the two tests above only prove the type agrees with my typing.
  //
  // Skips honestly when `runs/` is absent — CI cannot see the corpus, and a check that reports success
  // having examined nothing is how "verified" comes to mean "unexamined". Same limitation, and same
  // handling, as `verify.corpus.test.ts`.
  const root = resolve(import.meta.dirname, "../../..");
  const dir = resolve(root, "runs/real-page-corpus");
  if (!existsSync(dir)) {
    console.log("    SKIPPED — no runs/ on this machine, so the wire could not be read");
    return;
  }
  const file = readdirSync(dir).find((f) => f.endsWith(".json") && !f.includes("abstention"));
  if (!file) { console.log("    SKIPPED — runs/ present but holds no capture"); return; }
  const raw = JSON.parse(readFileSync(resolve(dir, file), "utf8")) as { capture?: unknown };
  const capture = (raw.capture ?? raw) as { structure?: object; interaction?: object };
  const onTheWire = Object.keys(capture.structure ?? {});
  const undeclared = onTheWire.filter((key) => !EMITTED_STRUCTURE.includes(key));
  assert.ok(onTheWire.length > 0,
    "#1160: if `onTheWire` is empty this assertion passes having compared nothing -- "
    + "the control belongs on the population, not on `undeclared`");
  assert.deepEqual(undeclared, [],
    `a real capture carries a structure key the published type does not name: ${undeclared.join(", ")}`);

  // Same check, `interaction` and the result envelope itself — a field this specific capture happens not
  // to carry (e.g. `routeChange`, opt-in on `probeNavigation`) is silently fine here, since the assertion
  // is one-directional: nothing on the wire may be UNDECLARED, not that every declared field must appear.
  const undeclaredInteraction = Object.keys(capture.interaction ?? {})
    .filter((key) => !EMITTED_INTERACTION.includes(key));
  assert.deepEqual(undeclaredInteraction, [],
    `a real capture carries an interaction key the published type does not name: ${undeclaredInteraction.join(", ")}`);
  const undeclaredResult = Object.keys(raw.capture ? (raw as { capture: object }).capture : raw)
    .filter((key) => !EMITTED_RESULT.includes(key));
  assert.deepEqual(undeclaredResult, [],
    `a real capture carries a top-level key the published type does not name: ${undeclaredResult.join(", ")}`);
});

/**
 * CAPTURE-CORE.MJS'S OWN JSDoc COPY, PINNED — architecture-audit.md §5, items 1/2, the second of the two
 * permanent exceptions to "one owner". `capture-core.mjs` cannot import `@a11ign/evidence`: it is
 * reachable from every PORTABLE_TREE, and its own `CapturedStructure`/`CapturedInteraction`/`Capture`
 * JSDoc typedefs are what `structure-declarations.test.ts` explicitly does not check — that file's own
 * `sources()` scans `.ts` only (`if (!entry.name.endsWith(".ts")) continue`), so a `.mjs` copy drifting
 * from this package's published types was pinned by nothing.
 *
 * So this reads capture-core.mjs as TEXT — the same pattern `probe-consent.test.ts`, `probe-chain.test.ts`
 * and `probe-forwarding.test.ts` already use for files a portable tree cannot import — and extracts each
 * typedef's field names by regex rather than importing the module.
 *
 * TWO DIFFERENT COMPARISONS, because the two typedefs are related to the published types differently:
 *   - `CapturedStructure`/`CapturedInteraction` pass through `server.mjs` UNCHANGED, so they must match
 *     `EMITTED_STRUCTURE`/`EMITTED_INTERACTION` EXACTLY.
 *   - `Capture` is what capture-core.mjs itself RETURNS; `server.mjs` adds `task` and `environment` on
 *     top of it before it reaches a client, so `Capture`'s fields need only be a SUBSET of `EMITTED_RESULT`.
 *     (`meta` is in `EMITTED_RESULT` and not in `Capture` for the same reason — nothing populates it, this
 *     package's own audit found no writer for it, and a subset check does not require it to appear.)
 */
// The layer publishes `dist/` only (#3937): the typedefs survive as the JSDoc header of `capture-core.d.mts`, and `capture-probes.mjs` is bundled into the
// `src_capture-core_mjs.mjs` chunk.
const CAPTURE_CORE_PATH = layerFile("@a11ign/screenreader-worker", "dist/capture-core.d.ts", { from: import.meta.dirname });

/** One `type Name = { ... };` block's TOP-LEVEL field names, read from `capture-core.d.ts` (#4442: 0.9.0 publishes the
 *  typedefs as TypeScript aliases, where the JSDoc `@typedef {{ ... }}` one-liners were). Only four-space-indented field
 *  lines count, so a nested object's keys are never mistaken for the type's own; a field is named by its colon anchor. */
function typedefFields(source: string, typedefName: string): string[] {
  const start = source.indexOf(`type ${typedefName} = {`);
  assert.ok(start >= 0, `type ${typedefName} = { not found in capture-core.d.ts -- the layer has moved its declarations`);
  const body = source.slice(start, source.indexOf("\n};", start));
  return [...new Set([...body.matchAll(/^ {4}([A-Za-z_$][\w$]*)\??:/gm)].map((m) => m[1]))].sort();
}

test("capture-core.d.ts's own typedefs cannot find every hop, or this test checks nothing", () => {
  assert.ok(existsSync(CAPTURE_CORE_PATH), "capture-core.d.ts has moved; update CAPTURE_CORE_PATH");
  const source = readFileSync(CAPTURE_CORE_PATH, "utf8");
  const structureFields = typedefFields(source, "CapturedStructure");
  const interactionFields = typedefFields(source, "CapturedInteraction");
  const captureFields = typedefFields(source, "Capture");
  assert.ok(structureFields.length >= 7 && interactionFields.length >= 5 && captureFields.length >= 5,
    "the regex extraction found suspiciously few fields — it is broken, not capture-core.mjs");
});

test("CapturedStructure and CapturedInteraction match the published type EXACTLY", () => {
  const source = readFileSync(CAPTURE_CORE_PATH, "utf8");
  assert.deepEqual(typedefFields(source, "CapturedStructure"), [...EMITTED_STRUCTURE].sort(),
    "capture-core.mjs's CapturedStructure typedef and @a11ign/evidence's CaptureStructure have "
    + "drifted — they pass through server.mjs unchanged and must name the same fields");
  assert.deepEqual(typedefFields(source, "CapturedInteraction"), [...EMITTED_INTERACTION].sort(),
    "capture-core.mjs's CapturedInteraction typedef and @a11ign/evidence's CaptureInteraction have "
    + "drifted — they pass through server.mjs unchanged and must name the same fields");
});

test("Capture is a SUBSET of the published CaptureResult — server.mjs adds task and environment on top", () => {
  const source = readFileSync(CAPTURE_CORE_PATH, "utf8");
  const captureFields = typedefFields(source, "Capture");
  const undeclared = captureFields.filter((field) => !EMITTED_RESULT.includes(field));
  assert.ok(captureFields.length > 0,
    "#1160: if `captureFields` is empty this assertion passes having compared nothing -- "
    + "the control belongs on the population, not on `undeclared`");
  assert.deepEqual(undeclared, [],
    "capture-core.mjs's Capture typedef carries a field @a11ign/evidence's CaptureResult does not "
    + `name: ${undeclared.join(", ")}`);
});

/**
 * #1616, done-when 3: each CHANGE ELEMENT's fields and nullability, against what the producer WRITES.
 *
 * The tests above compare top-level keys only, so an element could drop or gain a field -- or write `null` where the
 * type says `string` -- and every one of them stays green. The producer is read as TEXT, the same way the typedef tests
 * above read `capture-core.mjs`: every `interaction.stateChanges.push({ ... })` literal and the `formChanges` entry.
 *
 * TWO CHECKS AGAIN, and they live in different places. At RUNTIME this compares field names and the fields written as a
 * literal `null` with the declared element, so a producer field dropped, added or no longer null goes red under `tsx`.
 * Whether the TYPE admits `null` is `tsc`'s: the typed error entry below fails to compile without `| null`, which
 * `npx tsx --test` cannot see. That is stated in the PR as a typecheck observation, not an Acceptance red.
 */
const PROBES_PATH = layerFile("@a11ign/screenreader-worker", "dist/src_capture-core_ts.mjs", { from: import.meta.dirname });
const PURE_PATH = layerFile("@a11ign/screenreader-worker", "dist/src_capture-pure_ts.mjs", { from: import.meta.dirname });
type StateChange = CaptureInteraction["stateChanges"][number];
type FormChange = CaptureInteraction["formChanges"][number];

/** The text of the balanced `{ ... }` object literal that starts at `open`. */
function literalAt(source: string, open: number): string {
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === "{") depth++;
    else if (source[i] === "}" && --depth === 0) return source.slice(open + 1, i);
  }
  throw new Error("unbalanced object literal in capture-probes.mjs");
}

/**
 * `body`'s own top-level commas, so a part that itself contains `{}`/`()`/`[]` (a spread's conditional
 * value, #1105's `...(afterUnresolved ? { afterUnresolved: true } : {})`) is not mistaken for two parts.
 */
function topLevelParts(body: string): string[] {
  const parts: string[] = []; let depth = 0; let start = 0;
  for (let i = 0; i < body.length; i++) {
    if ("{([".includes(body[i])) depth++;
    else if ("})]".includes(body[i])) depth--;
    else if (body[i] === "," && depth === 0) { parts.push(body.slice(start, i)); start = i + 1; }
  }
  parts.push(body.slice(start));
  return parts.map((p) => p.trim()).filter(Boolean);
}

/**
 * Field names named inside a `...(cond ? { a: 1 } : { b: 2 })`-shaped spread. Such a field is written only
 * conditionally, so this reports it as WRITTEN (the type must still declare it) without asking whether it is
 * ever a literal `null` the way a direct field can be -- #1105 is the first field to arrive this way.
 */
function spreadFieldNames(part: string): string[] {
  return [...part.matchAll(/([A-Za-z_$][\w$]*)\s*:/g)].map((m) => m[1]);
}

/** Field names, and the fields written as a literal `null`, of one single-level object literal body. */
function literalFields(body: string): { keys: string[]; nulls: string[] } {
  const keys: string[] = []; const nulls: string[] = [];
  for (const part of topLevelParts(body)) {
    if (part.startsWith("...")) { keys.push(...spreadFieldNames(part)); continue; }
    const named = part.match(/^([A-Za-z_$][\w$]*)\s*:\s*([^]*)$/);
    const key = named ? named[1] : (part.match(/^[A-Za-z_$][\w$]*$/) ?? [])[0];
    assert.ok(key, `could not read a field name from "${part}" -- the producer's literal changed shape`);
    keys.push(key as string);
    if (named && named[2].trim() === "null") nulls.push(key as string);
  }
  return { keys: [...new Set(keys)].sort(), nulls: [...new Set(nulls)].sort() };
}

/** The producer's measured entry spreads `restore`, which is what `disclosureRestore` returns: a literal read
 *  of the push site cannot see those fields, so they are read from the function's own `return` literals. */
function restoreFields(source: string): string[] {
  const start = source.indexOf("function disclosureRestore(");
  assert.ok(start >= 0, "disclosureRestore has moved -- the fields it adds to a stateChanges entry are unread");
  const body = source.slice(start, source.indexOf("\n}\n", start));
  return [...body.matchAll(/return \{/g)]
    .flatMap((m) => literalFields(literalAt(body, (m.index as number) + m[0].length - 1)).keys);
}

function stateChangeSites(source: string): { keys: string[]; nulls: string[] }[] {
  return [...source.matchAll(/interaction\.stateChanges\.push\(\{/g)]
    .map((m) => literalFields(literalAt(source, (m.index as number) + m[0].length - 1)));
}

test("#1616 every stateChanges field the producer writes is declared, and so is its null case", () => {
  const probes = readFileSync(PROBES_PATH, "utf8");
  const sites = stateChangeSites(probes);
  assert.equal(sites.length, 2, "the population: the measured and the errored push sites of the installed worker's capture-core");
  assert.match(probes, /\.\.\.restore\s*\}/, "the measured entry no longer spreads `restore` -- restoreFields reads nothing real");
  const spread = restoreFields(readFileSync(PURE_PATH, "utf8"));
  assert.ok(spread.includes("restoreError"), `disclosureRestore's fields were not read: ${spread.join(", ")}`);
  const written = [...new Set([...sites.flatMap((s) => s.keys), ...spread])].sort();
  const writtenNull = [...new Set(sites.flatMap((s) => s.nulls))].sort();
  const declared: Required<StateChange> = {
    control: "", after: "", afterSource: "", error: "", restored: true, restoreError: "",
  };
  // Compile-time: the producer's own error entry must be assignable to the element. Without `| null` on `after` this
  // line fails `tsc` (TS2322) -- the type-level half of done-when 3, which `tsx` does not check.
  const erroredEntry: StateChange = {
    control: "Delivery options, button, collapsed", after: null, afterSource: "focus", restored: null,
    error: "reportFocus timed out",
  };
  const declaredNull = Object.entries(erroredEntry).filter(([, v]) => v === null).map(([k]) => k).sort();
  assert.ok(written.length > 0, "#1123: the stateChanges fields read from the producer are empty -- the extraction is blind");
  const undeclared = written.filter((key) => !Object.keys(declared).includes(key));
  assert.deepEqual(undeclared, [], `the producer writes a stateChanges field the type does not declare: ${undeclared.join(", ")}`);
  assert.deepEqual(written, Object.keys(declared).sort(), "the declared stateChanges element and the fields the producer writes differ");
  assert.deepEqual(writtenNull, declaredNull,
    `the producer writes null for [${writtenNull.join(", ")}] and the declared error entry is null for [${declaredNull.join(", ")}]`);
  assert.deepEqual(writtenNull, ["after", "restored"], "the control: the producer's error path writes both null");
});

test("A11-589: the leftOpen the worker writes on observed.focusOrder is declared", () => {
  // Compile-time: an undeclared key in this literal is a tsc error.
  const declared: NonNullable<CaptureResult["observed"]>[string] = { asked: true, leftOpen: [] };
  assert.match(readFileSync(PURE_PATH, "utf8"),
    /observed\.focusOrder = probeFocus \? \{\s*asked: true,\s*\.\.\.leftOpen \? \{\s*leftOpen/,
    "the worker no longer writes leftOpen there -- the declaration describes nothing");
  assert.ok("leftOpen" in declared);
});

test("#1616 every formChanges field the producer writes is declared, and none of them is null", () => {
  const source = readFileSync(PROBES_PATH, "utf8");
  // `[^}]*` (the check's original shape) stops at the FIRST `}`, so it cannot read a literal that itself
  // nests one -- #1105's conditional spread does exactly that. `literalAt` already reads a balanced
  // literal for `stateChangeSites` above; this walks the same way rather than re-deriving a second parser.
  const open = source.match(/const entry = \{(?=\s*control: phrase)/);
  assert.ok(open, "the formChanges entry literal (capture-probes.mjs) has moved -- this test checks nothing");
  const openIndex = (open.index as number) + open[0].length - 1;
  const body = literalAt(source, openIndex);
  const afterLiteral = source.slice(openIndex + 1 + body.length);
  assert.ok(/^\}\s*;\s*\n\s*interaction\.formChanges\.push\(entry\)/.test(afterLiteral),
    "the formChanges entry is no longer pushed right after it is built -- this test checks nothing");
  const { keys: written, nulls } = literalFields(body);
  const declared: Required<FormChange> = {
    control: "", after: "", kind: "", baselineQuiet: false, baselineWaitedMs: 0, afterUnresolved: false,
    submitted: false,
  };
  assert.ok(written.length > 0, "#1123: the formChanges fields read from the producer are empty -- the extraction is blind");
  const undeclared = written.filter((key) => !Object.keys(declared).includes(key));
  assert.deepEqual(undeclared, [], `the producer writes a formChanges field the type does not declare: ${undeclared.join(", ")}`);
  assert.deepEqual(written, Object.keys(declared).sort(), "the declared formChanges element and the fields the producer writes differ");
  assert.deepEqual(nulls, [], "the producer writes a literal null into a formChanges entry, which the type does not declare");
});

test("A11-1105: a link press that was not measured is declared -- announced null, and the failed step on observed", () => {
  // Compile-time, as above: `tsc` refuses either literal if the type stops declaring it.
  const route: NonNullable<CaptureInteraction["routeChange"]> = { announced: null, error: "not measured" };
  const entry: NonNullable<CaptureResult["observed"]>[string] = { asked: true, failed: { step: "routeChange", message: "timed out" } };
  assert.deepEqual([route.announced, entry.failed?.step], [null, "routeChange"]);
});
