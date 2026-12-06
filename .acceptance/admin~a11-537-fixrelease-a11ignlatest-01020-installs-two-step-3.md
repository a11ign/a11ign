A11-537, step 3 of 3: the CLI reaches the fleet that takes judge as a peer, so installing `a11ign` gives one judge, one evidence and one scorer. `packages/cli/package.json` depends on `@a11ign/screenreader-fleet` `^0.14.0`, where it depended on `^0.11.0`. The root and `packages/guards` stay at `^0.11.0`: a guest installs the core's root importer, so that version is the one control's `deploy-pins.json` deploys, and `.github/dependabot.yml` holds it frozen. `worker-fleet-delete.test.ts` now names the version each importer must resolve: 0.11.0 for the root and the guards, 0.14.0 for the CLI. Its positive control refuses the CLI at 0.11.0.

`cli-fleet-takes-contracts-as-peers.test.ts` reads the fleet that `packages/cli` resolves. It fails if that fleet lists a contract package (the registry consumer gate's `SINGLE_COPY`) under `dependencies`, or does not take judge as a peer. It fails on the base, naming judge under fleet 0.11.0. It also requires `packages/cli/package.json` to declare the range the lockfile resolved, so the installed copy it reads is the one consumers get. A positive control lists every contract package and must be refused naming each.

This file sits beside step 2's `.acceptance/admin~a11-537-fixrelease-a11ignlatest-01020-installs-two.md`, which is unchanged: CI reads the Acceptance only from a file the pull request adds, and step 2 already added the branch's own file name.

The last command reads the registry. It installs what the next `a11ign` release will install: the contract pins of `a11ign@next` beside the fleet range this branch's `packages/cli/package.json` declares. It then requires one installed copy each of evidence, judge and scorer. With the base range (`^0.11.0`) the same command finds two copies of evidence and exits 1.

Step 2's acceptance stays below, because step 3's release reaches `latest` only through that gate. `release-promotes-by-evidence.test.ts` covers the promotion's hold, its row, and the cases that must not install. Its import chain reaches `release-reads-qualification.ts`'s `gh`, which needs a token, but the test never runs it: every history is injected, and the row-filing step runs against a fake `gh`. Its first line (`// no-token: gh`) says so, so this job, which holds no token, runs it. `registry-consumer-gate.ts --spec=0.10.21` must refuse (exit 1) and name the evidence and judge duplicates: that refusal is what a promotion of the old range now meets.

Acceptance:

```bash
bash -c 'set -euo pipefail; pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/cli-fleet-takes-contracts-as-peers.test.ts packages/guards/src/worker-fleet-delete.test.ts packages/guards/src/registry-consumer-gate.test.ts packages/guards/src/release-promotes-by-evidence.test.ts'
bash -c 'set -euo pipefail; node scripts/registry-consumer-gate.ts --self-check'
bash -c 'set -uo pipefail; out=$(node scripts/registry-consumer-gate.ts --spec=0.10.21 2>&1); code=$?; echo "$out" | grep -E "REFUSED|registry-consumer-gate:"; test "$code" -eq 1 && echo "$out" | grep -q "\[duplicate-copy\] @a11ign/evidence:" && echo "$out" | grep -q "\[duplicate-copy\] @a11ign/judge:"'
bash -c 'set -euo pipefail; npm view @a11ign/screenreader-fleet@0.14.0 dependencies peerDependencies --json | node -e "const m=JSON.parse(require(\"fs\").readFileSync(0,\"utf8\")); if (\"@a11ign/judge\" in (m.dependencies??{}) || m.peerDependencies?.[\"@a11ign/judge\"] !== \"^0.5.12\") process.exit(1); console.log(\"fleet 0.14.0: judge is a peer, ^0.5.12\")"'
bash -c 'set -euo pipefail; range=$(node -p "require(\"./packages/cli/package.json\").dependencies[\"@a11ign/screenreader-fleet\"]"); pins=$(npm view a11ign@next dependencies --json | node -e "const d=JSON.parse(require(\"fs\").readFileSync(0,\"utf8\")); console.log([\"@a11ign/evidence\",\"@a11ign/judge\",\"@a11ign/scorer\"].map((n) => n + \"@\" + d[n]).join(\" \"))"); d=$(mktemp -d); trap "rm -rf \"\${d:?}\"" EXIT; echo "consumer: $pins @a11ign/screenreader-fleet@$range"; cd "$d"; npm init -y >/dev/null; npm i $pins "@a11ign/screenreader-fleet@$range" >/dev/null 2>&1; npm ls @a11ign/evidence @a11ign/judge @a11ign/scorer --all; paths=$(npm ls @a11ign/evidence @a11ign/judge @a11ign/scorer --all --parseable); for n in evidence judge scorer; do c=$(printf "%s\n" "$paths" | grep -c "/node_modules/@a11ign/$n\$" || true); echo "@a11ign/$n: $c installed"; test "$c" -eq 1; done'
```

Each mutation command applies one mutant the CI mutation comment reported as a survivor, runs the guard test, restores the file from a copy, and passes only when the test went red:

Mutation:

```bash
bash -c 'set -uo pipefail; f=packages/cli/package.json; d=$(mktemp -d); cp "$f" "$d/orig"; trap "cp \"\$d/orig\" $f; rm -rf \"\${d:?}\"" EXIT; sed -i "s|\"@a11ign/screenreader-fleet\": \"^0.14.0\"|\"@a11ign/screenreader-fleet\": \"\"|" "$f"; ! pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/cli-fleet-takes-contracts-as-peers.test.ts >/dev/null 2>&1'
bash -c 'set -uo pipefail; f=scripts/registry-consumer-gate.ts; d=$(mktemp -d); cp "$f" "$d/orig"; trap "cp \"\$d/orig\" $f; rm -rf \"\${d:?}\"" EXIT; sed -i "s|^export const SINGLE_COPY = \[\"@a11ign/evidence\"|export const SINGLE_COPY = [\"\"|" "$f"; ! pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/cli-fleet-takes-contracts-as-peers.test.ts >/dev/null 2>&1'
bash -c 'set -uo pipefail; f=scripts/registry-consumer-gate.ts; d=$(mktemp -d); cp "$f" "$d/orig"; trap "cp \"\$d/orig\" $f; rm -rf \"\${d:?}\"" EXIT; sed -i "s|\"@a11ign/judge\", \"@a11ign/scorer\"\];|\"@a11ign/judge\", \"\"];|" "$f"; ! pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/cli-fleet-takes-contracts-as-peers.test.ts >/dev/null 2>&1'
```
