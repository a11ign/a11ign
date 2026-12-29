---
"@a11ign/evidence": patch
"@a11ign/judge": patch
"a11ign": patch
---

2.4.1 and 2.4.2 are reported as `cantTell`, not `inapplicable`, when the capture's link press was not measured. The published capture type declares `routeChange.announced` (`null` is not measured, `""` is silence) and `observed.*.failed`.
