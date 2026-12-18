namespace Linkbus.DesktopHost.Serial;

/// <summary>串口端口信息，字段名与 Python 桥的 port_info() 返回保持一致。</summary>
public sealed record PortInfo(
    string device,
    string description,
    string hwid,
    int? vid,
    int? pid,
    string serialNumber,
    string location,
    bool usb);
