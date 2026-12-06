A11-544: `packages/README.md`'s table of published packages names every subpath each package exports, and the nightly doc cross-reference report now checks it. The `judge` row named four of seven subpaths; the `evidence`, `scorer` and `a11ign` rows had drifted too, so all four rows are fixed (the real tree has to report nothing). The new check is `scripts/doc-checks/package-exports.ts`, registered in `scripts/doc-cross-reference-report.ts`. `./package.json` is exempt as manifest metadata.

`packages/guards/src/doc-check-package-exports.test.ts` carries a fixture tree for each disagreement (a subpath the row lacks, a subpath the row names that is not exported, a published package with no row), the cases that must not be reported (private package, a row for a package that left the workspace, `./package.json`), the real tree reporting nothing, and the report's `CHECKS` running the check. On the base README the real-tree test fails, naming the nine undocumented subpaths.

Acceptance:

```bash
bash -c 'set -euo pipefail; node -e "const n=Object.keys(require(\"./packages/judge/package.json\").exports).length; if(n!==7) process.exit(1); console.log(n)"'
bash -c 'set -euo pipefail; for s in ./coverage ./outcomes ./act-rules; do grep "^| \`judge\`" packages/README.md | grep -qF "\`$s\`" || { echo "missing $s"; exit 1; }; done'
bash -c 'set -euo pipefail; pnpm exec rstest run --config scripts/rstest/rstest.config.ts packages/guards/src/doc-check-package-exports.test.ts'
bash -c 'set -euo pipefail; node scripts/doc-cross-reference-report.ts | grep -E "^\| package-exports \| [0-9]+ published packages. export maps \| 0 \|"'
```
