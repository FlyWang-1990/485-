# 协议能力与计划指标/操作审计矩阵

审计日期：2026-11-25。范围是实施计划Task 1及架构中实时指标、设备识别、状态/故障、参数维护、功能测试、动力/锁/绑定/复位/升级/调试与报告证据所需能力，不将8份文档全部业务命令自动纳入首版。未列出的命令保持未审计、默认禁用；不得据相邻命令推断支持。

源ID及完整PDF文件名见[源清单](source-inventory.md)，帧与事务要求见[帧矩阵](normalized-frame-matrix.md)，H编号见[验证台账](hardware-validation-ledger.md)。每行是可注册的能力候选或明确缺项；同格列多字段时按列出顺序一一对应，不许可自动展开未列出的位。

## 记录约定和门控

- byte[n]表示消息数据域第n字节（从1开始，不含帧头）；hi/lo为寄存器高/低字节，hi.bit0即寄存器bit8。小安具名字段按该版本表顺序，不根据另一个版本假定偏移。
- u8/u16/u32为uint8/uint16/uint32；i8/i16为有符号；bits为位图；BE/LE为字节序；BE-word表示寄存器内BE、跨寄存器字序待核；JSON表示文本数值无二进制大小端，整数位宽未定义。
- 物理量=value=raw×scale+offset，单位是转换后单位；写请求反向转换。枚举/位图scale=1表示原码，不作连续物理量计算。—为未定义/不适用，不是默认0；不得用示例0填缺失值。
- R=只读查询或被动上报；W=写/执行；RW仅在来源明确标注时记录；权限矛盾写“R（全局）/正文称设置，禁W”。协议权限不等于应用允许发送。
- source-confirmed仅确认文本定义，不等于hardware-verified。所有行hardwareVerified=false、productionEnabled=false，passRule未批准。needs-hardware-verification只允许研发候选展示，不得用于production；unsupported表示所给资料没有定义，不证明硬件绝无此能力。
- 所有W/RW写入、升级和危险动作当前默认禁用（service/research亦如此）；只读候选可供后续实现，但模式切换不能解除门控。恢复参数不是任意寄存器批量写；没有可读回接口时结果必须未知/无法验证。

## 小安本地：版本及实时指标

| ID | 协议/profile | 版本 | 指标/操作 | 命令/寄存器/位 | 类型/数量 | 字节序 | 比例/偏移 | 单位 | 协议权限 | 源PDF页 | 可信状态 | productionEnabled | 台账 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| XL01 | 小安 XA-L | V1.32；0x11 payload=5/6/7 | 协议/设备识别 | 0x11 protocolVer/manufacturer/model/version | u8×4 | 单字节 | 1 | 版本/枚举 | R | S1 p.5–7 | source-confirmed | false | H01 |
| XL02 | 小安 XA-L | V1.32；0x11 payload=5/6/7 | 实时电压 | 0x11 voltage | u16 | BE | 0.1；offset=0 | V | R | S1 p.5–6 | source-confirmed | false | H01 |
| XL03 | 小安 XA-L | V1.32；0x11 payload=5/6/7 | 实时电流 | 0x11 current | u16（无符号） | BE | 0.1；offset=0 | A | R | S1 p.5–6 | source-confirmed | false | H01 |
| XL04 | 小安 XA-L | V1.32；0x11 payload=5/6/7 | 实时速度 | 0x11 speed | u8 | 单字节 | 1 | km/h | R | S1 p.6 | source-confirmed | false | H01 |
| XL05 | 小安 XA-L | V1.32；0x11 payload=5/6/7 | 霍尔脉冲 | 0x11 pulse | u16 | BE | 1；0.5s采样窗 | 个/0.5s | R | S1 p.5–6 | source-confirmed | false | H01 |
| XL06 | 小安 XA-L | V1.32；0x11 payload=5/6/7 | 故障/升级/超速状态 | 0x11 fault；bit0堵转/1转把/2欠压/3过压/4刹车/5霍尔/6超速/7升级 | bits8(v5)；bits16(v6/7) | BE（16位） | 1 | 位状态 | R | S1 p.5–7 | source-confirmed | false | H01 |
| XL07 | 小安 XA-L | V1.32；0x11 payload=5/6/7 | 防载人/超载/超重状态候选 | 0x11 fault高位薄膜超载/电机超重/电机超载/控制器故障；位号待核 | v6/7 bits16；v5无高位 | BE | 1 | 位状态（非kg） | R | S1 p.7 | needs-hardware-verification | false | H02 |
| XL08 | 小安 XA-L | V1.32；0x11 payload=5/6/7 | 车辆功能状态低8位 | 0x11 function bit0缓启/1锁电机/2大灯/3电力/4助力/5ECO-Power/6仓锁/7左刹把 | bits8(v5/6)；bits16(v7) | BE（16位） | 1 | 位状态 | R | S1 p.6–8 | source-confirmed | false | H02 |
| XL09 | 小安 XA-L | V1.32；0x11 payload=5/6/7 | 断动力支持/启用、巡航、右刹把候选 | 0x11 function高位；压平表未定位每一列 | v7 bits16 | BE | 1 | 位状态 | R | S1 p.7–8 | needs-hardware-verification | false | H02 |
| XL10 | 小安 XA-L | V1.32；0x11 payload=5/6/7 | SOC/SOH | 0x23 SOC、SOH | u8×2 | 单字节 | 1；0可能为通信异常或字段缺失 | % | R | S1 p.14 | source-confirmed | false | H01 |
| XL11 | 小安 XA-L | V1.32；0x11 payload=5/6/7 | 电池温度 | 0x23 battaryTemp | i8 | 单字节 | 1 | ℃ | R | S1 p.14 | source-confirmed | false | H01 |
| XL12 | 小安 XA-L | V1.32；0x11 payload=5/6/7 | 超载参数状态 | 0x27 sw | bits16 | BE | 1；具体高位位置需核表 | 位状态 | R | S1 p.16–17 | needs-hardware-verification | false | H02 |
| XL13 | 小安 XA-L | V1.32；0x11 payload=5/6/7 | 超重/超载阈值读取 | 0x27 overWeightThs、overLoadThs | u8×2 | 单字节 | 1；默认150/30仅源默认 | kg | R | S1 p.17 | source-confirmed | false | H02 |
| XL14 | 小安 XA-L | V1.32；0x11 payload=5/6/7 | 空车去皮阈值读取 | 0x27 peelWeightThs | u16 | BE | 0.1 | kg | R | S1 p.17 | source-confirmed | false | H02 |
| XL15 | 小安 XA-L | V1.32；0x11 payload=5/6/7 | 实时载重数值 | 无直接定义；0x27是阈值，fault是状态 | — | — | 未定义 | kg | — | S1 p.5–8、16–17 | unsupported | false | H02 |
| XL16 | 小安 XA-L | V1.32；0x11 payload=5/6/7 | 最后错误代码 | 0x00 err | u32 | BE | 1 | 原始错误码 | R/调试 | S1 p.5 | source-confirmed | false | H03 |

## 小安本地：参数、输出和升级

| ID | 协议/profile | 版本 | 指标/操作 | 命令/寄存器/位 | 类型/数量 | 字节序 | 比例/偏移 | 单位 | 协议权限 | 源PDF页 | 可信状态 | productionEnabled | 台账 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| XL17 | 小安 XA-L | V1.32 | 限速百分比 | 0x12 speed | u8 | 单字节 | 1；0–100 | % | W | S1 p.8 | needs-hardware-verification | false | H03 |
| XL18 | 小安 XA-L | V1.32 | 欠压保护值 | 0x13 voltage | u16 | BE | 0.1 | V | W | S1 p.8 | needs-hardware-verification | false | H03 |
| XL19 | 小安 XA-L | V1.32 | 限流值 | 0x14 current | u16 | BE | 0.1 | A | W | S1 p.8 | needs-hardware-verification | false | H03 |
| XL20 | 小安 XA-L | V1.32 | 缓启动 | 0x15 sw | u8 | 单字节 | 1；0关/1开 | 枚举 | W | S1 p.8–9 | needs-hardware-verification | false | H03 |
| XL21 | 小安 XA-L | V1.32 | 大灯 | 0x16 sw | u8 | 单字节 | 1；0关/1开 | 枚举 | W | S1 p.9 | needs-hardware-verification | false | H03 |
| XL22 | 小安 XA-L | V1.32 | 开ACC | 0x17 magic=A5 | u8 | 单字节 | 1 | 原始码 | W/动力 | S1 p.9 | needs-hardware-verification | false | H03 |
| XL23 | 小安 XA-L | V1.32 | 联动/模式/解限速/断动力 | 0x18 sw bit0联动/1助力/2电力/3解限速/4断动力 | bits8 | 单字节 | 1；断动力需0x11支持位确认 | 位状态 | W/动力 | S1 p.9–10 | needs-hardware-verification | false | H02/H03 |
| XL24 | 小安 XA-L | V1.32 | 防盗/电机锁 | 0x19 sw | u8 | 单字节 | 1；1开/0关；与ACC互斥 | 枚举 | W/锁 | S1 p.10 | needs-hardware-verification | false | H03 |
| XL25 | 小安 XA-L | V1.32 | 助力比设置 | 0x1D ratio | u8 | 单字节 | 0.1（发送值=比例×10） | 比值 | W | S1 p.11 | needs-hardware-verification | false | H03 |
| XL26 | 小安 XA-L | V1.32 | 电池仓锁 | 0x22 event=01解锁/02上锁 + reserved[4] | u8+u8[4] | 单字节 | 1 | 枚举/byte | W/锁 | S1 p.13–14 | needs-hardware-verification | false | H03 |
| XL27 | 小安 XA-L | V1.32 | 工作电压类型 | 0x24 batteryType + reserved[15] | u8+u8[15] | 单字节 | 1；24/36/48/60/72 | V | W | S1 p.15 | needs-hardware-verification | false | H03 |
| XL28 | 小安 XA-L | V1.32 | 仪表同步SOC/电压/剩余里程 | 0x25 instruFlag、soc、voltage、remainMiles | bits32/u8/u16/u32 | BE | 1/1/0.001/1；SOC255不支持 | 位/%/V/m | W；非测量 | S1 p.15–16 | needs-hardware-verification | false | H03 |
| XL29 | 小安 XA-L | V1.32 | 超载参数/去皮开关和阈值 | 0x26 sw、overWeightThs、overLoadThs | bits16/u8/u8 | BE | 1；阈值0保持原值 | 位/kg/kg | W；0x27回读 | S1 p.16–17 | needs-hardware-verification | false | H02/H03 |
| XL30 | 小安 XA-L | V1.32 | 开始升级 | 0x1A version/pktSize；回复rc/size | u8/u32；u8/u16 | BE | 1 | 版本/byte/码/byte | W/升级 | S1 p.10–11 | needs-hardware-verification | false | H03 |
| XL31 | 小安 XA-L | V1.32 | 升级数据 | 0x1B id/data；回复id | u16/u8[]；u16 | BE | 1；包号从1 | 序号/byte | W/升级 | S1 p.11、18 | needs-hardware-verification | false | H03 |
| XL32 | 小安 XA-L | V1.32 | 升级结束 | 0x1C checksum；回复错误码 | u32（名为CRC16-CCITT）/u8 | BE | 1；CRC参数/附件缺失 | 校验值/码 | W/升级 | S1 p.11、18–19 | needs-hardware-verification | false | H03 |
| XL33 | 小安 XA-L | V1.32 | 复位/恢复出厂/清故障 | 无明确本地命令；0x00为读错误，不是清除 | — | — | 未定义 | — | — | S1 p.4–5、9–17 | unsupported | false | H03 |

## 小安上行：按BIN命令独立解析

