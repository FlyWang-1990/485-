# Parameter Transaction Reliability Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the TB-110 speed-limit transaction reliably distinguish a stable device write from bus contention, response mismatch, external-controller overwrite, and unverified power-cycle persistence.

**Architecture:** Add one serial transaction lease shared by desktop services, keep exact Modbus response matching in the protocol core, and extend the TB-110 transaction with repeated observation readbacks. The desktop service records connection-scoped verification and exposes an explicit post-reconnect persistence check; the UI renders stable result codes rather than treating any `verified=true` response as final persistence.

**Tech Stack:** .NET 8, WPF, System.IO.Ports, WebView2, vanilla JavaScript, Node test runner.

**Spec:** `docs/superpowers/specs/2026-12-02-parameter-and-electronic-control-upgrade-design.md`

## Global Constraints

- Never write during startup, protocol switching, capability refresh, or current-value refresh.
- Preserve every bit of `A100.hi`; only `A100.lo` may change.
- Require protocol `tb`, profile `TB-110`, slave `0x04`, and the current connection token.
- Do not claim persistence until a later connection generation reads the target value.
- Do not expose arbitrary register writes from the browser.
- Keep all parameters except `T11003` blocked.

---

### Task 1: Shared serial transaction lease

**Files:**
- Create: `src/core/Serial/SerialTransactionCoordinator.cs`
- Test: `tests/core/Program.cs`

**Interfaces:**
- Produces: `SerialTransactionCoordinator`, `SerialTransactionKind`, and `SerialTransactionLease`.
- Consumes: `SerialConnectionToken` from `src/core/Parameters/SerialExchange.cs`.

- [ ] **Step 1: Write failing lease exclusivity tests**

Add tests proving that a parameter lease blocks interactive and firmware leases, a released lease permits the next waiter, cancellation removes a waiter, and a connection-generation change invalidates the active lease.

```csharp
static void SerialTransactionLeaseIsExclusive()
{
    var token = new SerialConnectionToken("COM7", 100, 4);
    var coordinator = new SerialTransactionCoordinator(token);
    using var parameter = coordinator.AcquireAsync(
        token, SerialTransactionKind.Parameter, CancellationToken.None).GetAwaiter().GetResult();
    var interactive = coordinator.AcquireAsync(
        token, SerialTransactionKind.Interactive, CancellationToken.None);
    if (interactive.Wait(TimeSpan.FromMilliseconds(50)))
        throw new Exception("interactive lease entered while parameter lease was active");
    parameter.Dispose();
    using var acquired = interactive.WaitAsync(TimeSpan.FromSeconds(1)).GetAwaiter().GetResult();
}
```

- [ ] **Step 2: Run the focused core tests and verify RED**

Run: `dotnet run --project tests/core/Linkbus.ProtocolCore.Tests.csproj`

Expected: compilation fails because `SerialTransactionCoordinator` and lease types do not exist.

- [ ] **Step 3: Implement the minimal lease coordinator**

Use a `SemaphoreSlim(1,1)`, store the current connection token, validate before and after waiting, and return an `IDisposable` lease that releases exactly once. `UpdateConnection` must invalidate the previous generation and cancel queued acquisitions with `SERIAL_CONNECTION_CHANGED`.

- [ ] **Step 4: Run all core tests and verify GREEN**

Run: `dotnet run --project tests/core/Linkbus.ProtocolCore.Tests.csproj`

Expected: all tests pass with the new lease tests included.

- [ ] **Step 5: Commit the core lease**

```bash
git add tests/core/Program.cs src/core/Serial/SerialTransactionCoordinator.cs
git commit -m "feat: add exclusive serial transaction leases"
```

---

### Task 2: Stable readback and overwrite detection

**Files:**
- Modify: `src/core/Parameters/TaiBitParameterTransaction.cs`
- Test: `tests/core/Program.cs`

**Interfaces:**
- Consumes: `SerialTransactionLease` from Task 1 at the service boundary.
- Produces: `TaiBitSpeedLimitWriteResult.Stability`, `ObservationReadbacks`, and `ParameterTransactionException` code `PARAMETER_OVERWRITTEN_BY_CONTROLLER`.

- [ ] **Step 1: Write failing overwrite-observation tests**

Add one test where immediate readback is `0xC01E` but a later readback becomes `0xC019`; assert the transaction throws `PARAMETER_OVERWRITTEN_BY_CONTROLLER` without restoring, because the external controller has already demonstrated ownership. Add a stable test with three matching readbacks.

```csharp
var error = Throws<ParameterTransactionException>(
    () => transaction.WriteSpeedLimitAsync(token, 4, 30, CancellationToken.None)
        .GetAwaiter().GetResult(),
    "PARAMETER_OVERWRITTEN_BY_CONTROLLER");
Equal(false, error.Restored);
```

