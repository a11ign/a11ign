Brings `docs/probe-side-effects.md` rows 3, 5, 6, 11 and 12 into step with the probe code in `@a11ign/screenreader-worker` 0.14.0: the focus walks call `resetFocusToDocumentStart`, `probeDialogEscape` restores browse mode, and the rows are in call order (12, 12a, 11). Rows 1a and 4, the DOM focus line of the state table, the file's title and the `docs/README.md` index line are corrected with them. The history sections keep their text and gain four dated status lines. It also records that `blur()` does not move where the next `Tab` starts. Docs only: no code, no release.

Acceptance:

```bash
bash -c 'set -euo pipefail
doc=docs/probe-side-effects.md
core=node_modules/@a11ign/screenreader-worker/dist/src_capture-core_ts.mjs
row() { grep -E "^\| $1 \|" "$doc"; }
line() { grep -n "$1" "$2" | cut -d: -f1; }
for n in 3 5; do row "$n" | grep -q "resetFocusToDocumentStart"; row "$n" | grep -q "where .Tab. starts"; done
! grep -qE "never blurs DOM focus first|the SAME gap" "$doc" || exit 1
test "$(grep -c "await resetFocusToDocumentStart()" "$core")" -ge 3
row 6 | grep -q "restoreBrowseMode(\"dialogEscape\")"
! grep -q "no .restoreBrowseMode. call at all" "$doc" || exit 1
grep -q "restoreBrowseMode(\"dialogEscape\"" "$core"
test "$(line "^| 12 |" "$doc")" -lt "$(line "^| 12a |" "$doc")"
test "$(line "^| 12a |" "$doc")" -lt "$(line "^| 11 |" "$doc")"
test "$(line "await crossCheckAgainstElementsList(" "$core")" -lt "$(line "await refuseForeignWindow(" "$core")"
test "$(line "await refuseForeignWindow(" "$core")" -lt "$(line "await probeRouteChange(" "$core")"
! grep -q "this ticket does not re-order them" "$doc" || exit 1
! grep -q "ONLY inside .probeFocusReveal." "$doc" || exit 1
! row 1a | grep -q "only .probeFocusReveal. self-protects" || exit 1
test "$(grep -c "^\*\*Status, A11-638" "$doc")" -eq 4
grep -q "^### The blur and the Tab start (A11-638" "$doc"
! head -1 "$doc" | grep -q "capture-probes.mjs" || exit 1
! grep "probe-side-effects.md" docs/README.md | grep -q "capture-probes.mjs" || exit 1'
```