| ID | 协议/profile | 版本 | 指标/操作 | 命令/寄存器/位 | 类型/数量 | 字节序 | 比例/偏移 | 单位 | 协议权限 | 源PDF页 | 可信状态 | productionEnabled | 台账 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| XU01 | 小安 XA-U | V2.24 | 电压/速度主指标 | BIN68 voltage、speed | u32/u16 | BE | 0.001/1 | V/km/h | R/上报 | S6 p.39–40 | source-confirmed | false | H04 |
| XU02 | 小安 XA-U | V2.24 | BMS电压/SOC扩展 | BIN68 TLV02 bmsVoltage；TLV01 SOC | u16/u8 | BE | 0.01/1 | V/% | R/可选TLV | S6 p.40 | source-confirmed | false | H04 |
| XU03 | 小安 XA-U | V2.24 | 控制器速度扩展 | BIN68 TLV03 etcSpeed | u16 | BE | 0.01 | km/h | R/可选TLV | S6 p.41 | source-confirmed | false | H04 |
| XU04 | 小安 XA-U | V2.24 | 控制器电流扩展 | BIN68 TLV29 currentData首4byte | u32 | BE | 0.001；关电门上报0不是实时测量证明 | A | R/可选TLV | S6 p.43 | source-confirmed | false | H04 |
| XU05 | 小安 XA-U | V2.24 | 载人相关超载状态 | BIN68 TLV13 overload byte[1]类型/byte[2]状态 | u8[8] | 按字节 | 1；类型0无；状态0未超载/1超载/2超重/255故障 | 枚举（非人数/重量） | R/可选TLV | S6 p.42 | source-confirmed | false | H04 |
| XU06 | 小安 XA-U | V2.24 | 薄膜触点 | BIN68 TLV23 byte[1]变化标志；byte[2].bit0/1/2前中后触点 | u8[2] | 按字节 | 1；0无压/1有压 | 位状态 | R/可选TLV | S6 p.43 | source-confirmed | false | H04 |
| XU07 | 小安 XA-U | V2.24 | 故障信息 | BIN70 etcFault/bmsFault/ecuFault | bits16×3 | BE | 1；0无故障；依模块支持 | 位状态 | R/事件上报 | S6 p.45–46 | source-confirmed | false | H04 |
| XU08 | 小安 XA-U | V2.24 | 旧控制器电压/电流 | BIN44 voltage/current | u32/u32 | BE | 0.001/0.001 | V/A | R/旧上报schema | S6 p.24 | source-confirmed | false | H04 |
| XU09 | 小安 XA-U | V2.24 | 控制器状态/霍尔 | BIN67 sw/fault/pulse | bits8/bits8/u16 | BE | 1；pulse为500ms计数 | 位/位/个每0.5s | R；无电压电流字段 | S6 p.39 | source-confirmed | false | H04 |
| XU10 | 小安 XA-U | V2.24 | BMS电压/电流/SOC（旧） | BIN66 voltage/current/SOC | u16/i16/u8 | BE | 0.001/0.1/1；电流正放电负充电 | V/A/% | R/上报 | S6 p.38–39 | source-confirmed | false | H04 |
| XU11 | 小安 XA-U | V2.24 | BMS电压/电流/SOC（NEW） | BIN71 voltage/current/SOC | u16/i16/u8 | BE | 0.1/0.1/1；电流正放电负充电 | V/A/% | R/上报 | S6 p.46–47 | source-confirmed | false | H04 |
| XU12 | 小安 XA-U | V2.24 | BMS电压/电流/SOC（V2） | BIN74 voltage/current/SOC | u16/i16/u8 | BE | 0.1/0.1/1 | V/A/% | R/上报 | S6 p.50–51 | source-confirmed | false | H04 |
| XU13 | 小安 XA-U | V2.24 | BMS电压/电流/SOC（V3） | BIN76 voltage/current/SOC | u32/i16/u8 | BE | 0.001/0.01/1 | V/A/% | R/上报 | S6 p.52–53 | source-confirmed | false | H04 |
| XU14 | 小安 XA-U | V2.24 | BMS电压/电流/SOC（V2内嵌1） | BIN79 protocolVer=1：voltage/current/SOC | u16/i16/u8 | BE | 0.001/0.1/1 | V/A/% | R/上报 | S6 p.54 | source-confirmed | false | H04 |
| XU15 | 小安 XA-U | V2.24 | BMS电压/电流/SOC（V4内嵌1） | BIN82 protocolVer=1：voltage/current/SOC | u32/i16/u8 | BE | 0.001/0.01/1 | V/A/% | R/上报 | S6 p.55–56 | source-confirmed | false | H04 |
| XU16 | 小安 XA-U | V2.24 | BIN82氢能源子结构 | BIN82 protocolVer=2/3/4/5；Hy/Li电流电压字段 | 各版本u16/i16等，版本字段宽度不相同 | BE | 多数电压/电流0.1；禁止套protocolVer1偏移 | V/A（各版本独立） | R/型号专用 | S6 p.56–61 | needs-hardware-verification | false | H04 |
| XU17 | 小安 XA-U | V2.24 | 测试大板结果证据 | BIN61/BIN62 diagnosisList/diagnosisError | u64/u64 | BE | 1；置1为执行/失败；具体检测项位号未给 | 位图 | R/上报；非本工具实测 | S6 p.35–36 | needs-hardware-verification | false | H04/H20 |
| XU18 | 小安 XA-U | V2.24 | 串口透传证据 | BIN63 data | u8[] | opaque；内层独立协议 | 1 | byte | R/上报 | S6 p.36 | source-confirmed | false | H04 |
| XU19 | 小安 XA-U | V2.24 | 开始/数据/结束升级 | BIN23 version/size；BIN24 offset/data；BIN25 checksum/size | u32/u32；u32/u8[]；u32/u32 | BE | 1；BIN25为Adler-32，不是local CRC | 版本/byte/校验值 | W/升级；例图请求响应标签有倒置 | S6 p.15–16 | needs-hardware-verification | false | H04 |
| XU20 | 小安 XA-U | V2.24 | 重启 | BIN27；无消息体 | empty | — | — | — | W/复位 | S6 p.17 | needs-hardware-verification | false | H04 |
| XU21 | 小安 XA-U | V2.24 | 已作废设防/找车 | BIN8/BIN9 | 原表token i32/operator i8 | BE | 1 | 原码 | W；已作废，禁止新流程使用 | S6 p.9–10 | needs-hardware-verification | false | H04 |

## 小安下行：读指标与状态

| ID | 协议/profile | 版本 | 指标/操作 | 命令/寄存器/位 | 类型/数量 | 字节序 | 比例/偏移 | 单位 | 协议权限 | 源PDF页 | 可信状态 | productionEnabled | 台账 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| XD01 | 小安 XA-D | V2.24；JSON.c为十进制 | 控制器电压 | c=44 result.voltage | integer（位宽未定义） | JSON | 0.001 | V | R | S7 p.58–59 | source-confirmed | false | H05 |
| XD02 | 小安 XA-D | V2.24；JSON.c为十进制 | 控制器电流 | c=44 result.current | integer（符号未明确） | JSON | 0.001 | A | R | S7 p.59 | needs-hardware-verification | false | H05 |
| XD03 | 小安 XA-D | V2.24；JSON.c为十进制 | 控制器速度 | c=44 result.speed；c=34 etcSpeed可选 | integer | JSON | 1 | km/h | R | S7 p.34、59 | source-confirmed | false | H05 |
| XD04 | 小安 XA-D | V2.24；JSON.c为十进制 | 控制器pulse | c=44 result.pulse | integer | JSON | 1；轮动一圈耗时，不是霍尔计数 | ms | R | S7 p.59 | source-confirmed | false | H05 |
| XD05 | 小安 XA-D | V2.24；JSON.c为十进制 | 整车电压 | c=34 voltageMv / voltage；c=59 voltageMv | integer | JSON | 0.001 / 1；c59为0.001 | V | R | S7 p.33、67 | source-confirmed | false | H05 |
| XD06 | 小安 XA-D | V2.24；JSON.c为十进制 | 载人相关超载状态 | c=34/59 overload.event / ovldType | object(integer,integer) | JSON | 1；event 0未超载/1超载；字段可省略 | 枚举 | R/按设备能力 | S7 p.38、69–70 | source-confirmed | false | H05 |
| XD07 | 小安 XA-D | V2.24；JSON.c为十进制 | 载重数值 | c=59 overload.userWeight/damperPressure/bikeWeight | integer×3 | JSON | 1 | kg | R/模块可选 | S7 p.70 | source-confirmed | false | H05 |
| XD08 | 小安 XA-D | V2.24；JSON.c为十进制 | BMS电压/电流/SOC | c=41 voltage/current/SOC | integer×3 | JSON | 0.001/0.1/1；电流正放电负充电 | V/A/% | R/按BMS类型 | S7 p.49 | source-confirmed | false | H05 |
| XD09 | 小安 XA-D | V2.24；JSON.c为十进制 | BMS温度 | c=41 temperature/MOSTemp | integer×2 | JSON | 1/0.1 | ℃ | R | S7 p.49 | source-confirmed | false | H05 |
| XD10 | 小安 XA-D | V2.24；JSON.c为十进制 | 超载参数/去皮阈值读取 | c=119 空param；overWeightThs/overLoadThs/peelWeightThs | integer×3 | JSON | 1/1/0.1 | kg | R；设置同命令另门控 | S7 p.147–149 | source-confirmed | false | H05 |
| XD11 | 小安 XA-D | V2.24；JSON.c为十进制 | 载重/标定读取 | c=109 空param；userWeight、Weight.weight、Weight.temperature、TOF.distance | integer×4 | JSON | 1/0.1/0.1/1；按ovldType | kg/kg/℃/cm | R；带字段变设置 | S7 p.131–133 | needs-hardware-verification | false | H05 |
| XD12 | 小安 XA-D | V2.24；JSON.c为十进制 | 生产状态信息候选 | c=59 accSetting/accCar/cutPower/cutPowerCar及锁状态 | integer枚举 | JSON | 1；软件/硬件状态不能互相替代 | 枚举 | R；命令名含生产不等于已放行 | S7 p.67–72 | needs-hardware-verification | false | H05/H20 |
| XD13 | 小安 XA-D | V2.24；JSON.c为十进制 | 内部参数备份/查看 | c=31 内部参数；c=32参数写入另门控 | object（字段各自类型） | JSON | 参数分别解释，禁止对object统一比例 | 按参数 | R | S7 p.23–30 | source-confirmed | false | H05 |
| XD14 | 小安 XA-D | V2.24；JSON.c为十进制 | 版本/外设升级状态查询 | c=96 空param；ETC/BMS等.status/version | integer/string | JSON | 1；status0不支持/1正常/2通信异常/3无版本 | 枚举/字符串 | R | S7 p.104–107 | source-confirmed | false | H05 |
| XD15 | 小安 XA-D | V2.24；JSON.c为十进制 | 车型定制电控/电机温度 | c=65 mosTemp/motorTemp及current字段 | integer | JSON | 未定义；current正文写当前电压 | ℃候选；比例未知 | R/乐行天下专用 | S7 p.75–77 | needs-hardware-verification | false | H05 |

## 小安下行：参数、危险动作与调试

