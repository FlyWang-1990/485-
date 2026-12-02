using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Linkbus.DesktopHost.Serial;
using Linkbus.ProtocolCore.Modbus;
using Linkbus.ProtocolCore.Parameters;
using Linkbus.ProtocolCore.Serial;

namespace Linkbus.DesktopHost.Parameters;

public sealed class ParameterTransactionService : IDisposable
{
    public const string SpeedLimitDefinitionId = "T11003";
    public const byte TaiBitSlave = 0x04;
    public const byte MinimumSpeedLimit = 5;
    public const byte MaximumSpeedLimit = 60;

    private readonly SerialHost _serial;
    private readonly SerialTransactionCoordinator _transactions;
    private readonly ModbusRtuStreamAssembler _assembler = new();
    private readonly SerialExchangeCoordinator _exchange;
    private readonly TaiBitParameterTransaction _transaction;
    private readonly ParameterVerificationStore _verification = new();
    private bool _disposed;

    public ParameterTransactionService(SerialHost serial, SerialTransactionCoordinator transactions)
    {
        _serial = serial ?? throw new ArgumentNullException(nameof(serial));
        _transactions = transactions ?? throw new ArgumentNullException(nameof(transactions));
        _exchange = new SerialExchangeCoordinator(serial.ConnectionToken());
        _transaction = new TaiBitParameterTransaction(
            _exchange,
            WriteAsync,
            TimeSpan.FromMilliseconds(900));
        _serial.RxReceived += OnRxReceived;
        _serial.ConnectionChanged += OnConnectionChanged;
    }

    public Dictionary<string, object?> Capabilities(string protocol, string profile)
    {
        var token = _serial.ConnectionToken();
        var connected = token.Port.Length > 0 && token.ConnectedAt > 0;
        var selected = protocol == "tb" && profile == "TB-110";
        var executable = connected && selected;
        var blockers = new List<string>();
        if (!selected) blockers.Add("仅当前泰比特 TB-110 Profile 支持受控参数事务");
        if (!connected) blockers.Add("真实串口尚未连接");
        if (selected) blockers.Add("当前为实机验证模式；协议未给限速范围，软件安全范围限制为 5–60 km/h");

        return new Dictionary<string, object?>
        {
            ["protocol"] = protocol,
            ["profile"] = profile,
            ["executeAvailable"] = executable,
            ["mode"] = "hardware-validation",
            ["connection"] = ConnectionPayload(token),
            ["capabilities"] = new object[]
            {
                new Dictionary<string, object?>
                {
                    ["id"] = SpeedLimitDefinitionId,
                    ["protocol"] = "tb",
                    ["profileId"] = "TB-110",
                    ["address"] = "A100.lo",
                    ["access"] = "RW",
                    ["risk"] = "standard",
                    ["readAvailable"] = selected && connected,
                    ["writeAvailable"] = executable,
                    ["executable"] = executable,
                    ["hardwareVerified"] = false,
                    ["productionEnabled"] = false,
                    ["minimum"] = MinimumSpeedLimit,
                    ["maximum"] = MaximumSpeedLimit,
                    ["unit"] = "km/h",
                    ["blockers"] = blockers.ToArray(),
                },
            },
        };
    }

    public async Task<Dictionary<string, object?>> ReadAsync(
        string protocol,
        string profile,
        string definitionId,
        byte slave,
        SerialConnectionToken requestedToken,
        CancellationToken cancellationToken)
    {
        ValidateRequest(protocol, profile, definitionId, slave, requestedToken);
        using var lease = await _transactions.AcquireAsync(
            requestedToken,
            SerialTransactionKind.Parameter,
            cancellationToken).ConfigureAwait(false);
        var snapshot = await _transaction.ReadSpeedLimitAsync(
            requestedToken,
            slave,
            cancellationToken).ConfigureAwait(false);
        return new Dictionary<string, object?>
        {
            ["definitionId"] = definitionId,
            ["value"] = snapshot.SpeedLimit,
            ["unit"] = "km/h",
            ["registerValue"] = $"0x{snapshot.RegisterValue:X4}",
            ["source"] = "device-readback",
            ["connection"] = ConnectionPayload(requestedToken),
        };
    }

