using System;
using System.Collections.Generic;
using System.IO.Ports;
using System.Linq;
using System.Management;
using System.Text.RegularExpressions;
using Microsoft.Win32;

namespace Linkbus.DesktopHost.Serial;

/// <summary>
/// 端口枚举：只返回系统实际存在的端口。名称来自 SerialPort.GetPortNames()，
/// 描述 / VID / PID / 序列号来自 Win32_PnPEntity（带 2 秒缓存，避免每秒扫描拖慢读线程）。
/// </summary>
public static class PortScanner
{
    private static readonly object CacheLock = new();
    private static Dictionary<string, PnpEntry> _cache = new(StringComparer.OrdinalIgnoreCase);
    private static long _cacheAt;
    private static readonly Regex VidPidPattern = new(@"VID_([0-9A-Fa-f]{4})&PID_([0-9A-Fa-f]{4})", RegexOptions.Compiled);

    private sealed record PnpEntry(string description, string pnpDeviceId);

    public static List<PortInfo> Scan()
    {
        var names = SerialPort.GetPortNames()
            .Concat(GetRegistryPortNames())
            .Where(n => !string.IsNullOrWhiteSpace(n))
            .Select(n => n.Trim().ToUpperInvariant())
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();

        var map = GetPnpMap();
        var result = new List<PortInfo>(names.Count);
        foreach (var name in names)
        {
            map.TryGetValue(name, out var entry);
            var description = entry?.description ?? "";
            var hwid = entry?.pnpDeviceId ?? "";
            int? vid = null;
            int? pid = null;
            var serialNumber = "";
            var match = VidPidPattern.Match(hwid);
            if (match.Success)
            {
                vid = Convert.ToInt32(match.Groups[1].Value, 16);
                pid = Convert.ToInt32(match.Groups[2].Value, 16);
                var parts = hwid.Split('\\');
                if (parts.Length >= 3)
                {
                    serialNumber = parts[^1];
                }
            }
            result.Add(new PortInfo(
                name,
                description,
                hwid,
                vid,
                pid,
                serialNumber,
                "",
                vid is not null || hwid.Contains("USB", StringComparison.OrdinalIgnoreCase)));
        }

        // 与桥一致：USB 设备排前，其次按端口名排序
        result.Sort((a, b) =>
        {
            if (a.usb != b.usb) return a.usb ? -1 : 1;
            return string.CompareOrdinal(a.device, b.device);
        });
        return result;
    }

    private static IReadOnlyList<string> GetRegistryPortNames()
    {
        var ports = new List<string>();
        try
        {
            using var key = Registry.LocalMachine.OpenSubKey(@"HARDWARE\DEVICEMAP\SERIALCOMM");
            if (key is null) return ports;
            foreach (var valueName in key.GetValueNames())
            {
                if (key.GetValue(valueName) is string port && !string.IsNullOrWhiteSpace(port))
                {
                    ports.Add(port);
                }
            }
        }
        catch
        {
            // 注册表枚举不可用时，保留 SerialPort.GetPortNames() 的结果。
        }
        return ports;
    }

    private static Dictionary<string, PnpEntry> GetPnpMap()
    {
        lock (CacheLock)
        {
            var now = Environment.TickCount64;
            if (now - _cacheAt < 2000 && _cache.Count > 0)
            {
                return _cache;
            }
        }

        var map = new Dictionary<string, PnpEntry>(StringComparer.OrdinalIgnoreCase);
        try
        {
            using var searcher = new ManagementObjectSearcher(
                "SELECT Name, PNPDeviceID FROM Win32_PnPEntity WHERE Name LIKE '%(COM%'");
            foreach (ManagementObject item in searcher.Get())
            {
                var name = item["Name"] as string ?? "";
                var pnp = item["PNPDeviceID"] as string ?? "";
                var match = Regex.Match(name, @"\((COM\d+)\)", RegexOptions.IgnoreCase);
                if (!match.Success) continue;
                var device = match.Groups[1].Value.ToUpperInvariant();
                var description = name.Substring(0, match.Index).Trim();
                map[device] = new PnpEntry(description, pnp);
            }
        }
        catch
        {
            // WMI 不可用时只返回端口名，字段留空，保证页面字段始终存在
        }

        lock (CacheLock)
        {
            _cache = map;
            _cacheAt = Environment.TickCount64;
        }
        return map;
    }
}
