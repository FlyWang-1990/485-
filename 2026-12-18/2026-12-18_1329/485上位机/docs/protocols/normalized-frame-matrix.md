# 协议帧归一化审计矩阵

审计日期：2026-11-25。源ID、profile ID与可信状态见[源清单](source-inventory.md)，字段见[能力矩阵](protocol-capability-matrix.md)，问题编号见[验证台账](hardware-validation-ledger.md)。本文是来源审计，不是实机证明；全部 productionEnabled=false。

## 帧、字节序与事务边界

u8/u16/u32为无符号整数；BE=高字节先，LE=低字节先。数据序、CRC尾序、多寄存器字序分别记录。帧长不含串口起止位；帧字段比例为1，单位为byte/原始码，无工程量转换。

| profile / 协议版本 | 串口 / 地址 | 帧结构和字段类型 | 字节序 / 校验 | 关联、时序与权限 | 源PDF页 / 可信状态 / 台账 |
|---|---|---|---|---|---|
| XA-L / V1.32；payload 5/6/7 | 9600 8N1；控制器0x10 | AA55 + addr:u8 + cmd:u8 + len:u8 + data[len] + sum:u8；总6+len字节；查询请求len=0 | 数据BE；sum=地址+命令+长度+数据字节之和取低8位，不含AA55 | 响应地址/命令同请求；普通修改回复u8错误码，0成功；升级有独立回复schema；未给全局timeout/retry常量 | S1 p.3–5、10–11；source-confirmed；H01/H02/H03 |
| XA-U / V2.24 | TCP，无本地串口默认值/从机地址 | AA55:u16 + cmd:u8 + seq:u8 + len:u16 + body[len]；总6+len字节 | 网络序BE；没有消息级尾校验字段定义，不附local累加和 | 设备发起；两端独立维护seq，回应需同seq；有回应消息最多重传三次，不是所有上报都ACK；按cmd及内嵌版本选择schema | S6 p.3–4、39–45；source-confirmed；H04 |
| XA-D / V2.24 | TCP，经BIN CMD_WILD封装 | 外层同XA-U；S7 p.4示例BIN.cmd=0；body为JSON c/param，回复code/result | BIN头BE；JSON数值为文本，不适用二进制大小端；HEX内容按被透传协议解释 | JSON.c不同于BIN.cmd；外层seq关联；code非0时可能省略result；tm/dt为到达期限，默认dt=15s，不是串口响应超时 | S7 p.3–6；source-confirmed；H04/H05 |
| OM / V1.0.2 | 9600 8N1；普通帧未定义独立地址字节 | 5A + cmd:u8 + len:u8 + data[len] + sum:u8；总4+len字节 | 多字节LE；p.2称校验和低字节、不含头，逐字段覆盖需样本复核；附录CRC16不等于普通帧双字节尾校验 | 未使用指令仍需应答；0x30心跳返回0x10数据；30s无心跳自动锁车，心跳含油门/刹车，获取数据存在副作用 | S2 p.2、5–7、11–13；needs-hardware-verification；H06/H07/H08 |
| TB-S / V1.1.1 | 默认9600、无校验、1停止位；8数据位；MC=04/BMS=03/ECU=05；广播0 | MODBUS RTU addr:u8 + func:u8 + data + CRC16；最大256byte；03/10/45 | 地址/数量u16 BE，UINT16/UINT32 BE、低地址先；普通CRC低字节先；45例表却标CRC高字节先 | 单事务；广播写无回复；普通最大50ms，T3.5/T1.5；p.3称每字节11位却列1+8+1无校验，不据11位计算定时 | S3 p.3–5、8–9；普通规则source-confirmed；45/时序位数needs-hardware-verification；H09/H10/H11 |
| TB-09 / V1.0.9 | 默认9600，无校验，1停止位；RTU 8数据位；MC=04/BMS=03 | MODBUS RTU；只明确03/10；不继承shared的45 | 寄存器BE明确；u32跨寄存器高低字序待样本核实；CRC16-MODBUS；低字节先为RTU候选，本文未像S3单列尾序表 | 最大50ms，T3.5/T1.5；标RW才可读写，未标默认R；正文称设置但未标RW者保留冲突 | S4 p.2–3、8、11–13；明确字段source-confirmed；字序/冲突needs-hardware-verification；H12/H13/H14 |
| TB-110 / V1.1.10 | 默认9600，无校验，1停止位；RTU 8数据位；MC=04/BMS=03 | MODBUS RTU；仅明确03/10；版本与TB-09隔离 | 寄存器BE；u32字序待核；CRC16-MODBUS；低字节先为RTU候选 | 最大50ms，T3.5/T1.5；上电需中控指令；通信异常应保持此前功能，不主动失能动力；绑定/鉴权为工程动作 | S5 p.3–9、16–18；明确字段source-confirmed；字序/冲突needs-hardware-verification；H12/H13/H15/H16 |
| IG-G / snapshot-20260415，正式版本待核 | 115200 8N1；MC=01–04/BMS=05–08；广播0；测试0E/内部配置0F | MODBUS RTU；正文仅03/10；最大256byte；目录45无正文，不登记为可执行能力 | 单寄存器BE；CRC低字节先；u32字序未给明确例；CRC源码小节只有标题；p.5–6地址01H例的CRC与重算不符（H19） | 普通50ms，T3.5/T1.5；升级暂定1000ms，重试3次/3次以上冲突；升级通过10写0300区 | S8 p.1–7、10–12；单寄存器格式source-confirmed，版本/升级needs-hardware-verification；H17/H18/H19 |
| IG-T / snapshot-20260415，台铃适配待核 | IG-G串口/地址仅候选 | 无专用帧定义，不能新增推测格式 | generic仅候选继承，不自动启用 | p.1修订V1.2提到台铃，未分列专用覆盖表 | S8 p.1–12；needs-hardware-verification；H17/H18 |
| IG-H / snapshot-20260415，华慧名称/适配待核 | IG-G串口/地址仅候选 | 无专用帧定义，不能自动当作台铃 | generic仅候选继承 | 文件名华慧、正文V1.3写华辉，名称及覆盖关系未证实 | S8 p.1、8–11；needs-hardware-verification；H17/H18 |

