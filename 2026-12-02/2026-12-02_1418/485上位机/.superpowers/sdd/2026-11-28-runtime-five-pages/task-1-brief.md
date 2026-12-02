# Task 1 Brief - Normalize Session Transitions

Plan: `D:/ChatGPT/485上位机/docs/superpowers/plans/2026-11-28-runtime-five-pages.md`
Spec: `D:/ChatGPT/485上位机/docs/superpowers/specs/2026-11-28-five-page-runtime-parameter-upgrade-design.md`
Work directory: `D:/ChatGPT/485上位机/界面方案D`

## Global Constraints

- Keep exactly four protocol families: `xa`, `tb`, `aio`, `om`.
- Never put static example frames into a real session or report.
- A protocol/profile/connection-generation change clears incompatible accumulated state.
- Imported frames remain marked `source: "import"` and cannot unlock execution.
- Parameter and upgrade production gates remain closed until their later plans explicitly satisfy them.
- This directory is not a Git repository; use passing test checkpoints and the task report instead of commits.

## Files

- Modify: `D:/ChatGPT/485上位机/界面方案D/runtime-state.js`
- Create: `D:/ChatGPT/485上位机/界面方案D/tests/runtime-state.test.mjs`

## Interfaces

- Produce: `LinkbusRuntime.getState()`, `publish(patch)`, `transition(event)`, `subscribe(listener)`.
- Event names: `protocol-selected`, `serial-connected`, `serial-disconnected`, `profile-detected`, `frame-recorded`, `frames-cleared`.
- Expose an internal/testable `createRuntimeStore(initial)` factory in a Node-compatible way without breaking direct browser script loading.

## Required TDD Sequence

1. Write failing transition tests, including these behaviors: protocol change clears protocol-bound state while retaining `sessionId` and `startedAt`; stale connection generations cannot publish frames.
2. Run `node --test tests/runtime-state.test.mjs` and record RED evidence. Failure is expected because the factory and transition API do not yet exist.
3. Implement a normalized store with immutable-enough array/object replacement, listener notification, and event reduction.
4. Reject `frame-recorded` events whose event/frame protocol or connection generation does not match current state.
5. Ensure protocol, detected profile/profile, or connection generation transitions clear incompatible frames, latest frame, device/identity, parsed state, metrics, faults, parameter drafts/transactions that are scoped to the prior context, upgrade drafts/transactions that are scoped to the prior context, and evidence derived from them. Preserve session identity (`sessionId`, `startedAt`) unless explicitly starting a new session.
6. `serial-connected` and `serial-disconnected` must establish/invalidate a connection generation so late frames cannot land after reconnect/disconnect. Task 3 will wire real serial events later; this task defines deterministic transition semantics only.
7. `frames-cleared` clears frame-derived state without fabricating data.
8. `publish(patch)` remains available for compatibility but must normalize/clamp state and must not bypass frame protocol/generation safety when a patch includes frames/latest frame.
9. Run `node --test tests/runtime-state.test.mjs tests/delivery-ui.test.mjs` and record GREEN evidence.

## Mandatory Test Shapes

```js
test('protocol change clears protocol-bound state but retains session identity', () => {
  const store = createRuntimeStore({ protocol: 'tb', frames: [{ protocol: 'tb' }], deviceState: { voltage: 48 } });
  store.transition({ type: 'protocol-selected', protocol: 'aio' });
  assert.equal(store.getState().protocol, 'aio');
  assert.deepEqual(store.getState().frames, []);
  assert.equal(store.getState().deviceState, null);
  assert.equal(store.getState().profile, '');
});

test('stale connection generation cannot publish a frame', () => {
  const store = createRuntimeStore({ connectionGeneration: 8, protocol: 'tb' });
  store.transition({ type: 'frame-recorded', connectionGeneration: 7, frame: { protocol: 'tb' } });
  assert.equal(store.getState().frames.length, 0);
});
```

## Scope Boundaries

- Do not edit `hardware-integration.js`, `workspace.js`, `app.js`, `protocol-data.js`, or desktop host files in this task.
- Do not enable parameter writes or upgrades.
- Do not add static/sample frames.
- Do not dispatch subagents or reviewers.
- Use `apply_patch` for manual edits.

## Report Contract

Write the full report to `D:/ChatGPT/485上位机/.superpowers/sdd/2026-11-28-runtime-five-pages/task-1-report.md`.

Include implementation summary, files changed, RED command/output, GREEN command/output, self-review, and concerns. Return only status, test summary, concerns, and report path.
