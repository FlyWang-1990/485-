# Integrated-Machine Firmware Upgrade Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement a host-owned, testable one-machine firmware upgrade engine with electronic-control 115200 and vehicle-control 9600 target isolation, progress, retry, failure diagnosis, and version readback.

**Architecture:** Extract only verified protocol behavior and test vectors from the supplied legacy source, implement the protocol and state machine in `Linkbus.ProtocolCore`, and expose upload/start/status/cancel APIs from the desktop host. Keep execution blocked whenever legacy behavior conflicts with the protocol document or lacks a verified trigger/CRC rule.

**Tech Stack:** .NET 8 class library and WPF host, System.IO.Ports, native JavaScript, Node/Playwright tests, supplied C# legacy source as a reference only.

**Spec:** `D:/ChatGPT/485上位机/docs/superpowers/specs/2026-11-28-five-page-runtime-parameter-upgrade-design.md`

## Global Constraints

- Vehicle-control target requires 9600 baud; electronic-control target requires 115200 baud.
- The host must identify the target after every baud switch/reconnect.
- Firmware progress comes from acknowledged packet count, never a timer.
- Upgrade success requires reconnect and identity/version readback.
- Omi upgrade remains blocked and sends no upgrade bytes.
- Do not blindly copy or launch the old executable.
- A document/source conflict stays blocked until a test vector or isolated-device observation resolves it.
- This directory is not a Git repository; use passing test checkpoints instead of commit steps.

---

## File Structure

- Create `docs/protocols/legacy-upgrade-reference-2026-11-28.md`: provenance and reconciled constants.
- Create `src/core/Firmware/FirmwareImage.cs`: file validation and metadata.
- Create `src/core/Firmware/Crc32Mpeg2.cs`: verified legacy CRC32 implementation.
- Create `src/core/Firmware/AioUpgradeProtocol.cs`: 0x0300 register frames and response matching.
- Create `src/core/Firmware/UpgradeStateMachine.cs`: phase/retry/cancel logic.
- Create `src/desktop/Firmware/FirmwareUploadStore.cs`: bounded temporary binary upload.
- Create `src/desktop/Firmware/FirmwareUpgradeService.cs`: serial and reconnection orchestration.
- Modify `src/desktop/Bridge/PageBridge.cs` and `Bridge/fetch-shim.js`: upgrade APIs.
- Modify `界面方案D/workspace.js`: upload, progress polling, cancel, before/after identity, errors.
- Create `界面方案D/tests/firmware-upgrade-ui.test.mjs`.
- Extend `tests/core/Program.cs` with firmware vectors and state-machine tests.

### Task 1: Reconcile Legacy Source and Protocol Document

**Files:**
- Create: `D:/ChatGPT/485上位机/docs/protocols/legacy-upgrade-reference-2026-11-28.md`
- Extend: `D:/ChatGPT/485上位机/tests/core/Program.cs`

**Interfaces:**
- Produces approved constants and explicit blockers for `AioUpgradeProtocol`.

- [ ] **Step 1: Extract exact legacy functions and vectors**

Record source archive path, `SendCmdUpdate`, `SendCmdInfo`, `SendCmdErase`, `SendData`, `SendCmdJmp`, `GetCRC32`, response parsing, target device codes, baud mapping, and file limits. Record the document definitions for `0x0300`, `0x0305`, `0x0306`, `0x0308`, `0x030A`, `0x030B`, `0x030C`, `0x030D`.

- [ ] **Step 2: Add failing vector tests**

Use legacy comments for CRC32:

```csharp
Equal(0x4ACADC12u, Crc32Mpeg2.Compute(new byte[] {0,1,2,3,4,5,6,7}));
Equal(0xF7D85919u, Crc32Mpeg2.Compute(new byte[] {0,1,2,3,4,5,6,7,8}));
Equal(0x6D6F4403u, Crc32Mpeg2.Compute(new byte[] {0,1,2,3,4,5,6,7,8,9}));
```

Add expected Modbus requests for request `0x030A=1`, erase `0x030B=1`, activate `0x030C=1`, metadata at `0x0305`, and data at `0x030D`.

- [ ] **Step 3: Mark conflicts explicitly**

The reference document must state that the PDF omits trigger values while legacy code uses `1`, and that PDF states a 230-byte register block containing 2-byte sequence plus 228-byte data. These values remain `legacy-confirmed/document-incomplete`, not production released.

