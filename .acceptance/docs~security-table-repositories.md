The table of repository security settings in `SECURITY.md` names the ten live public repositories of the organisation as they are on 2 January 2027: `foresay` under its new name, `nvda-speech-stream` added, and `eslint-plugin-clean-code` left out, since it moved to `hey-proxie/clean-code-lint`.

Acceptance:

```bash
grep -F '| `nvda-speech-stream` | on | on | off | off | off |' SECURITY.md
grep -F '| `foresay` | on | on | off | off | off |' SECURITY.md
```
