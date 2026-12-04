using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Globalization;
using Linkbus.DesktopHost.Serial;
using Linkbus.ProtocolCore.Modbus;
using Linkbus.ProtocolCore.Parameters;
using Linkbus.ProtocolCore.Serial;

namespace Linkbus.DesktopHost.Parameters;

public sealed class ParameterTransactionService : IDisposable
{
    public const byte DefaultSlave = 0x04;

    private readonly SerialHost _serial;
    private readonly SerialTransactionCoordinator _transactions;
    private readonly ModbusRtuStreamAssembler _modbusAssembler = new();
    private readonly ParameterCommandStreamAssembler _commandAssembler = new();
    private readonly SerialExchangeCoordinator _exchange;
    private readonly ModbusScalarParameterTransaction _modbus;
    private readonly ParameterVerificationStore _verification = new();
    private bool _disposed;

    public ParameterTransactionService(SerialHost serial, SerialTransactionCoordinator transactions)
    {
        _serial = serial ?? throw new ArgumentNullException(nameof(serial));
        _transactions = transactions ?? throw new ArgumentNullException(nameof(transactions));
        _exchange = new SerialExchangeCoordinator(serial.ConnectionToken());
        _modbus = new ModbusScalarParameterTransaction(_exchange, WriteAsync, TimeSpan.FromMilliseconds(900));
        _serial.RxReceived += OnRxReceived;
        _serial.ConnectionChanged += OnConnectionChanged;
    }

    public Dictionary<string, object?> Capabilities(string protocol, string profile)
    {
        var token = _serial.ConnectionToken();
        var connected = IsConnected(token);
        var definitions = ParameterExecutionCatalog.For(protocol, profile);
        return new Dictionary<string, object?>
        {
            ["protocol"] = protocol,
            ["profile"] = profile,
            ["executeAvailable"] = connected && definitions.Any(CanExecute),
            ["mode"] = definitions.Any(definition => definition.ValidationEnabled && !definition.ProductionEnabled) ? "hardware-validation" : "protocol-transaction",
            ["connection"] = ConnectionPayload(token),
            ["capabilities"] = definitions.Select(definition => CapabilityPayload(definition, connected)).ToArray(),
        };
    }

    public async Task<Dictionary<string, object?>> ReadAsync(string protocol, string profile, string definitionId, byte slave, SerialConnectionToken requestedToken, CancellationToken cancellationToken)
    {
        var definition = ValidateRequest(protocol, profile, definitionId, slave, requestedToken, requireReleased: false);
        if (!definition.ReadAvailable || definition.Mode != ParameterExecutionMode.ModbusScalar)
            throw new ParameterTransactionException("PARAMETER_READ_NOT_SUPPORTED", "该协议设置命令不提供当前值读取；界面只显示设备应答确认");
        using var lease = await _transactions.AcquireAsync(requestedToken, SerialTransactionKind.Parameter, cancellationToken).ConfigureAwait(false);
        var snapshot = await _modbus.ReadAsync(requestedToken, slave, definition.Binding, cancellationToken).ConfigureAwait(false);
        return new Dictionary<string, object?>
        {
            ["definitionId"] = definitionId,
            ["value"] = snapshot.Value,
            ["unit"] = definition.Unit,
            ["registerValue"] = $"0x{snapshot.RegisterValue:X4}",
            ["source"] = "device-readback",
            ["connection"] = ConnectionPayload(requestedToken),
        };
    }

