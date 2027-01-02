// A11-882, the condition on its decision: A PUBLISHED PACKAGE NEVER CONTAINS `workspace:`.
//
// The published packages name their siblings as `workspace:*` so the release's SBOM holds them. pnpm writes the sibling's version over it
// while it packs, and npm cannot install a manifest where it did not. So this packs every publishable package the way the release does
// (`changeset publish` runs `pnpm publish`) and reads the manifest OUT OF THE TARBALL, on every pull request: a tree-wide guard.
// `gate:isolation` refuses the same thing at release time only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { declareTreeWideGuard } from "@hey-proxie/toolchain/lib/tree-wide-guard";
import { pnpmCliInvocation } from "../../../scripts/npm-cli-executable.ts";

declareTreeWideGuard();

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const DEPENDENCY_FIELDS = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"] as const;

type Manifest = { name: string; version: string; private?: boolean } & Partial<Record<(typeof DEPENDENCY_FIELDS)[number], Record<string, string>>>;

const readManifest = (dir: string) => JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as Manifest;

const publishable = readdirSync(join(ROOT, "packages"), { withFileTypes: true })
  .map((entry) => join(ROOT, "packages", entry.name))
  .filter((dir) => existsSync(join(dir, "package.json")))
  .map((dir) => ({ dir, source: readManifest(dir) }))
  .filter(({ source }) => !source.private);

/** The manifest a consumer receives. No lifecycle script runs: `pack` rewrites the manifest without one, and a build is another test's. */
function packedManifest(dir: string): Manifest {
  const out = mkdtempSync(join(tmpdir(), "packed-manifest-"));
  try {
    const { command, args } = pnpmCliInvocation(["pack", "--pack-destination", out]);
    execFileSync(command, args, { cwd: dir, stdio: "pipe", env: { ...process.env, npm_config_ignore_scripts: "true" } });
    const [tarball] = readdirSync(out);
    return JSON.parse(execFileSync("tar", ["-xzOf", join(out, tarball), "package/package.json"], { encoding: "utf8" })) as Manifest;
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

/** Every entry of a manifest still spelled with the `workspace:` protocol, in whichever field. */
const workspaceEntries = (manifest: Manifest): string[] => DEPENDENCY_FIELDS.flatMap((field) =>
  Object.entries(manifest[field] ?? {}).filter(([, range]) => range.startsWith("workspace:")).map(([name, range]) => `${manifest.name} ${field}.${name}: ${range}`));

test("NO PACKED MANIFEST CONTAINS workspace:, and each sibling it names is at the sibling's own version", () => {
  const versions = new Map(publishable.map(({ source }) => [source.name, source.version]));
  // The positive control for the emptiness below: the SOURCE manifests do hold the protocol, so a pack had something to rewrite.
  assert.ok(publishable.flatMap(({ source }) => workspaceEntries(source)).length >= 3, "no source manifest says workspace: -- this reads nothing");

  const packed = publishable.map(({ dir, source }) => ({ source, manifest: packedManifest(dir) }));
  assert.deepEqual(packed.flatMap(({ manifest }) => workspaceEntries(manifest)), []);
  const siblingRanges = packed.flatMap(({ source, manifest }) => Object.entries(source.dependencies ?? {})
    .filter(([name]) => versions.has(name)).map(([name]) => ({ edge: `${source.name} -> ${name}`, range: manifest.dependencies?.[name] })));
  assert.deepEqual(siblingRanges.filter(({ edge, range }) => range !== versions.get(edge.split(" -> ")[1])), []);
});

test("CONTROL: a manifest that kept the protocol is named, in whichever field", () => {
  assert.deepEqual(workspaceEntries({ name: "x", version: "1.0.0", dependencies: { a: "1.0.0" }, peerDependencies: { b: "workspace:*" } }),
    ["x peerDependencies.b: workspace:*"]);
});