    public async Task<Dictionary<string, object?>> ExecuteAsync(
        string protocol,
        string profile,
        string definitionId,
        decimal target,
        byte slave,
        SerialConnectionToken requestedToken,
        CancellationToken cancellationToken)
    {
        ValidateRequest(protocol, profile, definitionId, slave, requestedToken);
        if (decimal.Truncate(target) != target || target < MinimumSpeedLimit || target > MaximumSpeedLimit)
        {
            throw new ParameterTransactionException(
                "PARAMETER_VALUE_INVALID",
                $"限速目标值必须是 {MinimumSpeedLimit}–{MaximumSpeedLimit} km/h 的整数");
        }

        using var lease = await _transactions.AcquireAsync(
            requestedToken,
            SerialTransactionKind.Parameter,
            cancellationToken).ConfigureAwait(false);
        var result = await _transaction.WriteSpeedLimitAsync(
            requestedToken,
            slave,
            (byte)target,
            cancellationToken).ConfigureAwait(false);
        _verification.RecordStableWrite(new ParameterVerificationRecord(
            protocol,
            profile,
            definitionId,
            requestedToken.Port,
            requestedToken.Generation,
            result.SpeedLimit,
            (byte)result.OriginalRegisterValue));
        return new Dictionary<string, object?>
        {
            ["definitionId"] = definitionId,
            ["verified"] = result.Verified,
            ["restored"] = result.Restored,
            ["value"] = result.SpeedLimit,
            ["unit"] = "km/h",
            ["originalRegisterValue"] = $"0x{result.OriginalRegisterValue:X4}",
            ["appliedRegisterValue"] = $"0x{result.AppliedRegisterValue:X4}",
            ["stability"] = result.Stability,
            ["observationReadbacks"] = result.ObservationReadbacks,
            ["persistence"] = "pending-power-cycle-verification",
            ["message"] = $"写入应答有效，A100 完整寄存器连续 {result.ObservationReadbacks} 次回读一致",
            ["connection"] = ConnectionPayload(requestedToken),
        };
    }

    public async Task<Dictionary<string, object?>> VerifyPersistenceAsync(
        string protocol,
        string profile,
        string definitionId,
        byte slave,
        SerialConnectionToken requestedToken,
        CancellationToken cancellationToken)
    {
        ValidateRequest(protocol, profile, definitionId, slave, requestedToken);
        using var lease = await _transactions.AcquireAsync(
            requestedToken,
            SerialTransactionKind.Parameter,
            cancellationToken).ConfigureAwait(false);
        var snapshot = await _transaction.ReadSpeedLimitAsync(
            requestedToken,
            slave,
            cancellationToken).ConfigureAwait(false);
        var result = _verification.Verify(
            protocol,
            profile,
            definitionId,
            requestedToken.Port,
            requestedToken.Generation,
            snapshot.SpeedLimit);
        return new Dictionary<string, object?>
        {
            ["definitionId"] = definitionId,
            ["state"] = result.State,
            ["targetValue"] = result.TargetValue,
            ["actualValue"] = result.ActualValue,
            ["writtenGeneration"] = result.WrittenGeneration,
            ["verifiedGeneration"] = result.VerifiedGeneration,
            ["unit"] = "km/h",
            ["connection"] = ConnectionPayload(requestedToken),
        };
    }

    private void ValidateRequest(
        string protocol,
        string profile,
        string definitionId,
        byte slave,
        SerialConnectionToken requestedToken)
    {
        if (protocol != "tb" || profile != "TB-110" || definitionId != SpeedLimitDefinitionId)
            throw new ParameterTransactionException("PARAMETER_CAPABILITY_NOT_AVAILABLE", "当前协议/Profile/参数没有已实现的事务能力");
        if (slave != TaiBitSlave)
            throw new ParameterTransactionException("PARAMETER_SLAVE_MISMATCH", "当前实机识别到的泰比特从机地址必须为 0x04");
        if (requestedToken != _serial.ConnectionToken() || requestedToken.Port.Length == 0 || requestedToken.ConnectedAt <= 0)
            throw new SerialExchangeException("SERIAL_CONNECTION_CHANGED", "串口连接已变化，请重新读取当前值后再写入");
    }

    private Task WriteAsync(byte[] data)
    {
        var token = _serial.ConnectionToken();
        try
        {
            _serial.Write(data, true, 40, 800, token.Port, token.ConnectedAt);
        }
        catch (InvalidOperationException error) when (error.Message.StartsWith("无静默窗口：", StringComparison.Ordinal))
        {
            throw new SerialExchangeException("PARAMETER_BUS_BUSY", error.Message);
        }
        return Task.CompletedTask;
    }

    private void OnRxReceived(RxItem item)
    {
        byte[] bytes;
        try
        {
            bytes = item.hex.Split(' ', StringSplitOptions.RemoveEmptyEntries)
                .Select(value => byte.Parse(value, NumberStyles.HexNumber, CultureInfo.InvariantCulture))
                .ToArray();
        }
        catch
        {
            return;
        }

        var token = _serial.ConnectionToken();
        foreach (var frame in _assembler.Append(bytes)) _exchange.PublishRx(token, frame);
    }

    private void OnConnectionChanged(SerialConnectionToken token) => _exchange.UpdateConnection(token);

    private static Dictionary<string, object?> ConnectionPayload(SerialConnectionToken token)
        => new()
        {
            ["port"] = token.Port,
            ["connectedAt"] = token.ConnectedAt,
            ["connectionGeneration"] = token.Generation,
        };

    public void Dispose()
    {
        if (_disposed) return;
        _disposed = true;
        _serial.RxReceived -= OnRxReceived;
        _serial.ConnectionChanged -= OnConnectionChanged;
    }
}
