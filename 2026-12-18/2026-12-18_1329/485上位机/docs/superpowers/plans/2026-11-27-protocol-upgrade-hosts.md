# Protocol Upgrade Hosts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 按协议和 Profile 分流升级页面，支持一体机车控/电控目标与 9600/115200 自动绑定，同时保持真实 OTA 的硬件验证门禁。

**Architecture:** 浏览器 UI 只负责展示协议驱动状态、预检、文件和审计结果；桌面宿主通过统一桥契约提供串口状态、身份读取和升级状态。小安、泰比特、一体机 Profile 独立取定义，欧米始终阻断。

**Tech Stack:** 原生 HTML/CSS/JavaScript、Node test、Playwright、.NET 8 WPF、WebView2、System.IO.Ports。

**Spec:** `D:/ChatGPT/485上位机/docs/superpowers/specs/2026-11-27-protocol-upgrade-hosts-design.md`

## Global Constraints

- 未经协议字段完整核对和实物验证的升级能力保持 `productionEnabled=false`、`hardwareVerified=false`。
- 一体机车控固定 9600，电控固定 115200；错配不可提交。
- 欧米升级显示“欧米升级暂不实施”，不得调用升级桥。
- 未连接设备时不得显示静态设备数据或演示报文。
- 不运行旧 EXE，不向真实串口发送升级帧。
- 手工编辑使用 apply_patch；完成前运行前端测试和桌面构建。

### Task 1: 修复直接打开页面的运行时错误

**Files:**
- Modify: `D:/ChatGPT/485上位机/界面方案D/hardware-integration.js`
- Test: `D:/ChatGPT/485上位机/界面方案D/tests/direct-open.test.mjs`

**Interfaces:**
- Consumes: 当前 `frames`, `state`, `renderFrames()` 数据流。
- Produces: 清空/切换协议时无未定义变量，未连接时无演示帧。

- [ ] **Step 1: Write the failing test**

在直接打开测试中保留页面错误收集，并增加断言：点击“清空报文”和切换协议后 `errors` 仍为空，报文列表仍为零条。

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test D:/ChatGPT/485上位机/界面方案D/tests/direct-open.test.mjs`

Expected: FAIL，页面错误包含 `demoCleared is not defined`。

- [ ] **Step 3: Write minimal implementation**

删除 `hardware-integration.js` 中对已移除 `demoCleared` 的赋值和读取；清空操作只隐藏真实/导入帧并重置选中帧，协议切换只重置流状态。

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test D:/ChatGPT/485上位机/界面方案D/tests/direct-open.test.mjs`

Expected: 页面错误断言通过，已有测试失败项继续保留给后续任务处理。

### Task 2: 实现一体机目标与波特率分流

**Files:**
- Modify: `D:/ChatGPT/485上位机/界面方案D/index.html`
- Modify: `D:/ChatGPT/485上位机/界面方案D/workspace.js`
- Modify: `D:/ChatGPT/485上位机/界面方案D/workspace.css`
- Modify: `D:/ChatGPT/485上位机/界面方案D/tests/direct-open.test.mjs`

**Interfaces:**
- Consumes: `protocol`, `protocolProfile`, `upgradeTarget`、升级预检渲染函数。
- Produces: `#upgradeBaud`、目标绑定逻辑和错误提示。

- [ ] **Step 1: Write the failing test**

保留并扩展现有测试：选择一体机协议后检查目标只有 `vehicle-control/electronic-control`；车控选择后波特率为 `9600`，电控选择后为 `115200`；切换协议隐藏目标控件并清除文件摘要、进度和前后身份。

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test D:/ChatGPT/485上位机/界面方案D/tests/direct-open.test.mjs`

Expected: FAIL，缺少 `#upgradeBaud` 或目标绑定行为。

- [ ] **Step 3: Write minimal implementation**

在升级工具栏加入只读/受控的 `#upgradeBaud` 下拉和目标提示；在 workspace 的协议、目标变化处理器中使用映射：

```js
const integratedTargetBaud = { 'vehicle-control': '9600', 'electronic-control': '115200' };
```

目标为空时清除波特率；非一体机隐藏目标和波特率；目标变化时清除旧文件与状态，并让预检读取同一映射。

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test D:/ChatGPT/485上位机/界面方案D/tests/direct-open.test.mjs`

Expected: 目标、波特率、清理状态测试通过。

### Task 3: 加固升级门禁与欧米阻断

**Files:**
- Modify: `D:/ChatGPT/485上位机/界面方案D/workspace.js`
- Modify: `D:/ChatGPT/485上位机/界面方案D/index.html`
- Test: `D:/ChatGPT/485上位机/界面方案D/tests/direct-open.test.mjs`

**Interfaces:**
- Consumes: `LinkbusProtocolLibraryEntries`, `LinkbusSerialBridge`, 当前连接状态。
- Produces: `canExecuteUpgrade(request)`、结构化阻断信息和不调用桥的欧米流程。

- [ ] **Step 1: Write the failing test**

增加测试：欧米选择升级页面后显示阻断；即使注入模拟 `upgradeFirmware` 也不产生调用。为一体机目标与波特率错配注入状态，断言开始按钮 disabled 且错误码为 `BAUD_TARGET_MISMATCH`。

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test D:/ChatGPT/485上位机/界面方案D/tests/direct-open.test.mjs`

