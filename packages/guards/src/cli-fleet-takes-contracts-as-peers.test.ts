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
 * THE POSITIVE CONTROL is `contractDependencies` over a manifest shaped like fleet 0.11.0's, which it refuses, naming judge.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const { SINGLE_COPY } = await import(pathToFileURL(join(REPO_ROOT, "scripts/registry-consumer-gate.ts")).href) as { SINGLE_COPY: string[] };
const FLEET = "@a11ign/screenreader-fleet";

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

test("POSITIVE CONTROL: a fleet manifest shaped like 0.11.0's, with judge pinned under dependencies, is refused naming judge", () => {
  const fleet011: Manifest = { version: "0.11.0", dependencies: { "@a11ign/judge": "0.5.1", "@a11ign/toolchain": "0.15.0" } };
  assert.deepEqual(contractDependencies(fleet011, SINGLE_COPY), ["@a11ign/judge"]);
});
