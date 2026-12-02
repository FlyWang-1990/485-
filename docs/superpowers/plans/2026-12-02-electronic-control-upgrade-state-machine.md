# Electronic-Control Upgrade State Machine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the blocked upgrade placeholder with a tested, acknowledgement-driven host state machine for TaiBit and XiaoAn electronic-control upgrades, while keeping integrated-controller upgrade blocked until its conflicting protocol details are resolved.

**Architecture:** Build pure protocol codecs and a firmware-image parser in the core library, replay old successful and failed logs as fixtures, and drive them with a desktop upgrade service using the shared serial transaction lease. The frontend uploads real file bytes to the host, displays host-reported stage progress and errors, and requires post-upgrade identity/version readback.

**Tech Stack:** .NET 8, WPF, System.IO.Ports, WebView2, vanilla JavaScript, Node test runner.

**Spec:** `docs/superpowers/specs/2026-12-02-parameter-and-electronic-control-upgrade-design.md`

## Global Constraints

- Never transmit an upgrade frame during file inspection or preflight.
- Use actual firmware bytes, not filename-derived metadata.
- Progress comes only from acknowledged blocks.
- Retry only the current stage or current block, at most three attempts.
- Require post-upgrade reconnection and version readback.
- OMI stays blocked.
- Integrated Modbus boot entry stays blocked until trigger values, CRC32 parameters, and MCU mapping are proven.

---

### Task 1: Firmware image parser and checksum vectors

**Files:**
- Create: `src/core/Upgrade/FirmwareImage.cs`
- Create: `src/core/Upgrade/FirmwareChecksums.cs`
- Test: `tests/core/Program.cs`
- Test fixture: `tests/core/fixtures/upgrade/`

**Interfaces:**
- Produces: `FirmwareImage.Parse(byte[])`, SHA-256, CRC32, CRC16-MODBUS, and CRC16-XMODEM values.

- [ ] Write failing tests using known BIN files from `tmp/upgrade-reference` for length, alignment, vector table, device code/complement, protocol code/complement, and checksum values.
- [ ] Run `dotnet run --project tests/core/Linkbus.ProtocolCore.Tests.csproj` and verify RED.
- [ ] Implement the parser without reading filenames or UI fields.
- [ ] Run all core tests and verify GREEN.
- [ ] Commit with `git commit -m "feat: parse and validate upgrade firmware images"`.

---

### Task 2: Upgrade transcript fixtures

**Files:**
- Create: `tests/core/fixtures/upgrade/taibit-success.txt`
- Create: `tests/core/fixtures/upgrade/taibit-failure.txt`
- Create: `tests/core/fixtures/upgrade/xiaoan-success.txt`
- Create: `tests/core/fixtures/upgrade/xiaoan-failure.txt`
- Create: `tests/core/UpgradeTranscript.cs`
- Test: `tests/core/Program.cs`

**Interfaces:**
- Produces: normalized ordered `TX`/`RX` frames with timestamps and expected stage/block metadata.

- [ ] Extract only real frames from the old logs, preserving order and failure codes.
- [ ] Write failing parser tests for malformed hex, missing direction, and expected stage metadata.
- [ ] Implement a deterministic transcript loader used only by tests.
- [ ] Verify all fixtures parse and contain at least one complete success and one failure sequence per implemented protocol.
- [ ] Commit with `git commit -m "test: add legacy upgrade transcript fixtures"`.

---

### Task 3: TaiBit 0x45 protocol adapter

**Files:**
- Create: `src/core/Upgrade/IUpgradeProtocol.cs`
- Create: `src/core/Upgrade/TaiBit45UpgradeProtocol.cs`
- Test: `tests/core/Program.cs`

**Interfaces:**
- Produces exact builders/matchers for keys `01`, `13`, `14`, `15`, and `16`.

- [ ] Write failing byte-vector tests from the source and success transcript for enter, metadata, first block, last block, acknowledgement, and failure status.
- [ ] Verify RED with the core test command.
- [ ] Implement profile-specific length-field width and 240-byte chunking.
- [ ] Replay the success and failure transcripts through the adapter.
- [ ] Verify GREEN and commit with `git commit -m "feat: implement TaiBit 0x45 upgrade protocol"`.

---

### Task 4: XiaoAn local protocol adapter

**Files:**
- Create: `src/core/Upgrade/XiaoAnLocalUpgradeProtocol.cs`
- Test: `tests/core/Program.cs`

**Interfaces:**
- Produces exact builders/matchers for commands `1A`, `1B`, and `1C`.

- [ ] Write failing tests for additive checksum, one-based blocks, 240-byte chunks, next-block acknowledgement, failure code, and CRC16-XMODEM finalize result.
- [ ] Add a separate failing test proving the electronic-control `+100` mapping is disabled unless the target profile explicitly enables the legacy evidence flag.
- [ ] Implement the minimal adapter and transcript replay.
- [ ] Verify all core tests and commit with `git commit -m "feat: implement XiaoAn local upgrade protocol"`.