- [ ] **Step 4: Verify the documentation contains no unresolved implicit assumption**

Run: `rg -n "TBD|TODO|assume|猜测" docs/protocols/legacy-upgrade-reference-2026-11-28.md`

Expected: no matches; every uncertainty has an explicit blocker and evidence source.

### Task 2: Implement Firmware File and Protocol Pure Core

**Files:**
- Create: `D:/ChatGPT/485上位机/src/core/Firmware/FirmwareImage.cs`
- Create: `D:/ChatGPT/485上位机/src/core/Firmware/Crc32Mpeg2.cs`
- Create: `D:/ChatGPT/485上位机/src/core/Firmware/AioUpgradeProtocol.cs`
- Extend: `D:/ChatGPT/485上位机/tests/core/Program.cs`

**Interfaces:**
- Produces: `FirmwareImage.Inspect`, `AioUpgradeProtocol.BuildRequestBoot`, `BuildMetadata`, `BuildErase`, `BuildPacket`, `BuildActivate`, `ParseStatus`, `MatchWriteAck`.

- [ ] **Step 1: Write failing file and frame tests**

Test minimum/maximum length, 4-byte alignment rule from legacy code, empty/all-00/all-FF files, CRC vectors, 228-byte packets, final short packet padding/count, big-endian packet sequence, Modbus CRC, and acknowledgement mismatch.

- [ ] **Step 2: Verify RED**

Run: `dotnet run --project tests/core/Linkbus.ProtocolCore.Tests.csproj`

- [ ] **Step 3: Implement the minimal pure protocol**

Keep target-specific constants in `AioUpgradeProfile`:

```csharp
new("electronic-control", 115200, dataBytesPerPacket: 228,
    slaveAddresses: new byte[] { 1, 2, 3, 4 }, executionEnabled: false,
    blockerCode: "UPGRADE_NOT_RELEASED");
new("vehicle-control", 9600, dataBytesPerPacket: 228,
    slaveAddresses: Array.Empty<byte>(), executionEnabled: false,
    blockerCode: "UPGRADE_TARGET_UNCONFIRMED");
```

Electronic-control starts disabled until its isolated-device validation is recorded. Vehicle-control remains disabled with an empty address allowlist until its 9600 identity/address evidence is recorded; selecting it returns `UPGRADE_TARGET_UNCONFIRMED` and sends no bytes.

- [ ] **Step 4: Verify GREEN**

Run: `dotnet run --project tests/core/Linkbus.ProtocolCore.Tests.csproj`

### Task 3: Implement the Upgrade State Machine

**Files:**
- Create: `D:/ChatGPT/485上位机/src/core/Firmware/UpgradeStateMachine.cs`
- Extend: `D:/ChatGPT/485上位机/tests/core/Program.cs`

**Interfaces:**
- Produces phases `preflight`, `switch-baud`, `reconnect`, `read-identity`, `enter-boot`, `metadata`, `erase`, `transfer`, `verify`, `activate`, `reconnect-app`, `readback-version`, `complete`, `failed`, `cancelled`.

- [ ] **Step 1: Write failing state-machine tests**

Cover successful transfer, packet retry up to 3 attempts, retry exhaustion, disconnect, cancel, status 7/8/9 failure mapping, wrong target identity, and no completion without version readback.

- [ ] **Step 2: Verify RED**

Run: `dotnet run --project tests/core/Linkbus.ProtocolCore.Tests.csproj`

- [ ] **Step 3: Implement deterministic transitions**

Use injected transport, clock, identity reader, and progress sink. Compute progress as `acknowledgedPackets / totalPackets`; reserve 95-100% for verify, activate, reconnect, and readback.

- [ ] **Step 4: Verify GREEN**

Run: `dotnet run --project tests/core/Linkbus.ProtocolCore.Tests.csproj`

### Task 4: Add Binary Upload and Desktop Upgrade Service

**Files:**
- Create: `D:/ChatGPT/485上位机/src/desktop/Firmware/FirmwareUploadStore.cs`
- Create: `D:/ChatGPT/485上位机/src/desktop/Firmware/FirmwareUpgradeService.cs`
- Modify: `D:/ChatGPT/485上位机/src/desktop/MainWindow.xaml.cs`
- Modify: `D:/ChatGPT/485上位机/src/desktop/Bridge/PageBridge.cs`
- Modify: `D:/ChatGPT/485上位机/src/desktop/Bridge/fetch-shim.js`

