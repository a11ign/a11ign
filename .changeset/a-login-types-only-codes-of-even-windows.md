---
"a11ign": patch
---

A login with a one-time code types only codes of even 30 s windows, and never one window twice in a run, so it no longer sends the code the worker's login sent at the same moment (A11-61). With the usual 30 s period it can wait up to about 35 s for its window (about 60 s after a code it has just typed), which the login budget does not count. The sign-in trail lists each code's window, time typed and wait.

The GitHub Action and the core run `@a11ign/screenreader-worker` 0.30.6, which types the odd windows. It also carries 0.30.2 to 0.30.5: the capture protocol is 51, so captures cached at 50 or below are taken again, and `browse-mode-not-proven` says what to try.

The worker's own wait has two costs on a capture that signs in with a `login:` block: the wait comes out of the capture's time budget (at least half is kept), so a long page can be read less far, and a failed attempt is retried only when 60 s more than it took is left.
