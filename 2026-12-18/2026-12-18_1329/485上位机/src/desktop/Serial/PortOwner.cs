using System;
using System.Management;

namespace Linkbus.DesktopHost.Serial;

/// <summary>
/// 端口占用者识别。只识别能通过进程名 + 命令行确认的对象：
/// 旧 Python 桥（python*.exe 且命令行含 serial_bridge.py）、另一个本程序实例。
/// Windows 没有公开接口可以查询"哪个进程持有 COMx 句柄"，所以结论只能是"可能被…"；
/// 一项都匹配不到时返回 null，由调用方如实说明"无法确定占用者"，不做猜测。
/// </summary>
public static class PortOwner
{
    private const string BridgeScript = "serial_bridge.py";
    private const string HostExeName = "Linkbus.DesktopHost.exe";

    /// <summary>返回可能的占用者描述（含 PID）；识别不到返回 null。</summary>
    public static string? Identify()
    {
        try
        {
            var selfId = Environment.ProcessId;
            string? pythonBridge = null;
            string? otherHost = null;

            using var searcher = new ManagementObjectSearcher(
                "SELECT ProcessId, Name, CommandLine FROM Win32_Process");
            foreach (ManagementObject item in searcher.Get())
            {
                using (item)
                {
                    string name;
                    string commandLine;
                    int pid;
                    try
                    {
                        pid = Convert.ToInt32(item["ProcessId"]);
                        name = item["Name"] as string ?? "";
                        commandLine = item["CommandLine"] as string ?? "";
                    }
                    catch
                    {
                        // 单个进程信息不可读（权限不足或已退出）时跳过，不影响其余判断
                        continue;
                    }

                    if (name.StartsWith("python", StringComparison.OrdinalIgnoreCase)
                        && commandLine.Contains(BridgeScript, StringComparison.OrdinalIgnoreCase))
                    {
                        pythonBridge ??= "旧 Python 桥（PID " + pid + "）";
                    }
                    else if (pid != selfId && name.Equals(HostExeName, StringComparison.OrdinalIgnoreCase))
                    {
                        otherHost ??= "另一个本程序实例（PID " + pid + "）";
                    }
                }
            }

            return pythonBridge ?? otherHost;
        }
        catch
        {
            // WMI 不可用：返回 null，调用方按"无法确定占用者"处理
            return null;
        }
    }
}