    public async Task<Dictionary<string, object?>> ExecuteAsync(string protocol, string profile, string definitionId, decimal target, byte slave, SerialConnectionToken requestedToken, CancellationToken cancellationToken)
    {
        var definition = ValidateRequest(protocol, profile, definitionId, slave, requestedToken, requireReleased: true);
        using var lease = await _transactions.AcquireAsync(requestedToken, SerialTransactionKind.Parameter, cancellationToken).ConfigureAwait(false);
        if (definition.Mode == ParameterExecutionMode.ModbusScalar)
        {
            var result = await _modbus.WriteAsync(requestedToken, slave, definition.Binding, target, cancellationToken).ConfigureAwait(false);
            if (result.Value is >= 0 and <= byte.MaxValue && decimal.Truncate(result.Value) == result.Value)
            {
                _verification.RecordStableWrite(new ParameterVerificationRecord(protocol, profile, definitionId, requestedToken.Port, requestedToken.Generation, (byte)result.Value, (byte)(result.OriginalRegisterValue & 0xFF)));
            }
            return new Dictionary<string, object?>
            {
                ["definitionId"] = definitionId,
                ["verified"] = result.Verified,
                ["restored"] = result.Restored,
                ["value"] = result.Value,
                ["unit"] = definition.Unit,
                ["originalRegisterValue"] = $"0x{result.OriginalRegisterValue:X4}",
                ["appliedRegisterValue"] = $"0x{result.AppliedRegisterValue:X4}",
                ["stability"] = result.Stability,
                ["observationReadbacks"] = result.ObservationReadbacks,
                ["persistence"] = result.Value is >= 0 and <= byte.MaxValue && decimal.Truncate(result.Value) == result.Value ? "pending-power-cycle-verification" : "not-supported",
                ["message"] = $"写入应答有效，{definition.Address} 完整寄存器连续 {result.ObservationReadbacks} 次回读一致",
                ["connection"] = ConnectionPayload(requestedToken),
            };
        }

        var payload = definition.EncodePayload(target);
        var request = definition.Mode == ParameterExecutionMode.XiaoAnCommand
            ? ParameterCommandCodec.BuildXiaoAn(slave, definition.Command, payload)
            : ParameterCommandCodec.BuildOmi(definition.Command, payload);
        var response = await _exchange.ExchangeAsync(
            requestedToken,
            request,
            frame => definition.Mode == ParameterExecutionMode.XiaoAnCommand
                ? ParameterCommandCodec.IsXiaoAnAcknowledgement(frame, slave, definition.Command)
                : ParameterCommandCodec.IsOmiAcknowledgement(frame, definition.Command),
            TimeSpan.FromMilliseconds(900),
            cancellationToken,
            WriteAsync).ConfigureAwait(false);
        return new Dictionary<string, object?>
        {
            ["definitionId"] = definitionId,
            ["verified"] = true,
            ["restored"] = false,
            ["value"] = target,
            ["unit"] = definition.Unit,
            ["stability"] = "acknowledged-by-device",
            ["observationReadbacks"] = 0,
            ["persistence"] = "not-verifiable-by-protocol",
            ["message"] = $"设备已应答接受 {definition.Field} 设置；该协议未定义当前值读取和断电保持回读",
            ["acknowledgement"] = string.Join(" ", response.Select(value => value.ToString("X2"))),
            ["connection"] = ConnectionPayload(requestedToken),
        };
    }

    public async Task<Dictionary<string, object?>> VerifyPersistenceAsync(string protocol, string profile, string definitionId, byte slave, SerialConnectionToken requestedToken, CancellationToken cancellationToken)
    {
        var definition = ValidateRequest(protocol, profile, definitionId, slave, requestedToken, requireReleased: true);
        if (!definition.ReadAvailable || definition.Mode != ParameterExecutionMode.ModbusScalar)
            throw new ParameterTransactionException("PARAMETER_PERSISTENCE_NOT_SUPPORTED", "该协议没有可用于断电保持验证的读取命令");
        using var lease = await _transactions.AcquireAsync(requestedToken, SerialTransactionKind.Parameter, cancellationToken).ConfigureAwait(false);
        var snapshot = await _modbus.ReadAsync(requestedToken, slave, definition.Binding, cancellationToken).ConfigureAwait(false);
        if (snapshot.Value is < 0 or > byte.MaxValue || decimal.Truncate(snapshot.Value) != snapshot.Value)
            throw new ParameterTransactionException("PARAMETER_PERSISTENCE_NOT_SUPPORTED", "该参数当前不支持断电保持记录");
        var result = _verification.Verify(protocol, profile, definitionId, requestedToken.Port, requestedToken.Generation, (byte)snapshot.Value);
        return new Dictionary<string, object?>
        {
            ["definitionId"] = definitionId,
            ["state"] = result.State,
            ["targetValue"] = result.TargetValue,
            ["actualValue"] = result.ActualValue,
            ["writtenGeneration"] = result.WrittenGeneration,
            ["verifiedGeneration"] = result.VerifiedGeneration,
            ["unit"] = definition.Unit,
            ["connection"] = ConnectionPayload(requestedToken),
        };
    }

