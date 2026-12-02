using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Ports;
using System.Linq;
using System.Text.Json;
using System.Threading;
using Linkbus.ProtocolCore.Serial;

namespace Linkbus.DesktopHost.Serial;

public sealed record RxItem(long seq, long ts, string port, string hex);

public sealed record EventItem(long seq, long ts, string type, string message, string port);

public sealed record SerialConfig(string port, int baud, int dataBits, string stopBits, string parity, string flow);

/// <summary>
/// 进程内串口宿主：状态机、环形缓冲与语义逐项对齐 serial_bridge.py 的 SerialManager。
/// </summary>
public sealed class SerialHost : IDisposable
{
    private static readonly Stopwatch Clock = Stopwatch.StartNew();

    /// <summary>
    /// 自动选口探测窗口。实测总线节奏为 0x11 约 500ms 一次，取 3 个周期，
    /// 容忍丢帧与调度抖动；探测只用于"挑口"，不做任何断开判定。
    /// </summary>
    private const int AutoProbeMs = 1500;

    /// <summary>
    /// 界面"总线静默"阈值。0x11 每约 500ms 一次，取 4 个周期；
    /// 超过该时长没有任何字节只改变显示状态，绝不因此断开或换口（车未上电时总线本来就是静的）。
    /// </summary>
    private const double SilenceSeconds = 2.0;

    /// <summary>
    /// 打开失败后的退避基数。实测 0x11 约 500ms 一帧，2 秒≈4 个总线周期，
    /// 足够覆盖占用方释放端口、驱动回收句柄的抖动，又能让"刚释放"的场景快速恢复。
    /// 之后按 2 的幂翻倍，10 秒封顶：上限既保证端口释放后很快自愈，又避免像 COM3 超时那次
    /// 每秒重连刷屏；再叠加 ±20% 抖动，防止与被占用方的节奏同频共振。
    /// </summary>
    private const double RetryBaseSeconds = 2.0;

    private const double RetryMaxSeconds = 10.0;

    private readonly object _lock = new();
    private readonly object _writeLock = new();
    private readonly ManualResetEventSlim _wake = new(false);
    private readonly Thread _thread;
    private readonly Thread _diagnosticThread;
    private readonly string _bootId = Guid.NewGuid().ToString("N");
    private readonly List<RxItem> _rx = new();
    private readonly List<EventItem> _events = new();

    private bool _stopping;
    private bool _enabled;
    private SerialConfig _config = new("", 9600, 8, "1", "无", "无");
    private SerialPort? _connection;
    private SerialConfig? _activeConfig;
    private string _state = "idle";
    private string _error = "";
    private string _identity = "";
    private List<PortInfo> _ports = new();
    private double _lastRxMono;
    private double _sessionStartMono;
    private bool _sessionRxSeen;
    private long _connectedAtMs;
    private long _connectionGeneration;
    private long _eventSeq;
    private long _rxSeq;
    private long _rxBytes;
    private long _reconnects;
    private long _lastRxTs;
    private int _retryCount;
    private double _retryAtMono;
    private string? _retrySignature;
    private readonly Random _jitter = new();

    public event Action<RxItem>? RxReceived;

    public event Action<SerialConnectionToken>? ConnectionChanged;

    public SerialHost()
    {
        _thread = new Thread(Run) { IsBackground = true, Name = "rs485-serial-host" };
        _diagnosticThread = new Thread(RunDiagnostics) { IsBackground = true, Name = "rs485-serial-diagnostics" };
        _thread.Start();
        _diagnosticThread.Start();
    }

    private static double Mono() => Clock.Elapsed.TotalSeconds;

    private static long NowMs() => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();

    public void AddEvent(string kind, string message, string port = "")
    {
        lock (_lock)
        {
            _eventSeq++;
            _events.Add(new EventItem(_eventSeq, NowMs(), kind, message, port));
            if (_events.Count > 200)
            {
                _events.RemoveRange(0, _events.Count - 200);
            }
        }
    }

