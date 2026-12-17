---
"a11ign": patch
---

The GitHub Action now runs `@a11ign/screenreader-worker` 0.15.0, so its captures change (A11-643). Edge opens maximised and is asked for a 1920x1080 window, the most common desktop screen, where it opened a 1024x768 one. The window cannot be larger than the runner's screen, and the Action does not set it: on a `windows-2022` runner, whose screen is 1024x768, the page is not laid out 1920 wide. `windowSize` in a capture reads `1920x1080` either way, and the viewport the capture records is what the page was really given. A `forms` config's `open:` now takes effect in the Action, and `observed.focusOrder.leftOpen` leaves out a combo box, edit or tree item that was only focused (A11-601). An install from npm still gets the worker that `@a11ign/screenreader-fleet` 0.14.0 pins, 0.13.13.
