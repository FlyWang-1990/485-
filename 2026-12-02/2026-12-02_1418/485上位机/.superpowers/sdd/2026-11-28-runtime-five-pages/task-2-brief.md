# Task 2 Brief - Remove Legacy Simulated Runtime Ownership

Plan: `D:/ChatGPT/485上位机/docs/superpowers/plans/2026-11-28-runtime-five-pages.md`
Spec: `D:/ChatGPT/485上位机/docs/superpowers/specs/2026-11-28-five-page-runtime-parameter-upgrade-design.md`
Work directory: `D:/ChatGPT/485上位机/界面方案D`
Git base: `620b29f`

## Global Constraints

- Keep exactly four protocol families: `xa`, `tb`, `aio`, `om`.
- Never put static example frames into a real session or report.
- A protocol/profile/connection-generation change clears incompatible accumulated state.
- Imported frames remain marked `source: "import"` and cannot unlock execution.
- Parameter and upgrade production gates remain closed until later plans explicitly satisfy them.
- `hardware-integration.js` is the sole owner of real connection status and captured frames after this task.

## Files

- Modify: `D:/ChatGPT/485上位机/界面方案D/app.js`
- Modify: `D:/ChatGPT/485上位机/界面方案D/protocol-data.js`
- Modify: `D:/ChatGPT/485上位机/界面方案D/tests/delivery-ui.test.mjs`

## Required TDD Sequence

1. Add a failing source guard asserting production scripts contain no simulated connection owner:

```js
test('production scripts contain no simulated connection owner', async () => {
  const app = await readFile(new URL('../app.js', import.meta.url), 'utf8');
  assert.doesNotMatch(app, /模拟已连接|connected\s*=\s*!connected|protocols\[current\]\.frames/);
});
```

Also guard that `LinkbusProtocolView.protocols` does not expose runtime `frames` arrays.

2. Run `node --test tests/delivery-ui.test.mjs` and record RED evidence caused by the legacy simulated owner/static example access.
3. In `app.js`, retain only menu opening/closing, theme, zoom, dialogs, and view-command utilities. Remove local `connected`, `framesCleared`, simulated report counts, simulated connection toggles, static frame injection/render ownership, and handlers that compete with `hardware-integration.js` or `LinkbusRuntime`.
4. In `protocol-data.js`, keep display metadata. For the AIO family use display metadata equivalent to `{ name: '一体机', detail: 'MODBUS RTU · 2026-04-15', baud: 115200 }`. Do not expose `frames` inside `LinkbusProtocolView.protocols`.
5. Preserve exactly four protocol selectors/families and all non-runtime UI behavior.
6. Run `node --test tests/delivery-ui.test.mjs tests/direct-open.test.mjs` and record GREEN evidence. Zero page/script errors are required. If tests reveal that a removed simulated handler was masking a real missing owner, do not reintroduce simulation; report the concrete dependent task or implement only the minimal ownership cleanup in these scoped files.

## Existing Cross-Task Evidence

After Task 1, the full suite has three known failures in `direct-open.test.mjs` because legacy publishers do not provide the normalized connection generation and views still read fallback state. Task 3/4 own serial transition conversion and five-page rendering. This task must not weaken Task 1 safety to make those tests pass and must not fabricate frames/identity.

## Scope Boundaries

- Do not edit `runtime-state.js`, `hardware-integration.js`, `workspace.js`, `index.html`, or desktop host files.
- Do not enable parameter writes or firmware upgrades.
- Do not create sample/static runtime frames.
- Do not dispatch subagents or reviewers.
- Use `apply_patch` for manual edits.
- Commit the task changes with a focused commit after tests pass. Do not amend the initial commit.

## Report Contract

Write the full report to `D:/ChatGPT/485上位机/.superpowers/sdd/2026-11-28-runtime-five-pages/task-2-report.md`.

Include implementation summary, files changed, commit SHA, RED command/output, GREEN command/output, self-review, and concerns. Return only status, commit, test summary, concerns, and report path.
