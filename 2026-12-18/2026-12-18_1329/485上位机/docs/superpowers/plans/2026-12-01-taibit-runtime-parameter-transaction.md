# TaiBit Runtime Parameter Transaction Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the permanently blocked parameter placeholder with a real, verified TB-110 A100 low-byte speed-limit read/write transaction while preserving the safety-critical high byte.

**Architecture:** Assemble complete Modbus RTU frames from arbitrary serial chunks, feed them into the existing serialized exchange coordinator, and execute read-modify-write-readback transactions in a focused core service. The desktop bridge owns the live serial adapter and exposes trusted capability/read/execute APIs; the UI renders only host-reported capabilities and values.

**Tech Stack:** .NET 8, WPF, System.IO.Ports, WebView2, vanilla JavaScript, Node test runner.

**Spec:** `docs/protocols/protocol-capability-matrix.md` entries T11003/H13 and the live COM7 TB-110 evidence captured on 2026-12-01.

## Global Constraints

- Never auto-write during startup, capability loading, or current-value refresh.
- Preserve A100 high byte exactly; it contains mode, start, lock, and power-disable bits.
- Require current connection token, protocol `tb`, profile `TB-110`, and slave `0x04`.
- Validate Modbus CRC, write acknowledgement, and readback equality.
- Restore the original full register once when readback does not equal the target.
- Keep lock, power, serial-configuration, BMS-power, and upgrade operations blocked.

---

### Task 1: Modbus stream assembly

**Files:**
- Create: `src/core/Modbus/ModbusRtuStreamAssembler.cs`
- Test: `tests/core/Program.cs`

- [ ] Write failing tests for fragmented, concatenated, and unrelated bytes.
- [ ] Run core tests and confirm the new tests fail because the assembler is missing.
- [ ] Implement CRC-validated extraction for 0x03/0x10 requests, responses, acknowledgements, and exception frames.
- [ ] Run core tests and confirm they pass.

### Task 2: TB-110 parameter transaction

**Files:**
- Create: `src/core/Parameters/TaiBitParameterTransaction.cs`
- Test: `tests/core/Program.cs`

- [ ] Write failing tests for reading A100.lo, preserving A100.hi, ACK/readback verification, stale connections, and one-time restore on mismatch.
- [ ] Run core tests and confirm the tests fail because the service is missing.
- [ ] Implement the minimal transaction service using `SerialExchangeCoordinator` and `ModbusRtu`.
- [ ] Run core tests and confirm they pass.

### Task 3: Desktop serial adapter and APIs

**Files:**
- Create: `src/desktop/Parameters/ParameterTransactionService.cs`
- Modify: `src/desktop/Bridge/PageBridge.cs`
- Modify: `src/desktop/MainWindow.xaml.cs`

- [ ] Connect `SerialHost.RxReceived` chunks to the Modbus assembler and coordinator.
- [ ] Expose trusted TB-110 capability, read, and execute routes.
- [ ] Reject disconnected, stale, wrong-profile, wrong-slave, malformed, and out-of-range requests before transmission.
- [ ] Keep all other registry entries explicitly blocked with concrete reasons.

### Task 4: Runtime UI

**Files:**
- Modify: `界面方案D/workspace.js`
- Test: `界面方案D/tests/direct-open.test.mjs`
- Test: `界面方案D/tests/delivery-ui.test.mjs`

- [ ] Write failing browser tests proving host capability data enables only T11003 and displays its live current value.
- [ ] Run the focused browser test and confirm it fails against the permanent client-side block.
- [ ] Load capabilities/current values per protocol/profile/connection generation.
- [ ] Post write requests to the desktop host and display verified/failed/restored results.
- [ ] Run focused and full UI tests.

### Task 5: Delivery verification

**Files:**
- Modify: `src/desktop/Linkbus.DesktopHost.csproj`
- Modify: `界面方案D/index.html`

- [ ] Increment the runtime build identity.
- [ ] Run core tests, UI tests, Release build, release UI verification, and `git diff --check`.
- [ ] Publish to a new dated/versioned directory without overwriting the running COM7 build.
- [ ] Launch the new build only after the user disconnects or authorizes switching the active COM7 process.
