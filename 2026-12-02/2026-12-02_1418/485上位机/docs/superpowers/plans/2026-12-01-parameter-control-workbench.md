# 参数配置与车辆控制工作台 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将四协议的参数配置和车辆控制从静态协议字段展示升级为基于实物连接、能力注册表、读写回读验证和单项恢复的可执行工作台。

**Architecture:** 浏览器只提交能力 ID、当前运行上下文和目标值；桌面宿主从受信任的能力注册表解析定义，使用串口事务队列完成读取、写入、回读、恢复和车辆状态确认。协议库继续作为资料展示层，不能直接授予写入权限；所有操作绑定协议、Profile、端口、设备地址和连接代次。

**Tech Stack:** .NET 8 WPF desktop host, `System.IO.Ports`, existing `Linkbus.ProtocolCore` C# library, native JavaScript, WebView2 fetch shim, Node `node:test`, existing Playwright/Edge browser tests.

**Spec:** `D:/ChatGPT/485上位机/docs/superpowers/specs/2026-12-01-parameter-control-workbench-design.md`

## Global Constraints

- 只执行当前协议、Profile、设备地址和连接代次匹配的能力。
- `source-confirmed` 或 `needs-hardware-verification` 不等于可写；只有硬件验证并显式放行的记录才能执行。
- 参数写入成功必须同时具备有效写入响应和回读一致。
- 参数失败只自动恢复当前参数一次；原值未知或连接上下文变化时停止恢复。
- 批量参数独立执行，单项失败不阻断其他参数。
- 车辆控制必须二次确认，并同时验证控制器响应和车辆状态变化。
- 不使用模拟响应、协议默认值或静态示例帧判定实物成功。
- 四协议：小安、泰比特、一体机、欧米；欧米没有协议明确的能力不得借用其他协议字段。
- 不改变已完成的实时报文批处理和界面渲染合并机制。
- 任何写入、车辆控制和恢复操作都保留 TX/RX 原始报文及最终结果。

---

## 文件结构与责任边界

- Modify `D:/ChatGPT/485上位机/src/desktop/Protocols/parameter-execution-registry.json`: authoritative executable definitions and explicit validation gates.
- Create `D:/ChatGPT/485上位机/src/desktop/Parameters/ParameterRegistry.cs`: trusted registry loader, context filtering, capability DTOs, production gate checks.
- Create `D:/ChatGPT/485上位机/src/desktop/Parameters/ParameterTransactionService.cs`: read, write, readback, one-time restore, independent batch execution, audit records.
- Create `D:/ChatGPT/485上位机/src/desktop/Parameters/VehicleControlService.cs`: confirmed control command execution and state-change verification.
- Create `D:/ChatGPT/485上位机/src/desktop/Serial/SerialExchange.cs`: connection-token-bound request/response waiter over `SerialHost`.
- Modify `D:/ChatGPT/485上位机/src/desktop/Serial/SerialHost.cs`: expose connection token, RX subscription, and non-blocking matched exchange primitives without weakening existing passive capture.
- Modify `D:/ChatGPT/485上位机/src/desktop/Bridge/PageBridge.cs`: `/api/parameters/*` and `/api/vehicle-control/*` routes.
- Modify `D:/ChatGPT/485上位机/src/desktop/Bridge/fetch-shim.js`: route new parameter/control APIs through WebView2.
- Modify `D:/ChatGPT/485上位机/src/desktop/MainWindow.xaml.cs`: construct and inject registry/services with the single serial host.
- Modify `D:/ChatGPT/485上位机/src/desktop/Linkbus.DesktopHost.csproj`: reference the existing `src/core/Linkbus.ProtocolCore.csproj`.
- Modify `D:/ChatGPT/485上位机/src/core/Parameters/*` and `src/core/Modbus/ModbusRtu.cs` only when a missing pure-core contract is exposed by tests; these files already exist and must be extended, never recreated or duplicated.
- Modify `D:/ChatGPT/485上位机/界面方案D/index.html`: add parameter/control tabs and structured status areas while preserving upgrade tab.
- Modify `D:/ChatGPT/485上位机/界面方案D/workspace.js`: replace `gate.bridge.writeParameters`, load capabilities/current values, submit real API requests, and render per-item results.
- Modify `D:/ChatGPT/485上位机/界面方案D/workspace.css`: compact two-tab layout, read progress, transaction state, control confirmation/result styling.
- Create `D:/ChatGPT/485上位机/界面方案D/tests/parameter-control-ui.test.mjs`: browser contract and failure-state tests.
- Modify `D:/ChatGPT/485上位机/界面方案D/tests/direct-open.test.mjs`: desktop route and runtime-context regressions.
- Modify `D:/ChatGPT/485上位机/tests/core/Program.cs`: exchange and transaction test vectors if pure-core coverage is required.
- Create `D:/ChatGPT/485上位机/src/desktop/Parameters/parameter-audit-schema.json` only if the existing session export schema cannot represent per-operation evidence.

