The screen loop's `observeScreen` (`packages/cli/src/auth/interpreter.ts`) now names an unnamed `alert` from the `StaticText` beneath it, as the CLI's `screenOf` (`packages/cli/src/cli.ts`) already did. `textUnder` moves to `interpreter.ts` and both readers import it, so the rule lives in one place. Nothing user-visible changes: the alert gains a name the loop can read, and `screenOf` keeps its behaviour.

**Shared:** the alert predicate is `isUnnamedAlert` in `interpreter.ts`, and both readers call it. Each reader keeps its own one-line `map` that names the matching nodes from `textUnder`, so a change to the naming step itself still needs both lines edited. The `THE HELPERS, through both` test catches a drift in the observed controls and headings.

**Typed values stay out:** `textUnder` never reads beneath a field (`textbox`, `searchbox`, `combobox`, `spinbutton`, `password`), whose typed value sits on a text node under it, so an alert wrapped around a field is named from its words only. Pinned by `NEGATIVE CONTROL: an unnamed alert around a field is named from its words, never from the value typed into the field`, which fails without it (the name read `Enter a valid email. typed@example.test hunter2`).

**Measured at this head:** the Acceptance command below passes, 100 tests across `interpreter.test.ts` and `screen-loop.test.ts`. `pnpm run lint` exits 0 (0 errors, 677 pre-existing warnings). `pnpm run typecheck` exits 0.

**Mutations** (each applied to the named file, run, restored byte-identical with `diff`):
- observer skips alert naming (`const named = nodes;` in `observeScreen`): 3 of 59 `interpreter.test.ts` tests fail, including `POSITIVE CONTROL: an unnamed alert is read from the text beneath it`.
- CLI reader skips alert naming (`const named = nodes;` in `screenOf`): `THE HELPERS, through both` fails (1 of 59 tests).

**Not done here (named):** this row's old Done-when 3 (released so `orchestrator` can dispatch the next wrong-code run) was dropped by the chairman on 2026-12-05 (A11-63, Decisions): releases go out per merge. The authLoop mark carries the recovered alert in `lastSeen.alerts` for a re-observed screen; the test for that is `POSITIVE CONTROL: the authLoop mark carries an alert read from the text beneath it`.

Acceptance: bash -c 'git grep -q "textUnder" -- packages/cli/src/auth/interpreter.ts && git grep -q "textUnder" -- packages/cli/src/cli.ts && pnpm exec rstest run --config scripts/rstest/rstest.config.ts --include "packages/cli/src/auth/interpreter.test.ts" --include "packages/cli/src/auth/screen-loop.test.ts"'

Closes #5704
