// A WORKER THAT PREDATES `open:` IGNORES IT, AND THAT LOOKS EXACTLY LIKE THE PAGE HAVING NO SUCH FIELD (A11-639).
//
// So the run says it. The first half is the pure decision. The second runs the real CLI against a loopback worker,
// because the two claims that matter are about the run: what goes on the wire, and what reaches stderr.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { openNotHonoured } from "./open-check.js";

const SENT = { state: "error", open: "Show search" };
const RECORD = { control: "Show search", found: false, pressed: false, state: null, why: "the named control to open was not found" };
const LINE = 'form state "error": the worker did not report pressing "Show search". It predates open:, so a field behind '
  + "that control could not be reached. Update the worker.";

test("a state that named open:, answered by a capture with no record of it, is said", () => {
  assert.equal(openNotHonoured(SENT, { interaction: {} }), LINE);
  assert.equal(openNotHonoured(SENT, { interaction: { formFill: { state: "error", filled: [], submitted: false } } }), LINE);
  assert.equal(openNotHonoured(SENT, {}), LINE);
});

test("a capture that records the control says nothing more, whatever became of it", () => {
  // Not found, not pressed and pressed are all the worker having READ the key: its record says which.
  assert.equal(openNotHonoured(SENT, { interaction: { formFill: { open: RECORD } } }), null);
});

test("a state that named no open:, and a run with no forms config, say nothing", () => {
  assert.equal(openNotHonoured({ state: "error" }, { interaction: {} }), null);
  assert.equal(openNotHonoured(undefined, { interaction: {} }), null);
});

const REPO = fileURLToPath(new URL("../../../../", import.meta.url));
const CLI = resolve(REPO, "packages/cli/src/cli.ts");

const forms = (openLine: string) => `version: 1
origin: https://a.example
forms:
  - form: "Search"
${openLine}    submit: "Search"
    states:
      - state: error
        fields:
          - field: "Search the site"
            value: ""
`;

/** A loopback worker that answers every capture the same way, and keeps the `formState` each one asked for. */
async function loopbackWorker(interaction: object) {
  const asked: unknown[] = [];
  const server: Server = createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => { raw += chunk; });
    req.on("end", () => {
      const { url, formState } = JSON.parse(raw || "{}") as { url?: string; formState?: unknown };
      res.writeHead(200, { "content-type": "application/json" });
      if (!url) return void res.end(JSON.stringify({ ok: true, ready: true }));
      asked.push(formState);
      res.end(JSON.stringify({ url, screenReader: "NVDA", transcript: ["heading, level 1, Search"], structure: {}, interaction }));
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, asked,
    close: () => new Promise<void>((done) => { server.close(() => done()); server.closeAllConnections(); }) };
}

/**
 * The real CLI, to the end of one capture. `--emit-form-config` stops it before the judge, which needs a Python
 * scorer. Spawned, not `spawnSync`, because the worker it talks to lives in this process.
 */
async function runCli(config: string, interaction: object): Promise<{ stderr: string; status: number | null; asked: unknown[] }> {
  const dir = mkdtempSync(join(tmpdir(), "open-check-"));
  const worker = await loopbackWorker(interaction);
  try {
    const path = join(dir, "forms.yml");
    writeFileSync(path, config);
    const child = spawn(process.execPath, ["--import", "tsx", CLI, "https://a.example/", "--forms", path, "--worker", worker.url,
      "--no-axe", "--no-keep", "--emit-form-config"], { cwd: REPO, env: { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "" }, timeout: 60_000 });
    let stderr = "";
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.stdout.resume();
    const status = await new Promise<number | null>((done) => child.on("close", done));
    return { stderr, status, asked: worker.asked };
  } finally {
    await worker.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

/** What a run with nothing to say must not write: neither the warning, nor the `null` that stands for "no warning". */
function assertNotWarned(stderr: string): void {
  assert.doesNotMatch(stderr, /did not report pressing/);
  assert.doesNotMatch(stderr, /^null$/m);
}

test("the run sends open: to the worker, and says so when the capture that comes back ignored it", async () => {
  const out = await runCli(forms('    open: "Show search"\n'), { formFill: { state: "error", filled: [], submitted: false } });
  assert.equal(out.status, 0, out.stderr);
  assert.deepEqual(out.asked, [{ state: "error", open: "Show search", submit: "Search", fields: [{ field: "Search the site", value: "" }] }]);
  assert.ok(out.stderr.includes(LINE), out.stderr);
});

test("a capture that reports the press is not warned about", async () => {
  const reported = await runCli(forms('    open: "Show search"\n'), { formFill: { open: { ...RECORD, found: true, pressed: true, why: null } } });
  assert.equal(reported.status, 0, reported.stderr);
  assertNotWarned(reported.stderr);
});

test("a config with no open: sends what it always sent, and is not warned about", async () => {
  const plain = await runCli(forms(""), {});
  assert.equal(plain.status, 0, plain.stderr);
  assert.deepEqual(plain.asked, [{ state: "error", submit: "Search", fields: [{ field: "Search the site", value: "" }] }]);
  assertNotWarned(plain.stderr);
});