    private void SetState(string state, string error = "")
    {
        lock (_lock)
        {
            // 状态与文案都没变时不重复记事件，避免退避重试期间每秒刷一条 error
            if (_state == state && _error == error)
            {
                return;
            }
            _state = state;
            _error = error;
        }
        if (!string.IsNullOrEmpty(error))
        {
            AddEvent("error", error);
        }
    }

    private List<PortInfo> Scan()
    {
        try
        {
            var ports = PortScanner.Scan();
            lock (_lock)
            {
                _ports = ports;
            }
            return ports;
        }
        catch (Exception ex)
        {
            SetState("error", "串口枚举失败：" + ex.Message);
            lock (_lock)
            {
                return new List<PortInfo>(_ports);
            }
        }
    }

    /// <summary>立即枚举一次端口并返回完整快照（对应 GET /api/serial/scan）。</summary>
    public Dictionary<string, object?> Rescan()
    {
        Scan();
        return Snapshot(0, 0);
    }

    public Dictionary<string, object?> Configure(SerialConfig config)
    {
        bool unchanged;
        bool wasEnabled;
        lock (_lock)
        {
            wasEnabled = _enabled;
            unchanged = wasEnabled && _connection is not null && _config == config;
            _config = config;
            _enabled = true;
            _retryCount = 0;
            _retryAtMono = 0;
            _retrySignature = null;
            if (!wasEnabled)
            {
                _reconnects = 0;
            }
            _state = unchanged ? "connected" : "connecting";
            _error = "";
        }
        if (!unchanged)
        {
            AddEvent("connect", "开始持续识别串口", string.IsNullOrEmpty(config.port) ? "AUTO" : config.port);
        }
        _wake.Set();
        return Snapshot(0, 0);
    }

    public Dictionary<string, object?> Disconnect()
    {
        lock (_lock)
        {
            _enabled = false;
            _retryCount = 0;
            _retryAtMono = 0;
            _retrySignature = null;
            _state = "disconnected";
            _error = "";
            _identity = "";
        }
        AddEvent("disconnect", "用户断开串口");
        _wake.Set();
        return Snapshot(0, 0);
    }

    private void CloseConnection()
    {
        SerialPort? connection;
        SerialConnectionToken changedToken;
        lock (_lock)
        {
            connection = _connection;
            _connection = null;
            _activeConfig = null;
            _sessionRxSeen = false;
            _connectionGeneration++;
            changedToken = new SerialConnectionToken("", 0, _connectionGeneration);
        }
        if (connection is not null)
        {
            try
            {
                if (connection.IsOpen) connection.Close();
            }
            catch
            {
                // 关闭失败不影响后续重连
            }
            connection.Dispose();
        }
        PublishConnectionChanged(changedToken);
    }

    private List<PortInfo> ChoosePorts(List<PortInfo> ports)
    {
        string requested;
        lock (_lock)
        {
            requested = _config.port.Trim();
        }
        if (!string.IsNullOrEmpty(requested))
        {
            return ports.Where(p => string.Equals(p.device, requested, StringComparison.OrdinalIgnoreCase)).ToList();
        }
        return new List<PortInfo>(ports);
    }

    private static string OpenErrorText(string device, Exception ex)
    {
        var text = ex.Message ?? "";
        if (ex is UnauthorizedAccessException
            || text.Contains("denied", StringComparison.OrdinalIgnoreCase)
            || text.Contains("拒绝访问", StringComparison.Ordinal))
        {
            var owner = PortOwner.Identify();
            var who = owner is null
                ? "无法确定占用者"
                : "可能被「" + owner + "」占用";
            return device + " 端口被占用；" + who
                + "；处理办法：关闭占用该端口的程序后重试，或在该程序中先断开串口"
                + "，也可改用其他端口或重新选择端口；本程序会持续自动重试，端口释放后自动恢复";
        }
        if (ex is FileNotFoundException || text.Contains("does not exist", StringComparison.OrdinalIgnoreCase)
            || text.Contains("找不到", StringComparison.Ordinal))
        {
            return device + " 端口不存在，设备可能已拔出或驱动未就绪";
        }
        return device + " 打开失败：" + text;
    }

