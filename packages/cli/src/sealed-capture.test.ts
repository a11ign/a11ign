// A11-955: a capture read inside a sealing modal is refused in every output. The real CLI, run against a loopback worker.
// Its own file because `cli.test.ts` reads the lab corpus, which a reviewer's checkout does not have.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { warnUnverified } from "./cli.js";

const REPO_ROOT = fileURLToPath(new URL("../../../", import.meta.url));

/** `warnUnverified` writes straight to `process.stderr`, so the write method is stubbed for one call. */
function capturedStderr(run: () => void): string {
  const original = process.stderr.write.bind(process.stderr);
  let out = "";
  process.stderr.write = ((chunk: string) => { out += chunk; return true; }) as typeof process.stderr.write;
  try {
    run();
  } finally {
    process.stderr.write = original;
  }
  return out;
}

const SEALED_PAIR = JSON.parse(readFileSync(new URL("../../evidence/src/fixtures/sealed-modal-a11-955.json", import.meta.url), "utf8")) as
  { sealed: Record<string, unknown>; unsealed: Record<string, unknown> };
const STUB_FINDING = "STUB-SCORER-RAN";

/**
 * The real CLI, against a loopback worker that answers every capture with `capture` and serves a page titled `title`.
 * The Python scorer is a stub that leaves a file behind, so "the judge was not called" is observable.
 */
