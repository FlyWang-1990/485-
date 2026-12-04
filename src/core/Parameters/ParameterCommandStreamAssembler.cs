namespace Linkbus.ProtocolCore.Parameters;

public sealed class ParameterCommandStreamAssembler
{
    private const int MaximumFrameLength = 261;
    private readonly List<byte> _buffer = new();

    public IReadOnlyList<byte[]> Append(ReadOnlySpan<byte> bytes)
    {
        foreach (var value in bytes) _buffer.Add(value);
        var frames = new List<byte[]>();
        while (TryExtract(out var frame)) frames.Add(frame);
        return frames;
    }

    private bool TryExtract(out byte[] frame)
    {
        frame = Array.Empty<byte>();
        while (_buffer.Count > 0)
        {
            var header = FindHeader();
            if (header < 0)
            {
                _buffer.Clear();
                return false;
            }
            if (header > 0) _buffer.RemoveRange(0, header);
            var xiaoAn = _buffer.Count >= 2 && _buffer[0] == 0xAA && _buffer[1] == 0x55;
            var minimum = xiaoAn ? 6 : 4;
            if (_buffer.Count < minimum) return false;
            var lengthIndex = xiaoAn ? 4 : 2;
            var length = (xiaoAn ? 6 : 4) + _buffer[lengthIndex];
            if (length > MaximumFrameLength)
            {
                _buffer.RemoveAt(0);
                continue;
            }
            if (_buffer.Count < length) return false;
            var candidate = _buffer.Take(length).ToArray();
            var valid = xiaoAn
                ? candidate[^1] == Sum(candidate.AsSpan(2, candidate.Length - 3))
                : candidate[^1] == Sum(candidate.AsSpan(1, candidate.Length - 2));
            if (!valid)
            {
                _buffer.RemoveAt(0);
                continue;
            }
            _buffer.RemoveRange(0, length);
            frame = candidate;
            return true;
        }
        return false;
    }

    private int FindHeader()
    {
        for (var index = 0; index < _buffer.Count; index++)
        {
            if (_buffer[index] == 0x5A) return index;
            if (_buffer[index] == 0xAA && index + 1 < _buffer.Count && _buffer[index + 1] == 0x55) return index;
            if (_buffer[index] == 0xAA && index + 1 == _buffer.Count) return index;
        }
        return -1;
    }

    private static byte Sum(ReadOnlySpan<byte> bytes)
    {
        var value = 0;
        foreach (var item in bytes) value = (value + item) & 0xFF;
        return (byte)value;
    }
}