    /// <summary>
    /// 第 n 次连续失败后的等待秒数：2、4、8、10、10…，并叠加 ±20% 抖动。
    /// </summary>
    private double NextRetryDelay(int failures)
    {
        var raw = Math.Min(RetryMaxSeconds, RetryBaseSeconds * Math.Pow(2, Math.Max(0, failures - 1)));
        return raw * (0.8 + _jitter.NextDouble() * 0.4);
    }

    private SerialPort OpenRaw(PortInfo info)
    {
        SerialConfig cfg;
        lock (_lock)
        {
            cfg = _config;
        }

        var port = new SerialPort(info.device)
        {
            BaudRate = cfg.baud,
            DataBits = cfg.dataBits,
            Parity = cfg.parity switch
            {
                "偶校验" => Parity.Even,
                "奇校验" => Parity.Odd,
                "标记" => Parity.Mark,
                "空格" => Parity.Space,
                _ => Parity.None,
            },
            StopBits = cfg.stopBits switch
            {
                "1.5" => StopBits.OnePointFive,
                "2" => StopBits.Two,
                _ => StopBits.One,
            },
            Handshake = cfg.flow switch
            {
                "软件" => Handshake.XOnXOff,
                "硬件" => Handshake.RequestToSendXOnXOff,
                _ => Handshake.None,
            },
            ReadTimeout = 100,
            WriteTimeout = 1000,
            DtrEnable = false,
            RtsEnable = false,
        };

        port.Open();
        return port;
    }

    /// <summary>把已打开的端口登记为正式连接。silent=true 表示"能打开但探测期内没有任何报文"。</summary>
    private void CommitConnection(SerialPort port, PortInfo info, bool silent, long? connectionStartedAt = null)
    {
        bool hadConnection;
        lock (_lock)
        {
            hadConnection = _reconnects > 0;
            _connection = port;
            _activeConfig = _config;
            _identity = PortIdentity(info);
            _connectedAtMs = connectionStartedAt ?? NowMs();
            _connectionGeneration++;
            _sessionStartMono = Mono();
            if (hadConnection)
            {
                _reconnects++;
            }
        }
        SetState("connected");
        AddEvent(hadConnection ? "reconnected" : "connected",
            silent ? "串口已连接，但未检测到总线报文" : "串口已连接", info.device);
        PublishConnectionChanged(ConnectionToken());
    }

    private void OpenConnection(PortInfo info)
    {
        lock (_lock)
        {
            _sessionRxSeen = false;
        }
        CommitConnection(OpenRaw(info), info, false);
    }

    /// <summary>探测窗口内读取端口，收到的字节照常进入接收缓冲；返回是否收到过数据。</summary>
    private bool ReadProbe(SerialPort port, int milliseconds)
    {
        var deadline = Mono() + milliseconds / 1000.0;
        var buffer = new byte[4096];
        var saw = false;
        while (Mono() < deadline)
        {
            int read;
            try
            {
                read = port.Read(buffer, 0, buffer.Length);
            }
            catch (TimeoutException)
            {
                continue;
            }
            if (read > 0)
            {
                RecordRx(port.PortName, buffer, read);
                saw = true;
            }
        }
        return saw;
    }

    private static void CloseQuietly(SerialPort port)
    {
        try
        {
            if (port.IsOpen) port.Close();
        }
        catch
        {
            // 关闭失败不影响后续候选
        }
        port.Dispose();
    }

    private static string PortIdentity(PortInfo info)
    {
        if (info.vid is null) return "";
        return string.Format("{0:X4}:{1:X4}:{2}", info.vid, info.pid ?? 0, info.serialNumber ?? "");
    }