| ID | 协议/profile | 版本 | 指标/操作 | 命令/寄存器/位 | 类型/数量 | 字节序 | 比例/偏移 | 单位 | 协议权限 | 源PDF页 | 可信状态 | productionEnabled | 台账 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| XD16 | 小安 XA-D | V2.24；JSON.c十进制 | 限速百分比 | c=45 param.speed | integer | JSON | 1；范围未单列，不能借用其他型号 | % | W；c44 limitSpeed回读候选 | S7 p.59–60 | needs-hardware-verification | false | H05 |
| XD17 | 小安 XA-D | V2.24；JSON.c十进制 | 欠压保护 | c=46 param.voltage | integer | JSON | 0.001 | V | W；c44 voltageLimit回读候选 | S7 p.60 | needs-hardware-verification | false | H05 |
| XD18 | 小安 XA-D | V2.24；JSON.c十进制 | 限流 | c=47 param.current | integer | JSON | 0.001 | A | W；c44 currentLimit回读候选 | S7 p.60–61 | needs-hardware-verification | false | H05 |
| XD19 | 小安 XA-D | V2.24；JSON.c十进制 | 缓启动/大灯 | c=48 sw；c=56 sw | integer | JSON | 1；0关/1开 | 枚举 | W | S7 p.61、65–66 | needs-hardware-verification | false | H05 |
| XD20 | 小安 XA-D | V2.24；JSON.c十进制 | 设防/防盗 | c=4 defend；c=5查询 | integer | JSON | 1；0关/1开 | 枚举 | W/R分开；锁 | S7 p.9–14 | needs-hardware-verification | false | H05 |
| XD21 | 小安 XA-D | V2.24；JSON.c十进制 | 启动/熄火/断动力 | c=33 acc/cutPower/isOvld/isPreventRush等 | integer枚举 | JSON | 1；枚举各自不同，不能当bool组统一写 | 枚举 | W/动力；关联锁/超载 | S7 p.30–33 | needs-hardware-verification | false | H05 |
| XD22 | 小安 XA-D | V2.24；JSON.c十进制 | 旧断动力接口 | c=92 isCutPower | integer | JSON | 1；0恢复/1断开；不建议使用 | 枚举 | W/动力；不用于新默认流程 | S7 p.101–102 | needs-hardware-verification | false | H05 |
| XD23 | 小安 XA-D | V2.24；JSON.c十进制 | 工作电压/解限速 | c=93 batteryType/isLiftSpeed | integer×2 | JSON | 1；电压24/36/48/60/72 | V/枚举 | W/动力 | S7 p.102 | needs-hardware-verification | false | H05 |
| XD24 | 小安 XA-D | V2.24；JSON.c十进制 | 后轮/仓/电池/头盔/钢丝/尾箱锁 | c=28/40/84/82/86/102 param.sw；c29为仅开启 | integer；c29无必选sw | JSON | 1；sw0开1关；c82状态依锁型 | 枚举 | W/锁；按命令分别绑定 | S7 p.20–22、47–48、89–93、96–97、119–120 | needs-hardware-verification | false | H05 |
| XD25 | 小安 XA-D | V2.24；JSON.c十进制 | 超载开关/阈值/去皮配置 | c=119 isOvldEnable/isResetPeelEnable/isPreventRushEnable/overWeightThs/overLoadThs | integer/位状态与阈值 | JSON | 1；阈值0保持原值 | 枚举/kg | RW（查询与设置分开）；例码误写109 | S7 p.147–150 | needs-hardware-verification | false | H05 |
| XD26 | 小安 XA-D | V2.24；JSON.c十进制 | 载重去皮/车型标定 | c=109 resetZeroADC/updateBikeWeight/updateBikeFactor/userWeight | integer | JSON | 1；weight单位kg；bikeFactor整数表与浮点例冲突 | 枚举/kg | RW；标定为写动作 | S7 p.131–136 | needs-hardware-verification | false | H05 |
| XD27 | 小安 XA-D | V2.24；JSON.c十进制 | 内部/硬件参数恢复候选 | c=32（c31旧值）；c=97 etcSpeedRatio/ovldBikeWeight/ovldBikeFactor等 | object(integer/float等) | JSON | 逐字段；ratio不预设换算；重量kg | 逐字段 | RW；无通用全量恢复命令 | S7 p.23–30、107–116 | needs-hardware-verification | false | H05 |
| XD28 | 小安 XA-D | V2.24；JSON.c十进制 | 绑定/超级锁/恢复出厂 | c=107 isUnbound/mac；c=78 forceLock；c=100 token | integer/string；integer；string | JSON | 1；token为校验串非用户鉴权证明 | 枚举/字符串 | W/绑定/锁/复位 | S7 p.87、118–119、127–129 | needs-hardware-verification | false | H05 |
| XD29 | 小安 XA-D | V2.24；JSON.c十进制 | 重启/关机 | c=21/c=25；无param | empty | — | — | — | W；响应可能收不到，结果未知 | S7 p.18–19 | needs-hardware-verification | false | H05 |
| XD30 | 小安 XA-D | V2.24；JSON.c十进制 | 中控/控制器/BMS升级 | c=35 url/crc或surl/scrc；c=83/79/88 url/crc/version | string/integer等 | JSON | 1；声明CRC16-CCITT，参数未完整给 | URL/校验码/版本 | W/升级 | S7 p.42–43、87–88、91–92、97–98 | needs-hardware-verification | false | H05 |
| XD31 | 小安 XA-D | V2.24；JSON.c十进制 | 通用外设升级 | c=96 type/url/crc/version | integer/string/integer/string | JSON | 1；CRC16-XMODEM；不能当作c35同算法参数 | 枚举/URL/校验值/版本 | W/升级；空param查询另行 | S7 p.104–107 | needs-hardware-verification | false | H05 |
| XD32 | 小安 XA-D | V2.24；JSON.c十进制 | 串口远程调试 | c=99 portIdx/hexData/timeOut/baudrate/quitTime | integer/string等 | JSON；内层另解 | 1；timeOut 0–10默认10；quitTime默认120 | 秒/baud/byte | W/工程；暂停目标主逻辑 | S7 p.117–118 | needs-hardware-verification | false | H05 |
| XD33 | 小安 XA-D | V2.24；JSON.c十进制 | 串口监听 | c=111 recordCmd/recordPort/recordTime；返回recordLog | integer/string等 | JSON；日志内层另解 | 1；recordTime秒0–10默认5 | s/原始日志 | 执行/读；不是被动本地RS485协议 | S7 p.137–138 | needs-hardware-verification | false | H05 |
| XD34 | 小安 XA-D | V2.24；JSON.c十进制 | 串口发送调试/临时触点测试 | c=112 debugCmd/debugPort/hexData/timeout；c=113 stateCmd/timeout | integer/string等 | JSON；内层另解 | 1；112超时0–10s默认5；113默认60s | s/byte/枚举 | W/工程；timeout与timeOut例不一致 | S7 p.138–140 | needs-hardware-verification | false | H05 |
| XD35 | 小安 XA-D | V2.24；JSON.c十进制 | 本地串口清故障 | 未定义可通用清除故障命令 | — | — | 未定义 | — | — | S7 p.58–61、117–119 | unsupported | false | H05 |

## 欧米：基本数据、输出、BMS与升级

| ID | 协议/profile | 版本 | 指标/操作 | 命令/寄存器/位 | 类型/数量 | 字节序 | 比例/偏移 | 单位 | 协议权限 | 源PDF页 | 可信状态 | productionEnabled | 台账 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| OM01 | 欧米 OM | V1.0.2 | 整车电量 | 0x30心跳触发0x10响应 byte[1] | u8 | 单字节 | 1 | % | R（触发心跳含控制） | S2 p.5–6 | needs-hardware-verification | false | H06/H07 |
| OM02 | 欧米 OM | V1.0.2 | 实时速度 | 0x10响应 byte[2] | u8 | 单字节 | 1 | km/h | R | S2 p.6 | needs-hardware-verification | false | H07 |
| OM03 | 欧米 OM | V1.0.2 | 电池1电压 | 0x10响应 byte[5–6] | 2byte无符号候选u16 | LE | 0.1 | V | R | S2 p.6 | needs-hardware-verification | false | H07 |
| OM04 | 欧米 OM | V1.0.2 | 车辆模式/充电状态 | 0x10响应 byte[3]/[4] | u8×2 | 单字节 | 1；模式0/1/2；充电0/1 | 枚举 | R | S2 p.6 | needs-hardware-verification | false | H07 |
| OM05 | 欧米 OM | V1.0.2 | 锁/巡航状态 | 0x10响应 byte[8].bit0–1电池锁/bit2巡航 | bits8 | 单字节 | 1；锁0未知1开2关 | 枚举/位 | R | S2 p.6 | needs-hardware-verification | false | H07 |
| OM06 | 欧米 OM | V1.0.2 | 故障码 | 0x20响应 byte[1] | u8 | 单字节 | 1；00无故障、01控制器、04霍尔、06欠压等 | 枚举码 | R；不是位图 | S2 p.4 | source-confirmed | false | H06 |
| OM07 | 欧米 OM | V1.0.2 | 实时电流 | 0x10/0x80未定义电流字段 | — | — | 未定义 | A | — | S2 p.6、11 | unsupported | false | H07 |
| OM08 | 欧米 OM | V1.0.2 | 防载人/载重 | 无定义，禁止借用保留byte[7] | — | — | 未定义 | 状态/kg | — | S2 p.6、11 | unsupported | false | H07 |
| OM09 | 欧米 OM | V1.0.2 | 控制器/仪表软件版本 | 0x21/0x22响应 byte[1–2] | u16编码 | LE | 1；0201示例V2.0.1 | 版本码 | R | S2 p.4–5 | source-confirmed | false | H06 |
| OM10 | 欧米 OM | V1.0.2 | BMS电压/SOC/温度 | 0x80响应 byte[5]/[4]/[6] | u8/u8/byte（温度符号未定） | 单字节 | 1/1/1 | V/%/℃ | R；BMS来源 | S2 p.11 | needs-hardware-verification | false | H07 |
| OM11 | 欧米 OM | V1.0.2 | BMS保护状态 | 0x80响应 byte[7] bit0充电过流/1放电过流/2过压/3欠压/4过温 | bits8 | 单字节 | 1；0无保护/1保护 | 位状态 | R | S2 p.11 | source-confirmed | false | H06/H07 |
| OM12 | 欧米 OM | V1.0.2 | 速度模式/巡航/启动方式 | 0x11模式；0x12巡航；0x13启动 | u8 | 单字节 | 1；模式0/1/2；巡航0/1；启动0非零1零 | 枚举 | W | S2 p.3 | needs-hardware-verification | false | H06/H08 |
| OM13 | 欧米 OM | V1.0.2 | 低中高速限速 | 0x15/0x16/0x17 byte[1] | u8 | 单字节 | 1 | km/h | W；非百分比 | S2 p.3–4 | needs-hardware-verification | false | H06/H08 |
| OM14 | 欧米 OM | V1.0.2 | 心跳控制 | 0x30 油门/刹车/状态 | u8×3 | 单字节 | 1；油门刹车0–255，正值可启动/刹车 | 原始控制量 | W/动力；30s缺心跳自动锁车 | S2 p.5–6 | needs-hardware-verification | false | H08 |
| OM15 | 欧米 OM | V1.0.2 | 尾灯/油门响应 | 0x18尾灯闪烁/0x70油门响应 | u8 | 单字节 | 1；0关/1开 | 枚举 | W | S2 p.4、6 | needs-hardware-verification | false | H08 |
| OM16 | 欧米 OM | V1.0.2 | 车辆/电池锁及启停 | 0x25/0x26 sw；0x60解锁/0x61上锁/0x75关电 | u8；60/61/75为保留byte | 单字节 | 1；25/26为0开1锁 | 枚举 | W/锁/动力；60/61/75仅长期供电车型 | S2 p.5、10 | needs-hardware-verification | false | H08 |
| OM17 | 欧米 OM | V1.0.2 | 外部锁操作和状态 | 0x54 byte[1]操作；响应操作+状态 | u8；u8×2 | 单字节 | 1；01/02/03解锁，11/12/13上锁，21/22/23读状态 | 枚举 | W/R分离；设备能力待核 | S2 p.9 | needs-hardware-verification | false | H08 |
| OM18 | 欧米 OM | V1.0.2 | 校准刹车/油门 | 0x65 保留byte=0 | u8 | 单字节 | 1 | 原始码 | W/标定 | S2 p.10 | needs-hardware-verification | false | H08 |
| OM19 | 欧米 OM | V1.0.2 | 自定义参数读写 | 0x50/0x51 type/len/data（最大48byte） | u8/u8/opaque[] | 内层未定义 | 1；不能猜自定义内容单位 | byte/枚举 | R/W；类型0–9内容未知 | S2 p.8 | needs-hardware-verification | false | H08 |
| OM20 | 欧米 OM | V1.0.2 | 彩灯/前灯闪烁 | 0x52；0x53 状态/次数/亮时/灭时 | u8+u32颜色+u8×3；u8+u16×3 | LE | 1；53时间单位ms | 枚举/RGB/ms | W | S2 p.8–9 | needs-hardware-verification | false | H08 |
| OM21 | 欧米 OM | V1.0.2 | 升级状态 | 0xA0/B0/C0；返回状态0/1/2 | u8 | 单字节 | 1；C0目标仪表/BMS正文矛盾 | 枚举 | 执行/升级 | S2 p.6–7 | needs-hardware-verification | false | H08 |
| OM22 | 欧米 OM | V1.0.2 | 升级数据 | 0xA1/B1/C1 包号/CRC16/数据64byte | u16/u16/u8[64] | LE | 1；不足补0；CRC参数按附录待样本 | 序号/校验值/byte | W/升级 | S2 p.7、11–13 | needs-hardware-verification | false | H08 |
| OM23 | 欧米 OM | V1.0.2 | 升级完成校验 | 0xA2/B2/C2 总长度/总CRC16 | u16/u16候选；字段索引1–2与2–3重叠 | LE候选 | 1 | byte/校验值 | W/升级 | S2 p.7 | needs-hardware-verification | false | H08 |
| OM24 | 欧米 OM | V1.0.2 | 复位/通用清故障 | 无明确通用命令，不能以0x65校准代替 | — | — | 未定义 | — | — | S2 p.3–11 | unsupported | false | H08 |

## 泰比特共享总线：不从例帧臆造寄存器

