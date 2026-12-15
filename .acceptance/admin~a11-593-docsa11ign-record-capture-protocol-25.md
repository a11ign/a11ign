Records capture protocol 25 (A11-589) in the docs that explain it: the version history gains the `24 → 25` section (disclosure restore, `restored`, `leftOpen`, the `foreign-window` fault, why it is a bump, the follow-ups `#112` to `#115`, worker 0.14.0), `screenreader-coverage.md` says the Tab walk is of the page as loaded and names `foreign-window`, `probe-side-effects.md` gains the second press in row 1a, `leftOpen` in row 5, row 12a for `refuseForeignWindow`, and a dated section. `docs/README.md` drops the stale "(2 → 18)" range. Docs only: no code, no release.

Acceptance:

```bash
bash -c 'set -euo pipefail
grep -q "^## 24 → 25 (2026-12-14)" docs/capture-protocol-version-history.md
grep -q "A11-589" docs/capture-protocol-version-history.md
grep -q "A11-601" docs/capture-protocol-version-history.md
grep -q "0\.14\.0" docs/capture-protocol-version-history.md
grep -q "restored" docs/screenreader-coverage.md
grep -q "leftOpen" docs/screenreader-coverage.md
grep -q "foreign-window" docs/screenreader-coverage.md
grep -q "refuseForeignWindow" docs/probe-side-effects.md
grep -q "restored" docs/probe-side-effects.md
grep -q "^| 12a |" docs/probe-side-effects.md
! grep -q "2 → 18" docs/README.md
grep -q "md#24--25-2026-12-14-" docs/screenreader-coverage.md'
```
