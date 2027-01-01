/**
 * A11-1214: EVERY UNIT THAT UPDATES ITS CHECKOUT NAMES THE LAUNCHER THE HOST HAS.
 *
 * The update is `-`-prefixed, so a launcher that is not there fails nothing: the unit runs whatever the checkout already holds
 * and nothing says so. A11-1107 fixed one unit and left four, so this reads every service in the directory.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const UNITS_DIR = fileURLToPath(new URL("../../../.agent-org/units/", import.meta.url));
const UPDATE_LINE = "ExecStartPre=-%h/.local/bin/atomaut primary:update";

/** Each service's directive lines, comments dropped. */
const services = readdirSync(UNITS_DIR)
  .filter((name) => name.endsWith(".service"))
  .map((name) => ({
    name,
    directives: readFileSync(`${UNITS_DIR}${name}`, "utf8")
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => !line.startsWith("#")),
  }));

test("every directive that runs primary:update is exactly the atomaut line", () => {
  for (const { name, directives } of services) {
    for (const directive of directives.filter((line) => line.includes("primary:update"))) {
      assert.equal(directive, UPDATE_LINE, name);
    }
  }
});

test("the units that update their checkout are exactly these five", () => {
  const updating = services.filter(({ directives }) => directives.includes(UPDATE_LINE)).map(({ name }) => name);
  assert.deepEqual(updating.sort(), [
    "a11ign-corpus-release-nightly.service",
    "a11ign-fleet-watch.service",
    "a11ign-lab-watch.service",
    "a11ign-token-cost-weekly.service",
    "a11ign-weekly-review.service",
  ]);
});

test("no directive names the agent-org launcher, which the host no longer has", () => {
  const stale = services.filter(({ directives }) => directives.some((line) => line.includes(".local/bin/agent-org")));
  assert.deepEqual(stale.map(({ name }) => name), []);
});
