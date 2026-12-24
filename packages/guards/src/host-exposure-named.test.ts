// no-token: gh -- this reads the committed `.agent-org/host.json` and inline fixtures, and nothing else.
/**
 * A11-922: A HOST DECLARATION THAT ASKS FOR THE FUNNEL TUNNEL NAMES THE EXPOSURE THAT SERVES IT.
 *
 * `a11ign-event-tunnel.service` is told this file, and the tool it runs resolves a file with the old `gh`/`github` keys and no exposure block as
 * `local`, without reading the instance's host file. `local` serves on loopback only, so the unit refused every start and was then removed.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

type Declaration = { mode?: string; events?: { tunnel?: string }; tickets?: { providers?: { exposure?: { provider?: string } } } };

const HOST_FILE = fileURLToPath(new URL("../../../.agent-org/host.json", import.meta.url));
const committed = (): Declaration => JSON.parse(readFileSync(HOST_FILE, "utf8")) as Declaration;

const tunnelLacksExposure = ({ events, tickets }: Declaration): boolean =>
  events?.tunnel === "tailscale-funnel" && tickets?.providers?.exposure?.provider !== "tailscale";

/** With a `tickets` block and no `mode`, the tool reads a host with no wake ledger or org session yet as tickets-only, and drops the org's units. */
const orgModeUndeclared = ({ mode, tickets }: Declaration): boolean => tickets !== undefined && mode !== "org";

test("the committed host declaration names the exposure its event tunnel needs", () => {
  assert.equal(tunnelLacksExposure(committed()), false, "set tickets.providers.exposure.provider to tailscale in .agent-org/host.json");
});

test("control: a funnel tunnel with no exposure, or a local one, is caught, and a tunnel turned off is not", () => {
  const events = { tunnel: "tailscale-funnel" };
  assert.equal(tunnelLacksExposure({ events }), true);
  assert.equal(tunnelLacksExposure({ events, tickets: { providers: { exposure: { provider: "local" } } } }), true);
  assert.equal(tunnelLacksExposure({ events: { tunnel: "none" } }), false);
});

test("the committed host declaration stays an org host, whatever its `tickets` block suggests", () => {
  assert.equal(orgModeUndeclared(committed()), false, "set mode to org in .agent-org/host.json");
});

test("control: a `tickets` block with no mode is caught, and a declaration with neither is not", () => {
  assert.equal(orgModeUndeclared({ tickets: {} }), true);
  assert.equal(orgModeUndeclared({}), false);
});
