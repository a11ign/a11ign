---
"a11ign": patch
---

The GitHub Action now runs `@a11ign/screenreader-worker` 0.19.4, so its captures change (A11-696). It refuses a capture taken while a foreground shell or a foreign window holds focus and retakes it, it ends a Tab walk whose browser stops answering as `browser-lost`, and a Tab walk on the word fallback ends after one lap. The capture protocol is 28, and captures cached at 27 are not reused. An install from npm still gets the worker that `@a11ign/screenreader-fleet` pins.
