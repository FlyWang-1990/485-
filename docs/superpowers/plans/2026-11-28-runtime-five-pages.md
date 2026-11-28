# Five-Page Runtime Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make one real runtime session the only source of protocol, profile, serial, device, frame, parameter, upgrade, and report state across all five pages.

**Architecture:** Extend the existing `LinkbusRuntime` store into a normalized session store and make every page render from it. Remove legacy simulated connection handlers and add release-source checks so the desktop build always contains the current `界面方案D` UI.

**Tech Stack:** Native HTML/CSS/JavaScript, Node test runner, Playwright, .NET 8 WPF, WebView2.

**Spec:** `D:/ChatGPT/485上位机/docs/superpowers/specs/2026-11-28-five-page-runtime-parameter-upgrade-design.md`

## Global Constraints

- Keep exactly four protocol families: `xa`, `tb`, `aio`, `om`.
- Never put static example frames into a real session or report.
- A protocol/profile/connection-generation change clears incompatible accumulated state.
- Imported frames remain marked `source: "import"` and cannot unlock execution.
- Parameter and upgrade production gates remain closed until their later plans explicitly satisfy them.
- This directory is not a Git repository; use passing test checkpoints instead of commit steps.

---

## File Structure

- Modify `界面方案D/runtime-state.js`: normalized session state and transition helpers.
- Modify `界面方案D/hardware-integration.js`: publish real serial/session transitions only.
- Modify `界面方案D/workspace.js`: render debug, service, library, and report from the same state.
- Modify `界面方案D/app.js`: retain menu/dialog utilities only; remove simulated runtime ownership.
- Modify `界面方案D/protocol-data.js`: keep display metadata but stop exposing example frames to runtime code.
- Modify `界面方案D/index.html`: load the runtime before consumers and expose build identity.
- Modify `界面方案D/tests/delivery-ui.test.mjs`: static ownership and release guards.
- Modify `界面方案D/tests/direct-open.test.mjs`: five-page synchronization tests.
- Create `界面方案D/tests/runtime-state.test.mjs`: pure session-transition tests.
- Create `界面方案D/tools/verify-release-ui.mjs`: compare source and desktop output UI hashes and banned text.

### Task 1: Normalize Session Transitions

**Files:**
- Modify: `D:/ChatGPT/485上位机/界面方案D/runtime-state.js`
- Create: `D:/ChatGPT/485上位机/界面方案D/tests/runtime-state.test.mjs`

**Interfaces:**
- Produces: `LinkbusRuntime.getState()`, `publish(patch)`, `transition(event)`, `subscribe(listener)`.
- Event names: `protocol-selected`, `serial-connected`, `serial-disconnected`, `profile-detected`, `frame-recorded`, `frames-cleared`.

- [ ] **Step 1: Write failing transition tests**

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

- [ ] **Step 2: Run the tests and verify RED**

Run: `node --test tests/runtime-state.test.mjs`

Expected: FAIL because `createRuntimeStore` and `transition` do not exist.

- [ ] **Step 3: Implement the minimal store**

Create an internal factory and expose it for tests:

```js
function createRuntimeStore(initial = {}) {
  let state = normalizeSession(initial);
  const listeners = new Set();
  return {
    getState: () => state,
    publish: patch => replaceState({ ...state, ...patch }),
    transition: event => replaceState(reduceSession(state, event)),
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); }
  };
}
```

Reject frames whose `protocol` or `connectionGeneration` does not match current state.

- [ ] **Step 4: Run tests and existing UI suite**

Run: `node --test tests/runtime-state.test.mjs tests/delivery-ui.test.mjs`

Expected: PASS.

### Task 2: Remove Legacy Simulated Runtime Ownership

**Files:**
- Modify: `D:/ChatGPT/485上位机/界面方案D/app.js`
- Modify: `D:/ChatGPT/485上位机/界面方案D/protocol-data.js`
- Modify: `D:/ChatGPT/485上位机/界面方案D/tests/delivery-ui.test.mjs`

**Interfaces:**
- Consumes: `LinkbusRuntime` from Task 1.
- Produces: one owner for connection status and frames: `hardware-integration.js`.

- [ ] **Step 1: Add failing source guards**

```js
test('production scripts contain no simulated connection owner', async () => {
  const app = await readFile(new URL('../app.js', import.meta.url), 'utf8');
  assert.doesNotMatch(app, /模拟已连接|connected\s*=\s*!connected|protocols\[current\]\.frames/);
});
```

- [ ] **Step 2: Verify RED**

Run: `node --test tests/delivery-ui.test.mjs`

Expected: FAIL on `模拟已连接` and static example frame access.

- [ ] **Step 3: Remove simulated handlers**

Keep menu opening, theme, zoom, dialogs, and view commands in `app.js`. Remove local `connected`, `framesCleared`, simulated report counts, and handlers that compete with `hardware-integration.js`. Change protocol metadata to:

```js
{ name: '一体机', detail: 'MODBUS RTU · 2026-04-15', baud: 115200 }
```

Do not expose `frames` inside `LinkbusProtocolView.protocols`.

- [ ] **Step 4: Run direct-open and source guards**

