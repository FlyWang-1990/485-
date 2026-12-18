namespace Linkbus.ProtocolCore.Modbus;

public sealed class ModbusRtuStreamAssembler
{
    private const int MaximumFrameLength = 256;
    private readonly List<byte> _buffer = new();

    public IReadOnlyList<byte[]> Append(ReadOnlySpan<byte> bytes)
    {
        for (var index = 0; index < bytes.Length; index++) _buffer.Add(bytes[index]);

        var frames = new List<byte[]>();
        while (TryExtract(out var frame)) frames.Add(frame);
        return frames;
    }

    private bool TryExtract(out byte[] frame)
    {
        frame = Array.Empty<byte>();
        while (_buffer.Count >= 5)
        {
            if (_buffer[0] is 0 or > 247 || !IsSupportedFunction(_buffer[1]))
            {
                _buffer.RemoveAt(0);
                continue;
            }

            var lengths = CandidateLengths();
            foreach (var length in lengths.Where(length => length <= _buffer.Count))
            {
                var candidate = _buffer.Take(length).ToArray();
                if (!HasValidCrc(candidate)) continue;
                _buffer.RemoveRange(0, length);
                frame = candidate;
                return true;
            }

            var pendingLength = lengths.Where(length => length > _buffer.Count).DefaultIfEmpty(0).Min();
            if (pendingLength > 0 && pendingLength <= MaximumFrameLength) return false;

            _buffer.RemoveAt(0);
        }

        return false;
    }

    private IReadOnlyList<int> CandidateLengths()
    {
        var function = _buffer[1];
        if ((function & 0x80) != 0) return new[] { 5 };

        if (function == 0x03)
        {
            var lengths = new List<int>();
            var responseLength = _buffer[2] + 5;
            if (_buffer[2] > 0 && (_buffer[2] & 1) == 0 && responseLength <= MaximumFrameLength)
                lengths.Add(responseLength);
            lengths.Add(8);
            return lengths.Distinct().OrderBy(length => length).ToArray();
        }

        if (_buffer.Count < 7) return new[] { 8 };
        var requestLength = _buffer[6] + 9;
        return requestLength is >= 11 and <= MaximumFrameLength
            ? new[] { 8, requestLength }
            : new[] { 8 };
    }

    private static bool IsSupportedFunction(byte function)
        => function is 0x03 or 0x10 or 0x83 or 0x90;

    private static bool HasValidCrc(ReadOnlySpan<byte> frame)
    {
        if (frame.Length < 5) return false;
        var crc = ModbusRtu.ComputeCrc(frame[..^2]);
        return frame[^2] == (byte)crc && frame[^1] == (byte)(crc >> 8);
    }
}
