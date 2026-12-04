using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Threading;
using Linkbus.DesktopHost.Parameters;
using Linkbus.DesktopHost.Serial;
using Linkbus.DesktopHost.Services;
using Linkbus.ProtocolCore.Parameters;
using Linkbus.ProtocolCore.Serial;
using Microsoft.Web.WebView2.Core;

namespace Linkbus.DesktopHost.Bridge;

/// <summary>
/// 把页面发往 8765 桥的 fetch 请求在进程内处理：按路径路由到 SerialHost / SystemInfo。
/// </summary>
public sealed class PageBridge
{
    private readonly CoreWebView2 _core;
    private readonly SerialHost _serial;
    private readonly ParameterTransactionService _parameters;
    private readonly SerialTransactionCoordinator _transactions;
    private readonly Dispatcher _dispatcher;

    public PageBridge(
        CoreWebView2 core,
        SerialHost serial,
        ParameterTransactionService parameters,
        SerialTransactionCoordinator transactions,
        Dispatcher dispatcher)
    {
        _core = core;
        _serial = serial;
        _parameters = parameters;
        _transactions = transactions;
        _dispatcher = dispatcher;
    }

    public void Attach()
    {
        _core.WebMessageReceived += OnWebMessageReceived;
    }

    private void OnWebMessageReceived(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (!Uri.TryCreate(e.Source, UriKind.Absolute, out var source) ||
            source.Scheme != "https" || source.Host != "app.local" || !source.IsDefaultPort)
        {
            return;
        }
        string json;
        try
        {
            json = e.WebMessageAsJson;
        }
        catch
        {
            return;
        }

        _ = Task.Run(() =>
        {
            var response = Handle(json);
            if (response is null) return;
            _dispatcher.BeginInvoke(new Action(() =>
            {
                try
                {
                    _core.PostWebMessageAsJson(response);
                }
                catch
                {
                    // 页面已导航或销毁时忽略
                }
            }));
        });
    }