    private ParameterExecutionDefinition ValidateRequest(string protocol, string profile, string definitionId, byte slave, SerialConnectionToken requestedToken, bool requireReleased)
    {
        var definition = ParameterExecutionCatalog.Get(protocol, profile, definitionId);
        if (requireReleased && !CanExecute(definition))
            throw new ParameterTransactionException("PARAMETER_NOT_RELEASED", $"{definition.Field} 尚未完成实物验证，当前只显示协议配置，不允许发送写入指令");
        if (slave is 0 or > 247)
            throw new ParameterTransactionException("PARAMETER_SLAVE_MISMATCH", "设备地址必须在 1–247 范围内");
        if (requestedToken != _serial.ConnectionToken() || !IsConnected(requestedToken))
            throw new SerialExchangeException("SERIAL_CONNECTION_CHANGED", "串口连接已变化，请重新读取参数能力后再写入");
        return definition;
    }

    private static Dictionary<string, object?> CapabilityPayload(ParameterExecutionDefinition definition, bool connected)
    {
        var blockers = new List<string>();
        if (!connected) blockers.Add("真实串口尚未连接");
        if (definition.ValidationEnabled && !definition.ProductionEnabled) blockers.Add("泰比特实物验证模式：可测试，尚未生产放行");
        else
        {
            if (!definition.HardwareVerified) blockers.Add("尚未完成实物可逆写入验证");
            if (!definition.ProductionEnabled) blockers.Add("生产执行尚未放行");
        }
        if (definition.Blockers is { Count: > 0 }) blockers.AddRange(definition.Blockers);
        var executable = connected && CanExecute(definition);
        return new Dictionary<string, object?>
        {
            ["id"] = definition.Id,
            ["protocol"] = definition.Protocol,
            ["profileId"] = definition.Profile,
            ["field"] = definition.Field,
            ["category"] = definition.Category,
            ["address"] = definition.Address,
            ["access"] = definition.ReadAvailable ? "RW" : "W",
            ["risk"] = definition.Risk,
            ["readAvailable"] = connected && definition.ReadAvailable,
            ["writeAvailable"] = executable,
            ["executable"] = executable,
            ["hardwareVerified"] = definition.HardwareVerified,
            ["productionEnabled"] = definition.ProductionEnabled,
            ["validationEnabled"] = definition.ValidationEnabled,
            ["minimum"] = definition.Minimum,
            ["maximum"] = definition.Maximum,
            ["step"] = definition.Step,
            ["unit"] = definition.Unit,
            ["verificationMode"] = definition.VerificationMode,
            ["currentValueText"] = definition.ReadAvailable ? "等待设备回读" : "协议不支持读取",
            ["source"] = definition.Source,
            ["choices"] = definition.Choices?.Select(choice => new Dictionary<string, object?> { ["value"] = choice.Value, ["label"] = choice.Label }).ToArray() ?? Array.Empty<object>(),
            ["blockers"] = blockers.Distinct().ToArray(),
        };
    }

    private static bool CanExecute(ParameterExecutionDefinition definition)
        => definition.ValidationEnabled || (definition.HardwareVerified && definition.ProductionEnabled);

    private Task WriteAsync(byte[] data)
    {
        var token = _serial.ConnectionToken();
        try { _serial.Write(data, true, 40, 800, token.Port, token.ConnectedAt); }
        catch (InvalidOperationException error) when (error.Message.StartsWith("无静默窗口：", StringComparison.Ordinal))
        { throw new SerialExchangeException("PARAMETER_BUS_BUSY", error.Message); }
        return Task.CompletedTask;
    }

    private void OnRxReceived(RxItem item)
    {
        byte[] bytes;
        try { bytes = item.hex.Split(' ', StringSplitOptions.RemoveEmptyEntries).Select(value => byte.Parse(value, NumberStyles.HexNumber, CultureInfo.InvariantCulture)).ToArray(); }
        catch { return; }
        var token = _serial.ConnectionToken();
        foreach (var frame in _modbusAssembler.Append(bytes)) _exchange.PublishRx(token, frame);
        foreach (var frame in _commandAssembler.Append(bytes)) _exchange.PublishRx(token, frame);
    }

    private void OnConnectionChanged(SerialConnectionToken token) => _exchange.UpdateConnection(token);
    private static bool IsConnected(SerialConnectionToken token) => token.Port.Length > 0 && token.ConnectedAt > 0;
    private static Dictionary<string, object?> ConnectionPayload(SerialConnectionToken token) => new() { ["port"] = token.Port, ["connectedAt"] = token.ConnectedAt, ["connectionGeneration"] = token.Generation };

    public void Dispose()
    {
        if (_disposed) return;
        _disposed = true;
        _serial.RxReceived -= OnRxReceived;
        _serial.ConnectionChanged -= OnConnectionChanged;
    }
}