    /// <summary>
    /// 写入串口。avoid=true 时先等总线静默 idleMs 再发，等不到窗口直接报错，不强行发送。
    /// </summary>
    public Dictionary<string, object?> Write(byte[] data, bool avoid, int idleMs, int maxWaitMs, string port, long connectedAt)
    {
        SerialPort? connection;
        lock (_lock)
        {
            connection = _connection;
        }
        if (connection is null)
        {
            throw new InvalidOperationException("串口尚未连接");
        }

        var waitedMs = 0;
        if (avoid)
        {
            var started = Mono();
            var deadline = started + Math.Max(0, maxWaitMs) / 1000.0;
            var idleNeed = Math.Max(0, idleMs) / 1000.0;
            while (true)
            {
                var now = Mono();
                double last;
                lock (_lock)
                {
                    last = _lastRxMono;
                }
                var idle = last > 0 ? now - last : now - started + idleNeed;
                if (idle >= idleNeed)
                {
                    waitedMs = (int)((now - started) * 1000);
                    break;
                }
                if (now >= deadline)
                {
                    throw new InvalidOperationException($"无静默窗口：等待 {maxWaitMs} ms 内总线未静默 ≥{idleMs} ms");
                }
                Thread.Sleep(2);
            }
        }

        int written;
        lock (_writeLock)
        {
            lock (_lock)
            {
                if (!_enabled || !ReferenceEquals(_connection, connection) || _activeConfig != _config ||
                    _connectedAtMs != connectedAt || !string.Equals(connection.PortName, port, StringComparison.OrdinalIgnoreCase))
                {
                    throw new InvalidOperationException("串口连接已变化，请重新确认目标设备");
                }
                connection.Write(data, 0, data.Length);
                written = data.Length;
            }
        }
        AddEvent("tx", $"已发送 {written} 字节", connection.PortName);
        return new Dictionary<string, object?>
        {
            ["written"] = written,
            ["port"] = connection.PortName,
            ["avoided"] = avoid,
            ["waitedMs"] = waitedMs,
        };
    }

    public Dictionary<string, object?> Snapshot(long sinceRx = 0, long sinceEvent = 0)
    {
        lock (_lock)
        {
            var connection = _connection;
            // 静默判定只反映"这段时间有没有字节"，不作为断开依据
            var sinceMono = Math.Max(_sessionStartMono, _lastRxMono);
            var sinceMs = (long)((Mono() - sinceMono) * 1000);
            var busState = connection is null
                ? "idle"
                : (_sessionRxSeen && sinceMs <= SilenceSeconds * 1000 ? "active" : "silent");
            return new Dictionary<string, object?>
            {
                ["state"] = _state,
                ["connected"] = connection is not null,
                ["busState"] = busState,
                ["silentMs"] = connection is null ? 0 : Math.Max(0, sinceMs),
                ["connectedAt"] = _connectedAtMs,
                ["connectionGeneration"] = _connectionGeneration,
                ["enabled"] = _enabled,
                ["port"] = connection?.PortName ?? "",
                ["requestedPort"] = _config.port,
                ["error"] = _error,
                ["bootId"] = _bootId,
                ["identity"] = _identity,
                ["ports"] = new List<PortInfo>(_ports),
                ["rxBytes"] = _rxBytes,
                ["reconnects"] = _reconnects,
                ["lastRxTs"] = _lastRxTs,
                ["rx"] = _rx.Where(item => item.seq > sinceRx).ToList(),
                ["events"] = _events.Where(item => item.seq > sinceEvent).ToList(),
            };
        }
    }

    public SerialConnectionToken ConnectionToken()
    {
        lock (_lock)
        {
            return new SerialConnectionToken(_connection?.PortName ?? "", _connectedAtMs, _connectionGeneration);
        }
    }

    private void RecordRx(string port, byte[] buffer, int count)
    {
        var ts = NowMs();
        var hex = BitConverter.ToString(buffer, 0, count).Replace('-', ' ');
        RxItem item;
        lock (_lock)
        {
            _rxSeq++;
            _rxBytes += count;
            _lastRxTs = ts;
            _lastRxMono = Mono();
            _sessionRxSeen = true;
            item = new RxItem(_rxSeq, ts, port, hex);
            _rx.Add(item);
            if (_rx.Count > 500)
            {
                _rx.RemoveRange(0, _rx.Count - 500);
            }
        }
        PublishRxReceived(item);
    }