async function runCli({ capture, title, args }: { capture: object; title: string; args: (dir: string, origin: string) => string[] }) {
  const dir = mkdtempSync(resolve(tmpdir(), "a11ign-sealed-"));
  const scorer = resolve(dir, "scorer.cjs");
  const scorerRan = resolve(dir, "scorer-ran");
  writeFileSync(scorer, `#!${process.execPath}
require("node:fs").writeFileSync(${JSON.stringify(scorerRan)}, "");
process.stdin.resume();
process.stdin.on("end", () => console.log(JSON.stringify({ records: [{ predictions: {}, scores: {} }], runtime: { ${JSON.stringify(STUB_FINDING)}: "1" } })));
`, { mode: 0o755 });
  writeFileSync(resolve(dir, "axe.json"), JSON.stringify({ violations: [] }));
  let captures = 0;
  const server: Server = createServer((req, res) => {
    if (req.method === "GET") {
      res.writeHead(200, { "content-type": req.url?.startsWith("/page") ? "text/html" : "application/json" });
      return void res.end(req.url?.startsWith("/page") ? `<title>${title}</title>` : JSON.stringify({ ok: true, ready: true }));
    }
    req.resume();
    req.on("end", () => {
      if (req.url === "/capture") captures += 1;
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify(capture));
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const { stdout, stderr } = await promisify(execFile)(process.execPath,
      ["--import", "tsx", resolve(REPO_ROOT, "packages/cli/src/cli.ts"), `${origin}/page`, "--worker", origin, "--no-keep", ...args(dir, origin)],
      { cwd: REPO_ROOT, env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", A11Y_PYTHON: scorer }, timeout: 60_000 });
    return { stdout, stderr, captures, scorerRan: existsSync(scorerRan), packWritten: existsSync(resolve(dir, "pack.md")) };
  } finally {
    server.closeAllConnections();
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

test("warnUnverified: a sealed page's warning names the modal", () => {
  const out = capturedStderr(() => warnUnverified("contained", "Order details", "Cookies"));
  assert.match(out, /a modal dialog \("Cookies"\) seals this page, so the screen reader could not read the page/);
});

test("a sealed capture is taken once, warned about by name, and reported as not read", async () => {
  // The title is one the dialog never says, so the old retry would have taken this three times.
  const run = await runCli({ capture: SEALED_PAIR.sealed, title: "Order details", args: () => ["--no-axe"] });
  assert.equal(run.captures, 1);
  assert.match(run.stderr, /a modal dialog \("t"\) seals this page/);
  assert.match(run.stdout, /COULD NOT READ THIS PAGE/);
  assert.match(run.stdout, /a modal dialog \("t"\) seals this page/);
  assert.doesNotMatch(run.stdout, new RegExp(`${STUB_FINDING}|finding\\(s\\):|WCAG conformance requirements`));
});

/** The sealed capture as the worker marks a modal that takes no focus (A11-1244). */
const noFocusCapture = () => ({ ...SEALED_PAIR.sealed, diagnostics: (SEALED_PAIR.sealed.diagnostics as { event?: string; entered?: boolean }[])
  .map((mark) => mark.event === "sealedModal" ? { ...mark, entered: false, sealedAfter: true } : mark) });

test("a modal that takes no focus and leaves the page sealed is taken once and reported as not read", async () => {
  const capture = noFocusCapture();
  // The fixture was recorded with `entered: true`, which is refused anyway: prove the mark was rewritten.
  assert.deepEqual(capture.diagnostics.filter((mark) => mark.event === "sealedModal").map((mark) => mark.entered), [false]);
  const run = await runCli({ capture, title: "Order details", args: () => ["--no-axe"] });
  assert.equal(run.captures, 1);
  assert.match(run.stdout, /COULD NOT READ THIS PAGE/);
  assert.match(run.stdout, /a modal dialog \("t"\) seals this page, so the screen reader could not read the page/);
  assert.doesNotMatch(run.stdout, new RegExp(STUB_FINDING));
});

const CHROME_CAPTURE = { screenReader: "NVDA", transcript: ["Image Magnify, document"], diagnostics: [] };

test("a capture that read something else is still taken three times", async () => {
  const run = await runCli({ capture: CHROME_CAPTURE, title: "Order details", args: () => ["--no-axe"] });
  assert.equal(run.captures, 3);
});

test("a capture that read something else is reported as not read", async () => {
  const run = await runCli({ capture: CHROME_CAPTURE, title: "Order details", args: () => ["--no-axe"] });
  assert.match(run.stdout, /COULD NOT READ THIS PAGE[\s\S]*does not match the page title/);
  assert.doesNotMatch(run.stdout, new RegExp(STUB_FINDING));
});

test("a capture that read the page is reported as before", async () => {
  const run = await runCli({ capture: SEALED_PAIR.unsealed, title: "Library opening hours", args: () => ["--no-axe"] });
  assert.equal(run.captures, 1);
  assert.doesNotMatch(run.stdout, /COULD NOT READ/);
  assert.match(run.stdout, new RegExp(STUB_FINDING));
  assert.match(run.stdout, /WCAG conformance requirements/);
});

test("--json for a capture that read the page still asserts in its EARL block", async () => {
  const run = await runCli({ capture: SEALED_PAIR.unsealed, title: "Library opening hours", args: () => ["--no-axe", "--json"] });
  assert.match(run.stdout, /earl:Assertion/);
});

test("--compare-axe on a sealed capture says a11ign did not run, and calls no judge", async () => {
  const run = await runCli({ capture: SEALED_PAIR.sealed, title: "Newsletter sign-up",
    args: (dir) => ["--compare-axe", "--axe-results", resolve(dir, "axe.json")] });
  assert.match(run.stdout, /a11ign did not run: a modal dialog \("t"\) seals this page/);
  assert.equal(run.scorerRan, false);
});

test("a sealed capture writes no evidence pack; --json keeps the result and marks it", async () => {
  const run = await runCli({ capture: SEALED_PAIR.sealed, title: "Newsletter sign-up",
    args: (dir) => ["--no-axe", "--json", "--evidence-pack", resolve(dir, "pack.md")] });
  assert.equal(run.packWritten, false);
  assert.match(run.stderr, /No evidence pack written/);
  const result = JSON.parse(run.stdout) as { captureVerified: boolean; captureUnverifiedReason: string; verdict: object };
  assert.equal(result.captureVerified, false);
  assert.equal(result.captureUnverifiedReason, "contained");
  assert.ok(result.verdict);
  assert.doesNotMatch(run.stdout, /earl:Assertion/);
});

test("a form config drafted from a sealed capture is warned about", async () => {
  const run = await runCli({ capture: SEALED_PAIR.sealed, title: "Newsletter sign-up", args: () => ["--no-axe", "--emit-form-config"] });
  assert.match(run.stderr, /a modal dialog \("t"\) seals this page/);
});

test("a list's roll-up does not count a page it could not read as captured", async () => {
  const run = await runCli({ capture: SEALED_PAIR.sealed, title: "Newsletter sign-up",
    args: (_dir, origin) => [`${origin}/page?second`, "--no-axe"] });
  assert.match(run.stdout, /Pages: 2 requested; 0 captured, 0 FAILED, 2 COULD NOT BE READ\./);
  assert.match(run.stdout, /COULD NOT BE READ: not a clean page/);
});
