# 售后诊断故障卡片 Design QA

- Reference: `codex-clipboard-c5266fd4-712e-40b9-b5ed-7e64a591c918.png`
- Desktop capture: `service-fault-desktop.png`
- Mobile capture: `service-fault-mobile.png`

## Checks

- PASS: 实时数据显示协议版本、厂商、型号、软件版本。
- PASS: 故障区仅展示协议库中有名称和来源的故障或问题项。
- PASS: 卡片不显示 Bit 编号或预留项。
- PASS: 活动故障显示闪烁红灯、故障状态和完整 RX 故障帧。
- PASS: 待确认定义与未触发定义使用不同的非红色状态。
- PASS: 桌面双列、390px 窄屏单列，无横向溢出或文字遮挡。
- PASS: 协议切换后身份信息和故障定义跟随当前协议/Profile 更新。

final result: passed

## 单项写入、升级检查与逐台批量烧录

- Desktop capture: `parameter-write-success.png`
- Mobile capture: `batch-upgrade-success.png`
- PASS: 可修改参数提供单项“写入”和批量写入入口。
- PASS: 写入状态覆盖待写入、正在写入、回读成功和失败原因。
- PASS: 只有设备回读值与目标值一致才显示写入成功。
- PASS: 升级前检查文件、通信、身份、协议定义、供电/运行状态及版本回读能力。
- PASS: 升级成功触发“烧录成功”中文语音，支持关闭语音。
- PASS: 单串口逐台队列完成一台后等待换机，并阻止相同设备重复烧录。
- PASS: 批量记录可导出 CSV，包含设备、时间、结果和详情。
- PASS: 桌面与 390px 窄屏无页面横向溢出。

final result: passed

## 参数修改与升级程序

- Desktop capture: `parameter-editor-desktop.png`
- Mobile capture: `firmware-upgrade-mobile.png`
- PASS: 参数按可修改、暂不可修改、无需修改分类。
- PASS: 当前值按字段语义匹配，避免同一命令内字段串值。
- PASS: 未接入真实通信桥时写入和升级按钮保持禁用，并显示全部门禁原因。
- PASS: 固件文件显示名称、字节数和 SHA-256 摘要。
- PASS: 已验证桥接测试覆盖参数写入、写后回读、固件进度和版本回读。
- PASS: 桌面和 390px 窄屏无页面横向溢出。

final result: passed
