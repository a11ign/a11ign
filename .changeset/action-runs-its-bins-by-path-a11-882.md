---
"a11ign": patch
---

The GitHub Action sets up NVDA again on its default Node, 24: it runs its installer and its own scripts by path instead of through `npx`, which on npm 11 looked for them in the wrong folder.
