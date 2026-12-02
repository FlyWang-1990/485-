# Task 3 Brief - Publish Serial Events Through Runtime Transitions

Plan: `D:/ChatGPT/485上位机/docs/superpowers/plans/2026-11-28-runtime-five-pages.md`
Spec: `D:/ChatGPT/485上位机/docs/superpowers/specs/2026-11-28-five-page-runtime-parameter-upgrade-design.md`
Work directory: `D:/ChatGPT/485上位机/界面方案D`
Git base: `3bf8ddb`

## Global Constraints

- Keep exactly four protocols: `xa`, `tb`, `aio`, `om`.
- Real connection state and real frames are published only by `hardware-integration.js` through `LinkbusRuntime.transition(event)`.
- Never weaken connection-generation validation or restore unscoped `publish({frames})` compatibility.
- Protocol/profile/connection-generation changes clear incompatible accumulated state.
- Imported frames remain `source: "import"` and stay in the offline/local import collection; they cannot establish real-device evidence or unlock execution.
- Parameter and upgrade production gates remain closed.

## Files

- Modify: `D:/ChatGPT/485上位机/界面方案D/hardware-integration.js`
- Modify: `D:/ChatGPT/485上位机/界面方案D/tests/direct-open.test.mjs`

## Required TDD Sequence

1. Add/adjust failing browser tests that prove disconnect invalidates late frames and clears device identity:

```js
LinkbusRuntime.transition({ type: 'serial-connected', port: 'COM8', connectedAt: 100 });
const generation = LinkbusRuntime.getState().connectionGeneration;
LinkbusRuntime.transition({ type: 'serial-disconnected' });
LinkbusRuntime.transition({ type: 'frame-recorded', connectionGeneration: generation, frame: { protocol: 'tb', source: 'device', connectionGeneration: generation } });
```

Assert frames stay empty and device/deviceIdentity is null after disconnect. Also migrate existing direct-open test injections away from unscoped `publish({ frames, latestFrame })` so test fixtures obey the normalized runtime contract rather than bypassing it.

2. Run the focused direct-open pattern and record RED evidence before production edits.
3. Convert serial publication to the transition API:
   - `protocol-selected` when the main protocol changes.
   - `serial-connected` once per real offline-to-connected transition.
   - `serial-disconnected` once per real connected-to-offline transition and on explicit disconnect/failure that invalidates the connection.
   - `profile-detected` when a real parser confirms/changes the profile.
   - `frame-recorded` for every accepted real device frame, carrying current protocol and current `connectionGeneration` in both event and frame.
   - `frames-cleared` for real session clearing.
4. Eliminate unrestricted runtime publication of `frames`, `latestFrame`, connection status, protocol, or profile. Compatibility `publish()` may remain only for same-context derived presentation fields such as role/deviceState/device identity after the corresponding transition, and must never carry frames or change context selectors.
5. Increment/invalidate generations through runtime transitions on successful connect and disconnect. Polling must detect real connection edges without repeatedly incrementing the generation every 400 ms.
6. Preserve imported frames only in the local offline import collection. Opening an imported session/file must not mark connected, create `source: device`, or contribute to real RX/TX evidence.
7. Keep pause behavior: serial cursor continues to be consumed while paused, but no paused-period frames are recorded or replayed.
8. Run `node --test tests/direct-open.test.mjs` and record GREEN evidence. If failures are exclusively five-page render-source ownership assigned to Task 4, identify each exact assertion; Task 3 must still make direct-open load/error and transition behavior green where it owns them.

## Current Known Failures At Base

- Direct-open page test fails because it injects an unscoped frame and expects it to land.
- Cross-page service summary/identity tests fail because frames/identity do not survive the new normalized contract and Task 4 still has fallback rendering.
- Task 3 owns correct test injection and serial publication; Task 4 owns exclusive five-page rendering from the session.

## Scope Boundaries

- Do not edit `runtime-state.js`, `workspace.js`, `app.js`, `protocol-data.js`, `index.html`, or desktop host files.
- Do not add static/sample frames.
- Do not enable parameter writes or upgrades.
- Do not dispatch subagents/reviewers.
- Produce a patch artifact at `D:/ChatGPT/task-3.patch` instead of writing project files directly, due the established subagent project-write limitation.
- Produce a full report at `D:/ChatGPT/task-3-patch-report.md` with RED/GREEN evidence from an isolated patched copy if needed.

## Return Contract

Return status, patch path, report path, test summary, and concerns only.