## Task 1: Freeze the executable capability contract

**Files:**
- Modify `src/desktop/Protocols/parameter-execution-registry.json`
- Modify `界面方案D/tools/parameter-registry-compiler.mjs`
- Modify `界面方案D/tests/parameter-registry-compiler.test.mjs`
- Modify `docs/protocols/hardware-validation-ledger.md` only for explicit validation record references

**Interfaces:**
- Produces registry entries with `id`, `protocol`, `profileId`, `role`, `address`, `kind` (`parameter` or `control`), `category`, `access`, `read`, `write`, `verify`, `risk`, `validationStatus`, `hardwareVerified`, `productionEnabled`, and `encoding`.
- `productionEnabled` remains `false` for every unverified definition.

- [ ] **Step 1: Add failing registry tests**

Add tests that require every executable record to have a unique ID, protocol/profile, explicit read/write/verify contract, risk, and validation evidence fields. Add cases proving a read-only field, ambiguous composite field, unsupported field, and unverified field cannot be executable.

- [ ] **Step 2: Run the focused test to verify the contract fails**

Run: `node --test tests/parameter-registry-compiler.test.mjs`

Expected: FAIL because current generated records do not yet carry control kind, read/write/verify contracts, or hardware gate fields.

- [ ] **Step 3: Extend the compiler and registry schema**

Keep scalar parsing and existing `ParameterCodec` assumptions. Add explicit schema fields without inferring protocol behavior from Chinese labels. Represent ambiguous commands as `blocked-composite` or `unsupported`; do not split addresses such as `A100.hi` or `0x30` control payloads unless the source and validation ledger provide an executable definition.

- [ ] **Step 4: Add only explicitly validated capability records**

Use the existing ledger as the gate. Until real evidence is entered, expose definitions as `待验证` and keep writes/controls disabled. Do not mark the currently connected device as validated from the fact that RX data exists.

- [ ] **Step 5: Regenerate and verify**

Run:

```powershell
node tools/generate-protocol-library.mjs
node --test tests/parameter-registry-compiler.test.mjs tests/protocol-baseline.test.mjs
```

Expected: all pass, generated registry is deterministic, and no unverified entry is executable.

- [ ] **Step 6: Commit**

```powershell
git add src/desktop/Protocols/parameter-execution-registry.json 界面方案D/tools/parameter-registry-compiler.mjs 界面方案D/tests/parameter-registry-compiler.test.mjs docs/protocols/hardware-validation-ledger.md
git commit -m "feat: define gated parameter control capabilities"
```

## Task 2: Add connection-token-bound serial exchange

**Files:**
- Create `src/desktop/Serial/SerialExchange.cs`
- Modify `src/desktop/Serial/SerialHost.cs`
- Modify `tests/core/Program.cs`

