import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * The version of the `a11ign` package this code is, read from its own manifest: one level up from `src/` and from `dist/` alike.
 *
 * Never `npm_package_version`, which names whatever project `npm` or `npx` was started in (a consumer's own), and is unset when the
 * Action runs the CLI with `node` (A11-882).
 */
export function ownVersion(): string {
  const manifest = join(dirname(fileURLToPath(import.meta.url)), "..", "package.json");
  return (JSON.parse(readFileSync(manifest, "utf8")) as { version: string }).version;
}
