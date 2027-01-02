/**
 * WHAT A pnpm INSTALL DOES IN A WORKTREE, PINNED (#2297, child 1 of #57).
 *
 * Two facts, each of which is a way for the migration to look done and not be:
 *
 *   - A published package names a sibling it depends on as `workspace:*` (A11-882; `pnpm pack` writes the
 *     sibling's version over it). The root manifest and the peer dependencies still pin a bare version, and pnpm resolves a bare version from the REGISTRY
 *     unless `linkWorkspacePackages` is on, so an install can succeed while every `@a11ign/*` import reads a
 *     downloaded copy -- the false green this migration exists to remove. Measured 2026-09-24: with the
 *     setting off, `pnpm import` went to the registry and stopped on a 404 for the unpublished
 *     `@a11ign/documents`; a PUBLISHED package would have installed without complaint. So every internal entry in
 *     the lockfile must be a `link:`.
 *
 *   - Most worktrees on the agent host have `node_modules` as a symlink into the primary checkout, and pnpm
 *     follows it and rewrites what it points at (~21,000 entries changed in the measurement). `.pnpmfile.cjs`
 *     refuses first.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));

interface Importer { [section: string]: Record<string, { specifier: string; version: string }> | undefined }
const DEPENDENCY_SECTIONS = ["dependencies", "devDependencies", "optionalDependencies"];
/** Below this, the parse has broken rather than the repo having shrunk. It was 20 over a lockfile that held `lab` (three registry edges and the links
 * to its siblings); with the lab gone (#3505) the same parse reads 18, counted as the edges this test's own `internalEdges()` returns. */
const MIN_INTERNAL_EDGES = 15;
/** `@hey-proxie/toolchain` is counted with them: it left this repository (#3625), and its edges were `@a11ign/toolchain` until HEY-680. */
const isInternal = (name: string) => name === "a11ign" || name.startsWith("@a11ign/") || name === "@hey-proxie/toolchain";

/** Every internal dependency edge the lockfile records, as `importer -> name = version`. */
function internalEdges(): { edge: string; version: string }[] {
  const lock = parse(readFileSync(join(ROOT, "pnpm-lock.yaml"), "utf8")) as { importers: Record<string, Importer> };
  return Object.entries(lock.importers).flatMap(([importer, sections]) =>
    DEPENDENCY_SECTIONS.flatMap((section) => Object.entries(sections[section] ?? {})
      .filter(([name]) => isInternal(name))
      .map(([name, { version }]) => ({ edge: `${importer} -> ${name}`, version }))));
}

/** Packages that publish from ANOTHER repository, so the registry is where their consumers read them: `cli` takes `documents` (#3125;
 * `cli-documents-dependency.test.ts` pins that edge), the root takes `screenreader-worker` (#3447, which deleted the worker's directory;
 * `screenreader-worker-extraction.test.ts` pins the version and its integrity), and the root, `cli` and `guards` take `screenreader-fleet`
 * (#3504, which deleted the fleet's directory; `worker-fleet-delete.test.ts` pins it), and the root, `cli`, `judge` and `scorer` take `toolchain`
 * (#3625, which deleted `packages/toolchain/`; `toolchain-package.test.ts` pins the version). Named, so a package that should be a `link:` and is
 * not still fails here. */
const CONSUMED_FROM_THE_REGISTRY = [
  "packages/cli -> @a11ign/documents",
  ". -> @a11ign/screenreader-worker",
  ". -> @a11ign/screenreader-fleet",
  "packages/cli -> @a11ign/screenreader-fleet",
  "packages/guards -> @a11ign/screenreader-fleet",
  ". -> @hey-proxie/toolchain",
  "packages/cli -> @hey-proxie/toolchain",
  "packages/judge -> @hey-proxie/toolchain",
  "packages/scorer -> @hey-proxie/toolchain",
];

test("EVERY INTERNAL DEPENDENCY IN pnpm-lock.yaml IS A LINK, never a registry copy, but the named packages that left", () => {
  const edges = internalEdges();
  // The positive control for the emptiness below: a parse that found none would pass over nothing.
  assert.ok(edges.length >= MIN_INTERNAL_EDGES, `only ${edges.length} internal edges read from pnpm-lock.yaml -- the parse broke`);
  assert.deepEqual(edges.filter(({ edge, version }) => CONSUMED_FROM_THE_REGISTRY.includes(edge) !== !version.startsWith("link:")), [],
    "an @a11ign/* dependency resolved from the registry, not from packages/ -- check linkWorkspacePackages "
    + "in pnpm-workspace.yaml and that the pinned version matches the workspace package's own");
});

interface Manifest { name: string; private?: boolean; dependencies?: Record<string, string> }
const manifestsUnderPackages = (): Manifest[] => readdirSync(join(ROOT, "packages"), { withFileTypes: true })
  .map((entry) => join(ROOT, "packages", entry.name, "package.json"))
  .filter((file) => existsSync(file))
  .map((file) => JSON.parse(readFileSync(file, "utf8")) as Manifest);