**Interfaces:**
- `SerialConnectionToken`: port, connectedAt, generation.
- `SerialExchange.ExchangeAsync(byte[] request, SerialConnectionToken token, Func<byte[], bool> matcher, TimeSpan timeout, int attempts, CancellationToken cancellationToken)`.
- Exchange result includes request hex, response hex, attempt count, elapsed time, and stable error code.

- [ ] **Step 1: Write failing exchange tests**

Cover: matching response; unrelated response ignored; wrong port ignored; old connection generation rejected; timeout; disconnect cancellation; retry exhaustion; serial write serialized with another exchange.

- [ ] **Step 2: Run the core test harness and confirm RED**

Run: `dotnet run --project tests/core/Linkbus.ProtocolCore.Tests.csproj`

Expected: compile/test failure because the exchange contract is absent.

- [ ] **Step 3: Implement the exchange without blocking the UI thread**

Register a waiter before writing, use the existing `SerialHost` RX buffer/event stream, match only the current port and connection token, and cancel all waiters when the active connection changes. Preserve passive capture and the existing low-level `Write` API.

- [ ] **Step 4: Run core tests and Release build**

Run:

```powershell
dotnet run --project tests/core/Linkbus.ProtocolCore.Tests.csproj
dotnet build src/desktop/Linkbus.DesktopHost.csproj --configuration Release
```

Expected: all exchange tests pass with no UI-thread blocking or compiler warnings.

- [ ] **Step 5: Commit**

```powershell
git add src/desktop/Serial/SerialExchange.cs src/desktop/Serial/SerialHost.cs tests/core/Program.cs
git commit -m "feat: add connection-bound serial exchange"
```

## Task 3: Implement trusted parameter reads and independent transactions

**Files:**
- Create `src/desktop/Parameters/ParameterRegistry.cs`
- Create `src/desktop/Parameters/ParameterTransactionService.cs`
- Modify `src/core/Parameters/ParameterDefinition.cs` only if registry mapping needs explicit register metadata
- Modify `src/core/Modbus/ModbusRtu.cs` only for missing readback matching behavior
- Extend `tests/core/Program.cs`

**Interfaces:**
- `ParameterRegistry.GetCapabilities(RuntimeContext context)` returns only current protocol/Profile/role capabilities and includes blocked reasons.
- `ParameterTransactionService.ReadAllAsync(RuntimeContext context, CancellationToken token)` returns per-definition current values and read errors.
- `ParameterTransactionService.ExecuteBatchAsync(RuntimeContext context, IReadOnlyList<ParameterChange> changes, CancellationToken token)` continues after individual failure and returns one result per change.
- Result fields: `definitionId`, `state`, `code`, `oldValue`, `targetValue`, `readbackValue`, `restoredValue`, `requestHex`, `responseHex`, `restoreRequestHex`, `restoreResponseHex`, `message`, timestamps.

- [ ] **Step 1: Add failing transaction tests**

Test: unknown ID rejected; browser protocol/profile mismatch rejected; unverified definition rejected; old connection token rejected; successful read/write/readback; CRC-invalid response rejected; write acknowledgement mismatch rejected; readback mismatch triggers exactly one restore; restore mismatch becomes `manual-confirmation`; one failure does not stop the next item; imported frames cannot satisfy a readback.

- [ ] **Step 2: Run the core tests and confirm RED**

Run: `dotnet run --project tests/core/Linkbus.ProtocolCore.Tests.csproj`

Expected: failures for the new service contract.

- [ ] **Step 3: Implement registry-owned context validation**

Resolve all definitions by server-side ID. Ignore browser-supplied address, access, scale, production flags, and frame values. Require current connection token, current protocol, matching profile, role/address and `hardwareVerified && productionEnabled` for execution. Allow read-only current-value collection only where the read contract is explicit.

- [ ] **Step 4: Implement independent parameter execution**

