Closes: none — step 2 of 4 of A11-1248; the step 4 pull request closes it.

`docs/lab-pipeline.md` no longer says that `fleet:deploy` puts its ref on the workers. `--ref` selects the control plane's branch; the boxes get the core commit and worker release that control's `deploy-pins.json` declares. Prose only, so no test holds it: the block below checks that the old claims are gone and the pin is named.

Acceptance:

```bash
bash -c 'set -euo pipefail; f=docs/lab-pipeline.md; ! grep -nE "a11y_git_ref|ships the ref to the workers" $f; ! tr "\n" " " < $f | grep -qE "ships the ref( >)? to the workers"'
bash -c 'set -euo pipefail; f=docs/lab-pipeline.md; grep -q "does not choose what the workers run" $f; test "$(grep -c "deploy-pins.json" $f)" -ge 3'
```