| ID | 协议/profile | 版本 | 指标/操作 | 命令/寄存器/位 | 类型/数量 | 字节序 | 比例/偏移 | 单位 | 协议权限 | 源PDF页 | 可信状态 | productionEnabled | 台账 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| TS01 | 泰比特 TB-S | V1.1.1 | 设备信息读取候选 | 03 A000数量0016，仅p.10例帧 | 寄存器原始WORD[]；无逐字段表 | BE（p9明确u16/u32） | 未定义；例帧不能推字段 | 原始byte | R/例帧 | S3 p.9–10 | needs-hardware-verification | false | H09 |
| TS02 | 泰比特 TB-S | V1.1.1 | 实时电压 | 未提供可确认寄存器表 | — | — | 未定义 | V | — | S3 p.9–10 | unsupported | false | H09 |
| TS03 | 泰比特 TB-S | V1.1.1 | 实时电流 | 未提供可确认寄存器表 | — | — | 未定义 | A | — | S3 p.9–10 | unsupported | false | H09 |
| TS04 | 泰比特 TB-S | V1.1.1 | 实时速度 | p10状态例不能证明某WORD为实时速度 | — | — | 未定义 | km/h | — | S3 p.9–10 | unsupported | false | H09 |
| TS05 | 泰比特 TB-S | V1.1.1 | 载人状态 | 未提供具体位定义 | — | — | 未定义 | 位状态 | — | S3 p.9–10 | unsupported | false | H09 |
| TS06 | 泰比特 TB-S | V1.1.1 | 状态读取候选 | 03 A100数量000C，仅p10例帧 | 12×u16原始数据 | BE | 1（原始码） | 原始WORD | R | S3 p.10 | needs-hardware-verification | false | H09 |
| TS07 | 泰比特 TB-S | V1.1.1 | 锁电机/解锁/动力使能/限速候选 | 10 A100数量1；例值0219锁/0019解锁使能/0119禁动力 | u16；位号无正式定义 | BE | 未定义；19不能推断为km/h | 原始码 | W/动力；禁止从例猜位 | S3 p.10 | needs-hardware-verification | false | H09 |
| TS08 | 泰比特 TB-S | V1.1.1 | 进入升级 | 45 KEY01请求/02回复；MC/BMS长度2byte，其余1byte | key u8/len u16或u8/状态u8+错误u8 | 数据BE候选；尾CRC有冲突 | 1 | byte/枚举 | W/升级 | S3 p.5–6 | needs-hardware-verification | false | H10 |
| TS09 | 泰比特 TB-S | V1.1.1 | 升级信息/请求进展 | 45 KEY13信息/14状态 | 厂家10byte/型号u8/客户u8/类型u8/版本3byte/大小u32/CRC16；状态u8/块大小u8/块号u16 | BE候选，需区分长度宽度 | 1；块大小码1/2/3=64/128/240byte | byte/码/序号 | W/升级；13字段和为22byte | S3 p.6–7 | needs-hardware-verification | false | H10 |
| TS10 | 泰比特 TB-S | V1.1.1 | 固件分包/返回结果 | 45 KEY15数据/16结果 | 版本3byte/类型u8/块号u16/总块u16/CRC16/data[]；16名义6byte但后列厂家/版本 | BE候选；CRC尾序待核 | 1 | byte/序号/校验值 | W/升级；返回长度矛盾 | S3 p.7–8 | needs-hardware-verification | false | H10 |
| TS11 | 泰比特 TB-S | V1.1.1 | 其他参数/绑定/复位/调试语义 | 未提供可确认寄存器定义，不能继承TB-09/TB-110 | — | — | 未定义 | — | — | S3 p.9–10 | unsupported | false | H09 |

## 泰比特控制器 V1.0.9：独立版本记录

| ID | 协议/profile | 版本 | 指标/操作 | 命令/寄存器/位 | 类型/数量 | 字节序 | 比例/偏移 | 单位 | 协议权限 | 源PDF页 | 可信状态 | productionEnabled | 台账 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| T0901 | 泰比特 TB-09 | V1.0.9 | 工作模式/启动/等待时间 | A100.hi bit7–6模式/bit5启动/bit4–2等待 | u8位域；1寄存器 | BE | 1；等待码0–7=0/1/3/5/10/15/30/60 | 枚举/s | RW | S4 p.3 | needs-hardware-verification | false | H13 |
| T0902 | 泰比特 TB-09 | V1.0.9 | 锁电机/动力禁用 | A100.hi.bit1锁/bit0动力禁用 | bits；1寄存器 | BE | 1；1上锁/禁用，0解锁/使能 | 位状态 | RW/动力 | S4 p.3 | needs-hardware-verification | false | H13 |
| T0903 | 泰比特 TB-09 | V1.0.9 | 限速设定（非实时车速） | A100.lo | u8；1寄存器 | BE | 1；默认值见版本差异 | km/h | RW | S4 p.3 | needs-hardware-verification | false | H13 |
| T0904 | 泰比特 TB-09 | V1.0.9 | 故障状态 | A101 bit15霍尔/14转把/13刹车/11控制器/10电机/9欠压/8过压/7过流/4载人传感器 | bits16；1寄存器 | BE | 1；bit12/6/5正文称无法检测 | 位状态 | R | S4 p.3 | source-confirmed | false | H13 |
| T0905 | 泰比特 TB-09 | V1.0.9 | 载人/防飞车/超重/空车标定 | A102.bit6载人/5防飞车/4超重/3空车标定；bit2堵转/1运行/0刹车 | bits16；1寄存器 | BE | 1；bit6仅支持载人检测者有效 | 位状态 | R/可选能力 | S4 p.4 | needs-hardware-verification | false | H13 |
| T0906 | 泰比特 TB-09 | V1.0.9 | 轮径/霍尔/极对数 | A103.hi / A108 / A109 | u8/u16/u16 | BE | 1；霍尔0.5s计数；不能自造速度公式 | 英寸/个每0.5s/对 | R | S4 p.4 | source-confirmed | false | H12 |
| T0907 | 泰比特 TB-09 | V1.0.9 | 实时车速 | 无独立实时车速定义；A108只作为换算候选输入 | — | — | 未定义，需型号确认换算 | km/h | — | S4 p.4 | needs-hardware-verification | false | H12 |
| T0908 | 泰比特 TB-09 | V1.0.9 | 尾灯闪烁 | A10A.hi使能/lo次数；A10B.hi灭时/lo亮时 | u8×4；2寄存器 | BE | 1；次数0持续；灭时0常亮；亮时>0 | 枚举/次/s/s | RW | S4 p.4 | needs-hardware-verification | false | H13 |
| T0909 | 泰比特 TB-09 | V1.0.9 | 电池锁驱动和检测 | A10C.hi bit7–6锁指令/bit3–0驱动；lo.bit0检测 | bits8/bits8；1寄存器 | BE | 1；驱动×500；码0内部默认未给；检测仅电平 | 枚举/ms/电平 | hi W-only（读0）；lo R | S4 p.4 | needs-hardware-verification | false | H13 |
| T0910 | 泰比特 TB-09 | V1.0.9 | 额定电压/限流设置 | A10D.hi / lo | u8/u8；1寄存器 | BE | 1；0不配置 | V/A | RW | S4 p.4 | needs-hardware-verification | false | H13 |
| T0911 | 泰比特 TB-09 | V1.0.9 | 欠压配置候选 | A10F | u16；1寄存器 | BE | 0.1 | V | R（全局）/正文称配置，禁W | S4 p.5 | needs-hardware-verification | false | H13 |
| T0912 | 泰比特 TB-09 | V1.0.9 | 载人感应配置候选 | A110 bit15电机模式/14超载阈值/13超重阈值/12标定/11静态超载/10动态超载/9超重/8主动禁转把/7防飞车/6防飞车阈值 | bits16；1寄存器 | BE | 1 | 位状态 | R（全局）/正文称设置查询，禁W | S4 p.5 | needs-hardware-verification | false | H13 |
| T0913 | 泰比特 TB-09 | V1.0.9 | 超重/超载/防飞车阈值 | A111.hi/lo；A112.lo | u8高/低字段；源个数栏缺失 | BE | 未定义物理比例，禁止假定kg | 原始码 | R（全局）/正文称设置查询，禁W | S4 p.5 | needs-hardware-verification | false | H13/H14 |
| T0914 | 泰比特 TB-09 | V1.0.9 | 仪表同步SOC/电压 | A303.hi/lo SOC；A304×2电压 | u8×2/u32 | BE-word | 1/1/0.001；SOC FF不支持 | %/%/V | R（全局）/中控下发用途，禁W | S4 p.6 | needs-hardware-verification | false | H12/H13 |
| T0915 | 泰比特 TB-09 | V1.0.9 | 仪表控制/时间 | A300.hi模式/锁/动力位；lo限速；A301×2本地时区时间戳 | bits8/u8/u32 | BE-word | 1；不能当UTC时间；低字节限速默认20 | 枚举/km/h/s | A300明确位RW；A301未标，禁W | S4 p.6 | needs-hardware-verification | false | H12/H13 |
| T0916 | 泰比特 TB-09 | V1.0.9 | 仪表限流/额定电压配置 | A315.hi/lo | u8/u8 | BE | 1；0不配置 | V/A | RW | S4 p.7 | needs-hardware-verification | false | H13 |
| T0917 | 泰比特 TB-09 | V1.0.9 | 仪表欠压/载人/阈值配置 | A317/A318/A319.hi/lo/A320.lo | u16/bits16/u8×3 | BE | 0.1/1/阈值比例未定义 | V/位/原码 | R（全局）/正文称配置，禁W | S4 p.7 | needs-hardware-verification | false | H13/H14 |
| T0918 | 泰比特 TB-09 | V1.0.9 | BMS实时电压 | B203×2 | u32；2寄存器 | BE-word | 0.001 | V | R；仅BMS接控制器时 | S4 p.8 | needs-hardware-verification | false | H12 |
| T0919 | 泰比特 TB-09 | V1.0.9 | BMS实时电流 | B205×2 | u32（不得改为有符号）；2寄存器 | BE-word | 0.001；充/放电方向未定义 | A | R；仅BMS接控制器时 | S4 p.8 | needs-hardware-verification | false | H12 |
| T0920 | 泰比特 TB-09 | V1.0.9 | BMS SOC/SOH | B207.hi/lo；B200.hi | u8×3 | BE | 1 | % | R/可选BMS | S4 p.8 | needs-hardware-verification | false | H12 |
| T0921 | 泰比特 TB-09 | V1.0.9 | BMS温度 | B202 | u16；1寄存器 | BE | 0.1；如显示℃再offset=-273.15 | K（可换℃） | R/可选BMS | S4 p.8 | source-confirmed | false | H12 |
| T0922 | 泰比特 TB-09 | V1.0.9 | BMS输出/状态控制候选 | B200.lo持续供电；B238×8 byte0 MOS等 | u8/16byte位图 | BE-word/字节序列 | 1；B238正文允许控制但未标RW | 位状态 | B200.lo RW；B238 R（全局）/正文称可写，禁W | S4 p.8 | needs-hardware-verification | false | H13 |
| T0923 | 泰比特 TB-09 | V1.0.9 | 设备类型/固件/硬件/厂商/SN | A000×2/A002×2/A004/A005×8/A00D×8/A015 | u32/u32/u16/string16/string16/u8×2 | BE-word；字符串原字节 | 1；字符串编码未给 | 版本/类型/标识 | R | S4 p.11 | needs-hardware-verification | false | H12 |
| T0924 | 泰比特 TB-09 | V1.0.9 | 串口参数配置 | A016.hi bit7–6校验/5–4停止/3–0baud | u8位域；1寄存器 | BE | 1；baud码0–5=9600/19200/38400/56000/57600/115200 | 枚举/baud | RW（正文支持读写） | S4 p.11 | needs-hardware-verification | false | H13 |
| T0925 | 泰比特 TB-09 | V1.0.9 | 母线电压/母线电流直接测量 | 无独立定义，B203/B205为电池数据，A304为同步值 | — | — | 未定义 | V/A | — | S4 p.8 | unsupported | false | H12 |
| T0926 | 泰比特 TB-09 | V1.0.9 | 复位/升级/通用清故障/内部调试范围 | 控制器文档只明确03/10，未定义对应寄存器/45 | — | — | 未定义 | — | — | S4 p.2 | unsupported | false | H13 |

## 泰比特控制器 V1.1.10：独立版本记录

