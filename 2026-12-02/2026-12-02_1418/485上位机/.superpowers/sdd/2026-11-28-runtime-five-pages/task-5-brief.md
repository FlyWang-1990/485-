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
