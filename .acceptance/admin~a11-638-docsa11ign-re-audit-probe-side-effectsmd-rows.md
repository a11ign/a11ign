Brings `docs/probe-side-effects.md` rows 3, 5, 6, 11 and 12 into step with the probe code in `@a11ign/screenreader-worker` 0.14.0: the focus walks call `resetFocusToDocumentStart`, `probeDialogEscape` restores browse mode, and the rows are in call order (12, 12a, 11). Rows 1a and 4, the DOM focus line of the state table, the file's title and the `docs/README.md` index line are corrected with them. The history sections keep their text and gain four dated status lines. It also records that `blur()` alone does not move where Chromium's next `Tab` starts, and that this is not settled under NVDA. Docs only: no code, no release.

Acceptance:

```bash
bash -c 'set -euo pipefail
doc=docs/probe-side-effects.md
core=node_modules/@a11ign/screenreader-worker/dist/src_capture-core_ts.mjs
row() { grep -E "^\| $1 \|" "$doc"; }
line() { grep -n "$1" "$2" | cut -d: -f1; }
body() { awk "/^async function (capture_probes_)?$1\(/,/^}/" "$core"; }
status() { grep -A7 "^\*\*Status, A11-638" "$doc"; }
for n in 1a 3 4 5; do row "$n" | grep -c "not settled" >/dev/null; done
for n in 3 5; do row "$n" | grep -c "YES at the start" >/dev/null; done
for f in probeFocusContext probeFocusReveal probeFocusOrder; do body "$f" | grep -c "await resetFocusToDocumentStart()" >/dev/null; done
! grep -qE "never blurs DOM focus first|the SAME gap" "$doc" || exit 1
row 6 | grep -c "restoreBrowseMode(\"dialogEscape\")" >/dev/null
! grep -q "no .restoreBrowseMode. call at all" "$doc" || exit 1
body probeDialogEscape | grep -A1 "finally *{" | grep -c "restoreBrowseMode(\"dialogEscape\"" >/dev/null
test "$(line "^| 12 |" "$doc")" -lt "$(line "^| 12a |" "$doc")"
test "$(line "^| 12a |" "$doc")" -lt "$(line "^| 11 |" "$doc")"
test "$(line "await crossCheckAgainstElementsList(" "$core")" -lt "$(line "await refuseForeignWindow(" "$core")"
test "$(line "await refuseForeignWindow(" "$core")" -lt "$(line "await probeRouteChange(" "$core")"
! grep -q "this ticket does not re-order them" "$doc" || exit 1
! grep -q "ONLY inside .probeFocusReveal." "$doc" || exit 1
! grep -q "only .probeFocusReveal. self-protects" "$doc" || exit 1
grep -q "Control+Home. (.anchorToTop.)" "$doc"
body anchorToTop | grep -c "Control+Home" >/dev/null
test "$(grep -c "^\*\*Status, A11-638" "$doc")" -eq 4
status | grep -c "call .resetFocusToDocumentStart." >/dev/null
status | grep -c "before their walk" >/dev/null
status | grep -c "so a route change no longer reaches it" >/dev/null
status | grep -c "both changes below have landed" >/dev/null
grep -q "^### The blur and the Tab start (A11-638" "$doc"
grep -q "^\*\*Not settled under NVDA" "$doc"
grep -q "its own next .Tab. carries on from there" "$doc"
! grep -q "neither one inherits" "$doc" || exit 1
head -1 "$doc" | grep -c "capture-probes.ts" >/dev/null
grep "probe-side-effects.md" docs/README.md | grep -c "capture-probes.ts" >/dev/null'
```
