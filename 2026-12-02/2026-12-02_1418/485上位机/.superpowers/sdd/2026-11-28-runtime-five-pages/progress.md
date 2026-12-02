# SDD ledger - plan: D:/ChatGPT/485上位机/docs/superpowers/plans/2026-11-28-runtime-five-pages.md

Spec: D:/ChatGPT/485上位机/docs/superpowers/specs/2026-11-28-five-page-runtime-parameter-upgrade-design.md

Ruling: This directory is not a Git repository, so implementation runs in place with task-before snapshots, focused/full test checkpoints, implementer reports, and independent review packages instead of worktrees and commits - if wrong, review provenance is less convenient but source behavior and test evidence remain independently inspectable.
Ruling: The managed sandbox initially denied creation of the hidden ledger directory; approved project-local escalation was used only to create the required ledger/snapshot workspace - if wrong, the cost is an extra project-local scratch directory that can be removed after final review.

## Preflight Conflict Table

| Tasks | Shared file/interface | Producer / consumer relationship | Finding / ruling |
| --- | --- | --- | --- |
| 1 and 2 | `LinkbusRuntime` | Task 1 produces normalized store; Task 2 removes competing simulated ownership and consumes the store | Clean; Task 2 must not reopen execution gates. |
| 1 and 3 | `LinkbusRuntime.transition` | Task 1 defines events and generation rejection; Task 3 converts serial publishers to those events | Clean; event names and rejection rules are binding. |
| 1 and 4 | Runtime session | Task 1 normalizes state; Task 4 renders all pages from it | Clean; Task 4 may extend rendering, not add a second runtime source. |
| 2 and 4 | Static protocol examples | Task 2 removes runtime access; Task 4 removes remaining fallback readers | Clean; reports must never regain static example frames. |
| 3 and 4 | `hardware-integration.js` | Task 3 changes event publication; Task 4 changes consumers/render synchronization in the same file | Sequential dependency; Task 4 must preserve Task 3 generation checks. |
| 4 and 5 | Source UI / copied release UI | Task 4 completes runtime behavior; Task 5 verifies exact source-to-output identity | Clean; verifier validates rather than mutates source. |
| 1 | Tests vs implementation | Tests require protocol-bound clearing and stale-generation rejection; implementation creates factory/reducer | Internally consistent. |
| 2 | Guards vs cleanup | Source guards reject simulated ownership that cleanup removes | Internally consistent. |
| 3 | Browser tests vs publisher conversion | Test disconnects then injects stale frame; publisher must use transitions | Internally consistent. |
| 4 | Five-page test vs render source | Test switches protocol and checks all stale state is gone; renderers consume session only | Internally consistent. |
| 5 | Guard vs build | Test requires build identity; build copies source and verifier hashes output | Internally consistent. |

## Progress

Task 1: dispatched after task-before snapshot.
Task 1: first implementer closed after three bounded waits plus an interrupt produced no file change, report, or status response.
Ruling: Redispatch Task 1 to a fresh implementer using the same fixed brief and untouched task snapshot - if wrong, the cost is duplicated analysis time only; no implementation output existed to preserve.
Task 1: fix round 1/5 (3 addressed, 0 open - generation rollback, same-patch context restoration, clearing-test fixtures).
Task 1: complete (task-before snapshot to current files, scoped re-review clean; 18/18 tests passing).
Ruling: The user requested Git after Task 1 started, so initialize `main` in place and create the first stable checkpoint after Task 1 review rather than treating the mid-edit tree as a baseline - if wrong, pre-Task-1 history is unavailable in Git but remains in the task snapshot.
Task 1: recorded in initial repository commit `620b29f`; further work continues on `feature/runtime-parameter-upgrade`.
Task 2: dispatched from Git base `620b29f`.
Task 2: first implementer closed after two bounded waits plus an interrupt produced no file change, report, commit, or status response.
Ruling: Redispatch Task 2 to a fresh implementer from unchanged base `620b29f` - if wrong, only duplicated analysis time is lost because the working tree remains clean.
Task 2: second direct-write implementer captured RED (6 pass, 2 expected fail) but project-local patch execution hung; no production files changed.
Ruling: Have a fresh implementer produce patch artifacts in writable `D:/ChatGPT`, then let the controller apply those artifacts unchanged and run tests - if wrong, controller involvement is limited to mechanical patch application while authorship and review remain separated.
Ruling: Update `tests/protocol-view.test.mjs` although the plan omitted it, because removing production `frames` arrays otherwise leaves a test coupled to prohibited static runtime data; preserve the test purpose with explicit fixtures - if wrong, the cost is one additional test-only file in Task 2.
Task 2: implementation committed as `3bf8ddb` after 11/11 scoped tests passed; combined delivery/direct-open remains 19/22 with the same three recorded Task 3/4 dependencies.
Task 2: minor (deferred): report header still says patch-only/not modified and omits commit SHA; applied-verification section is accurate. Final review must triage/correct the report artifact.
Task 2: complete (commit `3bf8ddb`, implementation review clean; one report-only minor deferred).
Task 3: dispatched from Git base `3bf8ddb` using the established patch-artifact workflow.
Task 3: fix round 1/5 (6 addressed, 0 open - buffered RX provenance, connection identity, stale polls, profile state reset, first-frame preservation, production-path tests; commits `ca4a8d6..d0cf227`).
Task 3: complete (commits `ca4a8d6..d0cf227`, scoped re-review clean; 94/94 frontend tests passing).
Task 4: dispatched from Git base `d0cf227` using patch-artifact workflow.
Task 4: fix round 2/5 applied (4 addressed pending scoped re-review - DOM-event runtime contamination, stale async firmware draft, import provenance, runtime-originated library refresh; full frontend suite 99/99 passing).
Task 4: fix round 2/5 (4 addressed, 0 open; commit `3a0fc42`; scoped re-review clean).
Task 4: complete (commits `d0cf227..3a0fc42`, review clean; 99/99 frontend tests passing).
Task 5: complete (commit `eb240e2`, review clean; 104/104 frontend tests, Release build 0 warnings/0 errors, verifier PASS, 17 runtime-only UI assets).
Final review: initial verdict Not Approved (automatic-probe first RX timestamp; generic/incomplete Release identity and asset verification).
Final review fix: commit `6d7cb06` preserves probe RX by carrying probe start into connection identity, adds versioned build identity, verifies all 17 runtime assets, and forces Publish refresh.
Final review scoped re-review: both Important findings addressed, no new Critical/Important, Approved.
Plan complete: commits `620b29f..6d7cb06`; frontend 107/107, host focused 2/2, root protocol 5/5, Release build 0 warnings/0 errors, verifier PASS 17/17.