Run: `node --test tests/delivery-ui.test.mjs tests/direct-open.test.mjs`

Expected: PASS with zero page errors.

### Task 3: Publish Serial Events Through Runtime Transitions

**Files:**
- Modify: `D:/ChatGPT/485上位机/界面方案D/hardware-integration.js`
- Modify: `D:/ChatGPT/485上位机/界面方案D/tests/direct-open.test.mjs`

**Interfaces:**
- Consumes: `LinkbusRuntime.transition(event)`.
- Produces: real connection generation and protocol-scoped frame history.

- [ ] **Step 1: Add failing browser tests**

```js
test('disconnect invalidates late frames and clears device identity', async () => {
  await page.evaluate(() => {
    LinkbusRuntime.transition({ type: 'serial-connected', port: 'COM8', connectedAt: 100 });
    LinkbusRuntime.transition({ type: 'serial-disconnected' });
    LinkbusRuntime.transition({ type: 'frame-recorded', connectionGeneration: 1, frame: { protocol: 'tb', source: 'device' } });
  });
  assert.equal(await page.evaluate(() => LinkbusRuntime.getState().frames.length), 0);
  assert.equal(await page.evaluate(() => LinkbusRuntime.getState().device), null);
});
```

- [ ] **Step 2: Verify RED**

Run: `node --test tests/direct-open.test.mjs --test-name-pattern="disconnect invalidates"`

Expected: FAIL because serial code still publishes unrestricted object patches.

- [ ] **Step 3: Convert serial publishers**

Use `protocol-selected`, `serial-connected`, `serial-disconnected`, `profile-detected`, and `frame-recorded` transitions. Increment `connectionGeneration` on every successful connect and disconnect. Preserve imported frames only in the offline import collection, not in real device evidence.

- [ ] **Step 4: Run direct-open tests**

Run: `node --test tests/direct-open.test.mjs`

Expected: PASS.

### Task 4: Synchronize All Five Pages and Reports

**Files:**
- Modify: `D:/ChatGPT/485上位机/界面方案D/workspace.js`
- Modify: `D:/ChatGPT/485上位机/界面方案D/hardware-integration.js`
- Modify: `D:/ChatGPT/485上位机/界面方案D/tests/direct-open.test.mjs`

**Interfaces:**
- Consumes: normalized `RuntimeSession`.
- Produces: `renderDebug(session)`, `renderService(session)`, `renderLibrary(session)`, `renderReport(session)` behavior.

- [ ] **Step 1: Add failing five-page synchronization test**

Inject a `tb/TB-110` real frame, visit all five pages, switch to `aio`, and assert no TB frame, identity, profile, metric, fault, parameter draft, or report row remains.

```js
assert.equal(await page.locator('#reportFrameDock .frame').count(), 0);
assert.doesNotMatch(await page.locator('#serviceView').innerText(), /TB-110|A304/);
```

- [ ] **Step 2: Verify RED**

Run: `node --test tests/direct-open.test.mjs --test-name-pattern="five pages"`

Expected: FAIL on at least one stale view.

- [ ] **Step 3: Render exclusively from session**

Remove `latestResponse()` and any fallback to `protocols[family].frames`. Build report evidence with separate counts:

```js
summary: {
  realRx: frames.filter(f => f.source === 'device' && f.dir === 'RX').length,
  realTx: frames.filter(f => f.source === 'device' && f.dir === 'TX').length,
  imported: frames.filter(f => f.source === 'import').length
}
```

- [ ] **Step 4: Run all frontend tests**

Run: `node --test tests/*.test.mjs`

Expected: all tests pass.

### Task 5: Add Release Source and Build Identity Guards

**Files:**
- Create: `D:/ChatGPT/485上位机/界面方案D/tools/verify-release-ui.mjs`
- Modify: `D:/ChatGPT/485上位机/界面方案D/index.html`
- Modify: `D:/ChatGPT/485上位机/src/desktop/Linkbus.DesktopHost.csproj`
- Test: `D:/ChatGPT/485上位机/界面方案D/tests/delivery-ui.test.mjs`

**Interfaces:**
- Produces: visible `buildIdentity` and a release verification command.

- [ ] **Step 1: Add failing guard test**

Require `#buildIdentity` and reject banned text in source and built UI.

- [ ] **Step 2: Verify RED**

Run: `node --test tests/delivery-ui.test.mjs --test-name-pattern="build identity"`

- [ ] **Step 3: Implement build identity and verifier**

The verifier hashes `index.html`, `workspace.js`, `hardware-integration.js`, `runtime-state.js`, and rejects `模拟已连接`, `参数审计`, `升级审计` in the copied output.

- [ ] **Step 4: Build and verify copied UI**

Run:

```powershell
dotnet build D:\ChatGPT\485上位机\src\desktop\Linkbus.DesktopHost.csproj --configuration Release
node D:\ChatGPT\485上位机\界面方案D\tools\verify-release-ui.mjs D:\ChatGPT\485上位机\src\desktop\bin\Release\net8.0-windows\ui
```

Expected: build succeeds with zero warnings/errors and UI verification prints `PASS`.

