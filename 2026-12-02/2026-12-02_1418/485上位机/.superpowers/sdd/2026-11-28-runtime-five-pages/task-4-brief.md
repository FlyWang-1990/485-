# Task 4 Brief - Synchronize All Five Pages and Reports

Plan: `D:/ChatGPT/485上位机/docs/superpowers/plans/2026-11-28-runtime-five-pages.md`
Spec: `D:/ChatGPT/485上位机/docs/superpowers/specs/2026-11-28-five-page-runtime-parameter-upgrade-design.md`
Work directory: `D:/ChatGPT/485上位机/界面方案D`
Git base: `d0cf227`

## Global Constraints

- `LinkbusRuntime.getState()` is the sole source of protocol, profile, real frames, device identity/state, metrics, faults, parameter/upgrade transaction summaries, and report evidence across all five pages.
- Exactly four protocols remain: `xa`, `tb`, `aio`, `om`.
- No fallback to `LinkbusProtocolView.protocols[family].frames`, `latestResponse()`, static examples, or simulated device state.
- Protocol/profile/connection generation changes must remove stale state from every page immediately.
- Imported frames stay visibly marked as import and are counted separately; they cannot be reported as real RX/TX or unlock execution.
- Parameter and upgrade production gates remain closed.

## Files

- Modify: `D:/ChatGPT/485上位机/界面方案D/workspace.js`
- Modify only as needed: `D:/ChatGPT/485上位机/界面方案D/hardware-integration.js`
- Modify: `D:/ChatGPT/485上位机/界面方案D/tests/direct-open.test.mjs`

## Required TDD Sequence

1. Add a failing five-page synchronization browser test using normalized transitions. Connect a `tb/TB-110` session, record a real frame and derived state/identity, populate representative parameter/upgrade/report state through the runtime's allowed same-context fields, visit live/debug/service/library/report, then switch to `aio` through the production protocol selector.
2. Assert after switch that no TB frame, identity, detected profile, metric, fault, parameter draft/transaction, upgrade draft/transaction, or report row remains. Required assertions include:

```js
assert.equal(await page.locator('#reportFrameDock .frame').count(), 0);
assert.doesNotMatch(await page.locator('#serviceView').innerText(), /TB-110|A304/);
```

Use actual existing selectors if the report dock differs, but assert equivalent visible behavior on all five views.
3. Run the focused test and record RED evidence before production edits.
4. In `workspace.js`, remove `latestResponse()` and every fallback to metadata/static frames. Render debug, service, library, and report from a passed/current normalized runtime session only. Use one runtime subscription to update visible page state, without each page owning independent protocol/profile/frame caches.
5. Reports must count separately:

```js
summary: {
  realRx: frames.filter(f => f.source === 'device' && f.dir === 'RX').length,
  realTx: frames.filter(f => f.source === 'device' && f.dir === 'TX').length,
  imported: frames.filter(f => f.source === 'import').length
}
```

No static/demo/example frame can enter report rows or counts.
6. Ensure protocol changes synchronize `protocol`, `libraryProtocol`, `debugProtocol`, and `serviceProtocol`, and clear incompatible view state through the runtime transition rather than DOM-only clearing.
7. `hardware-integration.js` changes are permitted only to publish missing same-context normalized fields or to expose current session evidence to workspace; preserve Task 3 connection identity/poll/race safeguards.
8. Run `node --test tests/*.test.mjs` and record GREEN evidence. All tests must pass.

## Scope Boundaries

- Do not edit `runtime-state.js`, `app.js`, `protocol-data.js`, `index.html`, or desktop host files.
- Do not add static/sample frames or simulate a connection.
- Do not enable parameter writes or firmware upgrades.
- Produce patch artifact `D:/ChatGPT/task-4.patch` and report `D:/ChatGPT/task-4-patch-report.md`; do not write the project directly.
- Do not dispatch subagents/reviewers.

## Return Contract

Return status, patch path, report path, test summary, concerns.
