The acceptance file that `consumer-gate-pin.yml` writes fails when the committed pin is stale, so a review of the repair can see the pin guarded.

Acceptance:
grep -qF 'git diff --quiet "\$pin" HEAD -- action.yml' .github/workflows/consumer-gate-pin.yml
pnpm exec rstest run --config=scripts/rstest/rstest.config.ts --include packages/guards/src/consumer-gate-pin-needed.test.ts --include packages/guards/src/generate-consumer-gate.test.ts
