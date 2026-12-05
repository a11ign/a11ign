Closes A11-517

`dependency-pr-body.yml` knew two title shapes, one package (`deps: bump <pkg> from <x> to <y>`) and a group (`deps: bump the <group> group ... with <n> updates`). Dependabot titled a single update inside a group as `deps: bump transformers from 5.23.0 to 5.24.0 in /packages/scorer in the pip-minor-and-patch group across 1 directory` (a11ign#5747), which matched neither, so no `Acceptance:` fragment was written and `gate` failed. A third pattern, `group_single_title_pattern`, now routes that shape into the existing group path: the title's package and versions are not trusted, each update is read from the pip requirements diff, and the PR is declared only when every update is a minor or patch move. Majors, files outside the requirements files, owned paths and the no-checkout rules are unchanged.

What the command proves: the exact #5747 title over the `transformers 5.23.0 -> 5.24.0` diff gets the fixed fragment; its other spellings (no directory, `Bump`, plural directories) are read the same way; the same title over a major move, over a minor title whose diff holds a major, over a `package.json` or the lockfile, and over an owned path writes nothing; look-alike titles are still refused; every existing single-package and group case still holds.

Acceptance:
pnpm exec rstest run --config=scripts/rstest/rstest.config.ts --include packages/guards/src/dependency-pr-body.test.ts --include packages/guards/src/dependency-pr-body-title.test.ts