- [ ] **Step 2: Run core tests and verify RED**

Run: `dotnet run --project tests/core/Linkbus.ProtocolCore.Tests.csproj`

Expected: the existing transaction returns success after the first matching readback.

- [ ] **Step 3: Extend the transaction with explicit observation policy**

Add constructor options `observationReadCount` and `observationDelay`. After the first verified readback, perform two more reads by default. Return `Stability = "written-and-stable"` only when every read matches the complete target register. Map any later mismatch to `PARAMETER_OVERWRITTEN_BY_CONTROLLER` and include expected/actual register values in the exception.

- [ ] **Step 4: Preserve existing mismatch restoration behavior**

Keep the current one-time restore only for the first readback mismatch. Add a regression assertion that the restore frame still writes the original complete `0xC019` register.

- [ ] **Step 5: Run all core tests and verify GREEN**

Run: `dotnet run --project tests/core/Linkbus.ProtocolCore.Tests.csproj`

- [ ] **Step 6: Commit overwrite detection**

```bash
git add tests/core/Program.cs src/core/Parameters/TaiBitParameterTransaction.cs
git commit -m "fix: detect controller overwrite after parameter writes"
```

---

### Task 3: Desktop lease integration and transaction evidence

**Files:**
- Modify: `src/desktop/MainWindow.xaml.cs`
- Modify: `src/desktop/Parameters/ParameterTransactionService.cs`
- Modify: `src/desktop/Serial/SerialHost.cs`
- Modify: `src/desktop/Bridge/PageBridge.cs`
- Test: `tests/core/Program.cs`

**Interfaces:**
- Consumes: `SerialTransactionCoordinator` from Task 1.
- Produces: parameter execution payload fields `stability`, `observationReadbacks`, `connectionGeneration`, `originalRegisterValue`, and `appliedRegisterValue`.

- [ ] **Step 1: Write a failing service-level lease test using a fake serial transport**

Extract a narrow `ISerialTransactionPort` interface exposing `ConnectionToken`, `Write`, `RxReceived`, and `ConnectionChanged`. Test that a parameter execution holds the parameter lease until the final observation readback and rejects a concurrent interactive write with `SERIAL_TRANSACTION_BUSY`.

- [ ] **Step 2: Run the focused tests and verify RED**

Run: `dotnet run --project tests/core/Linkbus.ProtocolCore.Tests.csproj`

Expected: the service cannot be constructed with a fake port and no shared lease exists.

- [ ] **Step 3: Add the shared coordinator to desktop composition**

Create one coordinator in `MainWindow`, update it from `SerialHost.ConnectionChanged`, and inject it into `ParameterTransactionService`. Route browser `/api/serial/write` through an `Interactive` lease so it cannot interleave with parameter or upgrade transactions.

- [ ] **Step 4: Normalize serial errors**

Map idle-window failure to `PARAMETER_BUS_BUSY`, response timeout to `PARAMETER_RESPONSE_TIMEOUT`, write acknowledgement mismatch to `PARAMETER_ACK_MISMATCH`, and connection changes to `SERIAL_CONNECTION_CHANGED`. Do not collapse these into HTTP 400 generic messages.

- [ ] **Step 5: Return structured evidence**

Return the complete raw register values, stable result, count of observation readbacks, port, connected-at timestamp, and generation. Keep `hardwareVerified=false` until the hardware procedure passes.

- [ ] **Step 6: Run core tests and Release build**

Run:

```bash
dotnet run --project tests/core/Linkbus.ProtocolCore.Tests.csproj
dotnet build src/desktop/Linkbus.DesktopHost.csproj --configuration Release
```

Expected: zero test failures, zero build errors, zero build warnings.

- [ ] **Step 7: Commit desktop integration**

```bash
git add src/desktop/MainWindow.xaml.cs src/desktop/Parameters/ParameterTransactionService.cs src/desktop/Serial/SerialHost.cs src/desktop/Bridge/PageBridge.cs tests/core/Program.cs
git commit -m "feat: coordinate reliable desktop parameter transactions"
```

---

### Task 4: Power-cycle persistence records

**Files:**
- Create: `src/desktop/Parameters/ParameterVerificationStore.cs`
- Modify: `src/desktop/Parameters/ParameterTransactionService.cs`
- Modify: `src/desktop/Bridge/PageBridge.cs`
- Test: `tests/core/Program.cs`

**Interfaces:**
- Produces: `POST /api/parameters/verify-persistence` and connection-scoped pending verification records.
- Consumes: stable write evidence from Task 3.

- [ ] **Step 1: Write failing persistence-state tests**