| ID | 协议/profile | 版本 | 指标/操作 | 命令/寄存器/位 | 类型/数量 | 字节序 | 比例/偏移 | 单位 | 协议权限 | 源PDF页 | 可信状态 | productionEnabled | 台账 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| T11001 | 泰比特 TB-110 | V1.1.10 | 工作模式/启动/等待时间 | A100.hi bit7–6模式/bit5启动/bit4–2等待 | u8位域；1寄存器 | BE | 1；等待码0–7=0/1/3/5/10/15/30/60 | 枚举/s | RW | S5 p.4 | needs-hardware-verification | false | H13 |
| T11002 | 泰比特 TB-110 | V1.1.10 | 锁电机/动力禁用 | A100.hi.bit1锁/bit0动力禁用 | bits；1寄存器 | BE | 1；1上锁/禁用，0解锁/使能 | 位状态 | RW/动力 | S5 p.4 | needs-hardware-verification | false | H13 |
| T11003 | 泰比特 TB-110 | V1.1.10 | 限速设定（非实时车速） | A100.lo | u8；1寄存器 | BE | 1；默认值见版本差异 | km/h | RW | S5 p.4 | needs-hardware-verification | false | H13 |
| T11004 | 泰比特 TB-110 | V1.1.10 | 故障状态 | A101 bit15霍尔/14转把/13刹车/11控制器/10电机/9欠压/8过压/7过流/4载人传感器 | bits16；1寄存器 | BE | 1；bit12/6/5正文称无法检测 | 位状态 | R | S5 p.4 | source-confirmed | false | H13 |
| T11005 | 泰比特 TB-110 | V1.1.10 | 载人/防飞车/超重/空车标定 | A102.bit6载人/5防飞车/4超重/3空车标定；bit2堵转/1运行/0刹车 | bits16；1寄存器 | BE | 1；bit6仅支持载人检测者有效 | 位状态 | R/可选能力 | S5 p.4 | needs-hardware-verification | false | H13 |
| T11006 | 泰比特 TB-110 | V1.1.10 | 轮径/霍尔/极对数 | A103.hi / A108 / A109 | u8/u16/u16 | BE | 1；霍尔0.5s计数；不能自造速度公式 | 英寸/个每0.5s/对 | R | S5 p.4–5 | source-confirmed | false | H12 |
| T11007 | 泰比特 TB-110 | V1.1.10 | 实时车速 | 无独立实时车速定义；A108只作为换算候选输入 | — | — | 未定义，需型号确认换算 | km/h | — | S5 p.5 | needs-hardware-verification | false | H12 |
| T11008 | 泰比特 TB-110 | V1.1.10 | 尾灯闪烁 | A10A.hi使能/lo次数；A10B.hi灭时/lo亮时 | u8×4；2寄存器 | BE | 1；次数0持续；灭时0常亮；亮时>0 | 枚举/次/s/s | RW | S5 p.5 | needs-hardware-verification | false | H13 |
| T11009 | 泰比特 TB-110 | V1.1.10 | 电池锁驱动和检测 | A10C.hi bit7–6锁指令/bit3–0驱动；lo.bit0检测 | bits8/bits8；1寄存器 | BE | 1；驱动×500；码0内部默认未给；检测仅电平 | 枚举/ms/电平 | hi W-only（读0）；lo R | S5 p.5 | needs-hardware-verification | false | H13 |
| T11010 | 泰比特 TB-110 | V1.1.10 | 额定电压/限流设置 | A10D.hi / lo | u8/u8；1寄存器 | BE | 1；0不配置 | V/A | RW | S5 p.5 | needs-hardware-verification | false | H13 |
| T11011 | 泰比特 TB-110 | V1.1.10 | 欠压配置候选 | A10F | u16；1寄存器 | BE | 0.1 | V | R（全局）/正文称配置，禁W | S5 p.5 | needs-hardware-verification | false | H13 |
| T11012 | 泰比特 TB-110 | V1.1.10 | 载人感应配置候选 | A110 bit15电机模式/14超载阈值/13超重阈值/12标定/11静态超载/10动态超载/9超重/8主动禁转把/7防飞车/6防飞车阈值 | bits16；1寄存器 | BE | 1 | 位状态 | R（全局）/正文称设置查询，禁W | S5 p.6 | needs-hardware-verification | false | H13 |
| T11013 | 泰比特 TB-110 | V1.1.10 | 超重/超载/防飞车阈值 | A111.hi/lo；A112.lo | u8×3；各1寄存器 | BE | 未定义物理比例，禁止假定kg | 原始码 | R（全局）/正文称设置查询，禁W | S5 p.6 | needs-hardware-verification | false | H13 |
| T11014 | 泰比特 TB-110 | V1.1.10 | 仪表同步SOC/电压 | A303.hi/lo SOC；A304×2电压 | u8×2/u32 | BE-word | 1/1/0.001；SOC FF不支持 | %/%/V | R（全局）/中控下发用途，禁W | S5 p.7 | needs-hardware-verification | false | H12/H13 |
| T11015 | 泰比特 TB-110 | V1.1.10 | 仪表控制/时间 | A300.hi模式/锁/动力位；lo限速；A301×2本地时区时间戳 | bits8/u8/u32 | BE-word | 1；不能当UTC时间；低字节限速默认20 | 枚举/km/h/s | A300明确位RW；A301未标，禁W | S5 p.7 | needs-hardware-verification | false | H12/H13 |
| T11016 | 泰比特 TB-110 | V1.1.10 | 仪表限流/额定电压配置 | A315.hi/lo | u8/u8 | BE | 1；0不配置 | V/A | RW | S5 p.8 | needs-hardware-verification | false | H13 |
| T11017 | 泰比特 TB-110 | V1.1.10 | 仪表欠压/载人/阈值配置 | A317/A318/A319.hi/lo/A320.lo | u16/bits16/u8×3 | BE | 0.1/1/阈值比例未定义 | V/位/原码 | R（全局）/正文称配置，禁W | S5 p.9 | needs-hardware-verification | false | H13 |
| T11018 | 泰比特 TB-110 | V1.1.10 | BMS实时电压 | B203×2 | u32；2寄存器 | BE-word | 0.001 | V | R；仅BMS接控制器时 | S5 p.12 | needs-hardware-verification | false | H12 |
| T11019 | 泰比特 TB-110 | V1.1.10 | BMS实时电流 | B205×2 | u32（不得改为有符号）；2寄存器 | BE-word | 0.001；充/放电方向未定义 | A | R；仅BMS接控制器时 | S5 p.12 | needs-hardware-verification | false | H12 |
| T11020 | 泰比特 TB-110 | V1.1.10 | BMS SOC/SOH | B207.hi/lo；B200.hi | u8×3 | BE | 1 | % | R/可选BMS | S5 p.11–12 | needs-hardware-verification | false | H12 |
| T11021 | 泰比特 TB-110 | V1.1.10 | BMS温度 | B202 | u16；1寄存器 | BE | 0.1；如显示℃再offset=-273.15 | K（可换℃） | R/可选BMS | S5 p.12 | source-confirmed | false | H12 |
| T11022 | 泰比特 TB-110 | V1.1.10 | BMS输出/状态控制候选 | B200.lo持续供电；B238×8 byte0 MOS等 | u8/16byte位图 | BE-word/字节序列 | 1；B238正文允许控制但未标RW | 位状态 | B200.lo RW；B238 R（全局）/正文称可写，禁W | S5 p.12 | needs-hardware-verification | false | H13 |
| T11023 | 泰比特 TB-110 | V1.1.10 | 设备类型/固件/硬件/厂商/SN | A000×2/A002×2/A004/A005×8/A00D×8/A015 | u32/u32/u16/string16/string16/u8×2 | BE-word；字符串原字节 | 1；字符串编码未给 | 版本/类型/标识 | R | S5 p.16 | needs-hardware-verification | false | H12 |
| T11024 | 泰比特 TB-110 | V1.1.10 | 串口参数配置 | A016.hi bit7–6校验/5–4停止/3–0baud | u8位域；1寄存器 | BE | 1；baud码0–5=9600/19200/38400/56000/57600/115200 | 枚举/baud | RW（正文支持读写） | S5 p.17 | needs-hardware-verification | false | H13 |
| T11025 | 泰比特 TB-110 | V1.1.10 | 母线电压/母线电流直接测量 | 无独立定义，B203/B205为电池数据，A304为同步值 | — | — | 未定义 | V/A | — | S5 p.12 | unsupported | false | H12 |
| T11026 | 泰比特 TB-110 | V1.1.10 | 复位/升级/通用清故障/内部调试范围 | 控制器文档只明确03/10，未定义对应寄存器/45 | — | — | 未定义 | — | — | S5 p.3 | unsupported | false | H13 |

## 泰比特：不能跨版继承的差异/冲突

| ID | 协议/profile | 版本 | 指标/操作 | 命令/寄存器/位 | 类型/数量 | 字节序 | 比例/偏移 | 单位 | 协议权限 | 源PDF页 | 可信状态 | productionEnabled | 台账 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| T09027 | 泰比特 TB-09 | V1.0.9 | 限速默认值 | A100.lo | u8 | BE | 1；源默认20，不是实时值 | km/h | RW | S4 p.3 | needs-hardware-verification | false | H13 |
| T09028 | 泰比特 TB-09 | V1.0.9 | 联动/缓启动配置 | A10E bit1联动/bit0软启动；A316另含bit3防飞车/bit2超载 | bits16 | BE | 1 | 位状态 | R（全局）/正文称配置，禁W | S4 p.4、7 | needs-hardware-verification | false | H13 |
| T09029 | 泰比特 TB-09 | V1.0.9 | BMS软件/硬件/厂商/SN | B251×2/B253/B254×8/B25C×8 | u32/u16/string16/string16 | BE-word/原字节 | 1；禁止继承新版B251语义 | 版本/字符串 | R | S4 p.10 | needs-hardware-verification | false | H12/H16 |
| T09030 | 泰比特 TB-09 | V1.0.9 | 仪表超载显示 | A311.lo | u8 | BE | 1；0不支持/1未超载/2超载 | 枚举 | R（全局）/中控同步，禁W | S4 p.7 | needs-hardware-verification | false | H13 |

## 泰比特新版：绑定、鉴权及新增范围

| ID | 协议/profile | 版本 | 指标/操作 | 命令/寄存器/位 | 类型/数量 | 字节序 | 比例/偏移 | 单位 | 协议权限 | 源PDF页 | 可信状态 | productionEnabled | 台账 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| T11027 | 泰比特 TB-110 | V1.1.10 | 限速默认冲突 | A100.lo默认25；A300.lo默认20 | u8/u8 | BE | 1；不可把两处默认归一 | km/h | RW | S5 p.4、7 | needs-hardware-verification | false | H13 |
| T11028 | 泰比特 TB-110 | V1.1.10 | 单次里程/新增失能地址冲突 | A104×2覆盖A105；修订提A105但正文未给独立行 | u32（里程）；新增项类型未给 | BE-word | 1（里程）/新项未定义 | m/位待核 | R（里程）；新项未定义 | S5 p.2、5 | needs-hardware-verification | false | H15 |
| T11029 | 泰比特 TB-110 | V1.1.10 | A10E功能位缺失 | A10E正文仅功能名，无旧版位表 | u16 | BE | 位号/语义未定义 | 位状态 | R（全局）；禁W | S5 p.5 | needs-hardware-verification | false | H15 |
| T11030 | 泰比特 TB-110 | V1.1.10 | 定速巡航状态 | A103.lo.bit6 | bit | BE | 1；0未开1开 | 位状态 | R | S5 p.5 | source-confirmed | false | H13 |
| T11031 | 泰比特 TB-110 | V1.1.10 | 控制器绑定配置 | A115.hi；A11D×4握手/中控编号BCD | u8；8byte候选，表未列明确数据类型 | BE-word/BCD候选 | 1；hi0/1/3；全零解绑且不允许骑行 | 枚举/标识 | A115.hi RW；A11D方式2 RW，方式1私有 | S5 p.6–7 | needs-hardware-verification | false | H15 |
| T11032 | 泰比特 TB-110 | V1.1.10 | 鉴权/识别电池/TCS/电刹/缓降 | A316.bit5鉴权/6电池识别/7缓降/8TCS/9EABS/10单踏板；bit4巡航 | bits16 | BE | 1；0关闭1开启；未标RW冲突 | 位状态 | R（全局）/正文称配置，禁W | S5 p.9 | needs-hardware-verification | false | H13/H15 |
| T11033 | 泰比特 TB-110 | V1.1.10 | 自定义电压/电流参数 | A116.lo额定V；A117.hi/lo过欠压；A118.hi/lo软欠压/EABS压；A11B.lo母线限流 | u8×6 | BE | 1 / 0.5 / 0.5 / 0.5 / 0.5 / 1；0不配置 | V/V/V/V/V/A | RW | S5 p.6–7 | needs-hardware-verification | false | H13 |
| T11034 | 泰比特 TB-110 | V1.1.10 | 软硬启动/陡坡缓降阈值 | A329.hi硬/lo软；A32A.hi模式/lo速度 | u8×4 | BE | 阈值/模式未给物理比例；速度1；FF无效 | 原码/原码/原码/km/h | R（全局）/正文称设置，禁W | S5 p.11 | needs-hardware-verification | false | H13 |
| T11035 | 泰比特 TB-110 | V1.1.10 | 仪表超载/巡航/借还车显示 | A311.lo bit0–3超载/bit4巡航/bit5借还车 | bits8 | BE | 1；不能沿用旧版整字节枚举 | 枚举/位 | R（全局）/中控同步，禁W | S5 p.8 | needs-hardware-verification | false | H13 |
| T11036 | 泰比特 TB-110 | V1.1.10 | BMS同步位图长度 | A321 个数8、类型Uint8，正文Byte0–15 | 8寄存器候选16byte，与类型/数量表述不一致 | 字节序列待核 | 1 | 位图 | R（全局）/正文称可写，禁W | S5 p.9–11 | needs-hardware-verification | false | H16 |
| T11037 | 泰比特 TB-110 | V1.1.10 | BMS断供延时 | B251 | u16；1寄存器 | BE | 1；默认300 | s | RW；高风险供电 | S5 p.14 | needs-hardware-verification | false | H16 |
| T11038 | 泰比特 TB-110 | V1.1.10 | BMS版本/厂商/SN（新版） | B300×2/B302/B303×8/B30B×8/B313 | u32/u16/string16/string16/u8×2 | BE-word/原字节 | 1；编码未给 | 版本/标识 | R | S5 p.14–15 | needs-hardware-verification | false | H12/H16 |
| T11039 | 泰比特 TB-110 | V1.1.10 | 电芯类型/握手重叠 | B24F个数2但Uint16及Byte0/1；B250又握手 | 类型/跨度有冲突 | BE-word候选 | 1；不能静默改个数为1 | 枚举/标识 | R（全局） | S5 p.14 | needs-hardware-verification | false | H16 |
| T11040 | 泰比特 TB-110 | V1.1.10 | 电池唯一编码/SN重叠 | B314×26；B327×26 | string；按26寄存器=52byte候选 | 原字节；编码未给 | 1；范围B314–B32D与B327–B340重叠 | 字符串 | R（全局） | S5 p.15 | needs-hardware-verification | false | H16 |

