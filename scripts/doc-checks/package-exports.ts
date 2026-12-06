// @ts-check
// DOC CROSS-REFERENCE CHECK (A11-544): `packages/README.md`'s published-split table is a claim about each package's
// `exports` map, and nothing kept it true -- the `judge` row named four of seven subpaths. This reads both sides: every
// subpath a published package exports is named in its row, and every subpath a row names is exported.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

export const README_PATH = "packages/README.md";

/** The published split's table header. The private-package table below it is a different claim and is not read. */
const PUBLISHED_HEADER = /^\|\s*package\s*\|\s*new scope\s*\|\s*licen[cs]e\s*\|\s*contents\s*\|$/;

/** Manifest metadata a CLI exports by convention. It is not an API entry point, so a row need not name it. */
export const METADATA_SUBPATH = "./package.json";

/** A code span that is a whole subpath: `.`, `./verify`. `.mjs` and `./dist/x.mjs`-style prose do not match. */
const SUBPATH_SPAN = /^\.(\/[A-Za-z0-9._*-]+)*$/;

export type PackageRow = { first: string, subpaths: string[] };
export type PublishedPackage = { dir: string, name: string, subpaths: string[] };

/** @param {string} cell @returns {string[]} the text of every code span in the cell */
function codeSpans(cell: string): string[] {
  return [...cell.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
}

/**
 * Every subpath-shaped code span in a row's text. Prose such as `.mjs` ships verbatim is not a subpath.
 * @param {string} text @returns {string[]}
 */
export function subpathsNamed(text: string): string[] {
  return codeSpans(text).filter((span) => SUBPATH_SPAN.test(span));
}

/** @param {string} row @returns {string | undefined} the first code span of the row's first cell: the package it describes */
function packageNamed(row: string): string | undefined {
  const firstCell = row.split("|")[1] ?? "";
  return codeSpans(firstCell)[0];
}

/**
 * Parses the published split's rows: the first code span of the first cell names the package, and the code spans of
 * the whole row name its subpaths. Table-row parsing, not a general markdown parser, because a general parser hides a
 * shape change instead of failing. Reading stops at the first line after the table that is not a row.
 * @param {string} readmeSource @returns {PackageRow[]}
 */
export function publishedRows(readmeSource: string): PackageRow[] {
  const rows: PackageRow[] = [];
  let inTable = false;
  for (const line of readmeSource.split("\n")) {
    if (PUBLISHED_HEADER.test(line.trim())) { inTable = true; continue; }
    if (!inTable) continue;
    if (!line.startsWith("|")) break;
    const first = packageNamed(line);
    if (first) rows.push({ first, subpaths: subpathsNamed(line) });
  }
  return rows;
}

/** @param {string} root @returns {string} the README, or "" when there is none */
export function readmeSource(root: string): string {
  const path = resolve(root, README_PATH);
  return existsSync(path) ? readFileSync(path, "utf8") : "";
}

/**
 * The subpaths an `exports` field declares. A string, or a map of conditions with no `.`-keys (`import`, `default`),
 * is Node's shorthand for the root subpath alone; reading its keys as subpaths would report `default` as one.
 * @param {unknown} exportsField @returns {string[] | undefined} undefined when the manifest exports nothing
 */
export function subpathsExported(exportsField: unknown): string[] | undefined {
  if (typeof exportsField === "string") return ["."];
  if (typeof exportsField !== "object" || exportsField === null) return undefined;
  const keys = Object.keys(exportsField);
  return keys.some((key) => key.startsWith(".")) ? keys : ["."];
}

/**
 * Every workspace package that is not private and has an object `exports` map.
 * @param {string} root @returns {PublishedPackage[]}
 */
export function publishedPackages(root: string): PublishedPackage[] {
  const packagesDir = resolve(root, "packages");
  if (!existsSync(packagesDir)) return [];
  const found: PublishedPackage[] = [];
  for (const dir of readdirSync(packagesDir).sort()) {
    const manifestPath = join(packagesDir, dir, "package.json");
    if (!existsSync(manifestPath)) continue;
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    const subpaths = subpathsExported(manifest.exports);
    if (manifest.private === true || !subpaths) continue;
    found.push({ dir, name: manifest.name, subpaths });
  }
  return found;
}

/** @param {PackageRow[]} rows @param {PublishedPackage} pkg @returns {PackageRow | undefined} */
function rowOf(rows: PackageRow[], pkg: PublishedPackage): PackageRow | undefined {
  return rows.find((row) => row.first === pkg.dir || row.first === pkg.name);
}

/**
 * The disagreements between one published package's export map and its row.
 * @param {PublishedPackage} pkg @param {PackageRow | undefined} row @returns {import("./check-result.ts").Disagreement[]}
 */
export function disagreementsOf(pkg: PublishedPackage, row: PackageRow | undefined): import("./check-result.ts").Disagreement[] {
  const manifest = `packages/${pkg.dir}/package.json`;
  if (!row) {
    return [{ where: README_PATH, reference: pkg.dir,
      why: `${manifest} is published and the table of published packages has no row for it` }];
  }
  const where = `${README_PATH} (\`${row.first}\` row)`;
  const unnamed = pkg.subpaths.filter((s) => s !== METADATA_SUBPATH && !row.subpaths.includes(s));
  const unexported = row.subpaths.filter((s) => !pkg.subpaths.includes(s));
  return [
    ...unnamed.map((s) => ({ where, reference: s, why: `exported by ${manifest} and not named in its row` })),
    ...unexported.map((s) => ({ where, reference: s, why: `named in its row and not exported by ${manifest}` })),
  ];
}

/** @param {string} root @returns {import("./check-result.ts").CheckResult} */
export function check(root: string): import("./check-result.ts").CheckResult {
  const rows = publishedRows(readmeSource(root));
  const packages = publishedPackages(root);
  // A row whose package has no manifest in the tree left the workspace; its row says so, and is not read.
  return {
    examined: packages.length,
    unit: "published packages' export maps",
    disagreements: packages.flatMap((pkg) => disagreementsOf(pkg, rowOf(rows, pkg))),
  };
}
