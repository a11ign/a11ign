A11-537, step 2 of 3: `latest` cannot move to an `a11ign` the registry consumer gate refuses. `scripts/release-promote.ts` installs the exact `a11ign` candidate of a group that would `proceed`, applies `scripts/registry-consumer-gate.ts`'s decision to it, and holds the whole group with one row when anything is refused. The gate's single-copy rule now covers `@a11ign/judge` and `@a11ign/scorer` as well as `@a11ign/evidence`. ADR 0048 records the peer-dependency rule for contract packages across repositories.

`packages/guards/src/release-promotes-by-evidence.test.ts` carries the promotion's hold, its row, and the cases that must not install. Its import chain reaches `release-reads-qualification.ts`'s `gh`, which needs a token, but the test never runs it: every history is injected, and the row-filing step runs against a fake `gh`. The file says so on its first line (`// no-token: gh`), so this job, which holds no token, runs it.

The last command reads the registry: `a11ign@0.10.21` (on `next`) reaches `@a11ign/screenreader-fleet@0.11.0`, which nests a second evidence, judge and scorer, so the gate must refuse it (exit 1) and name both the evidence and the judge duplicate. That refusal is what the promotion now meets.

Acceptance:

```bash
bash -c 'set -euo pipefail; pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/registry-consumer-gate.test.ts packages/guards/src/release-promotes-by-evidence.test.ts'
bash -c 'set -euo pipefail; node scripts/registry-consumer-gate.ts --self-check'
bash -c 'set -uo pipefail; out=$(node scripts/registry-consumer-gate.ts --spec=0.10.21 2>&1); code=$?; echo "$out" | grep -E "REFUSED|registry-consumer-gate:"; test "$code" -eq 1 && echo "$out" | grep -q "\[duplicate-copy\] @a11ign/evidence:" && echo "$out" | grep -q "\[duplicate-copy\] @a11ign/judge:"'
```