    private string? Handle(string json)
    {
        string id;
        string method;
        string path;
        string query;
        JsonElement? body;

        try
        {
            using var document = JsonDocument.Parse(json);
            var root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object) return null;
            if (!root.TryGetProperty("channel", out var channel) || channel.GetString() != "serial-host") return null;
            id = root.TryGetProperty("id", out var idElement) ? idElement.GetString() ?? "" : "";
            method = root.TryGetProperty("method", out var methodElement)
                ? (methodElement.GetString() ?? "GET").ToUpperInvariant()
                : "GET";
            path = root.TryGetProperty("path", out var pathElement) ? pathElement.GetString() ?? "" : "";
            query = root.TryGetProperty("query", out var queryElement) ? queryElement.GetString() ?? "" : "";
            body = root.TryGetProperty("body", out var bodyElement) && bodyElement.ValueKind == JsonValueKind.Object
                ? bodyElement
                : null;

            // JsonDocument 释放后 JsonElement 失效，这里在作用域内完成路由
            var (status, payload) = Route(method, path, query, body);
            return BuildResponse(id, status, payload);
        }
        catch (Exception)
        {
            return null;
        }
    }

    private (int status, object payload) Route(string method, string path, string query, JsonElement? body)
    {
        try
        {
            if (method == "GET" && path == "/api/serial/status")
            {
                var sinceRx = ParseQueryLong(query, "sinceRx");
                var sinceEvent = ParseQueryLong(query, "sinceEvent");
                return (200, _serial.Snapshot(sinceRx, sinceEvent));
            }
            if (method == "GET" && path == "/api/serial/scan")
            {
                return (200, _serial.Rescan());
            }
            if (method == "GET" && path == "/api/parameters/capabilities")
            {
                return (200, _parameters.Capabilities(QueryValue(query, "protocol"), QueryValue(query, "profile")));
            }
            if (method == "POST" && path == "/api/parameters/read")
            {
                if (body is not { } parameterRead) throw new InvalidOperationException("参数读取请求为空");
                var result = _parameters.ReadAsync(
                    ReadString(parameterRead, "protocol", ""),
                    ReadString(parameterRead, "profile", ""),
                    ReadString(parameterRead, "definitionId", ""),
                    (byte)ReadInt(parameterRead, "slave", ParameterTransactionService.DefaultSlave),
                    ReadConnectionToken(parameterRead),
                    CancellationToken.None).GetAwaiter().GetResult();
                return (200, result);
            }
            if (method == "POST" && path == "/api/parameters/execute")
            {
                if (body is not { } parameterWrite) throw new InvalidOperationException("参数写入请求为空");
                if (!parameterWrite.TryGetProperty("value", out var valueElement)
                    || !decimal.TryParse(valueElement.ToString(), out var value))
                    throw new ParameterTransactionException("PARAMETER_VALUE_INVALID", "参数目标值无效");
                var result = _parameters.ExecuteAsync(
                    ReadString(parameterWrite, "protocol", ""),
                    ReadString(parameterWrite, "profile", ""),
                    ReadString(parameterWrite, "definitionId", ""),
                    value,
                    (byte)ReadInt(parameterWrite, "slave", ParameterTransactionService.DefaultSlave),
                    ReadConnectionToken(parameterWrite),
                    CancellationToken.None).GetAwaiter().GetResult();
                return (200, result);
            }
            if (method == "POST" && path == "/api/parameters/verify-persistence")
            {
                if (body is not { } verification) throw new InvalidOperationException("参数持久化验证请求为空");
                var result = _parameters.VerifyPersistenceAsync(
                    ReadString(verification, "protocol", ""),
                    ReadString(verification, "profile", ""),
                    ReadString(verification, "definitionId", ""),
                    (byte)ReadInt(verification, "slave", ParameterTransactionService.DefaultSlave),
                    ReadConnectionToken(verification),
                    CancellationToken.None).GetAwaiter().GetResult();
                return (200, result);
            }
            if (path == "/api/system/info")
            {
                return (200, SystemInfo.Get());
            }
            if (method == "GET" && path == "/api/upgrade/capabilities")
            {
                var protocol = QueryValue(query, "protocol");
                var target = QueryValue(query, "target");
                var reason = protocol == "aio"
                    ? "一体机升级协议 H19 未完整：0305/0306/0308 寄存器数量冲突，030A/B/C 触发值、CRC32 参数及 030D 分包/末包规则缺失"
                    : protocol == "om"
                        ? "欧米升级按已确认范围暂不实施"
                        : "当前协议尚无完整、已验证的升级状态机定义";
                return (200, new Dictionary<string, object?>
                {
                    ["productionEnabled"] = false,
                    ["hardwareVerified"] = false,
                    ["identityReadAvailable"] = false,
                    ["executeAvailable"] = false,
                    ["protocol"] = protocol,
                    ["target"] = target,
                    ["code"] = protocol == "aio" ? "UPGRADE_PROTOCOL_INCOMPLETE" : "UPGRADE_NOT_RELEASED",
                    ["reason"] = reason,
                });
            }
            if (method == "POST" && path == "/api/upgrade/execute")
            {
                var protocol = body is { } upgradeBody ? ReadString(upgradeBody, "protocol", "") : "";
                return (409, new Dictionary<string, object?>
                {
                    ["code"] = protocol == "aio" ? "UPGRADE_PROTOCOL_INCOMPLETE" : "UPGRADE_NOT_RELEASED",
                    ["reason"] = protocol == "aio"
                        ? "一体机升级协议 H19 缺少关键触发、CRC32 与分包定义，未向串口发送任何升级数据"
                        : "当前协议升级未放行，未向串口发送任何升级数据",
                    ["transmitted"] = false,
                    ["recommendation"] = "取得正式协议补充并完成可恢复样机验证后再申请放行",
                });
            }
            if (method == "POST" && path == "/api/serial/connect")
            {
                return (200, _serial.Configure(ReadConfig(body)));
            }
            if (method == "POST" && path == "/api/serial/disconnect")
            {
                return (200, _serial.Disconnect());
            }
            if (method == "POST" && path == "/api/serial/write")
            {
                var data = ReadWritePayload(body);
                if (body is not { } target ||
                    !target.TryGetProperty("connectedAt", out var stamp) || !stamp.TryGetInt64(out var connectedAt) ||
                    connectedAt <= 0 || ReadString(target, "port", "") is not { Length: > 0 } port)
                {
                    throw new InvalidOperationException("发送请求缺少串口连接标识");
                }
                var avoid = body is { } b && b.TryGetProperty("avoid", out var avoidElement) && avoidElement.ValueKind == JsonValueKind.True;
                var idleMs = body is { } b2 ? ReadInt(b2, "idleMs", 100) : 100;
                var maxWaitMs = body is { } b3 ? ReadInt(b3, "maxWaitMs", 2000) : 2000;
                var token = new SerialConnectionToken(port, connectedAt, body is { } b4 ? ReadLong(b4, "connectionGeneration", 0) : 0);
                using var lease = _transactions.AcquireAsync(
                    token,
                    SerialTransactionKind.Interactive,
                    CancellationToken.None).GetAwaiter().GetResult();
                return (200, _serial.Write(data, avoid, idleMs, maxWaitMs, port, connectedAt));
            }
            return (404, new Dictionary<string, object?> { ["error"] = "未知接口" });
        }
        catch (ParameterTransactionException ex)
        {
            return (409, new Dictionary<string, object?>
            {
                ["error"] = ex.Message,
                ["code"] = ex.Code,
                ["restored"] = ex.Restored,
            });
        }
        catch (SerialExchangeException ex)
        {
            return (409, new Dictionary<string, object?> { ["error"] = ex.Message, ["code"] = ex.Code });
        }
        catch (Exception ex)
        {
            return (400, new Dictionary<string, object?> { ["error"] = ex.Message });
        }
    }

    private static string BuildResponse(string id, int status, object payload)
    {
        var envelope = new Dictionary<string, object?>
        {
            ["channel"] = "serial-host-response",
            ["id"] = id,
            ["ok"] = status < 400,
            ["status"] = status,
            ["body"] = payload,
        };
        return JsonSerializer.Serialize(envelope);
    }

    private static long ParseQueryLong(string query, string key)
    {
        foreach (var part in query.Split('&', StringSplitOptions.RemoveEmptyEntries))
        {
            var pair = part.Split('=', 2);
            if (pair.Length == 2 && pair[0] == key && long.TryParse(pair[1], out var value))
            {
                return value;
            }
        }
        return 0;
    }

    private static string QueryValue(string query, string key)
    {
        foreach (var part in query.Split('&', StringSplitOptions.RemoveEmptyEntries))
        {
            var pair = part.Split('=', 2);
            if (pair.Length == 2 && pair[0] == key) return Uri.UnescapeDataString(pair[1]);
        }
        return "";
    }

    private static SerialConnectionToken ReadConnectionToken(JsonElement body)
        => new(
            ReadString(body, "port", ""),
            ReadLong(body, "connectedAt", 0),
            ReadLong(body, "connectionGeneration", 0));

    private static SerialConfig ReadConfig(JsonElement? body)
    {
        if (body is not { } element)
        {
            return new SerialConfig("", 9600, 8, "1", "无", "无");
        }
        return new SerialConfig(
            ReadString(element, "port", ""),
            ReadInt(element, "baud", 9600),
            ReadInt(element, "dataBits", 8),
            ReadString(element, "stopBits", "1"),
            ReadString(element, "parity", "无"),
            ReadString(element, "flow", "无"));
    }

    private static byte[] ReadWritePayload(JsonElement? body)
    {
        if (body is not { } element || !element.TryGetProperty("data", out var data)
            || data.ValueKind != JsonValueKind.Array)
        {
            throw new InvalidOperationException("发送数据必须是非空字节数组");
        }
        var list = new List<byte>();
        foreach (var item in data.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.Number || !item.TryGetInt32(out var value) || value < 0 || value > 255)
            {
                throw new InvalidOperationException("发送数据必须是非空字节数组");
            }
            list.Add((byte)value);
        }
        if (list.Count is 0 or > 261)
        {
            throw new InvalidOperationException("发送数据必须是非空字节数组");
        }
        return list.ToArray();
    }

    private static string ReadString(JsonElement element, string name, string fallback)
    {
        if (!element.TryGetProperty(name, out var value)) return fallback;
        return value.ValueKind switch
        {
            JsonValueKind.String => value.GetString() ?? fallback,
            JsonValueKind.Number => value.GetRawText(),
            _ => fallback,
        };
    }

    private static int ReadInt(JsonElement element, string name, int fallback)
    {
        if (!element.TryGetProperty(name, out var value)) return fallback;
        if (value.ValueKind == JsonValueKind.Number && value.TryGetInt32(out var number)) return number;
        if (value.ValueKind == JsonValueKind.String && int.TryParse(value.GetString(), out var parsed)) return parsed;
        return fallback;
    }

    private static long ReadLong(JsonElement element, string name, long fallback)
    {
        if (!element.TryGetProperty(name, out var value)) return fallback;
        if (value.ValueKind == JsonValueKind.Number && value.TryGetInt64(out var number)) return number;
        if (value.ValueKind == JsonValueKind.String && long.TryParse(value.GetString(), out var parsed)) return parsed;
        return fallback;
    }
}
