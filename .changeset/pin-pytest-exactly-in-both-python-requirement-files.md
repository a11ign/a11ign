---
---

Pins `pytest` to an exact version in `requirements-ci.txt` and `packages/scorer/requirements.txt`, and adds the guard that keeps both files exact and in step. A pip pin ships nothing to an npm consumer, so this entry is empty (A11-269).
