namespace Linkbus.ProtocolCore.Parameters;

public static class ParameterCommandCodec
{
    public static byte[] BuildXiaoAn(byte address, byte command, IReadOnlyList<byte> payload)
    {
        ArgumentNullException.ThrowIfNull(payload);
        if (payload.Count > byte.MaxValue) throw new ParameterTransactionException("PARAMETER_PAYLOAD_INVALID", "小安参数数据长度超过协议限制");
        var frame = new byte[payload.Count + 6];
        frame[0] = 0xAA;
        frame[1] = 0x55;
        frame[2] = address;
        frame[3] = command;
        frame[4] = (byte)payload.Count;
        for (var index = 0; index < payload.Count; index++) frame[5 + index] = payload[index];
        frame[^1] = Sum(frame.AsSpan(2, frame.Length - 3));
        return frame;
    }

    public static byte[] BuildOmi(byte command, IReadOnlyList<byte> payload)
    {
        ArgumentNullException.ThrowIfNull(payload);
        if (payload.Count > byte.MaxValue) throw new ParameterTransactionException("PARAMETER_PAYLOAD_INVALID", "欧米参数数据长度超过协议限制");
        var frame = new byte[payload.Count + 4];
        frame[0] = 0x5A;
        frame[1] = command;
        frame[2] = (byte)payload.Count;
        for (var index = 0; index < payload.Count; index++) frame[3 + index] = payload[index];
        frame[^1] = Sum(frame.AsSpan(1, frame.Length - 2));
        return frame;
    }

    public static bool IsXiaoAnAcknowledgement(ReadOnlySpan<byte> frame, byte address, byte command)
        => frame.Length == 10
           && frame[0] == 0xAA
           && frame[1] == 0x55
           && frame[2] == address
           && frame[3] == command
           && frame[4] == 4
           && frame[5] == 0
           && frame[6] == 0
           && frame[7] == 0
           && frame[8] == 0
           && frame[^1] == Sum(frame[2..^1]);

    public static bool IsOmiAcknowledgement(ReadOnlySpan<byte> frame, byte command)
        => frame.Length == 4
           && frame[0] == 0x5A
           && frame[1] == command
           && frame[2] == 0
           && frame[^1] == Sum(frame[1..^1]);

    private static byte Sum(ReadOnlySpan<byte> bytes)
    {
        var result = 0;
        foreach (var value in bytes) result = (result + value) & 0xFF;
        return (byte)result;
    }
}