**Interfaces:**
- Produces APIs:
  - `POST /api/upgrade/uploads` -> `{ uploadId, chunkSize }`
  - `POST /api/upgrade/uploads/{id}/chunks` -> `{ offset, base64 }`
  - `POST /api/upgrade/start` -> `{ uploadId, protocol, profile, target, port, connectedAt }`
  - `GET /api/upgrade/status?id=...`
  - `POST /api/upgrade/cancel`

- [ ] **Step 1: Add failing upload/service tests**

Test out-of-order chunks, duplicate offset, declared-size mismatch, SHA-256 mismatch, upload expiry, wrong connection token, baud switch, identity mismatch, and cleanup after success/failure.

- [ ] **Step 2: Verify RED**

Run: `dotnet run --project tests/core/Linkbus.ProtocolCore.Tests.csproj`

- [ ] **Step 3: Implement bounded upload and service**

Limit one active upgrade per process, cap file size using the reconciled profile, store under `%LOCALAPPDATA%/Linkbus485/UpgradeTemp`, delete files on completion/cancel/expiry, and never run the upgrade on the UI dispatcher thread.

- [ ] **Step 4: Build and run tests**

Run: `dotnet run --project tests/core/Linkbus.ProtocolCore.Tests.csproj` then `dotnet build src/desktop/Linkbus.DesktopHost.csproj -c Release`.

### Task 5: Connect the Upgrade UI and Failure Diagnosis

**Files:**
- Modify: `D:/ChatGPT/485上位机/界面方案D/workspace.js`
- Modify: `D:/ChatGPT/485上位机/界面方案D/index.html`
- Modify: `D:/ChatGPT/485上位机/界面方案D/workspace.css`
- Create: `D:/ChatGPT/485上位机/界面方案D/tests/firmware-upgrade-ui.test.mjs`

**Interfaces:**
- Consumes: upload/start/status/cancel APIs.
- Produces: real progress, cancel button, symmetric before/after identity, structured failure and exported log.

- [ ] **Step 1: Write failing UI contract tests**

Test target/baud binding, file upload chunks, progress from acknowledged packets, cancel, failure code display, no success without `deviceAfter`, protocol switch cleanup, and Omi no-call behavior.

- [ ] **Step 2: Verify RED**

Run: `node --test tests/firmware-upgrade-ui.test.mjs`

- [ ] **Step 3: Replace the hypothetical `gate.bridge.upgradeFirmware` path**

Upload the actual bytes, start the host transaction, poll status, render `phase/code/reason/recommendation/lastAcknowledgedPacket`, and set 100% only when status is `complete` with a verified post-upgrade identity.

- [ ] **Step 4: Run complete automated verification**

Run:

```powershell
node --test tests/*.test.mjs
dotnet run --project ..\tests\core\Linkbus.ProtocolCore.Tests.csproj
dotnet build ..\src\desktop\Linkbus.DesktopHost.csproj -c Release
```

Expected: all pass; unresolved trigger/address evidence leaves the affected target blocked with an explicit reason.

### Task 6: Isolated Hardware Validation and Release Promotion

**Files:**
- Modify: `D:/ChatGPT/485上位机/docs/protocols/hardware-validation-ledger.md`
- Modify: `D:/ChatGPT/485上位机/src/desktop/Protocols/parameter-execution-registry.json` through the generator source only.
- Create: `D:/ChatGPT/485上位机/实物测试记录/2026-11-28/升级验收摘要.md`

**Interfaces:**
- Produces evidence required to promote a target from blocked to bench-enabled or production-enabled.

- [ ] **Step 1: Run non-destructive identity and status checks**

Record port, target, baud, slave address, protocol/profile, manufacturer, model, hardware, software, SN, supply voltage, and raw request/response frames.

- [ ] **Step 2: Validate one recoverable electronic-control unit**

Use a known-good firmware and rollback path. Verify normal upgrade, one forced packet retry, communication interruption recovery, wrong-file rejection, reconnect, and version readback.

- [ ] **Step 3: Record exact evidence**

Store firmware SHA-256, all stage timestamps, request/response frames, retry counts, before/after identity, failure injections, and operator conclusion. Never store a static sample as device evidence.

- [ ] **Step 4: Promote only the validated target**

Change validation status through the protocol matrix/generator source, regenerate the host registry, rerun all automated tests, and keep vehicle-control blocked until its own 9600 validation is complete.

