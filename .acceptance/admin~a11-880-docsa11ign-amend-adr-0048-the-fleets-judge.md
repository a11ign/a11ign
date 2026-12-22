Closes: none — this pull request closes no GitHub issue row; it closes the Linear ticket A11-880.

ADR 0048 no longer says that `@a11ign/screenreader-fleet` installed on its own gets `@a11ign/judge`. A dated amendment naming A11-776 records that the peer is optional from fleet 0.16.1, why, what npm and pnpm do with a present judge, and that `control` (on fleet 0.11.0) is not yet free of judge. The Decision and the Proposed status are unchanged.

Acceptance:

```bash
bash -c 'set -euo pipefail; f=$(ls docs/adr/0048-*.md); if grep -q "still gets judge" $f; then exit 1; fi; grep -q "screenreader-fleet@0.16.1. the judge peer is optional (.peerDependenciesMeta.)" $f; grep -q "installed on its own gets" $f; grep -q "no dependency but the two layers" $f'
bash -c 'set -euo pipefail; f=$(ls docs/adr/0048-*.md); grep -q "resolves to the consumer.s single copy" $f; grep -q "refused by npm (.ERESOLVE.)" $f; grep -q "pnpm reports an unmet peer but completes the install" $f; grep -q "0\.11\.0, which lists judge as a plain dependency" $f'
bash -c 'set -euo pipefail; f=$(ls docs/adr/0048-*.md); grep -q "^\*\*Amended 2026-12-22 by \[A11-776\]" $f; grep -q "^\*\*Proposed, 2026-12-05\.\*\*" $f'
```