## 一体机generic：正文候选（正式版本仍待核）

| ID | 协议/profile | 版本 | 指标/操作 | 命令/寄存器/位 | 类型/数量 | 字节序 | 比例/偏移 | 单位 | 协议权限 | 源PDF页 | 可信状态 | productionEnabled | 台账 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| IG01 | 一体机 IG-G | snapshot-20260415；标题V1.1/修订至V1.4 | 母线电压 | 03 0100 | u16；1寄存器 | BE | 0.01 | V | R | S8 p.8 | source-confirmed | false | H18 |
| IG02 | 一体机 IG-G | snapshot-20260415；标题V1.1/修订至V1.4 | 母线电流 | 03 0101 | u16；实际无符号，不能改i16 | BE | 0.01；回馈电流含义未定义 | A | R | S8 p.8 | source-confirmed | false | H18 |
| IG03 | 一体机 IG-G | snapshot-20260415；标题V1.1/修订至V1.4 | 电机温度 | 03 0103.lo | u8；与高字节共1寄存器 | BE低字节 | 1；offset=-50；源范围−50至200 | ℃ | R | S8 p.8 | source-confirmed | false | H18 |
| IG04 | 一体机 IG-G | snapshot-20260415；标题V1.1/修订至V1.4 | 电控温度候选 | 03 0103.hi，正文仅写温度，未明确电控名称 | u8；共1寄存器 | BE高字节 | 1；offset=-50 | ℃ | R | S8 p.8 | needs-hardware-verification | false | H18 |
| IG05 | 一体机 IG-G | snapshot-20260415；标题V1.1/修订至V1.4 | 实时电机转速 | 03 0102；不是车辆km/h | u16；1寄存器 | BE | 1 | RPM | R | S8 p.8 | source-confirmed | false | H18 |
| IG06 | 一体机 IG-G | snapshot-20260415；标题V1.1/修订至V1.4 | 车辆实时速度 | 无直接km/h测量定义；0114是限速，0102是RPM | — | — | 未定义换算 | km/h | — | S8 p.8–9 | unsupported | false | H18 |
| IG07 | 一体机 IG-G | snapshot-20260415；标题V1.1/修订至V1.4 | 车辆故障位 | 03 0104 bit15霍尔/14缺相/13功率管/12电流/11欠压/10过压/9过温/8堵转/7系统/3为15V/2电流基准 | bits16；1寄存器 | BE | 1；空白位不命名 | 位状态 | R | S8 p.8 | source-confirmed | false | H18 |
| IG08 | 一体机 IG-G | snapshot-20260415；标题V1.1/修订至V1.4 | 车辆状态/负载识别 | 03 0105 bit15倒车/14驱动/13防盗/12电刹/11TCS/10缓降/9修复/8防溜/7驻车/6配置等待/5紧急制动/4负载识别/3回收 | bits16 | BE | 1；负载识别位不证明实时人数/重量 | 位状态 | R | S8 p.8 | needs-hardware-verification | false | H18 |
| IG09 | 一体机 IG-G | snapshot-20260415；标题V1.1/修订至V1.4 | 扩展故障位 | 03 0109 bit15–13霍尔A/B/C缺失等；bit05软件过流/04上管/03下管/02低温/01相线短路 | bits16 | BE | 1；空白位保留未知 | 位状态 | R | S8 p.9 | needs-hardware-verification | false | H18 |
| IG10 | 一体机 IG-G | snapshot-20260415；标题V1.1/修订至V1.4 | 软件/硬件/协议版本 | 03 0000/0001/0002；0003项目/0004软件类型/0005设备类型 | u16×6；版本hi主/lo次 | BE | 1 | 版本/枚举 | R | S8 p.7–8 | source-confirmed | false | H17/H18 |
| IG11 | 一体机 IG-G | snapshot-20260415；标题V1.1/修订至V1.4 | 厂商/设备SN | 03 0006标识/0007×8厂商/000F×8 SN | u16/string16/string16 | BE/原字节；编码未给 | 1 | 标识/字符串 | R | S8 p.8 | source-confirmed | false | H17/H18 |
| IG12 | 一体机 IG-G | snapshot-20260415；标题V1.1/修订至V1.4 | 通信测试寄存器 | 03/10 001A，写任意值并读回 | u16 | BE | 1 | 原始码 | RW/测试；未实机验证禁W | S8 p.8 | needs-hardware-verification | false | H18 |
| IG13 | 一体机 IG-G | snapshot-20260415；标题V1.1/修订至V1.4 | 重启标记/复位 | 001B上电默认1；001C写1响应后重启 | u16/u16 | BE | 1 | 原始码 | RW/复位 | S8 p.8 | needs-hardware-verification | false | H18 |
| IG14 | 一体机 IG-G | snapshot-20260415；标题V1.1/修订至V1.4 | 动力/防盗/刹车/倒车/功能控制 | 0110 bit15防盗/14刹车/13倒车/12通信故障/11TCS/10缓降/9紧急制动/8防溜/7坡驻/6回收/5负载识别 | bits16 | BE | 1；具体动作极性/互锁需实机 | 位状态 | RW/动力 | S8 p.9 | needs-hardware-verification | false | H18 |
| IG15 | 一体机 IG-G | snapshot-20260415；标题V1.1/修订至V1.4 | 目标速度/使能动力 | 0111 | u16 | BE | 1；0–1500；0禁止驱动，>1000弱磁 | ‰ | RW/动力 | S8 p.9 | needs-hardware-verification | false | H18 |
| IG16 | 一体机 IG-G | snapshot-20260415；标题V1.1/修订至V1.4 | 母线/相线限流 | 0112/0113 | u16×2 | BE | 0.01 | A | RW | S8 p.9 | needs-hardware-verification | false | H18 |
| IG17 | 一体机 IG-G | snapshot-20260415；标题V1.1/修订至V1.4 | 最大车速设定 | 0114 | u16 | BE | 1；非实时车速 | km/h | RW | S8 p.9 | needs-hardware-verification | false | H18 |
| IG18 | 一体机 IG-G | snapshot-20260415；标题V1.1/修订至V1.4 | 软硬启动强度 | 0118 | u16 | BE | 1；0–9，0最弱9最强 | 级 | RW | S8 p.9 | needs-hardware-verification | false | H18 |
| IG19 | 一体机 IG-G | snapshot-20260415；标题V1.1/修订至V1.4 | 缓降/手把/回收/电刹/负载阈值 | 0115/0116/0117/0119/011A | u16各1寄存器 | BE | 0116为千分比文字；其他比例/范围未完整定义 | 原码/‰候选 | RW | S8 p.9 | needs-hardware-verification | false | H18 |
| IG20 | 一体机 IG-G | snapshot-20260415；标题V1.1/修订至V1.4 | 功能开关 | 0205 bit15修复/14出厂反转/13电刹 | bits16 | BE | 1；极性/保存方式待核 | 位状态 | RW | S8 p.10 | needs-hardware-verification | false | H18 |
| IG21 | 一体机 IG-G | snapshot-20260415；标题V1.1/修订至V1.4 | 额定工作电压 | 0206.hi；lo保留 | u8 | BE | 1；例72=72V | V | RW | S8 p.10 | needs-hardware-verification | false | H18 |
| IG22 | 一体机 IG-G | snapshot-20260415；标题V1.1/修订至V1.4 | 超压/过压/欠压/刹车电压保护 | 0207/0208/0209/020A | u16各1寄存器 | BE | 0.1 | V | RW | S8 p.10 | needs-hardware-verification | false | H18 |
| IG23 | 一体机 IG-G | snapshot-20260415；标题V1.1/修订至V1.4 | 刹车线流/相流/防盗限流 | 020B/020C/020D | u16各1寄存器 | BE | 0.1（不同于0112/0113的0.01A） | A | RW | S8 p.10 | needs-hardware-verification | false | H18 |
| IG24 | 一体机 IG-G | snapshot-20260415；标题V1.1/修订至V1.4 | 升级状态 | 0300.hi；lo保留 | u8 | BE | 1；状态0–9按源表 | 枚举 | R/研发升级专用 | S8 p.10–11 | needs-hardware-verification | false | H19 |
| IG25 | 一体机 IG-G | snapshot-20260415；标题V1.1/修订至V1.4 | 升级总包/总字节/总CRC | 0305×1/0306×2/0308×2 | u16/u32/u32 | BE-word；CRC32参数未给 | 1；1+2+2=5寄存器，与正文3寄存器矛盾 | 包/byte/校验值 | W/升级 | S8 p.11 | needs-hardware-verification | false | H19 |
| IG26 | 一体机 IG-G | snapshot-20260415；标题V1.1/修订至V1.4 | 请求BOOT/擦除/运行APP | 030A/030B/030C；各单寄存器写，不可合并 | u16各1寄存器 | BE | 操作触发值未给，不得猜1 | 原始码 | W/升级 | S8 p.11 | needs-hardware-verification | false | H19 |
| IG27 | 一体机 IG-G | snapshot-20260415；标题V1.1/修订至V1.4 | 升级分包 | 030D固定起址，115寄存器=230byte；2byte包号+228byte数据 | u16序号+u8[228] | 序号BE候选，数据opaque | 1；不能从030E开始写 | 序号/byte | W/升级 | S8 p.11 | needs-hardware-verification | false | H19 |
| IG28 | 一体机 IG-G | snapshot-20260415；标题V1.1/修订至V1.4 | 内部调试/控制参数 | 0400×32读原因；0420/0421/0422为kp/ki/kd；0423×29未定义 | u16/数组 | BE | 未定义工程比例及范围 | 原始码 | 0400 R；0420–043F RW；仅研发内部 | S8 p.11 | needs-hardware-verification | false | H19 |
| IG29 | 一体机 IG-G | snapshot-20260415；标题V1.1/修订至V1.4 | 相电流/基准实时值 | 010A/010B/010C | u16各1寄存器 | BE | 未定义，不能套母线0.01 | 原始码 | R | S8 p.9 | needs-hardware-verification | false | H18 |
| IG30 | 一体机 IG-G | snapshot-20260415；标题V1.1/修订至V1.4 | 通用清故障/绑定/45升级 | 无正文寄存器/命令定义；目录45无正文 | — | — | 未定义 | — | — | S8 p.1、7–11 | unsupported | false | H19 |

