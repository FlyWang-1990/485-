using Linkbus.ProtocolCore.Modbus;
using Linkbus.ProtocolCore.Serial;

namespace Linkbus.ProtocolCore.Parameters;

public sealed record TaiBitSpeedLimitSnapshot(ushort RegisterValue, byte SpeedLimit);

public sealed record TaiBitSpeedLimitWriteResult(
    bool Verified,
    bool Restored,
    ushort OriginalRegisterValue,
    ushort AppliedRegisterValue,
    byte SpeedLimit,
    string Stability,
    int ObservationReadbacks);

public sealed class ParameterTransactionException : Exception
{
    public ParameterTransactionException(string code, string message, bool restored = false)
        : base(message)
    {
        Code = code;
        Restored = restored;
    }

    public string Code { get; }

    public bool Restored { get; }
}

public sealed class TaiBitParameterTransaction
{
    private const ushort SpeedLimitRegister = 0xA100;
    private readonly SerialExchangeCoordinator _exchange;
    private readonly Func<byte[], Task> _write;
    private readonly TimeSpan _timeout;
    private readonly int _observationReadCount;
    private readonly TimeSpan _observationDelay;

    public TaiBitParameterTransaction(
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

    public async Task<TaiBitSpeedLimitSnapshot> ReadSpeedLimitAsync(
        SerialConnectionToken token,
        byte slave,
        CancellationToken cancellationToken)
    {
        var context = ModbusRtu.CreateReadContext(slave, SpeedLimitRegister, 1);
        var response = await _exchange.ExchangeAsync(
            token,
            ModbusRtu.BuildRead(slave, SpeedLimitRegister, 1),
            frame => Matches(frame, context),
            _timeout,
            cancellationToken,
            _write).ConfigureAwait(false);
        var parsed = ModbusRtu.ParseResponse(response, context);
        var registerValue = (ushort)((parsed.Data[0] << 8) | parsed.Data[1]);
        return new TaiBitSpeedLimitSnapshot(registerValue, parsed.Data[1]);
    }

    public async Task<TaiBitSpeedLimitWriteResult> WriteSpeedLimitAsync(
        SerialConnectionToken token,
        byte slave,
        byte speedLimit,
        CancellationToken cancellationToken)
    {
        var original = await ReadSpeedLimitAsync(token, slave, cancellationToken).ConfigureAwait(false);
        var targetRegister = (ushort)((original.RegisterValue & 0xFF00) | speedLimit);
        await WriteRegisterAsync(token, slave, targetRegister, cancellationToken).ConfigureAwait(false);

        var readback = await ReadSpeedLimitAsync(token, slave, cancellationToken).ConfigureAwait(false);
        if (readback.RegisterValue == targetRegister)
        {
            for (var observation = 1; observation < _observationReadCount; observation++)
            {
                if (_observationDelay > TimeSpan.Zero)
                    await Task.Delay(_observationDelay, cancellationToken).ConfigureAwait(false);
                var laterReadback = await ReadSpeedLimitAsync(token, slave, cancellationToken).ConfigureAwait(false);
                if (laterReadback.RegisterValue != targetRegister)
                {
                    throw new ParameterTransactionException(
                        "PARAMETER_OVERWRITTEN_BY_CONTROLLER",
                        $"参数首次回读成功，但后续值变为 0x{laterReadback.RegisterValue:X4}；目标值为 0x{targetRegister:X4}");
                }
            }

            return new TaiBitSpeedLimitWriteResult(
                true,
                false,
                original.RegisterValue,
                targetRegister,
                speedLimit,
                "written-and-stable",
                _observationReadCount);
        }

        try
        {
            await WriteRegisterAsync(token, slave, original.RegisterValue, cancellationToken).ConfigureAwait(false);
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

    private async Task WriteRegisterAsync(
        SerialConnectionToken token,
        byte slave,
        ushort value,
        CancellationToken cancellationToken)
    {
        var context = ModbusRtu.CreateWriteMultipleContext(slave, SpeedLimitRegister, 1);
        var response = await _exchange.ExchangeAsync(
            token,
            ModbusRtu.BuildWriteMultiple(slave, SpeedLimitRegister, new[] { value }),
            frame => Matches(frame, context),
            _timeout,
            cancellationToken,
            _write).ConfigureAwait(false);
        ModbusRtu.ValidateWriteMultipleAcknowledgement(response, context);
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
