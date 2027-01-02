---
"a11ign": patch
---

A refused one-time code that the sign-in page shows as plain text, and not as an alert, now ends the login at once as `totp-rejected`, with the remedy for it. It used to run out the login's time and end `signed-in-check-never-matched`.
