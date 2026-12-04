namespace Linkbus.ProtocolCore.Parameters;

public enum ParameterExecutionMode
{
    ModbusScalar,
    XiaoAnCommand,
    OmiCommand,
}

public sealed record ParameterChoice(decimal Value, string Label);

public sealed record ParameterExecutionDefinition(
    string Id,
    string Protocol,
    string Profile,
    string Field,
    string Address,
    string Unit,
    ParameterExecutionMode Mode,
    decimal Minimum,
    decimal Maximum,
    decimal Step,
    bool ReadAvailable,
    string VerificationMode,
    string Source,
    string Risk = "standard",
    ushort Register = 0,
    ushort Mask = 0xFFFF,
    int Shift = 0,
    decimal Scale = 1m,
    decimal Offset = 0m,
    byte Command = 0,
    int PayloadBytes = 1,
    IReadOnlyList<ParameterChoice>? Choices = null,
    bool HardwareVerified = true,
    bool ProductionEnabled = true,
    IReadOnlyList<string>? Blockers = null)
{
    public bool ValidationEnabled => Protocol == "tb" && Profile == "TB-110" && Mode == ParameterExecutionMode.ModbusScalar && Register != 0;

    public string Category
    {
        get
        {
            if (Protocol != "tb") return "其他配置";
            if (Id.Contains("OVERLOAD", StringComparison.Ordinal) || Id.Contains("OVERWEIGHT", StringComparison.Ordinal) || Id.Contains("ANTI-FLY", StringComparison.Ordinal) || Id.StartsWith("TB-A110", StringComparison.Ordinal) || Id.StartsWith("TB-A111", StringComparison.Ordinal)) return "防载人与载重";
            if (Id.Contains("DOWNHILL", StringComparison.Ordinal) || Id.StartsWith("TB-A329", StringComparison.Ordinal) || Id.StartsWith("TB-A32A", StringComparison.Ordinal)) return "启动与缓降";
            if (Id.StartsWith("TB-A315", StringComparison.Ordinal) || Id.StartsWith("TB-A317", StringComparison.Ordinal)) return "电气保护";
            if (Id.StartsWith("TB-A316", StringComparison.Ordinal)) return "功能开关";
            if (Id.StartsWith("TB-A300", StringComparison.Ordinal)) return "车辆控制";
            if (Id.StartsWith("TB-A100", StringComparison.Ordinal)) return "车辆运行";
            if (Id.StartsWith("TB-TAIL", StringComparison.Ordinal)) return "灯光配置";
            return "其他配置";
        }
    }

    public ModbusScalarBinding Binding => new(Register, Mask, Shift, Scale, Offset, Minimum, Maximum, Step);

    public byte[] EncodePayload(decimal value)
    {
        if (value < Minimum || value > Maximum)
            throw new ParameterTransactionException("PARAMETER_VALUE_INVALID", $"{Field}必须在 {Minimum}–{Maximum} {Unit}范围内");
        if (Choices is { Count: > 0 } && !Choices.Any(choice => choice.Value == value))
            throw new ParameterTransactionException("PARAMETER_VALUE_INVALID", $"{Field}不支持目标值 {value}");
        var rawValue = value / Scale;
        if (decimal.Truncate(rawValue) != rawValue || rawValue < 0 || rawValue > ushort.MaxValue)
            throw new ParameterTransactionException("PARAMETER_VALUE_INVALID", $"{Field}不能按协议比例编码");
        var raw = (ushort)rawValue;
        return PayloadBytes switch
        {
            1 when raw <= byte.MaxValue => new[] { (byte)raw },
            2 => new[] { (byte)(raw >> 8), (byte)raw },
            _ => throw new ParameterTransactionException("PARAMETER_DEFINITION_INCOMPLETE", $"{Field}的数据宽度定义不完整"),
        };
    }
}

