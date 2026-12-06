---
---

Pins `pytest` to an exact version in `requirements-ci.txt` and `packages/scorer/requirements.txt`, and adds the guard that keeps both files exact and in step. The empty entry follows A11-269, which treats a moved pip pin as empty; note that `@a11ign/scorer` lists `requirements.txt` in its `files`, so its next release carries the test-runner pin.