For each parameter: read and store old value, validate engineering range/enum/step with `ParameterCodec`, send the protocol-defined write, validate acknowledgement, read the same field, compare decoded value, and mark verified only on equality. On failure, attempt one restore only when the old value and unchanged connection context are known. Continue with the next batch item regardless of this item’s result.

- [ ] **Step 5: Implement read scheduling and audit evidence**

Serialize reads/writes on one device queue. Do not interleave a readback between another operation’s write and acknowledgement. Persist all raw TX/RX and stable codes in the returned operation result and session evidence.

- [ ] **Step 6: Run tests and build**

Run:

```powershell
dotnet run --project tests/core/Linkbus.ProtocolCore.Tests.csproj
dotnet build src/desktop/Linkbus.DesktopHost.csproj --configuration Release
```

- [ ] **Step 7: Commit**

```powershell
git add src/desktop/Parameters src/core/Parameters src/core/Modbus tests/core/Program.cs
git commit -m "feat: execute gated parameter transactions"
```

## Task 4: Implement vehicle-control transactions

**Files:**
- Create `src/desktop/Parameters/VehicleControlService.cs`
- Modify `src/desktop/Parameters/ParameterRegistry.cs`
- Modify `src/desktop/Bridge/PageBridge.cs` only after service tests are present
- Extend `tests/core/Program.cs`

**Interfaces:**
- `VehicleControlService.ExecuteAsync(RuntimeContext context, string capabilityId, CancellationToken token)`.
- Result includes `state`, `code`, `requestHex`, `responseHex`, `beforeState`, `afterState`, `message`, and timestamps.

- [ ] **Step 1: Write failing control tests**

Cover: every control requires a production-enabled capability; control confirmation is represented by the API request; valid response without state change fails; valid response plus expected state change succeeds; timeout, CRC error, device rejection, old response and disconnect fail; failed controls never auto-send a reverse command.

- [ ] **Step 2: Implement protocol-specific control verification**

Keep control schemas separate from scalar parameter schemas. Use the registered response matcher and state reader for each protocol/Profile. Do not treat “bytes written” as success. Reject controls with no explicit state-change rule.

- [ ] **Step 3: Run core tests and commit**

Run: `dotnet run --project tests/core/Linkbus.ProtocolCore.Tests.csproj`

```powershell
git add src/desktop/Parameters/VehicleControlService.cs src/desktop/Parameters/ParameterRegistry.cs tests/core/Program.cs
git commit -m "feat: verify vehicle control state changes"
```

## Task 5: Expose desktop APIs and inject services

**Files:**
- Modify `src/desktop/Bridge/PageBridge.cs`
- Modify `src/desktop/Bridge/fetch-shim.js`
- Modify `src/desktop/MainWindow.xaml.cs`
- Modify `界面方案D/tests/direct-open.test.mjs`

**Interfaces:**
- `GET /api/parameters/capabilities?protocol=&profile=&role=&connectionGeneration=` returns capabilities, gate reasons and context token.
- `POST /api/parameters/read` accepts only context token and capability IDs.
- `POST /api/parameters/execute` accepts `{ context, changes:[{definitionId, engineeringValue}] }`; browser values are never trusted for address, codec, gate, or production status.
- `GET /api/vehicle-control/capabilities` returns current controls and gate reasons.
- `PageBridge` returns structured HTTP errors for missing context, stale generation, protocol/profile/address mismatch, unknown IDs, and disabled capabilities.
- `POST /api/vehicle-control/execute` accepts `{ context, capabilityId, confirmationToken }`.

- [ ] **Step 1: Add failing route tests**

Require the host to return explicit errors for missing context, unknown IDs, stale connection generation, protocol mismatch, and disabled capabilities. Require successful responses to include structured per-item evidence, not a generic `written: N` count.

- [ ] **Step 2: Implement dependency injection and route validation**

Construct the registry, parameter service, and control service once in `MainWindow`. Keep all route work off the UI thread. `PageBridge` must not accept browser-supplied wire addresses or production flags.