// A11-882: with a bare version, the release's `pnpm deploy --legacy --prod` left each sibling outside the tree the SBOM is read from
// (`scorer` missing, `evidence` and `judge` listed as old registry copies), and `sbom-check` refused every release.
test("A PUBLISHED PACKAGE NAMES EVERY SIBLING IN `dependencies` AS workspace:*, so the release's deploy puts it in the SBOM", () => {
  const manifests = manifestsUnderPackages();
  const siblings = new Set(manifests.map(({ name }) => name));
  const edges = manifests.filter((manifest) => !manifest.private).flatMap(({ name, dependencies }) =>
    Object.entries(dependencies ?? {}).filter(([dependency]) => siblings.has(dependency)).map(([dependency, range]) => ({ edge: `${name} -> ${dependency}`, range })));
  // The positive control for the emptiness below: `a11ign` alone has three.
  assert.ok(edges.length >= 3, `only ${edges.length} sibling edges read from packages/ -- the read broke`);
  assert.deepEqual(edges.filter(({ range }) => range !== "workspace:*"), []);
});

// A11-882: `pnpm deploy --legacy --prod` lays the ROOT's production dependencies into every package's deployed tree, so the release's SBOMs
// listed packages no consumer installs: the root's older fleet release brought registry copies of `evidence` and `judge` beside the siblings.
// The root is private and every install of it takes development dependencies too, so what it needs is declared there.
test("THE ROOT DECLARES NO PRODUCTION DEPENDENCY, so no SBOM lists what only this checkout installs", () => {
  const root = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { dependencies?: object; optionalDependencies?: object; devDependencies?: object };
  assert.ok(Object.keys(root.devDependencies ?? {}).length > 0, "the root manifest was not read");
  assert.deepEqual({ ...root.dependencies, ...root.optionalDependencies }, {});
});

/** A directory holding a copy of the guard, with `node_modules` set up by `arrange`. */
function withGuardIn(arrange: (dir: string) => void): { code: number; output: string } {
  const dir = mkdtempSync(join(tmpdir(), "pnpmfile-guard-"));
  try {
    cpSync(join(ROOT, ".pnpmfile.cjs"), join(dir, ".pnpmfile.cjs"));
    arrange(dir);
    try {
      execFileSync(process.execPath, ["-e", `require(${JSON.stringify(join(dir, ".pnpmfile.cjs"))})`],
        { stdio: "pipe", encoding: "utf8" });
      return { code: 0, output: "" };
    } catch (refused) {
      const { status, stderr } = refused as { status: number; stderr: string };
      return { code: status, output: stderr };
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test(".pnpmfile.cjs REFUSES a symlinked node_modules, and names the remedy", () => {
  const { code, output } = withGuardIn((dir) => {
    const behind = join(dir, "behind");
    mkdirSync(behind);
    symlinkSync(behind, join(dir, "node_modules"));
  });
  assert.notEqual(code, 0);
  assert.match(output, /node_modules is a symlink to .*behind/);
  assert.match(output, /rm '.*node_modules'/);
});

test(".pnpmfile.cjs lets a REAL node_modules and an ABSENT one through -- the guard has a green state", () => {
  assert.equal(withGuardIn((dir) => mkdirSync(join(dir, "node_modules"))).code, 0);
  assert.equal(withGuardIn(() => undefined).code, 0);
});

test("yaml AND axe-core are hoisted to the root, because no manifest declares them", () => {
  const workspace = parse(readFileSync(join(ROOT, "pnpm-workspace.yaml"), "utf8")) as { publicHoistPattern?: string[] };
  assert.deepEqual(workspace.publicHoistPattern, ["yaml", "axe-core"]);
  // The positive control: the hoist is what makes them resolvable, so they must be in pnpm's root layout.
  const lock = readFileSync(join(ROOT, "pnpm-lock.yaml"), "utf8");
  assert.match(lock, /^ {2}yaml@2\.\d+\.\d+:/m);
  assert.match(lock, /^ {2}axe-core@\d+\.\d+\.\d+:/m);
});

test("THE WORKSPACE EXCLUDES NOTHING: no layer is laid under packages/, so every directory there is the core's own (ADR 0045 cut 9, #5087)", () => {
  const { packages } = parse(readFileSync(join(ROOT, "pnpm-workspace.yaml"), "utf8")) as { packages: string[] };
  // The positive control for the emptiness below: a workspace that listed no `packages/*` would have no exclusions to find either.
  assert.ok(packages.includes("packages/*"), "pnpm-workspace.yaml lists no packages/* -- the read broke");
  assert.deepEqual(packages.filter((entry) => entry.startsWith("!")), [],
    "an exclusion is a laid clone this checkout still expects; nothing lays one any more, so the entry hides a directory that is not the core's");
});
