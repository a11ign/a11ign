import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ownVersion } from "./own-version.js";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

test("ownVersion is the a11ign package's version, whatever npm says the running project's is", () => {
  const before = process.env.npm_package_version;
  process.env.npm_package_version = "99.0.0-somebody-elses";
  try {
    assert.equal(ownVersion(), (JSON.parse(read("../package.json")) as { version: string }).version);
  } finally {
    if (before === undefined) delete process.env.npm_package_version;
    else process.env.npm_package_version = before;
  }
});

test("the EARL export names that version as the tool's", () => {
  // `cli.ts` builds the report inside a capture run, which no test here can make, so the wiring is read from the source.
  assert.match(read("./cli.ts"), /toolVersion: ownVersion\(\),/);
});
