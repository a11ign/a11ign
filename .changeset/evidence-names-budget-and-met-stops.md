---
"@a11ign/evidence": patch
---

The sweep stop reasons `budget` (worker capture protocol 37) and `met` (protocol 39) are now known: `captureWasTruncated` reports them as `capped` instead of `faulted`, the report explains each in words, and `SweepStop` names them (A11-881). Both still count as incomplete. The report also explains `browseModeNotEstablished`, whose kind stays `faulted`.
