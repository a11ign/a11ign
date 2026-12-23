Regenerates `consumer-gate.yml`'s pin to the commit that last changed `action.yml`. Written by `consumer-gate-pin.yml` (#4331, #5212); the file is generated, never edited by hand.

Acceptance:
pnpm exec rstest run --config=scripts/rstest/rstest.config.ts --include packages/guards/src/generate-consumer-gate.test.ts
bash -c 'pin="$(grep -oE "a11ign/a11ign@[0-9a-f]{40}" .github/workflows/consumer-gate.yml | cut -d@ -f2)"; git cat-file -e "$pin" 2>/dev/null || git fetch -q --no-write-fetch-head --depth=1 origin "$pin"; git diff --quiet "$pin" HEAD -- action.yml'
