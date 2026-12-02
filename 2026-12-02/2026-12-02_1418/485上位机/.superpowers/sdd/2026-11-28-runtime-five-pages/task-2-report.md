# Task 2 Patch Report

## Status

Patch artifact prepared without modifying files under `D:/ChatGPT/485上位机`.

## Intended Changes

- `界面方案D/tests/delivery-ui.test.mjs`
  - Add the required source guard for simulated connection ownership and static frame access in `app.js`.
  - Add a behavior guard requiring exactly `xa`, `tb`, `om`, and `aio`, no `frames` property on protocol metadata, and the required AIO display metadata.
- `界面方案D/app.js`
  - Remove local connection state, simulated connection toggles, static frame rendering/parsing/export, simulated report counts, and direct handlers for runtime-owned connection/frame/report controls.
  - Retain protocol-library filtering, menu open/close behavior, theme, zoom, fullscreen, dialogs, and view-command utilities.
- `界面方案D/protocol-data.js`
  - Keep four protocol metadata families, metrics metadata, protocol-library metadata, `metricsFor`, and `parseFrame`.
  - Remove all embedded example `frames` arrays.
  - Keep AIO metadata as `{ name: '一体机', detail: 'MODBUS RTU · 2026-04-15', baud: 115200 }`.

## RED Evidence

Command run in an isolated copy containing the two new tests but the original production files:

```powershell
node --test tests/delivery-ui.test.mjs
```

Observed expected RED result: 8 tests, 6 passed, 2 failed.

- `production scripts contain no simulated connection owner` failed on legacy simulated/static ownership in `app.js`.
- `protocol display metadata exposes four families without runtime frame arrays` failed because `xa` still exposed `frames`.

## Isolated Patch Evidence

- Patched `delivery-ui.test.mjs`: 8 passed, 0 failed.
- Patched combined delivery/direct-open run: 19 passed, 3 failed.
- The three combined failures match the brief's known cross-task failures in `direct-open.test.mjs`: normalized runtime connection generation/state publication and dependent five-page rendering/identity behavior. No simulation or fallback weakening was added to hide them.
- `node --check` passed for all three patched files.
- `git diff --check` passed for the staged patch.

## Controller Commands

Run from `D:/ChatGPT/485上位机`:

```powershell
git apply --check D:/ChatGPT/task-2.patch
git apply D:/ChatGPT/task-2.patch
git diff --check -- 界面方案D/app.js 界面方案D/protocol-data.js 界面方案D/tests/delivery-ui.test.mjs
Set-Location D:/ChatGPT/485上位机/界面方案D
node --test tests/delivery-ui.test.mjs
node --test tests/delivery-ui.test.mjs tests/direct-open.test.mjs
```

After Tasks 3 and 4 resolve the documented cross-task runtime publication/rendering gaps, the combined command is expected to be fully green with zero page/script errors.

## Risks And Concerns

- Plan-defect resolution: `D:/ChatGPT/task-2-protocol-view.patch` updates `tests/protocol-view.test.mjs` to use explicit representative TB and AIO frame fixtures with `parseFrame`, preserving the protocol-specific register assertions without restoring `protocols.*.frames` production metadata.
- `workspace.js` contains an unused `latestResponse()` helper that reads protocol metadata frames. It is outside scope and currently dormant, but a future caller would need to read `LinkbusRuntime` instead.
- The official combined command cannot be fully green at this task boundary because the brief explicitly assigns the three current `direct-open.test.mjs` failures to Tasks 3 and 4. This patch does not weaken runtime safety or fabricate state to make them pass.

## Applied Verification (Controller)

- Applied `D:/ChatGPT/task-2.patch` after `git apply --check` passed; it touched only the three planned files.
- Found the existing `tests/protocol-view.test.mjs` depended on the prohibited production `frames` arrays. Applied `D:/ChatGPT/task-2-protocol-view.patch` to preserve the parser test using explicit fixtures.
- `node --test tests/delivery-ui.test.mjs tests/protocol-view.test.mjs`: 11 passed, 0 failed.
- `node --test tests/delivery-ui.test.mjs tests/direct-open.test.mjs`: 19 passed, 3 failed; all three are the previously recorded Task 3/4 runtime publication/rendering dependencies.
- `git diff --check`: passed.
