# Architecture decision records

One file per decision, numbered in the order it was taken. An ADR records **what was decided, what it cost,
and what would falsify it** — so a future reader can tell a considered choice from an accident, and knows
which measurement to repeat before overturning it.

Several of these were changed by later evidence. That is recorded *in the original*, as a dated update,
rather than by quietly editing the decision — a decision record that only shows the final answer cannot tell
you which arguments have already been tried.

## Index

| # | decision | status |
|---|---|---|
| [0001](./0001-capture-architecture.md) | Capture workers as network services, Windows/NVDA first | accepted; judge half substantially proven |
| [0002](./0002-layered-coverage.md) | Layered coverage — rule-based (axe-core) **plus** lived experience | proposed; axe layer shipped |
| [0003](./0003-testing-and-distribution.md) | Reproducible testing in CI, GitHub Action as primary distribution | accepted |
| [0004](./0004-package-boundaries.md) | Package boundaries and per-package public API | accepted |
| [0005](./0005-workspaces-build-and-linking.md) | npm workspaces, per-package `tsc` build, semver-range linking | accepted; **its per-package `tsc` build is superseded by [0043](./0043-one-toolchain-for-every-repository.md)** (Rslib builds) |
| [0006](./0006-naming-registry-and-licensing.md) | Naming scheme, public npm as registry, and the licence split | accepted |
| [0007](./0007-versioning-and-release.md) | Independent semver via Changesets, and the isolation gate | accepted |
| [0008](./0008-what-stays-internal.md) | What is deliberately **not** split, and what stays internal | accepted |
| [0009](./0009-dataset-tiers.md) | Split the corpus into tiers rather than making every page realistic | accepted 2026-08-06 |
| [0010](./0010-real-page-calibration-corpus.md) | A real-page calibration corpus, and why one asset unblocks three things | accepted 2026-08-08; measured 2026-08-21 |
| [0011](./0011-task-journeys.md) | Task journeys — testing what a user is trying to DO | accepted as direction, not scheduled for 1.0 |
| [0012](./0012-control-plane-split.md) | Split fleet CONTROL from the LAB, along the credential boundary | accepted |
| [0013](./0013-lab-job-control.md) | Drive long lab jobs through Ansible and systemd, not a remote shell | accepted 2026-08-21 |
| [0014](./0014-idle-workers-power-themselves-down.md) | Idle workers power themselves down, and only they may decide it | **proposed, not implemented** — the wake gate passed; the power draw is unmeasured |
| [0015](./0015-one-defect-per-page-taught-the-scorer-to-veto.md) | One defect per page taught every head to veto on other criteria's evidence | accepted 2026-08-22 |
| [0016](./0016-publishing-the-screen-reader-evidence.md) | Publish the screen-reader evidence, not the pages, and not the synthetic corpus | accepted 2026-08-23 |
| [0017](./0017-the-rule-reports-the-criterion-it-already-decides.md) | A rule that decides evidence must report every criterion that evidence fails | accepted 2026-08-23 |
| [0018](./0018-a-placeholder-label-is-not-witnessable-by-a-screen-reader.md) | A placeholder-only label is not witnessable by a screen reader, and belongs to axe | accepted 2026-08-23 |
| [0019](./0019-a-synthetic-holdout-cannot-falsify-a-synthetic-assumption.md) | A synthetic hold-out cannot falsify a synthetic assumption; real pages are the only unshared measurement | accepted 2026-08-24 |
| [0020](./0020-unexamined-is-not-failing.md) | Unexamined is not failing: evidence completeness gates absence claims | accepted 2026-08-24 |
| [0021](./0021-the-layer-that-decides-must-be-the-layer-allowed-to-claim.md) | The layer that decides a subtype must be the layer allowed to claim it | accepted 2026-08-24 |
| [0022](./0022-zero-false-positives-on-our-own-corpus-is-not-a-promise.md) | Zero false positives on our own corpus is not a promise | accepted 2026-08-24 |
| [0023](./0023-a-consent-banner-is-part-of-the-page.md) | A consent banner is part of the page, and the capture must say so | accepted 2026-08-29 |
| [0024](./0024-a-form-is-configured-with-states-not-values.md) | A form is configured with STATES, not values | accepted 2026-09-02 |
| [0025](./0025-the-capture-cache-key-describes-evidence-not-code.md) | The capture cache key describes the evidence, never the code that produced it | accepted |
| [0026](./0026-async-capture-with-a-client-minted-id.md) | Async capture with a client-minted idempotency key, not a long-held connection | accepted 2026-08-29 |
| [0027](./0027-bare-metal-fleet-replaces-local-vm-capture.md) | The bare-metal fleet replaces local UTM VMs as the capture path | accepted |
| [0028](./0028-recovery-keyed-on-fault-codes.md) | Recovery is keyed on fault codes, never on message text | accepted |
| [0029](./0029-two-tier-readiness-ready-vs-ok.md) | Two-tier readiness — dispatch on `ready`, never on `ok` | accepted |
| [0030](./0030-fleet-code-parity-is-a-precondition-not-a-cache-key.md) | Fleet code-version parity is a deploy precondition, never a capture cache key | accepted |
| [0031](./0031-the-worker-ships-plain-mjs-with-no-build-step.md) | The capture worker ships as plain, unbuilt `.mjs`; the control plane compiles from `.ts` | accepted; **superseded in part by [0043](./0043-one-toolchain-for-every-repository.md)**: the worker's next release is built, its deploy path is not yet decided |
| [0032](./0032-the-scorer-runs-as-a-subprocess-in-a-python-venv.md) | The trained scorer runs as a Python subprocess, chosen by `A11Y_PYTHON`, not in-process JS | accepted |
| [0033](./0033-guidepup-exact-pin-is-evidence-not-dependency-hygiene.md) | guidepup is pinned to an exact version because its version is evidence, not a dependency choice | accepted |
| [0034](./0034-the-speech-channel-is-a-socket-forced-to-fail-loud.md) | The speech channel is a raw TLS socket, and recovery forces it to fail loud rather than restarting NVDA | superseded |
| [0035](./0035-the-browser-preset-is-evidence-not-configuration.md) | The browser preset is evidence, not configuration — and never falls back | accepted |
| [0036](./0036-the-layer-model.md) | The layer model — a source of evidence, and which packages may claim one, before the `a11ign` rename | accepted |
| [0037](./0037-a-partial-examination-is-reported-with-its-bounds.md) | A partial examination is REPORTED with its bounds, not withheld and not rounded up | accepted |
| [0038](./0038-authenticated-capture.md) | A run is authenticated by a login the machine that drives the browser performs, and no credential crosses the worker's channel | accepted 2026-09-24, with the amendments of #2275 — a design until #2359's seventh pull request makes the flags reachable |
| [0039](./0039-the-split-is-mostly-org-machinery.md) | The split is mostly org machinery: ten items measured, sized and given a row body before any of it is built | proposed 2026-09-26 (#2614, child 2 of #69) — records `ceo`'s rulings as decided; files and moves nothing |
| [0040](./0040-agent-org-is-a-standalone-project-agnostic-tool.md) | `agent-org` is a standalone, project-agnostic tool and a11ign is the first project it is configured for: nine decisions measured, and the eight child rows confirmed or amended, before any extraction | proposed 2026-09-26 (#2615, child 2 of #69) — supersedes 0039's "agent-org and the rows stay" paragraph; files and moves nothing. **Decision 5 was REPLACED on 2026-10-02 by the chairman's ruling:** no shadow window and no rollback copy; sync, cut, delete (#2972–#2977). **Decision 3 was SPLIT on 2026-10-02 (chairman, #928):** a project takes `agent-org` as a devDependency pinned to a release tag (`github:a11ign/agent-org#semver:^0.1.0`) and runs `pnpm exec agent-org <command>`, published to NO registry (#3068, #3069); the host keeps its checkout for the gate |
| [0041](./0041-every-repository-releases-itself-continuously.md) | Every repository releases itself, continuously: a release per merge through the org's own gate, the release gate never softened, consumers upgraded by the platform, and the four DORA metrics read daily from the registry and GitHub | proposed 2026-10-03 (#3129, child of #69; chairman's direction on #928) — extends 0040's "release per repository"; changes no workflow, release or registry |
| [0042](./0042-the-v1-rehearsal-splits-into-an-automated-outsider-job-and-a-weekly-review.md) | The V1 rehearsal splits into an automated outsider job on every release and a weekly judgement review, and neither is a gate before a publish: the cost (a stranger's judgement now follows a publish by up to seven days) stated, with its falsifiers | proposed 2026-10-03 (#3185) — records `ceo`'s rulings as decided; the rows that build it are #3181 to #3184 |
| [0043](./0043-one-toolchain-for-every-repository.md) | One toolchain for every repository: TypeScript source, `tsc --noEmit` required, rstest on one shared config (a package, `@a11ign/toolchain`), Rslib builds to `.mjs` plus `.d.ts`; the CLI's dependencies inlined by measured install size and start time | proposed 2026-10-04 (#3550, the chairman via `ceo`) — the standard is decided, the readings are measured; built by #3551, #3549, #3552, #3553, #3554, #3556, #2702 to #2704, and two rows `product-manager` has yet to file (the package extraction and a11ign's own Rslib move) |
| [0044](./0044-acceptance-commands-live-in-a-file-the-pr-carries.md) | The Acceptance commands live in a file the pull request carries (`.acceptance/`, the branch with `/` as `~`), so a description edit cannot reach the merge-blocking verdict; the body keeps `Closes` and a pointer, the body fallback ends on a count, and the sweep keeps the directory small | proposed 2026-10-09 (#4415, `ceo`; the chairman's question) — changes no code; built by rows 1 to 3 (#4420, #4422 and the rows they name) |
| [0045](./0045-a-repository-uses-another-only-through-its-published-package.md) | A repository uses another only through its published package, at a declared version: no laid source, no cloned tag, no path into another tree, and no exceptions; the target graph (acyclic), the 31 baselined crossings that shrink and are never added to, the contributor contract, and the seven couplings measured | proposed 2026-10-09 (#4439, phase 1 of epic #4425; the chairman's direction, `ceo` reviews) — changes no code; the boundary check is phase 2, the removals phase 3. 0044 is #4415's |
| [0046](./0046-the-gate-reads-and-writes-tickets-through-one-port.md) | The gate reads and writes tickets through one port of four operations (read an item, post a decision, change state, subscribe), the actor travelling with every event, the code host a separate port, `row-off-board`'s read the first consumer, the labels-as-state conventions the GitHub adapter's mapping table, and a one-line revert per cutover | accepted 2026-10-09 (#4510, Phase 0 of epic #4505; `ceo`'s ruling) — changes no code; agent-org#484 is the first move |
| [0047](./0047-an-nvda-faithful-announcement-emulator-is-a-separate-repository-and-its-predictions-are-advisory.md) | An NVDA-faithful announcement emulator is a separate GPL-3.0 repository, used only through its published package, and its predictions are advisory, never evidence | proposed 2026-10-16 |
| [0048](./0048-a-package-in-another-repository-takes-a-contract-package-as-a-peer-dependency.md) | A package in another repository takes a contract package (`evidence`, `judge`, `scorer`) as a peer dependency with a caret range, pinned exactly in its own `devDependencies`; an edge inside one repository stays an exact pin | proposed 2026-12-05 (A11-537) |

## If you read only one

**[0015](./0015-one-defect-per-page-taught-the-scorer-to-veto.md)** is the clearest example of what these
records are for. It starts from a single missed page, follows three whys into a measured cause — the same
announcement scoring 0.924042 on two pages and 0.452519 on a third — and ends with a corpus change and a
gate. It also corrects an inference in 0010 rather than leaving the older record to be believed.

## Writing a new one

Number it next, and keep the shape the existing ones use: **Context** (what forced a decision), **Decision**
(what, in the imperative), **Consequences** (including the ones you do not like), **Alternatives rejected**
(with the reason each was rejected — this is the section future readers actually use), and where it applies,
**what would falsify this**.

Prefer a measurement to an argument. If a number here is not measured, say so in the sentence that uses it.
