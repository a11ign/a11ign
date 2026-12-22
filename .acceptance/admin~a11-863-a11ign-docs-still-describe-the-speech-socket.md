Closes: none — this pull request closes no GitHub issue row; it closes the Linear ticket A11-863.

The NVDA runbook and the incident notes describe how `screenreader-worker` 0.26.0 (guidepup 0.41.1) recovers a mute NVDA: the worker hosts the relay, an open port 6837 proves nothing, the probe is spoken and a mute NVDA is restarted once. The socket rebuild is kept as dated history. The README, docs index, getting-started guide and worker issue template no longer call a failed start a version mismatch.

Acceptance:

```bash
bash -c 'set -euo pipefail; f=docs/nvda-worker-runbook.md; for h in "### The speech channel is a socket, and a dead one looks exactly like a healthy NVDA" "### What degrades is NVDA'"'"'s speech channel, not the VM — and it fails on a survival curve" "## \`nvda.start failed: NVDA is not supported\`"; do grep -qxF "$h" $f || { echo "missing heading: $h"; exit 1; }; done; grep -q "Wait for the condition, never \`sleep\` a duration" docs/nvda-behavior-incidents.md'
bash -c 'set -euo pipefail; f=docs/nvda-worker-runbook.md; grep -q "nvda.start failed: NVDA cannot be started" $f; sed -n "/^### The speech channel is a socket/,/The incident, on guidepup/p" $f | grep -q "0\.26\.0.*0\.41\.1"'
bash -c 'set -euo pipefail; ! grep -nE "now rebuilds the socket first|the worker probes NVDA.s port before reusing it|still holding port 6837" docs/nvda-worker-runbook.md'
bash -c 'set -euo pipefail; grep -q "nvda.start timed out after 60000ms" docs/nvda-worker-runbook.md; ! grep -nE "usually means a version mismatch|Almost always a \*\*version mismatch" README.md docs/README.md docs/getting-started.md .github/ISSUE_TEMPLATE/worker-problem.md'
```
