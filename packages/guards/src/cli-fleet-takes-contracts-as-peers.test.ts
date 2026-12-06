/**
 * A11-537, step 3 of 3: THE FLEET THE CLI SHIPS WITH TAKES EVERY CONTRACT PACKAGE AS A PEER (ADR 0048).
 *
 * `a11ign@0.10.20` declared `@a11ign/screenreader-fleet: ^0.11.0`. On a 0.x minor that reaches only 0.11.0, which listed
 * `@a11ign/judge` 0.5.1 under `dependencies`, so every fresh `npx a11ign` nested a second judge, and through it a second evidence
 * and scorer, beside the CLI's own (registry-consumer-gate run 47532079446). From 0.14.0 the fleet takes judge as a
 * `peerDependencies` entry, which npm installs once, beside the consumer's copy.
 *
 * This reads the fleet the way the CLI resolves it (from `packages/cli`), so it follows the lockfile: a range moved back to a
 * fleet that lists a contract package under `dependencies` fails here before it is released. The contract packages are the
 * registry consumer gate's own `SINGLE_COPY`, so the two cannot disagree about which packages must be installed once.
 *
 * The installed copy stands for what consumers get only while `packages/cli/package.json` declares the range the lockfile resolved, so that
 * agreement is asserted too: an edited range with a stale install would otherwise pass on the old fleet.
 *
 * THE POSITIVE CONTROLS are `contractDependencies` over a manifest shaped like fleet 0.11.0's, which it refuses naming judge, and over one that
 * lists every contract package, which it refuses naming each of evidence, judge and scorer.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parse } from "yaml";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const { SINGLE_COPY } = await import(pathToFileURL(join(REPO_ROOT, "scripts/registry-consumer-gate.ts")).href) as { SINGLE_COPY: string[] };
const FLEET = "@a11ign/screenreader-fleet";

type Specified = { specifier: string };
type Lockfile = { importers?: Record<string, { dependencies?: Record<string, Specified> }> };
type Manifest = { version: string; dependencies?: Record<string, string>; peerDependencies?: Record<string, string> };

/** The contract packages `manifest` would install as a copy of its own: each one under `dependencies`. */
function contractDependencies(manifest: Manifest, contracts: readonly string[]): string[] {
  return contracts.filter((name) => name in (manifest.dependencies ?? {}));
}

/**
 * The fleet's manifest where Node finds it from `packages/cli`, which is the copy a consumer of `a11ign` installs. Read by path:
 * the fleet's `exports` map does not expose `./package.json`, so `require.resolve` refuses it.
 */
function fleetAsTheCliResolvesIt(): Manifest {
  return JSON.parse(readFileSync(join(REPO_ROOT, "packages/cli/node_modules", FLEET, "package.json"), "utf8")) as Manifest;
}

test("the fleet the CLI resolves lists no contract package under dependencies, and takes judge as a peer", () => {
  const fleet = fleetAsTheCliResolvesIt();
  assert.deepEqual(contractDependencies(fleet, SINGLE_COPY), [], `${FLEET}@${fleet.version} would nest its own copy of a contract package`);
  // The fleet does use judge (its doctor resolves it), so a pass must come from the peer entry, not from judge being absent.
  assert.ok(fleet.peerDependencies?.["@a11ign/judge"], `${FLEET}@${fleet.version} does not take @a11ign/judge as a peer`);
});

test("packages/cli declares the fleet range the lockfile resolved, so the installed fleet read above is the one its consumers get", () => {
  const declared = (JSON.parse(readFileSync(join(REPO_ROOT, "packages/cli/package.json"), "utf8")) as Manifest).dependencies?.[FLEET];
  const locked = (parse(readFileSync(join(REPO_ROOT, "pnpm-lock.yaml"), "utf8")) as Lockfile).importers?.["packages/cli"]?.dependencies?.[FLEET]?.specifier;
  assert.ok(declared, `packages/cli/package.json declares no ${FLEET}`);
  assert.equal(declared, locked);
});

test("POSITIVE CONTROL: a fleet manifest shaped like 0.11.0's, with judge pinned under dependencies, is refused naming judge", () => {
  const fleet011: Manifest = { version: "0.11.0", dependencies: { "@a11ign/judge": "0.5.1", "@a11ign/toolchain": "0.15.0" } };
  assert.deepEqual(contractDependencies(fleet011, SINGLE_COPY), ["@a11ign/judge"]);
});

test("POSITIVE CONTROL: a fleet manifest listing every contract package under dependencies is refused, naming each one", () => {
  const everyContract: Manifest = { version: "0.0.1", dependencies: { "@a11ign/evidence": "0.5.0", "@a11ign/judge": "0.5.12", "@a11ign/scorer": "0.3.9", "@a11ign/toolchain": "0.15.0" } };
  assert.deepEqual(contractDependencies(everyContract, SINGLE_COPY).sort(), ["@a11ign/evidence", "@a11ign/judge", "@a11ign/scorer"]);
});