public static class ParameterExecutionCatalog
{
    private static readonly ParameterChoice[] Toggle = { new(0, "关"), new(1, "开") };
    private static readonly ParameterChoice[] SpeedModes = { new(0, "低速"), new(1, "中速"), new(2, "高速") };
    private static readonly ParameterChoice[] TaiBitRideModes = { new(0, "可骑"), new(1, "禁骑") };
    private static readonly ParameterChoice[] TaiBitLockModes = { new(0, "解锁"), new(1, "上锁") };
    private static readonly ParameterChoice[] TaiBitStartModes = { new(0, "硬启动（快启动）"), new(1, "软启动（慢启动）") };
    private static readonly ParameterChoice[] TaiBitWorkModes = { new(1, "纯助力"), new(2, "纯电动"), new(3, "混合（默认）") };
    private static readonly ParameterChoice[] TaiBitZeroStartModes = { new(0, "零启动"), new(1, "非零启动") };
    private static readonly ParameterChoice[] TaiBitPowerModes = { new(0, "输出动力"), new(1, "禁用动力") };
    private static readonly ParameterChoice[] TaiBitWaitTimes =
    {
        new(0, "0 秒"), new(1, "1 秒"), new(2, "3 秒"), new(3, "5 秒"),
        new(4, "10 秒"), new(5, "15 秒"), new(6, "30 秒"), new(7, "60 秒"),
    };
    private static readonly ParameterChoice[] TaiBitCurrentLimits =
    {
        new(0, "不配置"), new(5, "5 A"), new(10, "10 A"), new(15, "15 A"), new(20, "20 A"),
        new(25, "25 A"), new(30, "30 A"), new(35, "35 A"), new(40, "40 A"),
    };

    private static readonly IReadOnlyList<ParameterExecutionDefinition> Definitions = Build();

    public static IReadOnlyList<ParameterExecutionDefinition> For(string protocol, string profile)
        => Definitions.Where(item => item.Protocol == protocol && item.Profile == profile).ToArray();

    public static ParameterExecutionDefinition Get(string protocol, string profile, string id)
        => Definitions.FirstOrDefault(item => item.Protocol == protocol && item.Profile == profile && item.Id == id)
           ?? throw new ParameterTransactionException("PARAMETER_CAPABILITY_NOT_AVAILABLE", "当前协议/Profile/参数没有已实现的事务能力");

