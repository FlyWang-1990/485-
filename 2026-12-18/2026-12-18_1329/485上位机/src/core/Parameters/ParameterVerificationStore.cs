namespace Linkbus.ProtocolCore.Parameters;

public sealed record ParameterVerificationRecord(
    string Protocol,
    string Profile,
    string DefinitionId,
    string Port,
    long ConnectionGeneration,
    byte TargetValue,
    byte OriginalValue);

public sealed record ParameterPersistenceResult(
    string State,
    byte TargetValue,
    byte ActualValue,
    long WrittenGeneration,
    long VerifiedGeneration);

public sealed class ParameterVerificationStore
{
    private readonly object _gate = new();
    private readonly Dictionary<string, ParameterVerificationRecord> _records = new(StringComparer.Ordinal);

    public void RecordStableWrite(ParameterVerificationRecord record)
    {
        ArgumentNullException.ThrowIfNull(record);
        lock (_gate) _records[Key(record.Protocol, record.Profile, record.DefinitionId, record.Port)] = record;
    }

    public ParameterPersistenceResult Verify(
        string protocol,
        string profile,
        string definitionId,
        string port,
        long connectionGeneration,
        byte actualValue)
    {
        ParameterVerificationRecord record;
        lock (_gate)
        {
            if (!_records.TryGetValue(Key(protocol, profile, definitionId, port), out record!))
                throw new ParameterTransactionException(
                    "PARAMETER_PERSISTENCE_NOT_VERIFIED",
                    "没有待验证的稳定写入记录");
        }

        if (connectionGeneration <= record.ConnectionGeneration)
            throw new ParameterTransactionException(
                "PARAMETER_PERSISTENCE_NOT_VERIFIED",
                "必须在用户确认断电重连后的新连接代次执行验证");

        var state = actualValue == record.TargetValue
            ? "persisted-after-power-cycle"
            : "volatile-or-overwritten";
        return new ParameterPersistenceResult(
            state,
            record.TargetValue,
            actualValue,
            record.ConnectionGeneration,
            connectionGeneration);
    }

    private static string Key(string protocol, string profile, string definitionId, string port)
        => $"{protocol}\n{profile}\n{definitionId}\n{port.ToUpperInvariant()}";
}