---

### Task 5: Common acknowledgement-driven state machine

**Files:**
- Create: `src/core/Upgrade/FirmwareUpgradeTransaction.cs`
- Test: `tests/core/Program.cs`

**Interfaces:**
- Consumes: `IUpgradeProtocol`, `FirmwareImage`, `SerialExchangeCoordinator`.
- Produces: immutable stage events, progress, retry records, and final result.

- [ ] Write failing tests for the complete happy path, stage timeout retry, third-attempt failure, repeated ACK, skipped ACK, stale connection token, cancellation, and missing version readback.
- [ ] Verify RED.
- [ ] Implement the state machine with exact stage-local retries and `confirmedChunks / totalChunks` progress.
- [ ] Ensure no result can be `Complete` without post-upgrade version readback.
- [ ] Verify all core tests and commit with `git commit -m "feat: add firmware upgrade transaction state machine"`.

---

### Task 6: Integrated Modbus evidence resolver

**Files:**
- Create: `docs/protocols/evidence/integrated-upgrade-conflicts.md`
- Create: `src/core/Upgrade/IntegratedModbusUpgradeProtocol.cs`
- Test: `tests/core/Program.cs`

**Interfaces:**
- Produces a capability object that is executable only when trigger values, CRC32 parameters, MCU mapping, and 228/240-byte profile are explicit.

- [ ] Document every conflicting source statement with file and line/page evidence.
- [ ] Write failing tests proving the adapter refuses to build a boot command when any required evidence field is missing.
- [ ] Implement only preflight validation and the confirmed 228-byte packet builder.
- [ ] Keep execution blocked until a later evidence update supplies all missing fields.
- [ ] Commit with `git commit -m "feat: gate integrated Modbus upgrade on protocol evidence"`.

---

### Task 7: Desktop upgrade service and APIs

**Files:**
- Create: `src/desktop/Upgrade/FirmwareUpgradeService.cs`
- Create: `src/desktop/Upgrade/UpgradeSessionStore.cs`
- Modify: `src/desktop/MainWindow.xaml.cs`
- Modify: `src/desktop/Bridge/PageBridge.cs`
- Modify: `src/desktop/Bridge/fetch-shim.js`
- Test: `tests/core/Program.cs`

**Interfaces:**
- Produces: capabilities, preflight, start, status, and cancel APIs.
- Consumes: shared `FirmwareUpgrade` lease from the parameter plan.

- [ ] Write failing service tests for real byte upload, no-transmit preflight, exclusive lease, progress events, cancellation safe points, and complete structured errors.
- [ ] Verify RED.
- [ ] Implement a host-owned upgrade session; the browser never advances stages.
- [ ] Replace `UPGRADE_NOT_RELEASED` only for adapters with complete evidence and tests.
- [ ] Run core tests and Release build.
- [ ] Commit with `git commit -m "feat: execute upgrades in the desktop host"`.

---

### Task 8: Upgrade UI integration

**Files:**
- Modify: `界面方案D/workspace.js`
- Modify: `界面方案D/index.html`
- Test: `界面方案D/tests/direct-open.test.mjs`
- Test: `界面方案D/tests/delivery-ui.test.mjs`

**Interfaces:**
- Consumes host preflight/status/error payloads and uploads actual file bytes.

- [ ] Write failing browser tests proving file selection does not transmit, progress follows acknowledged blocks, failures display stage/code/recommendation, and success requires `deviceAfter` plus version.
- [ ] Verify RED with focused Node tests.
- [ ] Implement binary transfer to the host and status polling/event handling.
- [ ] Keep integrated-controller and OMI start buttons blocked with exact reasons.
- [ ] Run focused and full UI suites and commit with `git commit -m "feat: connect upgrade UI to host state machine"`.

---

### Task 9: Simulator, release gate, and recoverable hardware bench

**Files:**
- Create: `tests/upgrade-simulator/`
- Create: `docs/protocols/evidence/2026-12-02-upgrade-validation.md`
- Modify: `src/desktop/Linkbus.DesktopHost.csproj`
- Modify: `界面方案D/index.html`

**Interfaces:**
- Produces a deterministic virtual device for TaiBit and XiaoAn plus an immutable delivery build.

- [ ] Implement simulator scripts for success, delayed ACK, wrong block, CRC failure, and disconnect.
- [ ] Run core tests, all UI tests, simulator scenarios, Release build, resource verification, and `git diff --check`.
- [ ] Publish a new immutable build without overwriting the running executable.
- [ ] On a recoverable controller, capture pre-version, every acknowledged stage, post-version, and one intentional packet-loss recovery.
- [ ] Keep `productionEnabled=false` for any target lacking complete bench evidence.
- [ ] Commit release metadata and evidence with `git commit -m "release: validate electronic-control upgrade transactions"`.

