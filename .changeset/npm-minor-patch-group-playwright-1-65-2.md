---
"a11ign": patch
---

The optional dependency ranges move to `playwright` `^1.65.2` and `@axe-core/playwright` `^4.14.1`, and the package is now built with `@rslib/core` 1.1.1, which renames helpers inside the bundle. The GitHub Action installs `@anthropic-ai/sdk` 1.17.0, so with `judge-backend: anthropic` the errors for a failed call read differently. A refused request now gives the status, the API's message, the request ID, the path and the error type, instead of the status followed by the whole response body. A connection that drops mid-answer now says `Connection error.` instead of `terminated`.
