using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Sockets;

namespace Linkbus.DesktopHost.Services;

/// <summary>/api/system/info 返回，字段与 serial_bridge.py 一致。</summary>
public static class SystemInfo
{
    public static object Get()
    {
        var hostname = Environment.MachineName;
        var ip = ProbeLocalIp();
        if (string.IsNullOrEmpty(ip))
        {
            try
            {
                ip = Dns.GetHostAddresses(hostname)
                    .FirstOrDefault(a => a.AddressFamily == AddressFamily.InterNetwork)?.ToString() ?? "";
            }
            catch
            {
                ip = "";
            }
        }
        return new Dictionary<string, object?>
        {
            ["hostname"] = hostname,
            ["ip"] = ip,
            ["user"] = Environment.UserName,
        };
    }

    /// <summary>UDP 探测真实出网网卡地址，不实际发包。</summary>
    private static string ProbeLocalIp()
    {
        try
        {
            using var probe = new Socket(AddressFamily.InterNetwork, SocketType.Dgram, ProtocolType.Udp);
            probe.Connect(new IPEndPoint(IPAddress.Parse("8.8.8.8"), 80));
            return (probe.LocalEndPoint as IPEndPoint)?.Address.ToString() ?? "";
        }
        catch
        {
            return "";
        }
    }
}
