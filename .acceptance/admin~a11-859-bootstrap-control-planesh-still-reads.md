The control-plane document's commands work again: the bootstrap is fetched from where it now is, the lab's corpus volume is mounted where control's plays expect it, and no command names a directory or a script the core no longer has (A11-859, step 3 of 3).

The first line fails on the base: both bootstrap URLs return 404 there.

The last line only reads text. It writes `fleet.` for the script names' `fleet` prefix so that the acceptance runner does not take a search for a name as a run of that command.

Acceptance:

```bash
bash -c 'urls=$(grep -oE "https://raw\.githubusercontent\.com/[^ )]+/bootstrap-control-plane\.sh" docs/control-plane-proxmox.md) || exit 1; for url in $urls; do curl -fsS -o /dev/null "$url" || exit 1; done'
bash -c '! grep -nE "packages/(control|worker-fleet)/|mp=/opt/a11y/runs" docs/control-plane-proxmox.md'
bash -c '[ "$(grep -c "^curl -fsSL https://deb.nodesource.com/setup_24.x " docs/control-plane-proxmox.md)" = 2 ]'
grep -qx 'corepack enable pnpm' docs/control-plane-proxmox.md
curl -fsS -o /dev/null https://raw.githubusercontent.com/a11ign/control/main/ansible/install-server.yml
curl -fsS -o /dev/null https://raw.githubusercontent.com/a11ign/control/main/ansible/ssh-key.yml
bash -c 'scripts=$(curl -fsS https://raw.githubusercontent.com/a11ign/control/main/package.json) || exit 1; for name in inventory-install control-host-install discover; do grep -q "^pnpm run fleet.$name " docs/control-plane-proxmox.md && grep -q "\"fleet.$name\":" <<<"$scripts" || exit 1; done'
```
