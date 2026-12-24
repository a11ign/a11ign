A11-922 (https://linear.app/a11ign/issue/A11-922/a11ign-event-tunnelservice-fails-on-every-start-both-host-files-it): the event tunnel's unit reads an exposure it can serve.

What the change does: `.agent-org/host.json` names `tickets.providers.exposure.provider` as `tailscale`. The unit is told that file, and the installed tool resolved it as `local`, so the unit refused every start and was then removed. A guard requires the provider wherever `events.tunnel` is `tailscale-funnel`.

Take the `tickets` block out and `host-exposure-named.test.ts` fails.

Acceptance:

```bash
node -e 'const h=require("./.agent-org/host.json");if(h.tickets?.providers?.exposure?.provider!=="tailscale"||h.events.tunnel!=="tailscale-funnel"||!h.gh||!h.github)throw new Error("host.json")'
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/host-exposure-named.test.ts
pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/dora-declaration.test.ts packages/guards/src/octo-sts-trusted-issuers.test.ts packages/guards/src/no-stored-github-token-readers.test.ts
bash -c 'set -euo pipefail; [ -d /home/agent/.atomaut/tool/current ] || { echo "not read: no installed tool on this machine"; exit 0; }; out=$(ATOMAUT_HOME=/home/agent/.atomaut ATOMAUT_HOST="$PWD/.agent-org/host.json" /home/agent/.local/bin/node --input-type=module -e "const m=await import(\"/home/agent/.atomaut/tool/current/src/plugins/host-exposure.ts\");console.log(JSON.stringify((await m.hostExposure()).ports()))"); echo "$out"; [ "$out" = "{\"ui\":9443,\"terminal\":9444}" ]'
pnpm run typecheck
```

**What the block shows:** the declaration names the provider and keeps `events.tunnel`, `gh` and `github`, and the guards that read it pass. On the agents host, the third command also shows the installed tool resolving the file to the served ports.

**What it does not show:** that the unit is installed and active. That happens after the merge, on the host.
