The control-plane document's commands work again: the bootstrap is fetched from where it now is, the lab's corpus volume is mounted where control's plays expect it, and no command names a directory or a script the core no longer has (A11-859, step 3 of 3).

The block fails on the base: both bootstrap URLs return 404 there.

Acceptance:

```bash
set -e
doc=docs/control-plane-proxmox.md
urls="$(grep -oE 'https://raw\.githubusercontent\.com/[^ )`]+' "$doc")"
test -n "$urls"
printf '%s\n' "$urls" | while read -r url; do curl -fsS -o /dev/null "$url"; echo "200 $url"; done
if grep -nE 'packages/(control|worker-fleet)/|mp=/opt/a11y/runs' "$doc"; then exit 1; fi
test "$(grep -c '^curl -fsSL https://deb.nodesource.com/setup_24.x ' "$doc")" = 2
grep -qx 'corepack enable pnpm' "$doc"
scripts="$(curl -fsS https://raw.githubusercontent.com/a11ign/control/main/package.json)"
for name in fleet:inventory-install fleet:control-host-install fleet:discover; do
  grep -q "pnpm run $name" "$doc"
  printf '%s' "$scripts" | grep -q "\"$name\":"
  echo "control has $name"
done
curl -fsS -o /dev/null https://raw.githubusercontent.com/a11ign/control/main/ansible/install-server.yml
curl -fsS -o /dev/null https://raw.githubusercontent.com/a11ign/control/main/ansible/ssh-key.yml
```
