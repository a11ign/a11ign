---
"a11ign": minor
---

A `forms` config can name `open:`, the button that shows a form, such as "Show search". It is pressed once before any field is filled, so a field behind a closed disclosure can be reached (A11-639). `--plan` names it, and an authenticated run's "What this run pressed" lists it first. It needs `@a11ign/screenreader-worker` 0.14.4 or later: an older worker ignores the key, and the run says so on stderr. A config without `open:` sends the request it always sent.
