# Parameter Transaction Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the non-existent parameter bridge with an authoritative, address-matched parameter read/write/readback transaction engine.

**Architecture:** Put encoding, Modbus framing, response matching, and transaction state in a UI-independent .NET class library. The desktop host owns the execution registry and serial exchange; the browser submits only definition IDs and engineering values and displays structured results.

**Tech Stack:** .NET 8 class library, System.IO.Ports, native JavaScript, Node tests, dependency-free .NET console test harness.

**Spec:** `D:/ChatGPT/485上位机/docs/superpowers/specs/2026-11-28-five-page-runtime-parameter-upgrade-design.md`

## Global Constraints

- Never trust a browser-supplied address, scale, access mode, or production flag.
- The host resolves every definition ID from its embedded execution registry.
- Only exact address/profile/device matches may provide a current value.
- Write success requires a matching acknowledgement and a matching readback.
- High-risk drive, lock, reset, and power parameters cannot join normal batch writes.
- All currently unverified definitions remain blocked until a real validation ledger entry is explicitly promoted.
- This directory is not a Git repository; use passing test checkpoints instead of commit steps.

---

## File Structure

- Create `src/core/Linkbus.ProtocolCore.csproj`: pure protocol/transaction library.
- Create `src/core/Parameters/ParameterDefinition.cs`: authoritative parameter schema.
- Create `src/core/Parameters/ParameterCodec.cs`: engineering/raw conversion and validation.
- Create `src/core/Modbus/ModbusRtu.cs`: CRC, read/write frame builders, response parsing.
- Create `src/core/Parameters/ParameterTransaction.cs`: transaction state machine.
- Create `src/desktop/Parameters/ParameterRegistry.cs`: load embedded registry and enforce gates.
- Create `src/desktop/Parameters/ParameterTransactionService.cs`: serial exchange orchestration.
- Modify `src/desktop/Serial/SerialHost.cs`: connection token and matched exchange API.
- Modify `src/desktop/Bridge/PageBridge.cs`: parameter capabilities and execute endpoints.
- Modify `src/desktop/Bridge/fetch-shim.js`: route `/api/parameters/*`.
- Modify `界面方案D/workspace.js`: call the real API and display structured status.
- Modify `界面方案D/tools/generate-protocol-library.mjs`: emit browser JS and host execution JSON.
- Create `tests/core/Linkbus.ProtocolCore.Tests.csproj` and `tests/core/Program.cs`: no-package test harness.
- Create `界面方案D/tests/parameter-ui.test.mjs`: browser contract tests.

### Task 1: Compile an Authoritative Execution Registry

**Files:**
- Modify: `D:/ChatGPT/485上位机/界面方案D/tools/generate-protocol-library.mjs`
- Create: `D:/ChatGPT/485上位机/src/desktop/Protocols/parameter-execution-registry.json`
- Modify: `D:/ChatGPT/485上位机/界面方案D/tests/protocol-baseline.test.mjs`

**Interfaces:**
- Produces registry records with `id`, `protocol`, `profileId`, `address`, `access`, `dataType`, `endian`, `scale`, `offset`, `range`, `risk`, `validationStatus`, `productionEnabled`.

- [ ] **Step 1: Add a failing generated-registry test**

```js
test('host parameter registry contains only explicitly encodable definitions', async () => {
  const rows = JSON.parse(await readFile(hostRegistry, 'utf8'));
  assert.equal(rows.every(row => row.id && row.address && row.encoding), true);
  assert.equal(rows.some(row => row.productionEnabled === true), false);
});
```

- [ ] **Step 2: Verify RED**

Run: `node --test tests/protocol-baseline.test.mjs`

- [ ] **Step 3: Extend the generator**

Parse only explicit forms such as `0.1`, `raw-50`, integer range text, and named enums. Mark ambiguous scale/range as `encoding.complete=false`; never infer missing units. Write JSON with stable key ordering.

- [ ] **Step 4: Regenerate and test**

Run:

```powershell
node tools/generate-protocol-library.mjs
node --test tests/protocol-baseline.test.mjs
```

Expected: PASS and no generated row is production enabled.

### Task 2: Implement Parameter and Modbus Pure Core

**Files:**
- Create: `D:/ChatGPT/485上位机/src/core/Linkbus.ProtocolCore.csproj`
- Create: `D:/ChatGPT/485上位机/src/core/Parameters/ParameterDefinition.cs`
- Create: `D:/ChatGPT/485上位机/src/core/Parameters/ParameterCodec.cs`
- Create: `D:/ChatGPT/485上位机/src/core/Modbus/ModbusRtu.cs`
- Create: `D:/ChatGPT/485上位机/tests/core/Linkbus.ProtocolCore.Tests.csproj`
- Create: `D:/ChatGPT/485上位机/tests/core/Program.cs`

**Interfaces:**
- Produces: `ParameterCodec.Encode(ParameterDefinition, decimal)`, `Decode(...)`, `ModbusRtu.BuildRead`, `BuildWriteMultiple`, `ParseResponse`.

- [ ] **Step 1: Write failing core tests**

```csharp
Equal(new byte[] { 0x01, 0xF4 }, ParameterCodec.Encode(voltage01V, 50.0m));
Throws<ParameterException>(() => ParameterCodec.Encode(voltage01V, 5000m), "PARAMETER_VALUE_INVALID");
Equal("01 10 02 07 00 01", Hex(ModbusRtu.BuildWriteMultiplePdu(1, 0x0207, new ushort[] { 500 })));
```