Test that a stable write creates a pending record containing definition, target, original value, port identity, and old generation. Verification on the same generation returns `PARAMETER_PERSISTENCE_NOT_VERIFIED`. Verification after a later generation reads the target returns `persisted-after-power-cycle`; a different value returns `volatile-or-overwritten`.

- [ ] **Step 2: Run core tests and verify RED**

Run: `dotnet run --project tests/core/Linkbus.ProtocolCore.Tests.csproj`

- [ ] **Step 3: Implement an in-memory verification store**

Store only the most recent pending verification per protocol/profile/definition/port identity. Clear it when the user restores the original value or selects another protocol. Do not claim that a reconnect alone proves a physical power cycle; label the result as operator-confirmed power-cycle verification and require an explicit API action.

- [ ] **Step 4: Add the verification endpoint**

The endpoint performs a fresh device read through a Parameter lease and returns the persistence state. It never writes.

- [ ] **Step 5: Run core tests and build**

Run:

```bash
dotnet run --project tests/core/Linkbus.ProtocolCore.Tests.csproj
dotnet build src/desktop/Linkbus.DesktopHost.csproj --configuration Release
```

- [ ] **Step 6: Commit persistence records**

```bash
git add src/desktop/Parameters/ParameterVerificationStore.cs src/desktop/Parameters/ParameterTransactionService.cs src/desktop/Bridge/PageBridge.cs tests/core/Program.cs
git commit -m "feat: verify parameter persistence after reconnection"
```

---

### Task 5: Parameter UI evidence and errors

**Files:**
- Modify: `界面方案D/workspace.js`
- Modify: `界面方案D/index.html`
- Test: `界面方案D/tests/direct-open.test.mjs`
- Test: `界面方案D/tests/delivery-ui.test.mjs`

**Interfaces:**
- Consumes: structured execution and persistence payloads from Tasks 3 and 4.
- Produces: visible states for stable, overwritten, pending power-cycle verification, persisted, and volatile.

- [ ] **Step 1: Write failing browser tests**

Extend the existing TB-110 test so a stable response displays `本次连接内稳定，待断电验证`. Add tests that `PARAMETER_OVERWRITTEN_BY_CONTROLLER` displays a failure and never updates the current value, and that a later persistence response displays `断电重连后保持`.

- [ ] **Step 2: Run the focused browser tests and verify RED**

Run: `node --test --test-name-pattern="TB-110 parameter" 界面方案D/tests/direct-open.test.mjs`

- [ ] **Step 3: Render structured transaction states**

Do not infer success from `verified` alone. Require `stability === "written-and-stable"`. Preserve error codes in the displayed status. Add a user-triggered `断电重连后验证` action only when a pending verification record exists.

- [ ] **Step 4: Run focused and full UI tests**

Run:

```bash
node --test --test-name-pattern="TB-110 parameter" 界面方案D/tests/direct-open.test.mjs
node --test 界面方案D/tests/*.test.mjs
```

- [ ] **Step 5: Commit UI evidence handling**

```bash
git add 界面方案D/workspace.js 界面方案D/index.html 界面方案D/tests/direct-open.test.mjs 界面方案D/tests/delivery-ui.test.mjs
git commit -m "feat: show parameter stability and persistence evidence"
```

---

### Task 6: Release and recoverable hardware validation

**Files:**
- Modify: `src/desktop/Linkbus.DesktopHost.csproj`
- Modify: `界面方案D/index.html`
- Create: `docs/protocols/evidence/2026-12-02-tb110-parameter-validation.md`

**Interfaces:**
- Produces: a new versioned delivery directory and a hardware evidence ledger.

- [ ] **Step 1: Run the complete automated gate**

Run:

```bash
dotnet run --project tests/core/Linkbus.ProtocolCore.Tests.csproj
node --test 界面方案D/tests/*.test.mjs
dotnet build src/desktop/Linkbus.DesktopHost.csproj --configuration Release
node 界面方案D/tools/verify-release-ui.mjs
git diff --check
```

- [ ] **Step 2: Publish a new immutable build**

Increment the build identity and publish to `_delivery/20261202-<new-version>`. Never overwrite the currently running executable.

- [ ] **Step 3: Execute the real TB-110 acceptance procedure**

Record: original `A100`, safe target, write request, ACK, all observation readbacks, any contention waits, reconnect generation, post-power-cycle read, and restoration to the original value.

- [ ] **Step 4: Update capability flags only from evidence**

Set `hardwareVerified=true` only after all acceptance steps pass. Set `productionEnabled=true` only after both target write and original-value restoration pass on the same device.

- [ ] **Step 5: Commit release metadata and evidence**

```bash
git add src/desktop/Linkbus.DesktopHost.csproj 界面方案D/index.html docs/protocols/evidence/2026-12-02-tb110-parameter-validation.md
git commit -m "release: validate TB-110 parameter transactions"
```

