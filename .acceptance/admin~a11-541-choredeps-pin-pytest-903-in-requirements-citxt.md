Closes A11-541

Pins `pytest` to `9.2.0` (the newest 9.x on PyPI on 2026-12-06; GHSA-6w46-j5rx-g56g is fixed in 9.0.3) in `requirements-ci.txt` and `packages/scorer/requirements.txt`, and adds `packages/guards/src/python-requirements-pinned.test.ts`, which keeps both files exact pins, keeps the CI subset in step with the scorer file, and fails on an empty parse.

What the command proves: both files carry the same `pytest==` line, no bare `pytest` line remains, and the guard passes. The guard fails on `main`, where both files carry a bare `pytest`.

Acceptance:
grep -nE '^pytest==9\.' requirements-ci.txt packages/scorer/requirements.txt | wc -l | grep -qx 2 && ! grep -nE '^pytest$' requirements-ci.txt packages/scorer/requirements.txt && pnpm exec rstest run --config=scripts/rstest/rstest.config.ts --include packages/guards/src/python-requirements-pinned.test.ts