## 一体机台铃：逐项候选隔离，不自动继承generic

| ID | 协议/profile | 版本 | 指标/操作 | 命令/寄存器/位 | 类型/数量 | 字节序 | 比例/偏移 | 单位 | 协议权限 | 源PDF页 | 可信状态 | productionEnabled | 台账 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| IT01 | 一体机 IG-T | snapshot-20260415；台铃V1.2修订提及，适配未证实 | 母线电压（型号映射候选） | 03 0100 | u16；1寄存器 | BE | 0.01 | V | R | S8 p.8 | needs-hardware-verification | false | H17/H18 |
| IT02 | 一体机 IG-T | snapshot-20260415；台铃V1.2修订提及，适配未证实 | 母线电流（型号映射候选） | 03 0101 | u16；实际无符号，不能改i16 | BE | 0.01；回馈电流含义未定义 | A | R | S8 p.8 | needs-hardware-verification | false | H17/H18 |
| IT03 | 一体机 IG-T | snapshot-20260415；台铃V1.2修订提及，适配未证实 | 电机温度（型号映射候选） | 03 0103.lo | u8；与高字节共1寄存器 | BE低字节 | 1；offset=-50；源范围−50至200 | ℃ | R | S8 p.8 | needs-hardware-verification | false | H17/H18 |
| IT04 | 一体机 IG-T | snapshot-20260415；台铃V1.2修订提及，适配未证实 | 电控温度候选（型号映射候选） | 03 0103.hi，正文仅写温度，未明确电控名称 | u8；共1寄存器 | BE高字节 | 1；offset=-50 | ℃ | R | S8 p.8 | needs-hardware-verification | false | H17/H18 |
| IT05 | 一体机 IG-T | snapshot-20260415；台铃V1.2修订提及，适配未证实 | 实时电机转速（型号映射候选） | 03 0102；不是车辆km/h | u16；1寄存器 | BE | 1 | RPM | R | S8 p.8 | needs-hardware-verification | false | H17/H18 |
| IT06 | 一体机 IG-T | snapshot-20260415；台铃V1.2修订提及，适配未证实 | 车辆实时速度（型号映射候选） | 无直接km/h测量定义；0114是限速，0102是RPM | — | — | 未定义换算 | km/h | — | S8 p.8–9 | unsupported | false | H17/H18 |
| IT07 | 一体机 IG-T | snapshot-20260415；台铃V1.2修订提及，适配未证实 | 车辆故障位（型号映射候选） | 03 0104 bit15霍尔/14缺相/13功率管/12电流/11欠压/10过压/9过温/8堵转/7系统/3为15V/2电流基准 | bits16；1寄存器 | BE | 1；空白位不命名 | 位状态 | R | S8 p.8 | needs-hardware-verification | false | H17/H18 |
| IT08 | 一体机 IG-T | snapshot-20260415；台铃V1.2修订提及，适配未证实 | 车辆状态/负载识别（型号映射候选） | 03 0105 bit15倒车/14驱动/13防盗/12电刹/11TCS/10缓降/9修复/8防溜/7驻车/6配置等待/5紧急制动/4负载识别/3回收 | bits16 | BE | 1；负载识别位不证明实时人数/重量 | 位状态 | R | S8 p.8 | needs-hardware-verification | false | H17/H18 |
| IT09 | 一体机 IG-T | snapshot-20260415；台铃V1.2修订提及，适配未证实 | 扩展故障位（型号映射候选） | 03 0109 bit15–13霍尔A/B/C缺失等；bit05软件过流/04上管/03下管/02低温/01相线短路 | bits16 | BE | 1；空白位保留未知 | 位状态 | R | S8 p.9 | needs-hardware-verification | false | H17/H18 |
| IT10 | 一体机 IG-T | snapshot-20260415；台铃V1.2修订提及，适配未证实 | 软件/硬件/协议版本（型号映射候选） | 03 0000/0001/0002；0003项目/0004软件类型/0005设备类型 | u16×6；版本hi主/lo次 | BE | 1 | 版本/枚举 | R | S8 p.7–8 | needs-hardware-verification | false | H17/H17/H18 |
| IT11 | 一体机 IG-T | snapshot-20260415；台铃V1.2修订提及，适配未证实 | 厂商/设备SN（型号映射候选） | 03 0006标识/0007×8厂商/000F×8 SN | u16/string16/string16 | BE/原字节；编码未给 | 1 | 标识/字符串 | R | S8 p.8 | needs-hardware-verification | false | H17/H17/H18 |
| IT12 | 一体机 IG-T | snapshot-20260415；台铃V1.2修订提及，适配未证实 | 通信测试寄存器（型号映射候选） | 03/10 001A，写任意值并读回 | u16 | BE | 1 | 原始码 | RW/测试；未实机验证禁W | S8 p.8 | needs-hardware-verification | false | H17/H18 |
| IT13 | 一体机 IG-T | snapshot-20260415；台铃V1.2修订提及，适配未证实 | 重启标记/复位（型号映射候选） | 001B上电默认1；001C写1响应后重启 | u16/u16 | BE | 1 | 原始码 | RW/复位 | S8 p.8 | needs-hardware-verification | false | H17/H18 |
| IT14 | 一体机 IG-T | snapshot-20260415；台铃V1.2修订提及，适配未证实 | 动力/防盗/刹车/倒车/功能控制（型号映射候选） | 0110 bit15防盗/14刹车/13倒车/12通信故障/11TCS/10缓降/9紧急制动/8防溜/7坡驻/6回收/5负载识别 | bits16 | BE | 1；具体动作极性/互锁需实机 | 位状态 | RW/动力 | S8 p.9 | needs-hardware-verification | false | H17/H18 |
| IT15 | 一体机 IG-T | snapshot-20260415；台铃V1.2修订提及，适配未证实 | 目标速度/使能动力（型号映射候选） | 0111 | u16 | BE | 1；0–1500；0禁止驱动，>1000弱磁 | ‰ | RW/动力 | S8 p.9 | needs-hardware-verification | false | H17/H18 |
| IT16 | 一体机 IG-T | snapshot-20260415；台铃V1.2修订提及，适配未证实 | 母线/相线限流（型号映射候选） | 0112/0113 | u16×2 | BE | 0.01 | A | RW | S8 p.9 | needs-hardware-verification | false | H17/H18 |
| IT17 | 一体机 IG-T | snapshot-20260415；台铃V1.2修订提及，适配未证实 | 最大车速设定（型号映射候选） | 0114 | u16 | BE | 1；非实时车速 | km/h | RW | S8 p.9 | needs-hardware-verification | false | H17/H18 |
| IT18 | 一体机 IG-T | snapshot-20260415；台铃V1.2修订提及，适配未证实 | 软硬启动强度（型号映射候选） | 0118 | u16 | BE | 1；0–9，0最弱9最强 | 级 | RW | S8 p.9 | needs-hardware-verification | false | H17/H18 |
| IT19 | 一体机 IG-T | snapshot-20260415；台铃V1.2修订提及，适配未证实 | 缓降/手把/回收/电刹/负载阈值（型号映射候选） | 0115/0116/0117/0119/011A | u16各1寄存器 | BE | 0116为千分比文字；其他比例/范围未完整定义 | 原码/‰候选 | RW | S8 p.9 | needs-hardware-verification | false | H17/H18 |
| IT20 | 一体机 IG-T | snapshot-20260415；台铃V1.2修订提及，适配未证实 | 功能开关（型号映射候选） | 0205 bit15修复/14出厂反转/13电刹 | bits16 | BE | 1；极性/保存方式待核 | 位状态 | RW | S8 p.10 | needs-hardware-verification | false | H17/H18 |
| IT21 | 一体机 IG-T | snapshot-20260415；台铃V1.2修订提及，适配未证实 | 额定工作电压（型号映射候选） | 0206.hi；lo保留 | u8 | BE | 1；例72=72V | V | RW | S8 p.10 | needs-hardware-verification | false | H17/H18 |
| IT22 | 一体机 IG-T | snapshot-20260415；台铃V1.2修订提及，适配未证实 | 超压/过压/欠压/刹车电压保护（型号映射候选） | 0207/0208/0209/020A | u16各1寄存器 | BE | 0.1 | V | RW | S8 p.10 | needs-hardware-verification | false | H17/H18 |
| IT23 | 一体机 IG-T | snapshot-20260415；台铃V1.2修订提及，适配未证实 | 刹车线流/相流/防盗限流（型号映射候选） | 020B/020C/020D | u16各1寄存器 | BE | 0.1（不同于0112/0113的0.01A） | A | RW | S8 p.10 | needs-hardware-verification | false | H17/H18 |
| IT24 | 一体机 IG-T | snapshot-20260415；台铃V1.2修订提及，适配未证实 | 升级状态（型号映射候选） | 0300.hi；lo保留 | u8 | BE | 1；状态0–9按源表 | 枚举 | R/研发升级专用 | S8 p.10–11 | needs-hardware-verification | false | H17/H19 |
| IT25 | 一体机 IG-T | snapshot-20260415；台铃V1.2修订提及，适配未证实 | 升级总包/总字节/总CRC（型号映射候选） | 0305×1/0306×2/0308×2 | u16/u32/u32 | BE-word；CRC32参数未给 | 1；1+2+2=5寄存器，与正文3寄存器矛盾 | 包/byte/校验值 | W/升级 | S8 p.11 | needs-hardware-verification | false | H17/H19 |
| IT26 | 一体机 IG-T | snapshot-20260415；台铃V1.2修订提及，适配未证实 | 请求BOOT/擦除/运行APP（型号映射候选） | 030A/030B/030C；各单寄存器写，不可合并 | u16各1寄存器 | BE | 操作触发值未给，不得猜1 | 原始码 | W/升级 | S8 p.11 | needs-hardware-verification | false | H17/H19 |
| IT27 | 一体机 IG-T | snapshot-20260415；台铃V1.2修订提及，适配未证实 | 升级分包（型号映射候选） | 030D固定起址，115寄存器=230byte；2byte包号+228byte数据 | u16序号+u8[228] | 序号BE候选，数据opaque | 1；不能从030E开始写 | 序号/byte | W/升级 | S8 p.11 | needs-hardware-verification | false | H17/H19 |
| IT28 | 一体机 IG-T | snapshot-20260415；台铃V1.2修订提及，适配未证实 | 内部调试/控制参数（型号映射候选） | 0400×32读原因；0420/0421/0422为kp/ki/kd；0423×29未定义 | u16/数组 | BE | 未定义工程比例及范围 | 原始码 | 0400 R；0420–043F RW；仅研发内部 | S8 p.11 | needs-hardware-verification | false | H17/H19 |
| IT29 | 一体机 IG-T | snapshot-20260415；台铃V1.2修订提及，适配未证实 | 相电流/基准实时值（型号映射候选） | 010A/010B/010C | u16各1寄存器 | BE | 未定义，不能套母线0.01 | 原始码 | R | S8 p.9 | needs-hardware-verification | false | H17/H18 |
| IT30 | 一体机 IG-T | snapshot-20260415；台铃V1.2修订提及，适配未证实 | 通用清故障/绑定/45升级（型号映射候选） | 无正文寄存器/命令定义；目录45无正文 | — | — | 未定义 | — | — | S8 p.1、7–11 | unsupported | false | H17/H19 |

## 一体机华慧：逐项候选隔离，不自动继承generic