03请求含起始地址/数量（各u16 BE）；03响应仅含字节数及数据，不能脱离请求赋地址。10请求含起址/数量/字节数/数据，10响应回起址/数量。普通RTU CRC覆盖尾CRC之前的地址、功能及数据；例表冲突不得被该规则静默消除。

## 不能混同的字段

| 主题 | 审计规则 | 来源 |
|---|---|---|
| 小安版本 | 文档V1.32不是0x11的protocolVer；5的fault/function=8/8位，6为16/8位，7为16/16位；未知版本仅存原始payload | S1 p.5–8 |
| 小安单位和pulse | local 0x11电压/电流0.1V/0.1A；JSON c=44为mV/mA；local pulse是500ms霍尔数，JSON c=44 pulse是一圈耗时ms，BIN67为500ms霍尔数 | S1 p.5–6；S7 p.58–59；S6 p.39 |
| 小安电流符号/比例 | local uint16；BIN68 TLV29 uint32 mA；BIN66/71/74 int16 0.1A；BIN76/82(protocolVer1) int16 0.01A，不能共用schema | S1 p.5–6；S6 p.38、43、47、51、53、56 |
| 下行文件序 | JSON不适用二进制大小端；c=50围栏二进制文件明确LE，不能根据TCP头BE读文件 | S7 p.62–64 |
| 欧米电压/缺项 | 0x10 data[5–6]电压0.1V；0x80 data[5]电压1V；无实时电流/防载人；0x10例len=0x0A但可选表延至16byte | S2 p.6、11 |
| 泰比特实时速度 | A100/A300低字节是限速；A108为0.5s霍尔数，缺确认换算时不能结合轮径/极对数生成实时车速 | S4 p.3–4、6；S5 p.4–5、7 |
| 泰比特电压/电流来源 | A304是中控向仪表同步值；B203/B205是可选BMS转读，不代表控制器母线测量能力 | S4 p.6、8；S5 p.7、12 |
| 泰比特B251跨版 | 旧版BMS软件版本u32×2寄存器；新版断供延时u16 RW，新版软件版本迁B300 | S4 p.10；S5 p.14 |
| 一体机温度/型号 | 0103低字节明确电机温度raw−50℃；高字节只列温度，电控温度是候选。generic/台铃/华慧独立验证，不将全部功能视为各型号支持 | S8 p.1、8–10 |

## 解析及门控约束

1. MODBUS响应须关联同会话、从机、功能、长度和待响应请求；孤立响应只记原始字节，不能命中指标或产线项。10 ACK不能代替参数回读。单会话单待响应事务是架构约束。
2. 保留校验错、残帧、孤立响应、异常和超时。TXT未完整列厂商异常码，不补造扩展表。工程轮询周期、timeout、retry与来源分开；50ms不是已验证PC性能保证。
3. AA55不能共用local/TCP长度/校验；MODBUS不能跨TB/IG复用地址字典；OM不能强塞MODBUS地址。
4. 全部productionEnabled=false；未来还需型号/固件、真实请求响应、参考仪器/工装和通过阈值。needs-hardware-verification、unsupported不能通过UI切模式绕过。
5. 未验证写入/升级/锁/动力/绑定/复位/调试默认禁止发送；原始查看不等于执行。完成验证后普通参数仍需读旧值、范围检查、确认、写入、回读及审计；缺ACK/回读为结果未知，W-only不得伪造回读成功。
