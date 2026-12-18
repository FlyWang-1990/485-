# 485 上位机方案 A：按协议分流的升级宿主设计

日期：2026-11-27  
状态：待用户确认设计后实施  
范围：小安、泰比特、一体机；欧米升级本阶段不实施

## 1. 目标与安全边界

本设计把实时检测、协议库、设备身份、报文解析、升级程序和升级审计统一到协议驱动的运行时模型中。页面按当前协议和目标展示正确内容，并为后续真实 OTA 留出稳定的桌面桥接口；没有完成协议字段核对和实物验证的升级能力，不因 UI 完成而视为可执行。

- 升级页面可展示协议定义、目标、文件校验、升级前后身份、进度、日志和失败诊断。
- 真实执行按钮只有在真实桌面串口桥、设备连接、身份匹配、Profile/目标/波特率匹配、协议定义完整、硬件验证放行和供电稳定同时满足时才可启用。
- `productionEnabled=false`、`hardwareVerified=false` 是硬门禁，不根据示例帧、旧程序或文档推测值放行。
- 欧米升级显示“欧米升级暂不实施”，不显示可执行流程，不发送升级报文。
- 不运行旧 EXE，不向实际串口发送升级指令；旧 RAR 仅作设计参考。

## 2. 共享升级模型

前端和桌面桥使用同一份规范化请求/状态模型：

```text
UpgradeRequest: protocol, profile, target, baud, file{name,size,sha256,bytes},
  deviceBefore{protocolVersion,manufacturerCode,manufacturer,model,
  softwareVersion,firmware,hardware,serialNumber}, evidence{registryIds,sourceRefs}
UpgradeState: phase, progress, message, error{phase,code,reason,recommendation},
  deviceAfter, audit{requestId,timestamps,realDeviceEvidence,gateResults}
```

`phase` 为 `idle/preflight/boot/erase/transfer/verify/activate/reconnect/readback/complete/failed/blocked`。浏览器端不通过静态示例模拟成功；每次升级记录协议、Profile、目标、波特率、串口、文件摘要、升级前身份、阶段结果、失败原因和升级后身份。

## 3. 协议分流

协议分流由 `protocol + profile + target` 唯一决定，禁止从相邻协议继承升级地址、触发值、CRC、分包长度或尾包规则。

### 小安

本地、上行及各 Profile 使用独立升级定义和解析器。开始、数据、结束、重启等状态必须由对应协议库条目提供；缺少 CRC、响应码、分包确认或版本映射时只能阻断并说明缺项。

### 泰比特

共享中控和控制器 Profile 分开建模，不因名称相近自动复用。无完整设备身份/响应闭环时保持禁用。

### 一体机

- `IG-G`、`IG-T`、`IG-H` 完全隔离；实时字段、身份字段、升级寄存器和审计台账独立维护。
- 升级对象固定为 `车控升级`、`电控升级`。
- 车控绑定 `9600`，电控绑定 `115200`。选择目标后自动切换，错配不可提交。
- 实物识别包含目标或地址时可同步页面；无法确认时保留“身份未匹配”，不猜测。
- 升级前后至少展示协议版本号、厂商代码、厂商、型号、软件/固件版本、硬件版本、序列号；未知字段显示“未知”。

### 欧米

只保留说明和阻断原因：`欧米升级暂不实施`；目标选择、文件执行、成功态和升级桥调用均不可用。

## 4. 页面与数据行为

切换协议或目标时清除不匹配的文件、预检、进度、前后身份和错误，重新计算协议定义、绑定波特率和门禁。设备未连接时实时检测页只显示“设备未连接，请连接设备”及连接提示；其他页面可显示协议库定义，但不得显示真实识别或静态示例帧。

升级状态机驱动进度和日志。暂停/取消、超时、CRC/校验失败、设备不匹配、供电不稳定、重连失败和版本回读失败进入失败态，并给出阶段、错误码、原因和建议。

收到真实 RX 后先保留原始字节，再按当前协议/Profile 解析；解析失败仍显示原始帧和“未匹配协议/字段缺失/校验失败”，不能吞掉数据。

## 5. 桌面宿主桥

方案 A 保留当前 `.NET 8 + WPF + WebView2 + System.IO.Ports` 宿主用于 Windows 10/11，抽取协议核心契约，后续为 Windows 7 单独提供兼容宿主。两种宿主共享串口枚举、打开/关闭、读取、发送和连接状态模型，协议库查询、帧解析和升级状态机接口，设备身份读取与升级后回读接口，以及结构化错误。

桥接口最少提供：

```text
getState()
scanPorts()
connect(serialOptions)
disconnect()
readIdentity(identityRequest)
upgradeFirmware(upgradeRequest, onProgress)
```

没有经过实机验证的 `upgradeFirmware` 时，前端必须收到“真实升级桥未就绪/协议未放行”，按钮保持 disabled。浏览器演示桥只用于 UI 契约测试，测试数据必须标记为 test，不得写入真实报告。

## 6. 门禁与失败诊断

执行前依次检查：串口连接、供电稳定、协议/Profile、升级目标、目标波特率、文件扩展名/大小/hash、身份读取、设备匹配、协议库完整性、硬件台账、真实桌面桥能力。任一失败都阻断执行并显示具体失败项。

至少使用以下稳定错误码：

- `NO_SERIAL_BRIDGE`：桌面桥不存在或不支持真实升级。
- `DEVICE_NOT_CONNECTED`：未连接实物。
- `IDENTITY_UNREADABLE`：无法读取身份。
- `DEVICE_MISMATCH`：身份与协议/Profile/目标不匹配。
- `BAUD_TARGET_MISMATCH`：目标和波特率不一致。
- `UPGRADE_DEFINITION_INCOMPLETE`：BOOT、擦除、触发值、CRC、分包或尾包缺失。
- `DEVICE_TIMEOUT`：阶段等待应答超时。
- `CHECKSUM_FAILED`：文件或设备校验失败。
- `RECONNECT_FAILED`：升级后无法重新连接。
- `VERSION_READBACK_FAILED`：升级后版本回读失败。

错误提示同时给出可操作建议并保存到审计记录，不能只显示“升级失败”。

## 7. 测试与验收

实现前先补失败测试，再写生产代码。最低测试集：

- 直接打开 `index.html` 无页面错误、无离线演示帧；未连接时四张卡片和报文区不伪造设备数据。
- 小安、泰比特、一体机 Profile 分流；切换协议/目标清除旧文件和旧状态。
- 一体机只提供车控/电控；车控自动 9600，电控自动 115200；错配被阻断。
- 欧米升级始终阻断且不调用升级桥。
- 升级前后身份字段对称展示；只有升级后重新回读成功才形成成功态。
- 模拟桥只验证请求/状态契约，不能改变生产门禁或报告的真实数据标记。
- `dotnet build` 验证桌面宿主；Node/Playwright 验证直接打开和关键交互。
- 不运行旧 EXE，不发送升级帧；真实 OTA 另行在接线、供电、型号、串口和回读方案确认后验收。

## 8. 本阶段不做

- 欧米升级实现。
- 在字段或台账未放行前推断 BOOT/擦除值、CRC32 参数、尾包规则或分包确认。
- 通过 UI 进度条、静态响应帧或旧程序行为宣称真实升级成功。
- 为兼容 Windows 7 强行降级当前 .NET 8/WebView2 宿主；Win7 宿主作为后续独立适配任务。
