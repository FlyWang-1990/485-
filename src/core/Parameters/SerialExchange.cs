namespace Linkbus.ProtocolCore.Serial;

public sealed record SerialConnectionToken(string Port, long ConnectedAt, long Generation);

public sealed class SerialExchangeException : Exception
{
    public SerialExchangeException(string code, string message) : base(message) => Code = code;

    public string Code { get; }
}

public sealed class SerialExchangeCoordinator
{
    private readonly object _gate = new();
    private readonly Dictionary<Guid, PendingExchange> _pending = new();
    private SerialConnectionToken _connection;

    public SerialExchangeCoordinator(SerialConnectionToken connection) => _connection = connection;

    private readonly SemaphoreSlim _transactionGate = new(1, 1);

    public Task<byte[]> ExchangeAsync(
        SerialConnectionToken token,
        byte[] request,
        Func<byte[], bool> matcher,
        TimeSpan timeout,
        CancellationToken cancellationToken,
        Func<byte[], Task> write)
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(matcher);
        ArgumentNullException.ThrowIfNull(write);
        if (timeout <= TimeSpan.Zero) throw new ArgumentOutOfRangeException(nameof(timeout));

        return ExchangeCoreAsync(token, request, matcher, timeout, cancellationToken, write);
    }

    private async Task<byte[]> ExchangeCoreAsync(
        SerialConnectionToken token,
        byte[] request,
        Func<byte[], bool> matcher,
        TimeSpan timeout,
        CancellationToken cancellationToken,
        Func<byte[], Task> write)
    {
        try
        {
            await _transactionGate.WaitAsync(cancellationToken).ConfigureAwait(false);
        }
        catch (OperationCanceledException)
        {
            throw new SerialExchangeException("SERIAL_EXCHANGE_CANCELLED", "串口事务已取消");
        }

        PendingExchange? pending = null;
        try
        {
            lock (_gate)
            {
                if (token != _connection)
                {
                    throw new SerialExchangeException("SERIAL_CONNECTION_CHANGED", "串口连接已变化");
                }

                pending = new PendingExchange(token, matcher, timeout, cancellationToken);
                _pending[pending.Id] = pending;
            }

            cancellationToken.ThrowIfCancellationRequested();
            await write(request).ConfigureAwait(false);
            return await pending.Task.ConfigureAwait(false);
        }
        catch (OperationCanceledException)
        {
            throw new SerialExchangeException("SERIAL_EXCHANGE_CANCELLED", "串口事务已取消");
        }
        catch (SerialExchangeException)
        {
            throw;
        }
        catch (Exception error)
        {
            throw new SerialExchangeException("SERIAL_WRITE_FAILED", error.Message);
        }
        finally
        {
            if (pending is not null)
            {
                lock (_gate) _pending.Remove(pending.Id);
                pending.Dispose();
            }
            _transactionGate.Release();
        }
    }

    public void PublishRx(SerialConnectionToken token, byte[] frame)
    {
        if (!IsCurrent(token)) return;
        lock (_gate)
        {
            foreach (var pending in _pending.Values)
            {
                if (pending.TryMatch(frame)) break;
            }
        }
    }

    public void UpdateConnection(SerialConnectionToken token)
    {
        List<PendingExchange> cancelled;
        lock (_gate)
        {
            _connection = token;
            cancelled = _pending.Values.ToList();
            _pending.Clear();
        }

        foreach (var pending in cancelled)
        {
            pending.Fail(new SerialExchangeException("SERIAL_CONNECTION_CHANGED", "串口连接代次已变化"));
        }
    }

    private bool IsCurrent(SerialConnectionToken token)
    {
        lock (_gate) return token == _connection;
    }

    private sealed class PendingExchange
    {
        private readonly TaskCompletionSource<byte[]> _completion = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private readonly Func<byte[], bool> _matcher;
        private readonly Timer _timer;
        private readonly CancellationTokenRegistration _cancellationRegistration;

        public PendingExchange(SerialConnectionToken token, Func<byte[], bool> matcher, TimeSpan timeout, CancellationToken cancellationToken)
        {
            Id = Guid.NewGuid();
            Token = token;
            _matcher = matcher;
            _timer = new Timer(_ => Fail(new SerialExchangeException("SERIAL_EXCHANGE_TIMEOUT", "等待串口响应超时")), null, timeout, Timeout.InfiniteTimeSpan);
            if (cancellationToken.CanBeCanceled)
            {
                _cancellationRegistration = cancellationToken.Register(() => Fail(new SerialExchangeException("SERIAL_EXCHANGE_CANCELLED", "串口事务已取消")));
            }
        }

        public Guid Id { get; }

        public SerialConnectionToken Token { get; }

        public Task<byte[]> Task => _completion.Task;

        public bool TryMatch(byte[] frame)
        {
            if (!_matcher(frame)) return false;
            _completion.TrySetResult(frame);
            _timer.Dispose();
            return true;
        }

        public void Fail(Exception error)
        {
            if (_completion.TrySetException(error)) _timer.Dispose();
        }

        public void Dispose()
        {
            _timer.Dispose();
            _cancellationRegistration.Dispose();
        }
    }
}