Add tests for negative offset, enum, big-endian words, overflow, invalid scale, CRC, exception response, and mismatched acknowledgement.

- [ ] **Step 2: Verify RED**

Run: `dotnet run --project tests/core/Linkbus.ProtocolCore.Tests.csproj`

- [ ] **Step 3: Implement minimal pure core**

Use explicit decimal math and checked integer conversion. Return stable error codes through `ParameterException.Code`.

- [ ] **Step 4: Verify GREEN**

Run: `dotnet run --project tests/core/Linkbus.ProtocolCore.Tests.csproj`

Expected: console prints all parameter/Modbus cases as PASS.

### Task 3: Add Serial Connection Tokens and Matched Exchange

**Files:**
- Modify: `D:/ChatGPT/485上位机/src/desktop/Serial/SerialHost.cs`
- Create: `D:/ChatGPT/485上位机/src/desktop/Serial/SerialExchange.cs`
- Extend: `D:/ChatGPT/485上位机/tests/core/Program.cs`

**Interfaces:**
- Produces: `SerialConnectionToken(port, connectedAt, generation)` and `ExchangeAsync(request, token, matcher, timeout, attempts, cancellationToken)`.

- [ ] **Step 1: Add failing exchange tests with an in-memory transport**

Test matching response, unrelated traffic ignored, timeout, disconnect generation change, and retry exhaustion.

- [ ] **Step 2: Verify RED**

Run: `dotnet run --project tests/core/Linkbus.ProtocolCore.Tests.csproj`

- [ ] **Step 3: Implement exchange without blocking the UI thread**

Register a waiter before writing, accumulate new RX bytes, satisfy only the supplied matcher, and cancel all waiters when connection generation changes. Keep `SerialHost.Write` as the low-level write primitive.

- [ ] **Step 4: Build and run tests**

Run:

```powershell
dotnet run --project tests/core/Linkbus.ProtocolCore.Tests.csproj
dotnet build src/desktop/Linkbus.DesktopHost.csproj --configuration Release
```

### Task 4: Implement Parameter Transaction Service and API

**Files:**
- Create: `D:/ChatGPT/485上位机/src/desktop/Parameters/ParameterRegistry.cs`
- Create: `D:/ChatGPT/485上位机/src/desktop/Parameters/ParameterTransactionService.cs`
- Modify: `D:/ChatGPT/485上位机/src/desktop/MainWindow.xaml.cs`
- Modify: `D:/ChatGPT/485上位机/src/desktop/Bridge/PageBridge.cs`
- Modify: `D:/ChatGPT/485上位机/src/desktop/Bridge/fetch-shim.js`

**Interfaces:**
- Produces: `GET /api/parameters/capabilities` and `POST /api/parameters/execute`.
- Request: `{ protocol, profile, connectionGeneration, changes:[{ definitionId, engineeringValue }] }`.
- Result: `{ verified, transactions:[{ definitionId, state, code, oldValue, targetValue, readbackValue, requestHex, responseHex, message }] }`.

- [ ] **Step 1: Add failing route and service tests**

Require the host to reject an unknown ID, browser-supplied protocol mismatch, unverified definition, changed connection generation, mismatched write acknowledgement, and readback mismatch.

- [ ] **Step 2: Verify RED**

Run: `dotnet run --project tests/core/Linkbus.ProtocolCore.Tests.csproj`

- [ ] **Step 3: Implement registry-owned transactions**

Resolve definitions by ID in the host. For Modbus definitions: read old value with `0x03`, write with `0x10`, match address/function/start/count, then read the same address and compare decoded engineering values. Stop a batch after failure and mark remaining items `not-executed`.

- [ ] **Step 4: Build and run all core tests**

Run: `dotnet run --project tests/core/Linkbus.ProtocolCore.Tests.csproj` then `dotnet build src/desktop/Linkbus.DesktopHost.csproj -c Release`.

### Task 5: Connect the Parameter UI to the Real API

**Files:**
- Modify: `D:/ChatGPT/485上位机/界面方案D/workspace.js`
- Create: `D:/ChatGPT/485上位机/界面方案D/tests/parameter-ui.test.mjs`
- Modify: `D:/ChatGPT/485上位机/界面方案D/workspace.css`

**Interfaces:**
- Consumes: parameter APIs from Task 4 and runtime session from the foundation plan.
- Produces: exact current-value binding and per-row transaction feedback.

- [ ] **Step 1: Write failing UI tests**

Test that current values bind by definition/address, not semantic regex; blocked definitions stay disabled; partial batch failure leaves per-row states; imported frames cannot enable writes.

- [ ] **Step 2: Verify RED**

Run: `node --test tests/parameter-ui.test.mjs`

- [ ] **Step 3: Replace `gate.bridge.writeParameters`**

Call `/api/parameters/execute` with definition IDs and values only. Render `oldValue`, `targetValue`, `readbackValue`, `code`, and `message`. Preserve drafts after failure and clear only verified rows.

- [ ] **Step 4: Run all frontend and desktop checks**

Run:

```powershell
node --test tests/*.test.mjs
dotnet run --project ..\tests\core\Linkbus.ProtocolCore.Tests.csproj
dotnet build ..\src\desktop\Linkbus.DesktopHost.csproj -c Release
```

Expected: all pass; production write buttons remain disabled until a registry row is explicitly validated and released.

