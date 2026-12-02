# Task 4 Patch Report

## Status

- Base: `d0cf227f976c38c00e138e8be53fc7388ed73d14`
- Isolated copy: `D:\ChatGPT\task-4-work`
- Project checkout `D:\ChatGPT\485上位机`: not modified
- Combined patch: `D:\ChatGPT\task-4.patch`
- Production files changed: `workspace.js`, `hardware-integration.js`
- Test file changed: `tests/direct-open.test.mjs` from the supplied RED patch

## RED Evidence

Command:

```powershell
node --test --test-name-pattern="five pages discard TB production session evidence when production selector switches to AIO" tests/direct-open.test.mjs
```

Initial result: 1 test, 0 passed, 1 failed, exit code 1.

Failing assertion: `tests/direct-open.test.mjs:390`, `debug retained TB session evidence`.
The debug upgrade panel retained `TB-UPGRADE-FW.bin`, the pre-upgrade `TB-110` identity, manufacturer, and software version after switching the production selector to AIO.

## Implementation

- Removed `latestResponse()` and static protocol-frame fallback usage from workspace rendering.
- Added one normalized runtime reconciliation path for all four protocol selectors and the debug, service, library, and report surfaces.
- Reset page-owned parameter drafts, firmware file, upgrade before/after identity, failure/batch state, and paused dock snapshots whenever protocol, profile, or connection generation changes.
- Made live frame/parse/identity/metric rendering and exports read normalized runtime state.
- Published imported frames into normalized runtime state while preserving `source: import`.
- Report summaries now expose `realRx`, `realTx`, and `imported` separately.
- Preserved Task 3 serial operation epoch, connection identity, poll-in-flight, port, timestamp, and connection-generation safeguards.
- Did not change parameter-write or firmware-upgrade execution gates and added no sample data.

## GREEN Evidence

Focused command:

```powershell
node --test --test-name-pattern="five pages discard TB production session evidence when production selector switches to AIO" tests/direct-open.test.mjs
```

Result: 1 test, 1 passed, 0 failed, exit code 0, duration 4557.3992 ms.

Syntax and patch checks:

```text
node --check workspace.js: exit 0
node --check hardware-integration.js: exit 0
git diff --check d0cf227: exit 0
```

Full suite: not run after the user interruption. The controller should run:

```powershell
node --test tests/*.test.mjs
```

## Self-Review

- Scope is limited to the supplied RED test and the two permitted production files.
- No `runtime-state.js`, `app.js`, `protocol-data.js`, `index.html`, host, or execution-gate changes are included.
- No `latestResponse`, static metadata frame fallback, `deviceRx`, or `deviceTx` report summary names remain in the changed production files.
- Remaining concern: focused behavior is verified, but the complete browser/runtime suite has not been rerun after the interrupted edit cycle; regressions in unrelated import/export or legacy workflow tests remain possible until the controller runs the full suite.

## Fix Round 1 Applied Verification (Controller)

- Correctly applied the combined task diff exported from `D:/ChatGPT/task-4-work` as `D:/ChatGPT/task-4-valid.patch`.
- Initial full verification exposed two regressions: `serialGate()` static ownership guard and click Event passed as runtime to `renderService`.
- Fix: `serialGate()` directly reads `LinkbusRuntime.getState()`; service refresh wraps `() => renderService()`; regression asserts active OM fault before and after refresh.
- `node --test tests/delivery-ui.test.mjs`: 8 passed, 0 failed.
- `node --test tests/direct-open.test.mjs`: 20 passed, 0 failed.
- `node --test tests/*.test.mjs`: 95 passed, 0 failed.
- `git diff --check`: passed.

## Fix Round 2 Applied Verification (Controller)

- Root causes addressed:
  - debug refresh controls passed DOM `Event` objects into runtime renderers;
  - asynchronous firmware hashing could restore a stale TaiBit draft after the runtime context changed;
  - imported frames did not consistently expose their provenance in page docks and reports;
  - runtime-originated protocol transitions updated selectors without refreshing protocol-library rows.
- Added four browser regression tests covering those paths.
- Isolated-copy verification:
  - `node --test tests/delivery-ui.test.mjs`: 8 passed, 0 failed;
  - `node --test tests/direct-open.test.mjs`: 24 passed, 0 failed;
  - `git diff --check`: passed.
- Main-checkout verification after applying `D:/ChatGPT/task-4-fix-2.patch`:
  - `node --test tests/*.test.mjs`: 99 passed, 0 failed;
  - duration 72666.9191 ms;
  - `git diff --check`: passed.