Expected: FAIL，当前门禁未覆盖目标波特率和欧米桥调用阻断。

- [ ] **Step 3: Write minimal implementation**

把门禁结果统一为 `{ allowed, code, reason, recommendation }`；升级点击前检查连接、身份、Profile、目标、绑定波特率、文件、协议库 production 标志和桥能力。欧米直接返回 `OMI_UPGRADE_DISABLED`，不进入桥调用。

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test D:/ChatGPT/485上位机/界面方案D/tests/direct-open.test.mjs`

Expected: 欧米和错配测试通过。

### Task 4: 对齐升级前后身份、进度和失败诊断

**Files:**
- Modify: `D:/ChatGPT/485上位机/界面方案D/index.html`
- Modify: `D:/ChatGPT/485上位机/界面方案D/workspace.js`
- Modify: `D:/ChatGPT/485上位机/界面方案D/workspace.css`
- Test: `D:/ChatGPT/485上位机/界面方案D/tests/direct-open.test.mjs`

**Interfaces:**
- Consumes: `UpgradeState` 的 `phase/progress/error/deviceBefore/deviceAfter`。
- Produces: 对称身份卡片、进度条、阶段/错误码/原因/建议展示和审计记录。

- [ ] **Step 1: Write the failing test**

测试模拟桥返回阶段进度和失败对象，断言升级前后身份字段对称、进度达到 100 时必须有 `deviceAfter`，失败区域包含 phase/code/reason/recommendation。

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test D:/ChatGPT/485上位机/界面方案D/tests/direct-open.test.mjs`

Expected: FAIL，缺少部分字段或失败诊断展示。

- [ ] **Step 3: Write minimal implementation**

使用统一身份字段渲染器，未知值显示“未知”；桥进度回调只更新当前状态，不生成虚假成功；只有重新读取身份成功才设置完成态；错误按 phase/code/reason/recommendation 渲染。

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test D:/ChatGPT/485上位机/界面方案D/tests/direct-open.test.mjs`

Expected: 身份、进度和失败诊断测试通过。

### Task 5: 对齐桌面桥契约并构建验证

**Files:**
- Modify: `D:/ChatGPT/485上位机/src/desktop/Bridge/PageBridge.cs`
- Modify: `D:/ChatGPT/485上位机/src/desktop/Linkbus.DesktopHost.csproj` only if required by existing references
- Test: `D:/ChatGPT/485上位机/src/desktop/Linkbus.DesktopHost.csproj`

**Interfaces:**
- Consumes: 页面端 `getState/scanPorts/connect/disconnect/readIdentity/upgradeFirmware` 契约。
- Produces: 未实现真实 OTA 时返回明确 disabled 状态，不能伪造成功。

- [ ] **Step 1: Write the failing contract test or compile guard**

先检查 `PageBridge.cs` 是否暴露升级调用；若不存在，新增最小宿主契约测试/静态检查，要求 `upgradeFirmware` 路径返回明确的未放行错误而不是成功。

- [ ] **Step 2: Run the guard to verify it fails**

Run: `rg -n "upgradeFirmware|NO_SERIAL_BRIDGE|UPGRADE_DEFINITION_INCOMPLETE" D:/ChatGPT/485上位机/src/desktop/Bridge/PageBridge.cs`

Expected: FAIL 或无法找到完整契约。

- [ ] **Step 3: Write minimal implementation**

在桥层添加结构化的未放行返回值和错误字段，保留真实串口读写，不增加任何升级帧发送逻辑。

- [ ] **Step 4: Build the desktop host**

Run: `dotnet build D:/ChatGPT/485上位机/src/desktop/Linkbus.DesktopHost.csproj --configuration Release`

Expected: PASS；桥未放行不影响现有连接/读取功能。

### Task 6: 全量验证与打开新版

**Files:**
- Test: `D:/ChatGPT/485上位机/界面方案D/tests/direct-open.test.mjs`
- Test: `D:/ChatGPT/485上位机/src/desktop/Linkbus.DesktopHost.csproj`

- [ ] **Step 1: Run frontend tests**

Run: `node --test D:/ChatGPT/485上位机/界面方案D/tests/direct-open.test.mjs`

- [ ] **Step 2: Run desktop build**

Run: `dotnet build D:/ChatGPT/485上位机/src/desktop/Linkbus.DesktopHost.csproj --configuration Release`

- [ ] **Step 3: Inspect changed files**

Run: `git -C D:/ChatGPT/485上位机 diff --check` (若目录不是 Git 仓库，则使用 `rg -n "demoCleared|TBD|TODO"` 和文件级检查替代)。

- [ ] **Step 4: Open the updated UI**

使用构建输出或 `D:/ChatGPT/485上位机/界面方案D/index.html` 打开新版，确认页面错误为零、设备未连接时不显示伪造数据、欧米升级阻断、 一体机目标波特率正确。