    private static IReadOnlyList<ParameterExecutionDefinition> Build()
    {
        var items = new List<ParameterExecutionDefinition>
        {
            new("XL17", "xa", "XA-L", "最高转速百分比", "0x12 speed", "%", ParameterExecutionMode.XiaoAnCommand, 0, 100, 1, false, "device-acknowledgement", "小安控制器协议 S1 p.8", Command: 0x12),
            new("XL20", "xa", "XA-L", "缓启动", "0x15 sw", "", ParameterExecutionMode.XiaoAnCommand, 0, 1, 1, false, "device-acknowledgement", "小安控制器协议 S1 p.8-9", Command: 0x15, Choices: Toggle),
            new("OM-SPEED-MODE", "om", "OM", "速度模式", "0x11", "", ParameterExecutionMode.OmiCommand, 0, 2, 1, false, "device-acknowledgement", "欧米协议 S2 p.3", Command: 0x11, Choices: SpeedModes),
            new("OM-CRUISE", "om", "OM", "巡航功能", "0x12", "", ParameterExecutionMode.OmiCommand, 0, 1, 1, false, "device-acknowledgement", "欧米协议 S2 p.3", Command: 0x12, Choices: Toggle),
            new("OM-LOW-SPEED", "om", "OM", "低速档限速", "0x15", "km/h", ParameterExecutionMode.OmiCommand, 0, 255, 1, false, "device-acknowledgement", "欧米协议 S2 p.3-4", Command: 0x15),
            new("OM-MID-SPEED", "om", "OM", "中速档限速", "0x16", "km/h", ParameterExecutionMode.OmiCommand, 0, 255, 1, false, "device-acknowledgement", "欧米协议 S2 p.3-4", Command: 0x16),
            new("OM-HIGH-SPEED", "om", "OM", "高速档限速", "0x17", "km/h", ParameterExecutionMode.OmiCommand, 0, 255, 1, false, "device-acknowledgement", "欧米协议 S2 p.3-4", Command: 0x17),
            new("OM-TAIL", "om", "OM", "尾灯闪烁", "0x18", "", ParameterExecutionMode.OmiCommand, 0, 1, 1, false, "device-acknowledgement", "欧米协议 S2 p.4", Command: 0x18, Choices: Toggle),
            new("OM-THROTTLE", "om", "OM", "油门响应", "0x70", "", ParameterExecutionMode.OmiCommand, 0, 1, 1, false, "device-acknowledgement", "欧米协议 S2 p.6", Command: 0x70, Choices: Toggle),
            new("TB-A100-WORK-MODE", "tb", "TB-110", "控制器工作模式", "A100.hi.bit7-bit6", "", ParameterExecutionMode.ModbusScalar, 1, 3, 1, true, "readback-and-restore", "泰比特 V1.1.10 A100 高字节 bit7-bit6", Register: 0xA100, Mask: 0xC000, Shift: 14, Choices: TaiBitWorkModes, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "工作模式涉及动力输出，需离轮工装完成可逆验证" }),
            new("TB-A100-START-MODE", "tb", "TB-110", "控制器启动方式", "A100.hi.bit5", "", ParameterExecutionMode.ModbusScalar, 0, 1, 1, true, "readback-and-restore", "泰比特 V1.1.10 A100 高字节 bit5", Register: 0xA100, Mask: 0x2000, Shift: 13, Choices: TaiBitZeroStartModes, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "启动方式需离轮工装完成可逆验证" }),
            new("TB-A100-WAIT-TIME", "tb", "TB-110", "非零启动等待时间", "A100.hi.bit4-bit2", "s", ParameterExecutionMode.ModbusScalar, 0, 7, 1, true, "readback-and-restore", "泰比特 V1.1.10 A100 高字节 bit4-bit2", Register: 0xA100, Mask: 0x1C00, Shift: 10, Choices: TaiBitWaitTimes, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "等待时间编码需实物验证" }),
            new("TB-A100-MOTOR-LOCK", "tb", "TB-110", "锁电机信号", "A100.hi.bit1", "", ParameterExecutionMode.ModbusScalar, 0, 1, 1, true, "readback-and-restore", "泰比特 V1.1.10 A100 高字节 bit1", Register: 0xA100, Mask: 0x0200, Shift: 9, Choices: TaiBitLockModes, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "锁电机动作尚未实物验证" }),
            new("TB-A100-POWER-DISABLE", "tb", "TB-110", "动力禁用", "A100.hi.bit0", "", ParameterExecutionMode.ModbusScalar, 0, 1, 1, true, "readback-and-restore", "泰比特 V1.1.10 A100 高字节 bit0", Register: 0xA100, Mask: 0x0100, Shift: 8, Choices: TaiBitPowerModes, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "动力许可尚未实物验证" }),
            new("TB-A100-SPEED", "tb", "TB-110", "控制器限速", "A100.lo", "km/h", ParameterExecutionMode.ModbusScalar, 0, 60, 1, true, "readback-and-restore", "泰比特 V1.1.10 A100 低字节；用户提供测试帧包含 0/10/20/30 km/h", Register: 0xA100, Mask: 0x00FF, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "旧版扩展寄存器适用范围和持久性尚未实物验证" }),
            new("TB-A110-MOTOR-MODE", "tb", "TB-110", "载人检测电机模式", "A110.bit15", "", ParameterExecutionMode.ModbusScalar, 0, 1, 1, true, "readback-and-restore", "泰比特 V1.1.10 A110.bit15", Register: 0xA110, Mask: 0x8000, Shift: 15, Choices: Toggle, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "载人检测配置需实物验证" }),
            new("TB-A110-OVERLOAD-THRESHOLD", "tb", "TB-110", "超载阈值功能", "A110.bit14", "", ParameterExecutionMode.ModbusScalar, 0, 1, 1, true, "readback-and-restore", "泰比特 V1.1.10 A110.bit14", Register: 0xA110, Mask: 0x4000, Shift: 14, Choices: Toggle, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "需结合载人传感器验证" }),
            new("TB-A110-OVERWEIGHT-THRESHOLD", "tb", "TB-110", "超重阈值功能", "A110.bit13", "", ParameterExecutionMode.ModbusScalar, 0, 1, 1, true, "readback-and-restore", "泰比特 V1.1.10 A110.bit13", Register: 0xA110, Mask: 0x2000, Shift: 13, Choices: Toggle, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "需结合载人传感器验证" }),
            new("TB-A110-TARE", "tb", "TB-110", "空车值标定", "A110.bit12", "", ParameterExecutionMode.ModbusScalar, 0, 1, 1, true, "readback-and-restore", "泰比特 V1.1.10 A110.bit12", Register: 0xA110, Mask: 0x1000, Shift: 12, Choices: Toggle, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "标定动作需空车工况验证" }),
            new("TB-A110-STATIC-OVERLOAD", "tb", "TB-110", "静止超载功能", "A110.bit11", "", ParameterExecutionMode.ModbusScalar, 0, 1, 1, true, "readback-and-restore", "泰比特 V1.1.10 A110.bit11", Register: 0xA110, Mask: 0x0800, Shift: 11, Choices: Toggle, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "需结合载人传感器验证" }),
            new("TB-A110-RUNNING-OVERLOAD", "tb", "TB-110", "运行超载功能", "A110.bit10", "", ParameterExecutionMode.ModbusScalar, 0, 1, 1, true, "readback-and-restore", "泰比特 V1.1.10 A110.bit10", Register: 0xA110, Mask: 0x0400, Shift: 10, Choices: Toggle, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "需结合载人传感器和离轮工装验证" }),
            new("TB-A110-OVERWEIGHT", "tb", "TB-110", "超重功能", "A110.bit9", "", ParameterExecutionMode.ModbusScalar, 0, 1, 1, true, "readback-and-restore", "泰比特 V1.1.10 A110.bit9", Register: 0xA110, Mask: 0x0200, Shift: 9, Choices: Toggle, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "需结合载人传感器验证" }),
            new("TB-A110-ACTIVE-THROTTLE-DISABLE", "tb", "TB-110", "主动控制转把无效", "A110.bit8", "", ParameterExecutionMode.ModbusScalar, 0, 1, 1, true, "readback-and-restore", "泰比特 V1.1.10 A110.bit8", Register: 0xA110, Mask: 0x0100, Shift: 8, Choices: Toggle, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "涉及动力控制，需离轮工装验证" }),
            new("TB-A110-ANTI-FLY", "tb", "TB-110", "防飞车功能", "A110.bit7", "", ParameterExecutionMode.ModbusScalar, 0, 1, 1, true, "readback-and-restore", "泰比特 V1.1.10 A110.bit7", Register: 0xA110, Mask: 0x0080, Shift: 7, Choices: Toggle, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "需结合载人传感器和离轮工装验证" }),
            new("TB-A110-ANTI-FLY-THRESHOLD", "tb", "TB-110", "防飞车阈值功能", "A110.bit6", "", ParameterExecutionMode.ModbusScalar, 0, 1, 1, true, "readback-and-restore", "泰比特 V1.1.10 A110.bit6", Register: 0xA110, Mask: 0x0040, Shift: 6, Choices: Toggle, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "需结合 A112 阈值和载人传感器验证" }),
            new("TB-A111-OVERWEIGHT-THRESHOLD", "tb", "TB-110", "超重阈值原始码", "A111.hi", "原始码", ParameterExecutionMode.ModbusScalar, 0, 255, 1, true, "readback-and-restore", "泰比特 V1.1.10 A111 高字节，协议未定义 kg 比例", Register: 0xA111, Mask: 0xFF00, Shift: 8, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "物理比例未定义，只能按原始码验证" }),
            new("TB-A111-OVERLOAD-THRESHOLD", "tb", "TB-110", "超载阈值原始码", "A111.lo", "原始码", ParameterExecutionMode.ModbusScalar, 0, 255, 1, true, "readback-and-restore", "泰比特 V1.1.10 A111 低字节，协议未定义 kg 比例", Register: 0xA111, Mask: 0x00FF, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "物理比例未定义，只能按原始码验证" }),            new("TB-A300-RIDE", "tb", "TB-110", "骑行许可", "A300.hi.bit0", "", ParameterExecutionMode.ModbusScalar, 0, 1, 1, true, "readback-and-restore", "泰比特 V1.1.10 A300 高字节 bit0", Register: 0xA300, Mask: 0x0100, Shift: 8, Choices: TaiBitRideModes, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "动力许可尚未实物验证", "原中控在线时会周期覆盖 A300" }),
            new("TB-A300-LOCK", "tb", "TB-110", "车辆锁状态", "A300.hi.bit1", "", ParameterExecutionMode.ModbusScalar, 0, 1, 1, true, "readback-and-restore", "泰比特 V1.1.10 A300 高字节 bit1", Register: 0xA300, Mask: 0x0200, Shift: 9, Choices: TaiBitLockModes, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "锁车动作尚未实物验证", "原中控在线时会周期覆盖 A300" }),
            new("TB-A300-SPEED", "tb", "TB-110", "速度限制", "A300.lo", "km/h", ParameterExecutionMode.ModbusScalar, 0, 60, 1, true, "readback-and-restore", "泰比特 V1.1.10 A300 低字节", Register: 0xA300, Mask: 0x00FF, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "限速范围和持久性尚未实物验证", "原中控在线时会周期覆盖 A300" }),
            new("TB-A315-RATED-VOLTAGE", "tb", "TB-110", "控制器额定电压", "A315.hi", "V", ParameterExecutionMode.ModbusScalar, 0, 255, 1, true, "readback-and-restore", "泰比特 V1.1.10 A315 高字节；0 表示不配置；泰比特 APK 存在 DFTECMODBUSA315REG", Register: 0xA315, Mask: 0xFF00, Shift: 8, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "额定电压涉及控制器保护策略，尚未完成可逆写入验证" }),
            new("TB-A315-CURRENT-LIMIT", "tb", "TB-110", "控制器限流值", "A315.lo", "A", ParameterExecutionMode.ModbusScalar, 0, 40, 1, true, "readback-and-restore", "泰比特 V1.1.10 A315 低字节；2026-12-03 实物读取 17 A，证明不是固定 5 A 步进", Register: 0xA315, Mask: 0x00FF, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "动力保护阈值尚未完成可逆写入验证" }),
            new("TB-A316-START-MODE", "tb", "TB-110", "启动模式", "A316.bit0", "", ParameterExecutionMode.ModbusScalar, 0, 1, 1, true, "readback-and-restore", "泰比特 V1.1.10 A316.bit0；2026-12-03 COM7 实测 0→1、连续回读并恢复 0", Register: 0xA316, Mask: 0x0001, Choices: TaiBitStartModes, HardwareVerified: true, ProductionEnabled: true),
            new("TB-A316-SADDLE-LOCK", "tb", "TB-110", "鞍锁联动", "A316.bit1", "", ParameterExecutionMode.ModbusScalar, 0, 1, 1, true, "readback-and-restore", "泰比特 V1.1.10 A316.bit1", Register: 0xA316, Mask: 0x0002, Shift: 1, Choices: Toggle, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "涉及启动联动，尚未实物验证" }),
            new("TB-A316-OVERLOAD", "tb", "TB-110", "超载检测", "A316.bit2", "", ParameterExecutionMode.ModbusScalar, 0, 1, 1, true, "readback-and-restore", "泰比特 V1.1.10 A316.bit2", Register: 0xA316, Mask: 0x0004, Shift: 2, Choices: Toggle, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "需结合载人传感器验证" }),
            new("TB-A316-ANTI-FLY", "tb", "TB-110", "防飞车", "A316.bit3", "", ParameterExecutionMode.ModbusScalar, 0, 1, 1, true, "readback-and-restore", "泰比特 V1.1.10 A316.bit3", Register: 0xA316, Mask: 0x0008, Shift: 3, Choices: Toggle, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "需结合载人传感器和离轮工装验证" }),
            new("TB-A316-CRUISE", "tb", "TB-110", "定速巡航", "A316.bit4", "", ParameterExecutionMode.ModbusScalar, 0, 1, 1, true, "readback-and-restore", "泰比特 V1.1.10 A316.bit4", Register: 0xA316, Mask: 0x0010, Shift: 4, Choices: Toggle, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "巡航功能需离轮工装验证" }),
            new("TB-A316-AUTH", "tb", "TB-110", "控制器鉴权", "A316.bit5", "", ParameterExecutionMode.ModbusScalar, 0, 1, 1, true, "readback-and-restore", "泰比特 V1.1.10 A316.bit5", Register: 0xA316, Mask: 0x0020, Shift: 5, Choices: Toggle, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "开启后可能禁止控制器启动" }),
            new("TB-A316-BATTERY-AUTH", "tb", "TB-110", "电池识别", "A316.bit6", "", ParameterExecutionMode.ModbusScalar, 0, 1, 1, true, "readback-and-restore", "泰比特 V1.1.10 A316.bit6", Register: 0xA316, Mask: 0x0040, Shift: 6, Choices: Toggle, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "电池不匹配时可能禁止启动" }),
            new("TB-A316-DOWNHILL", "tb", "TB-110", "陡坡缓降", "A316.bit7", "", ParameterExecutionMode.ModbusScalar, 0, 1, 1, true, "readback-and-restore", "泰比特 V1.1.10 A316.bit7", Register: 0xA316, Mask: 0x0080, Shift: 7, Choices: Toggle, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "涉及电机控制，需离轮工装验证" }),
            new("TB-A316-TCS", "tb", "TB-110", "TCS 防滑", "A316.bit8", "", ParameterExecutionMode.ModbusScalar, 0, 1, 1, true, "readback-and-restore", "泰比特 V1.1.10 A316.bit8", Register: 0xA316, Mask: 0x0100, Shift: 8, Choices: Toggle, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "牵引力控制需离轮工装验证" }),
            new("TB-A316-EABS", "tb", "TB-110", "EABS 电子刹车", "A316.bit9", "", ParameterExecutionMode.ModbusScalar, 0, 1, 1, true, "readback-and-restore", "泰比特 V1.1.10 A316.bit9", Register: 0xA316, Mask: 0x0200, Shift: 9, Choices: Toggle, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "制动与能量回收需离轮工装验证" }),
            new("TB-A316-ONE-PEDAL", "tb", "TB-110", "单踏板模式", "A316.bit10", "", ParameterExecutionMode.ModbusScalar, 0, 1, 1, true, "readback-and-restore", "泰比特 V1.1.10 A316.bit10", Register: 0xA316, Mask: 0x0400, Shift: 10, Choices: Toggle, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "松转把渐刹需离轮工装验证" }),
            new("TB-A317-LOW-VOLTAGE", "tb", "TB-110", "欠压保护阈值", "A317", "V", ParameterExecutionMode.ModbusScalar, 0, 100, 0.1m, true, "readback-and-restore", "泰比特 V1.1.10 A317，单位 0.1 V", Register: 0xA317, Scale: 0.1m, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "电池保护阈值范围和恢复策略尚未实物验证" }),
            new("TB-A329-HARD-START-THRESHOLD", "tb", "TB-110", "硬启动阈值原始码", "A329.hi", "原始码", ParameterExecutionMode.ModbusScalar, 0, 254, 1, true, "readback-and-restore", "泰比特 V1.1.10 A329 高字节；0xFF 无效", Register: 0xA329, Mask: 0xFF00, Shift: 8, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "协议未给物理比例，只能按原始码验证" }),
            new("TB-A329-SOFT-START-THRESHOLD", "tb", "TB-110", "软启动阈值原始码", "A329.lo", "原始码", ParameterExecutionMode.ModbusScalar, 0, 254, 1, true, "readback-and-restore", "泰比特 V1.1.10 A329 低字节；0xFF 无效", Register: 0xA329, Mask: 0x00FF, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "协议未给物理比例，只能按原始码验证" }),
            new("TB-A32A-DOWNHILL-MODE", "tb", "TB-110", "陡坡缓降模式原始码", "A32A.hi", "原始码", ParameterExecutionMode.ModbusScalar, 0, 254, 1, true, "readback-and-restore", "泰比特 V1.1.10 A32A 高字节；0xFF 无效", Register: 0xA32A, Mask: 0xFF00, Shift: 8, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "模式枚举未定义，需离轮工装验证" }),
            new("TB-A32A-DOWNHILL-SPEED", "tb", "TB-110", "陡坡缓降速度", "A32A.lo", "km/h", ParameterExecutionMode.ModbusScalar, 0, 254, 1, true, "readback-and-restore", "泰比特 V1.1.10 A32A 低字节；0xFF 无效", Register: 0xA32A, Mask: 0x00FF, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "涉及电机制动，需离轮工装完成可逆验证" }),
            new("TB-TAIL-ENABLE", "tb", "TB-110", "尾灯闪烁使能", "A10A.hi", "", ParameterExecutionMode.ModbusScalar, 0, 1, 1, true, "readback-and-restore", "泰比特 V1.1.10 A10A 高字节", Register: 0xA10A, Mask: 0xFF00, Shift: 8, Choices: Toggle, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "尾灯配置尚未实物验证" }),
            new("TB-TAIL-COUNT", "tb", "TB-110", "尾灯闪烁次数", "A10A.lo", "次", ParameterExecutionMode.ModbusScalar, 0, 255, 1, true, "readback-and-restore", "泰比特 V1.1.10 A10A 低字节", Register: 0xA10A, Mask: 0x00FF, HardwareVerified: false, ProductionEnabled: false, Blockers: new[] { "尾灯配置尚未实物验证" }),
        };

        foreach (var profile in new[] { ("IG-G", "IG"), ("IG-T", "IT"), ("IG-H", "IH") })
        {
            items.Add(new($"{profile.Item2}15", "aio", profile.Item1, "目标速度", "0111", "rpm", ParameterExecutionMode.ModbusScalar, 0, 1500, 1, true, "readback-and-restore", "一体机协议 S8 p.9", Register: 0x0111));
            items.Add(new($"{profile.Item2}18", "aio", profile.Item1, "启动强度", "0118", "级", ParameterExecutionMode.ModbusScalar, 0, 9, 1, true, "readback-and-restore", "一体机协议 S8 p.9", Register: 0x0118));
            items.Add(new($"{profile.Item2}-RATED-VOLTAGE", "aio", profile.Item1, "额定电压", "0206.hi", "V", ParameterExecutionMode.ModbusScalar, 0, 255, 1, true, "readback-and-restore", "一体机协议 0206 高字节", Register: 0x0206, Mask: 0xFF00, Shift: 8));
            items.Add(new($"{profile.Item2}-LOW-VOLTAGE", "aio", profile.Item1, "欠压保护值", "0209", "V", ParameterExecutionMode.ModbusScalar, 0, 6553.5m, 0.1m, true, "readback-and-restore", "一体机协议 0209，0.1V", Register: 0x0209, Scale: 0.1m));
        }
        return items;
    }
}