| ID | 协议/profile | 版本 | 指标/操作 | 命令/寄存器/位 | 类型/数量 | 字节序 | 比例/偏移 | 单位 | 协议权限 | 源PDF页 | 可信状态 | productionEnabled | 台账 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| IH01 | 一体机 IG-H | snapshot-20260415；正文华辉V1.3，华慧名称/适配未证实 | 母线电压（型号映射候选） | 03 0100 | u16；1寄存器 | BE | 0.01 | V | R | S8 p.8 | needs-hardware-verification | false | H17/H18 |
| IH02 | 一体机 IG-H | snapshot-20260415；正文华辉V1.3，华慧名称/适配未证实 | 母线电流（型号映射候选） | 03 0101 | u16；实际无符号，不能改i16 | BE | 0.01；回馈电流含义未定义 | A | R | S8 p.8 | needs-hardware-verification | false | H17/H18 |
| IH03 | 一体机 IG-H | snapshot-20260415；正文华辉V1.3，华慧名称/适配未证实 | 电机温度（型号映射候选） | 03 0103.lo | u8；与高字节共1寄存器 | BE低字节 | 1；offset=-50；源范围−50至200 | ℃ | R | S8 p.8 | needs-hardware-verification | false | H17/H18 |
| IH04 | 一体机 IG-H | snapshot-20260415；正文华辉V1.3，华慧名称/适配未证实 | 电控温度候选（型号映射候选） | 03 0103.hi，正文仅写温度，未明确电控名称 | u8；共1寄存器 | BE高字节 | 1；offset=-50 | ℃ | R | S8 p.8 | needs-hardware-verification | false | H17/H18 |
| IH05 | 一体机 IG-H | snapshot-20260415；正文华辉V1.3，华慧名称/适配未证实 | 实时电机转速（型号映射候选） | 03 0102；不是车辆km/h | u16；1寄存器 | BE | 1 | RPM | R | S8 p.8 | needs-hardware-verification | false | H17/H18 |
| IH06 | 一体机 IG-H | snapshot-20260415；正文华辉V1.3，华慧名称/适配未证实 | 车辆实时速度（型号映射候选） | 无直接km/h测量定义；0114是限速，0102是RPM | — | — | 未定义换算 | km/h | — | S8 p.8–9 | unsupported | false | H17/H18 |
| IH07 | 一体机 IG-H | snapshot-20260415；正文华辉V1.3，华慧名称/适配未证实 | 车辆故障位（型号映射候选） | 03 0104 bit15霍尔/14缺相/13功率管/12电流/11欠压/10过压/9过温/8堵转/7系统/3为15V/2电流基准 | bits16；1寄存器 | BE | 1；空白位不命名 | 位状态 | R | S8 p.8 | needs-hardware-verification | false | H17/H18 |
| IH08 | 一体机 IG-H | snapshot-20260415；正文华辉V1.3，华慧名称/适配未证实 | 车辆状态/负载识别（型号映射候选） | 03 0105 bit15倒车/14驱动/13防盗/12电刹/11TCS/10缓降/9修复/8防溜/7驻车/6配置等待/5紧急制动/4负载识别/3回收 | bits16 | BE | 1；负载识别位不证明实时人数/重量 | 位状态 | R | S8 p.8 | needs-hardware-verification | false | H17/H18 |
| IH09 | 一体机 IG-H | snapshot-20260415；正文华辉V1.3，华慧名称/适配未证实 | 扩展故障位（型号映射候选） | 03 0109 bit15–13霍尔A/B/C缺失等；bit05软件过流/04上管/03下管/02低温/01相线短路 | bits16 | BE | 1；空白位保留未知 | 位状态 | R | S8 p.9 | needs-hardware-verification | false | H17/H18 |
| IH10 | 一体机 IG-H | snapshot-20260415；正文华辉V1.3，华慧名称/适配未证实 | 软件/硬件/协议版本（型号映射候选） | 03 0000/0001/0002；0003项目/0004软件类型/0005设备类型 | u16×6；版本hi主/lo次 | BE | 1 | 版本/枚举 | R | S8 p.7–8 | needs-hardware-verification | false | H17/H17/H18 |
| IH11 | 一体机 IG-H | snapshot-20260415；正文华辉V1.3，华慧名称/适配未证实 | 厂商/设备SN（型号映射候选） | 03 0006标识/0007×8厂商/000F×8 SN | u16/string16/string16 | BE/原字节；编码未给 | 1 | 标识/字符串 | R | S8 p.8 | needs-hardware-verification | false | H17/H17/H18 |
| IH12 | 一体机 IG-H | snapshot-20260415；正文华辉V1.3，华慧名称/适配未证实 | 通信测试寄存器（型号映射候选） | 03/10 001A，写任意值并读回 | u16 | BE | 1 | 原始码 | RW/测试；未实机验证禁W | S8 p.8 | needs-hardware-verification | false | H17/H18 |
| IH13 | 一体机 IG-H | snapshot-20260415；正文华辉V1.3，华慧名称/适配未证实 | 重启标记/复位（型号映射候选） | 001B上电默认1；001C写1响应后重启 | u16/u16 | BE | 1 | 原始码 | RW/复位 | S8 p.8 | needs-hardware-verification | false | H17/H18 |
| IH14 | 一体机 IG-H | snapshot-20260415；正文华辉V1.3，华慧名称/适配未证实 | 动力/防盗/刹车/倒车/功能控制（型号映射候选） | 0110 bit15防盗/14刹车/13倒车/12通信故障/11TCS/10缓降/9紧急制动/8防溜/7坡驻/6回收/5负载识别 | bits16 | BE | 1；具体动作极性/互锁需实机 | 位状态 | RW/动力 | S8 p.9 | needs-hardware-verification | false | H17/H18 |
| IH15 | 一体机 IG-H | snapshot-20260415；正文华辉V1.3，华慧名称/适配未证实 | 目标速度/使能动力（型号映射候选） | 0111 | u16 | BE | 1；0–1500；0禁止驱动，>1000弱磁 | ‰ | RW/动力 | S8 p.9 | needs-hardware-verification | false | H17/H18 |
| IH16 | 一体机 IG-H | snapshot-20260415；正文华辉V1.3，华慧名称/适配未证实 | 母线/相线限流（型号映射候选） | 0112/0113 | u16×2 | BE | 0.01 | A | RW | S8 p.9 | needs-hardware-verification | false | H17/H18 |
| IH17 | 一体机 IG-H | snapshot-20260415；正文华辉V1.3，华慧名称/适配未证实 | 最大车速设定（型号映射候选） | 0114 | u16 | BE | 1；非实时车速 | km/h | RW | S8 p.9 | needs-hardware-verification | false | H17/H18 |
| IH18 | 一体机 IG-H | snapshot-20260415；正文华辉V1.3，华慧名称/适配未证实 | 软硬启动强度（型号映射候选） | 0118 | u16 | BE | 1；0–9，0最弱9最强 | 级 | RW | S8 p.9 | needs-hardware-verification | false | H17/H18 |
| IH19 | 一体机 IG-H | snapshot-20260415；正文华辉V1.3，华慧名称/适配未证实 | 缓降/手把/回收/电刹/负载阈值（型号映射候选） | 0115/0116/0117/0119/011A | u16各1寄存器 | BE | 0116为千分比文字；其他比例/范围未完整定义 | 原码/‰候选 | RW | S8 p.9 | needs-hardware-verification | false | H17/H18 |
| IH20 | 一体机 IG-H | snapshot-20260415；正文华辉V1.3，华慧名称/适配未证实 | 功能开关（型号映射候选） | 0205 bit15修复/14出厂反转/13电刹 | bits16 | BE | 1；极性/保存方式待核 | 位状态 | RW | S8 p.10 | needs-hardware-verification | false | H17/H18 |
| IH21 | 一体机 IG-H | snapshot-20260415；正文华辉V1.3，华慧名称/适配未证实 | 额定工作电压（型号映射候选） | 0206.hi；lo保留 | u8 | BE | 1；例72=72V | V | RW | S8 p.10 | needs-hardware-verification | false | H17/H18 |
| IH22 | 一体机 IG-H | snapshot-20260415；正文华辉V1.3，华慧名称/适配未证实 | 超压/过压/欠压/刹车电压保护（型号映射候选） | 0207/0208/0209/020A | u16各1寄存器 | BE | 0.1 | V | RW | S8 p.10 | needs-hardware-verification | false | H17/H18 |
| IH23 | 一体机 IG-H | snapshot-20260415；正文华辉V1.3，华慧名称/适配未证实 | 刹车线流/相流/防盗限流（型号映射候选） | 020B/020C/020D | u16各1寄存器 | BE | 0.1（不同于0112/0113的0.01A） | A | RW | S8 p.10 | needs-hardware-verification | false | H17/H18 |
| IH24 | 一体机 IG-H | snapshot-20260415；正文华辉V1.3，华慧名称/适配未证实 | 升级状态（型号映射候选） | 0300.hi；lo保留 | u8 | BE | 1；状态0–9按源表 | 枚举 | R/研发升级专用 | S8 p.10–11 | needs-hardware-verification | false | H17/H19 |
| IH25 | 一体机 IG-H | snapshot-20260415；正文华辉V1.3，华慧名称/适配未证实 | 升级总包/总字节/总CRC（型号映射候选） | 0305×1/0306×2/0308×2 | u16/u32/u32 | BE-word；CRC32参数未给 | 1；1+2+2=5寄存器，与正文3寄存器矛盾 | 包/byte/校验值 | W/升级 | S8 p.11 | needs-hardware-verification | false | H17/H19 |
| IH26 | 一体机 IG-H | snapshot-20260415；正文华辉V1.3，华慧名称/适配未证实 | 请求BOOT/擦除/运行APP（型号映射候选） | 030A/030B/030C；各单寄存器写，不可合并 | u16各1寄存器 | BE | 操作触发值未给，不得猜1 | 原始码 | W/升级 | S8 p.11 | needs-hardware-verification | false | H17/H19 |
| IH27 | 一体机 IG-H | snapshot-20260415；正文华辉V1.3，华慧名称/适配未证实 | 升级分包（型号映射候选） | 030D固定起址，115寄存器=230byte；2byte包号+228byte数据 | u16序号+u8[228] | 序号BE候选，数据opaque | 1；不能从030E开始写 | 序号/byte | W/升级 | S8 p.11 | needs-hardware-verification | false | H17/H19 |
| IH28 | 一体机 IG-H | snapshot-20260415；正文华辉V1.3，华慧名称/适配未证实 | 内部调试/控制参数（型号映射候选） | 0400×32读原因；0420/0421/0422为kp/ki/kd；0423×29未定义 | u16/数组 | BE | 未定义工程比例及范围 | 原始码 | 0400 R；0420–043F RW；仅研发内部 | S8 p.11 | needs-hardware-verification | false | H17/H19 |
| IH29 | 一体机 IG-H | snapshot-20260415；正文华辉V1.3，华慧名称/适配未证实 | 相电流/基准实时值（型号映射候选） | 010A/010B/010C | u16各1寄存器 | BE | 未定义，不能套母线0.01 | 原始码 | R | S8 p.9 | needs-hardware-verification | false | H17/H18 |
| IH30 | 一体机 IG-H | snapshot-20260415；正文华辉V1.3，华慧名称/适配未证实 | 通用清故障/绑定/45升级（型号映射候选） | 无正文寄存器/命令定义；目录45无正文 | — | — | 未定义 | — | — | S8 p.1、7–11 | unsupported | false | H17/H19 |

## 首版范围和展示约束

| profile | 计划主指标的审计结果 | 当前放行 |
|---|---|---|
| XA-L | 0x11电压/电流/速度明确；超载是状态位和参数，不是实时kg；高位位置仍需核表 | production=false；未验证写入禁用 |
| XA-U | BIN68电压/速度及可选TLV电流/超载状态；可选TLV缺失不等于数值0 | production=false；TCP单独适配 |
| XA-D | c44电压/电流/速度；c34/59超载模块状态；读取来源是中控转发，非PC直读控制器 | production=false；TCP+JSON单独适配 |
| OM | 电压/速度/SOC/故障有来源但帧长有疑点；实时电流和防载人无定义 | production=false；缺项显示unsupported |
| TB-S | 无可确认的完整指标寄存器表，不能继承控制器版字典 | production=false；仅研发原始数据 |
| TB-09 / TB-110 | 可选BMS电压/电流，A102.bit6载人；实时车速未定义，霍尔换算待核 | production=false；BMS缺失显示不支持/未知 |
| IG-G | 母线电压/电流、电机温度明确；电控温度高字节命名待核 | production=false |
| IG-T / IG-H | 正文通用字段只能作为型号候选，名称、适配和新位覆盖均待核 | production=false；不可自动启用 |

所有行仅为协议审计登记，不声称已有运行时门控实现。文档来源明确的字段在落地时仍须绑定完整sourceRef、原始报文、版本、采样时间及quality。unsupported/unknown/stale/timeout/checksum-error互不替代；可选字段省略、全零占位、FF/FFFF哨兵不自动变有效数值。

会话连接、收发统计、耗时、CSV/JSON导出与报告属于运行时行为，不是设备协议命令：类型分别为运行时事件/计数/时长/文件，设备寄存器和字节序/比例/源PDF页均不适用；依据为实施计划Task 5–9及架构“运行时数据流/最终检测页”。这些元数据不得伪装成源PDF字段或hardware-verified设备能力。报告须带profile/版本、请求响应关联、源页、门控状态及真实证据；BIN61/62远端测试结果不能自动代替本工位原始证据。