- [ ] **Step 3: Extend the fetch shim**

Route only `/api/parameters/` and `/api/vehicle-control/` to the WebView2 host. Leave normal static file fetches and existing serial routes unchanged.

- [ ] **Step 4: Run route tests and Release build**

Run:

```powershell
node --test tests/direct-open.test.mjs
dotnet build src/desktop/Linkbus.DesktopHost.csproj --configuration Release
```

- [ ] **Step 5: Commit**

```powershell
git add src/desktop/Bridge src/desktop/MainWindow.xaml.cs 界面方案D/tests/direct-open.test.mjs
git commit -m "feat: expose parameter and vehicle control APIs"
```

## Task 6: Replace the parameter page and add vehicle-control UI

**Files:**
- Modify `界面方案D/index.html`
- Modify `界面方案D/workspace.js`
- Modify `界面方案D/workspace.css`
- Create `界面方案D/tests/parameter-control-ui.test.mjs`

**Interfaces:**
- UI consumes capabilities and operation results from Task 5.
- UI sends only definition IDs, engineering values, current context token, and control confirmation token.

- [ ] **Step 1: Add failing UI tests**

Test that the page shows protocol/Profile/address context and read progress; only current-context capabilities appear; unverified rows remain disabled; current values are loaded from `/api/parameters/read`; target input is disabled until read completion; parameter batch results remain per-row after partial failure; one failed row shows one restore attempt; controls require confirmation; control success requires `response + stateChanged`; no API call is made for unsupported controls.

- [ ] **Step 2: Implement the two tabs**

Keep the existing upgrade tab. Add `参数配置` and `车辆控制` tabs with categories from the capability registry. Render current value, target value, range/enum, read status, write status, restore status, and exact failure reason. Do not use semantic regexes to derive current values; bind by capability ID and protocol-defined address.

- [ ] **Step 3: Replace the nonexistent bridge write path**

Remove the dependency on `gate.bridge.writeParameters`. Load capabilities, call `/api/parameters/read`, submit `/api/parameters/execute`, preserve drafts after failures, clear only verified rows, and display old/target/readback/restored values plus TX/RX evidence.

- [ ] **Step 4: Add control confirmation and result handling**

Every control button opens the existing confirmation mechanism with protocol, device, command and impact. Submit only after confirmation. Disable duplicate submission while running and show response/state verification result. Never auto-send reverse controls.

- [ ] **Step 5: Run UI tests**

Run: `node --test tests/parameter-control-ui.test.mjs`

Expected: all new UI contracts pass, and direct-open mode remains usable without a desktop host.

- [ ] **Step 6: Commit**

```powershell
git add 界面方案D/index.html 界面方案D/workspace.js 界面方案D/workspace.css 界面方案D/tests/parameter-control-ui.test.mjs
git commit -m "feat: add parameter and vehicle control workbench"
```

## Task 7: Add session evidence and validation workflow

**Files:**
- Modify `界面方案D/hardware-integration.js`
- Modify `界面方案D/workspace.js`
- Modify `src/desktop/Parameters/ParameterTransactionService.cs`
- Modify `docs/protocols/hardware-validation-ledger.md`
- Modify `界面方案D/tests/direct-open.test.mjs`

**Interfaces:**
- Session export contains operation records with context, old/target/readback/restored values, raw TX/RX and result code.
- Validation promotion requires a real-device evidence record; UI cannot promote a capability.

- [ ] **Step 1: Add failing evidence tests**

Require exported sessions to distinguish device frames from imported frames and include parameter/control operations only from the current real session. Require no operation to be marked verified without response and readback/state evidence.

- [ ] **Step 2: Implement evidence collection**

Append operation results to the current runtime session, preserve the connection token and protocol context, and export them with the existing session/report format. Keep imported frames and sample data excluded from production evidence.

- [ ] **Step 3: Add a controlled ledger update path**