    private void PublishRxReceived(RxItem item)
    {
        var handlers = RxReceived?.GetInvocationList();
        if (handlers is null) return;
        foreach (var handler in handlers)
        {
            try { ((Action<RxItem>)handler)(item); }
            catch { /* Observers must not interrupt serial capture or reconnect handling. */ }
        }
    }

    private void PublishConnectionChanged(SerialConnectionToken token)
    {
        var handlers = ConnectionChanged?.GetInvocationList();
        if (handlers is null) return;
        foreach (var handler in handlers)
        {
            try { ((Action<SerialConnectionToken>)handler)(token); }
            catch { /* Observers must not interrupt connection state transitions. */ }
        }
    }

    private void Run()
    {
        var ports = new List<PortInfo>();
        var lastScan = double.MinValue;
        var buffer = new byte[4096];

        while (!_stopping)
        {
            _wake.Reset();
            SerialPort? connection;
            lock (_lock)
            {
                connection = _connection;
            }

            var now = Mono();
            if (connection is null || now - lastScan >= 1.0)
            {
                ports = Scan();
                lastScan = now;
            }

            bool enabled;
            bool reconfigure;
            lock (_lock)
            {
                enabled = _enabled;
                connection = _connection;
                reconfigure = connection is not null && _activeConfig != _config;
            }

            if (reconfigure)
            {
                CloseConnection();
                continue;
            }

            if (connection is not null && !ports.Any(p => string.Equals(p.device, connection.PortName, StringComparison.OrdinalIgnoreCase)))
            {
                var port = connection.PortName;
                CloseConnection();
                lock (_lock)
                {
                    _reconnects++;
                }
                SetState("reconnecting", port + " 已从系统移除，持续识别 USB 设备");
                AddEvent("disconnected", "USB 串口已移除，等待同一设备在其他 COM 口出现", port);
                continue;
            }

            if (!enabled)
            {
                if (connection is not null)
                {
                    CloseConnection();
                }
                _wake.Wait(500);
                continue;
            }

            if (connection is null)
            {
                var candidates = ChoosePorts(ports);
                var signature = string.Join(",", candidates.Select(p => p.device));
                string requested;
                lock (_lock)
                {
                    // 候选集合变化（端口增删、手动改选）视为新情况，清零退避立即尝试
                    if (_retrySignature != signature)
                    {
                        _retrySignature = signature;
                        _retryCount = 0;
                        _retryAtMono = 0;
                    }
                    requested = _config.port.Trim();
                }

                if (candidates.Count == 0)
                {
                    // 端口不在枚举里就不尝试打开，只按 1 秒扫描等待；这种情况不计入失败次数
                    if (_state is not ("driver_error" or "repairing"))
                    {
                        if (!string.IsNullOrEmpty(requested))
                        {
                            SetState("scanning", "手动指定的 " + requested + " 不在系统串口列表中，设备重新出现后会自动连接，也可手动重新选择");
                        }
                        else
                        {
                            SetState("scanning", "未检测到可用串口，等待插入设备或手动选择");
                        }
                    }
                    _wake.Wait(1000);
                    continue;
                }

                double retryAt;
                lock (_lock)
                {
                    retryAt = _retryAtMono;
                }
                if (retryAt > Mono())
                {
                    // 退避窗口内切成 ≤500ms 的小片等待，保证 Configure / Disconnect 能及时打断
                    _wake.Wait((int)Math.Clamp((retryAt - Mono()) * 1000, 50, 500));
                    continue;
                }

                var failures = new List<string>();
                var committed = false;

                if (!string.IsNullOrEmpty(requested))
                {
                    // 手动指定端口：不探测，直接打开
                    try
                    {
                        OpenConnection(candidates[0]);
                        committed = true;
                    }
                    catch (Exception ex)
                    {
                        failures.Add(OpenErrorText(candidates[0].device, ex));
                    }
                }
                else
                {
                    // 自动选口：先探测哪个端口真的有报文；能打开但静默的端口不作同等有效候选
                    lock (_lock)
                    {
                        _sessionRxSeen = false;
                    }
                    PortInfo? fallback = null;
                    foreach (var info in candidates)
                    {
                        SerialPort? probe;
                        try
                        {
                            probe = OpenRaw(info);
                        }
                        catch (Exception ex)
                        {
                            failures.Add(OpenErrorText(info.device, ex));
                            continue;
                        }
                        var probeStartedAt = NowMs();
                        fallback ??= info;
                        bool active;
                        try
                        {
                            active = ReadProbe(probe, AutoProbeMs);
                        }
                        catch (Exception ex)
                        {
                            CloseQuietly(probe);
                            failures.Add(OpenErrorText(info.device, ex));
                            continue;
                        }
                        if (active)
                        {
                            CommitConnection(probe, info, false, probeStartedAt);
                            committed = true;
                            failures.Clear();
                            break;
                        }
                        CloseQuietly(probe);
                    }
                    if (!committed && fallback is not null)
                    {
                        // 所有端口探测期都没有报文（典型原因：车辆未上电）。
                        // 回到第一个能打开的端口并明确标记静默，不做断开换口。
                        try
                        {
                            lock (_lock)
                            {
                                _sessionRxSeen = false;
                            }
                            CommitConnection(OpenRaw(fallback), fallback, true);
                            committed = true;
                            failures.Clear();
                        }
                        catch (Exception ex)
                        {
                            failures.Add(OpenErrorText(fallback.device, ex));
                        }
                    }
                }

                if (committed)
                {
                    lock (_lock)
                    {
                        _retryCount = 0;
                        _retryAtMono = 0;
                    }
                    continue;
                }

                int failuresCount;
                double delay;
                lock (_lock)
                {
                    _retryCount++;
                    failuresCount = _retryCount;
                    delay = NextRetryDelay(failuresCount);
                    _retryAtMono = Mono() + delay;
                }
                if (_state is not ("driver_error" or "repairing"))
                {
                    var detail = string.Join("；", failures);
                    var suffix = "；" + (int)Math.Round(delay) + " 秒后自动重试（第 " + failuresCount + " 次失败），端口恢复后无需手动重新选择";
                    if (!string.IsNullOrEmpty(requested))
                    {
                        SetState("scanning", detail + suffix);
                    }
                    else
                    {
                        SetState("scanning", detail + "；已尝试全部可用串口" + suffix);
                    }
                }
                continue;
            }

            try
            {
                SerialPort current;
                lock (_lock)
                {
                    current = _connection!;
                }
                var available = current.BytesToRead;
                var want = Math.Min(available > 0 ? available : 1, buffer.Length);
                int read;
                try
                {
                    read = current.Read(buffer, 0, want);
                }
                catch (TimeoutException)
                {
                    continue;
                }
                if (read > 0)
                {
                    RecordRx(current.PortName, buffer, read);
                }
            }
            catch (Exception ex)
            {
                string port;
                lock (_lock)
                {
                    port = _connection?.PortName ?? "";
                }
                CloseConnection();
                lock (_lock)
                {
                    _reconnects++;
                }
                SetState("reconnecting", port + " 连接中断，自动重连：" + ex.Message);
                AddEvent("disconnected", "物理连接已断开，持续识别并等待重连", port);
                _wake.Wait(300);
            }
        }

        CloseConnection();
    }

    private void RunDiagnostics()
    {
        var path = Path.Combine(AppContext.BaseDirectory, "serial-live-status.json");
        var temporaryPath = path + ".tmp";
        while (!_stopping)
        {
            try
            {
                var snapshot = Snapshot();
                snapshot["capturedAt"] = NowMs();
                File.WriteAllText(temporaryPath, JsonSerializer.Serialize(snapshot));
                File.Move(temporaryPath, path, true);
            }
            catch
            {
                // Diagnostic output must never affect serial communication.
            }
            Thread.Sleep(400);
        }
    }

    public void Dispose()
    {
        _stopping = true;
        _wake.Set();
        _thread.Join(1500);
        _diagnosticThread.Join(1000);
        CloseConnection();
        _wake.Dispose();
    }
}
