using Linkbus.ProtocolCore.Modbus;
using Linkbus.ProtocolCore.Serial;

namespace Linkbus.ProtocolCore.Parameters;

public sealed record ModbusScalarBinding(
    ushort Register,
    ushort Mask,
    int Shift,
    decimal Scale,
    decimal Offset,
    decimal Minimum,
    decimal Maximum,
    decimal Step = 1m);

public sealed record ModbusScalarSnapshot(ushort RegisterValue, decimal Value);

public sealed record ModbusScalarWriteResult(
    bool Verified,
    bool Restored,
    ushort OriginalRegisterValue,
    ushort AppliedRegisterValue,
    decimal Value,
    string Stability,
    int ObservationReadbacks);

public sealed class ModbusScalarParameterTransaction
{
    private readonly SerialExchangeCoordinator _exchange;
    private readonly Func<byte[], Task> _write;
    private readonly TimeSpan _timeout;
    private readonly int _observationReadCount;
    private readonly TimeSpan _observationDelay;

    public ModbusScalarParameterTransaction(
        SerialExchangeCoordinator exchange,
        Func<byte[], Task> write,
        TimeSpan? timeout = null,
        int observationReadCount = 3,
        TimeSpan? observationDelay = null)
    {
        _exchange = exchange ?? throw new ArgumentNullException(nameof(exchange));
        _write = write ?? throw new ArgumentNullException(nameof(write));
        _timeout = timeout ?? TimeSpan.FromMilliseconds(800);
        if (observationReadCount < 1) throw new ArgumentOutOfRangeException(nameof(observationReadCount));
        _observationReadCount = observationReadCount;
        _observationDelay = observationDelay ?? TimeSpan.FromMilliseconds(200);
    }

    public async Task<ModbusScalarSnapshot> ReadAsync(
        SerialConnectionToken token,
        byte slave,
        ModbusScalarBinding binding,
        CancellationToken cancellationToken)
    {
        ValidateBinding(binding);
        var context = ModbusRtu.CreateReadContext(slave, binding.Register, 1);
        var response = await _exchange.ExchangeAsync(
            token,
            ModbusRtu.BuildRead(slave, binding.Register, 1),
            frame => Matches(frame, context),
            _timeout,
            cancellationToken,
            _write).ConfigureAwait(false);
        var parsed = ModbusRtu.ParseResponse(response, context);
        var registerValue = (ushort)((parsed.Data[0] << 8) | parsed.Data[1]);
        return new ModbusScalarSnapshot(registerValue, Decode(binding, registerValue));
    }

    public async Task<ModbusScalarWriteResult> WriteAsync(
        SerialConnectionToken token,
        byte slave,
        ModbusScalarBinding binding,
        decimal value,
        CancellationToken cancellationToken)
    {
        ValidateBinding(binding);
        var raw = Encode(binding, value);
        var original = await ReadAsync(token, slave, binding, cancellationToken).ConfigureAwait(false);
        var targetRegister = (ushort)((original.RegisterValue & ~binding.Mask) | ((raw << binding.Shift) & binding.Mask));
        await WriteRegisterAsync(token, slave, binding.Register, targetRegister, cancellationToken).ConfigureAwait(false);

        var readback = await ReadAsync(token, slave, binding, cancellationToken).ConfigureAwait(false);
        if (readback.RegisterValue != targetRegister)
        {
            try
            {
                await WriteRegisterAsync(token, slave, binding.Register, original.RegisterValue, cancellationToken).ConfigureAwait(false);
            }
            catch (Exception restoreError)
            {
                throw new ParameterTransactionException(
                    "PARAMETER_VERIFY_MISMATCH_RESTORE_FAILED",
                    $"参数回读不一致，且恢复原值失败：{restoreError.Message}");
            }

            throw new ParameterTransactionException(
                "PARAMETER_VERIFY_MISMATCH_RESTORED",
                "参数回读不一致，已恢复写入前的完整寄存器值",
                true);
        }

        for (var observation = 1; observation < _observationReadCount; observation++)
        {
            if (_observationDelay > TimeSpan.Zero)
                await Task.Delay(_observationDelay, cancellationToken).ConfigureAwait(false);
            var laterReadback = await ReadAsync(token, slave, binding, cancellationToken).ConfigureAwait(false);
            if (laterReadback.RegisterValue != targetRegister)
            {
                throw new ParameterTransactionException(
                    "PARAMETER_OVERWRITTEN_BY_CONTROLLER",
                    $"参数首次回读成功，但后续值变为 0x{laterReadback.RegisterValue:X4}；目标值为 0x{targetRegister:X4}");
            }
        }

        return new ModbusScalarWriteResult(
            true,
            false,
            original.RegisterValue,
            targetRegister,
            value,
            "written-and-stable",
            _observationReadCount);
    }

    private async Task WriteRegisterAsync(
        SerialConnectionToken token,
        byte slave,
        ushort register,
        ushort value,
        CancellationToken cancellationToken)
    {
        var context = ModbusRtu.CreateWriteMultipleContext(slave, register, 1);
        var response = await _exchange.ExchangeAsync(
            token,
            ModbusRtu.BuildWriteMultiple(slave, register, new[] { value }),
            frame => Matches(frame, context),
            _timeout,
            cancellationToken,
            _write).ConfigureAwait(false);
        ModbusRtu.ValidateWriteMultipleAcknowledgement(response, context);
    }

    private static decimal Decode(ModbusScalarBinding binding, ushort registerValue)
    {
        var raw = (registerValue & binding.Mask) >> binding.Shift;
        return raw * binding.Scale + binding.Offset;
    }

    private static ushort Encode(ModbusScalarBinding binding, decimal value)
    {
        if (value < binding.Minimum || value > binding.Maximum)
            throw new ParameterTransactionException("PARAMETER_VALUE_INVALID", $"目标值必须在 {binding.Minimum}–{binding.Maximum} 范围内");
        if ((value - binding.Minimum) % binding.Step != 0)
            throw new ParameterTransactionException("PARAMETER_VALUE_INVALID", $"目标值必须按 {binding.Step} 步进设置");
        var rawDecimal = (value - binding.Offset) / binding.Scale;
        if (decimal.Truncate(rawDecimal) != rawDecimal || rawDecimal < 0 || rawDecimal > ushort.MaxValue)
            throw new ParameterTransactionException("PARAMETER_VALUE_INVALID", "目标值不能按协议比例编码为整数");
        var raw = (ushort)rawDecimal;
        if (((uint)raw << binding.Shift & binding.Mask) != ((uint)raw << binding.Shift))
            throw new ParameterTransactionException("PARAMETER_VALUE_INVALID", "目标值超出协议字段位宽");
        return raw;
    }

    private static void ValidateBinding(ModbusScalarBinding binding)
    {
        if (binding.Mask == 0 || binding.Shift is < 0 or > 15 || binding.Scale <= 0 || binding.Step <= 0 || binding.Minimum > binding.Maximum)
            throw new ParameterTransactionException("PARAMETER_DEFINITION_INCOMPLETE", "Modbus 参数绑定不完整");
    }

    private static bool Matches(byte[] frame, ModbusRequestContext context)
    {
        try
        {
            ModbusRtu.ParseResponse(frame, context);
            return true;
        }
        catch (ModbusException)
        {
            return false;
        }
    }
}