Record device model, serial number, protocol/Profile version, baud, date, operator, raw TX/RX file, expected value, measured value, threshold and result. Do not set `hardwareVerified` or `productionEnabled` automatically from a successful UI call; promotion remains an explicit reviewed change.

- [ ] **Step 4: Run focused tests and commit**

Run: `node --test tests/direct-open.test.mjs tests/parameter-control-ui.test.mjs`

```powershell
git add 界面方案D/hardware-integration.js 界面方案D/workspace.js src/desktop/Parameters/ParameterTransactionService.cs docs/protocols/hardware-validation-ledger.md 界面方案D/tests/direct-open.test.mjs
git commit -m "feat: record parameter control evidence"
```

## Self-review record

- Spec coverage: Tasks 1-2 cover the executable registry and real serial exchange; Tasks 3-4 cover parameter/control execution; Tasks 5-7 cover host routing, UI, evidence, and ledger; Task 8 covers automated and real-device release acceptance.
- Existing-core alignment: the plan extends `src/core/Parameters` and `src/core/Modbus` only when tests identify a missing contract; it does not recreate the existing files.
- Host alignment: `Linkbus.DesktopHost.csproj` must reference `src/core/Linkbus.ProtocolCore.csproj`; `fetch-shim.js` is embedded from `src/desktop/Bridge`, not copied into `界面方案D`.
- Placeholder scan: no TBD/TODO steps; every new interface has a concrete owner and test checkpoint.
- Safety: all production execution remains disabled until the validation ledger explicitly promotes a capability; the connected device is used only for read-only acceptance until then.

## Task 8: Four-protocol delivery verification and real-device acceptance

**Files:**
- No implementation files unless a verified defect is found; defects get a focused regression test first.
- Use existing `tests/*.test.mjs`, `tests/core/Program.cs`, release verifier and validation ledger.

- [ ] **Step 1: Run all automated checks**

```powershell
node --test tests/*.test.mjs
dotnet run --project tests/core/Linkbus.ProtocolCore.Tests.csproj
dotnet build src/desktop/Linkbus.DesktopHost.csproj --configuration Release
node 界面方案D/tools/verify-release-ui.mjs src/desktop/bin/Release/net8.0-windows/ui
git diff --check
```

Expected: zero test failures, zero build warnings/errors, release UI source parity passes, and no dirty generated artifacts except intentional task changes.

- [ ] **Step 2: Verify the running Release application without interrupting the device session**

Do not stop, rebuild over, relaunch, or disconnect the currently running `Linkbus485` process while the real device is attached. Record the process path and start time through read-only inspection. Install or run a new Release build only after the user confirms the device is disconnected or the active session may be interrupted.

- [ ] **Step 3: Validate read-only behavior on the connected device**

For each selected protocol/Profile: confirm port, baud, role/address, identity, current values, read progress, no unsupported rows, and no write button before the capability is explicitly validated. Confirm RX and parsed frames continue updating without UI stalls.

- [ ] **Step 4: Validate approved parameter capabilities one at a time**

For each approved row: capture old value, write a safe target value, verify ACK, verify readback, return to the original value using the normal workflow, and save evidence. Do not test high-risk controls on an unsecured vehicle.

- [ ] **Step 5: Validate failure handling with controlled faults**

Use a safe test setup to cause timeout, CRC error, stale response, readback mismatch and disconnect. Confirm one restore attempt for the affected parameter, continued execution of independent batch rows, and manual-confirmation state when restoration cannot be verified.

- [ ] **Step 6: Validate vehicle controls only with an approved fixture**

For each promoted control: confirm the mandatory confirmation step, valid response, expected state change, timeout/rejection messages, and absence of automatic reverse commands after failure. Record all raw traffic.

- [ ] **Step 7: Final delivery check**

Review the ledger for every promoted capability. Any unverified or ambiguous item remains visible as `待验证` and disabled. Report protocol-specific interference or missing evidence instead of marking the product complete.


