namespace Linkbus.ProtocolCore.Serial;

public enum SerialTransactionKind
{
    Interactive,
    Parameter,
    FirmwareUpgrade,
}

public sealed class SerialTransactionCoordinator
{
    private readonly object _gate = new();
    private readonly SemaphoreSlim _leaseGate = new(1, 1);
    private SerialConnectionToken _connection;

    public SerialTransactionCoordinator(SerialConnectionToken connection) => _connection = connection;

    public async Task<SerialTransactionLease> AcquireAsync(
        SerialConnectionToken token,
        SerialTransactionKind kind,
        CancellationToken cancellationToken)
    {
        ValidateConnection(token);
        try
        {
            await _leaseGate.WaitAsync(cancellationToken).ConfigureAwait(false);
        }
        catch (OperationCanceledException)
        {
            throw new SerialExchangeException("SERIAL_EXCHANGE_CANCELLED", "串口事务租约等待已取消");
        }

        try
        {
            ValidateConnection(token);
            return new SerialTransactionLease(this, kind, token);
        }
        catch
        {
            _leaseGate.Release();
            throw;
        }
    }

    public void UpdateConnection(SerialConnectionToken token)
    {
        lock (_gate) _connection = token;
    }

    private void ValidateConnection(SerialConnectionToken token)
    {
        lock (_gate)
        {
            if (token != _connection)
                throw new SerialExchangeException("SERIAL_CONNECTION_CHANGED", "串口连接代次已变化");
        }
    }

    internal void Release(SerialTransactionLease lease)
    {
        if (lease.TryMarkReleased()) _leaseGate.Release();
    }
}

public sealed class SerialTransactionLease : IDisposable
{
    private readonly SerialTransactionCoordinator _owner;
    private int _released;

    internal SerialTransactionLease(
        SerialTransactionCoordinator owner,
        SerialTransactionKind kind,
        SerialConnectionToken token)
    {
        _owner = owner;
        Kind = kind;
        Token = token;
    }

    public SerialTransactionKind Kind { get; }

    public SerialConnectionToken Token { get; }

    internal bool TryMarkReleased() => Interlocked.Exchange(ref _released, 1) == 0;

    public void Dispose() => _owner.Release(this);
}
