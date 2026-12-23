The control-plane runbook no longer asks for `corepack enable pnpm` by hand: since screenreader-fleet#108 the bootstrap gives every role the `pnpm` command (A11-899, step 2 of 2).

The first and second lines fail on the base, which holds the manual command and does not say the roles get `pnpm`. The third reads the script the runbook fetches. The fourth keeps the two commands that follow the bootstrap.

Acceptance:

```bash
bash -c '! grep -nE "corepack enable pnpm|without the .pnpm" docs/control-plane-proxmox.md'
grep -q 'Both roles install git and get the `pnpm` command' docs/control-plane-proxmox.md
bash -c 'script=$(curl -fsSL https://raw.githubusercontent.com/a11ign/screenreader-fleet/main/src/provisioning/bootstrap-control-plane.sh) && grep -qx ".SUDO corepack enable pnpm" <<<"$script"'
bash -c '[ "$(grep -cE "^pnpm run fleet.(inventory-install|control-host-install) " docs/control-plane-proxmox.md)" = 2 ]'
```
