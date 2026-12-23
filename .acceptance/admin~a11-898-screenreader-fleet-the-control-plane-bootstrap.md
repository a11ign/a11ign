The control-plane runbook no longer installs Node by hand before running the bootstrap: since screenreader-fleet#107 the script installs Node 24 itself when the host has no Node (or one older than 20), and stops when `corepack` is not on `PATH` (A11-898, step 2 of 2).

The first line fails on the base, which holds both `deb.nodesource.com` lines. The second reads the script the runbook fetches, for the Node 24 source and the `corepack` stop.

Acceptance:

```bash
bash -c '! grep -nE "deb\.nodesource\.com|NodeSource.s current" docs/control-plane-proxmox.md'
bash -c 'script=$(curl -fsSL https://raw.githubusercontent.com/a11ign/screenreader-fleet/main/src/provisioning/bootstrap-control-plane.sh) && grep -q "deb.nodesource.com/setup_24.x" <<<"$script" && grep -q "command -v corepack" <<<"$script"'
bash -c '[ "$(grep -c "^apt-get update && apt-get install -y curl$" docs/control-plane-proxmox.md)" = 2 ]'
```
