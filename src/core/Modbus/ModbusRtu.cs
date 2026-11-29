namespace Linkbus.ProtocolCore.Modbus;

public sealed record ModbusResponse(byte Slave, byte Function, byte[] Data);

public sealed class ModbusException : Exception
{
    public ModbusException(string code, string message, byte? exceptionCode = null)
        : base(message)
    {
        Code = code;
        ExceptionCode = exceptionCode;
    }

    public string Code { get; }

    public byte? ExceptionCode { get; }
}

public static class ModbusRtu
{
    private const byte ReadHoldingRegisters = 0x03;
    private const byte WriteMultipleRegisters = 0x10;

    public static ushort ComputeCrc(ReadOnlySpan<byte> bytes)
    {
        ushort crc = 0xFFFF;
        foreach (var value in bytes)
        {
            crc ^= value;
            for (var bit = 0; bit < 8; bit++)
            {
                crc = (ushort)((crc & 1) != 0
                    ? (crc >> 1) ^ 0xA001
                    : crc >> 1);
            }
        }

        return crc;
    }

    public static byte[] BuildRead(byte slave, ushort startAddress, ushort registerCount)
    {
        ValidateSlave(slave);
        if (registerCount is 0 or > 125)
        {
            throw RequestInvalid("Read register count must be between 1 and 125.");
        }

        return AppendCrc(new byte[]
        {
            slave,
            ReadHoldingRegisters,
            High(startAddress),
            Low(startAddress),
            High(registerCount),
            Low(registerCount),
        });
    }

    public static byte[] BuildWriteMultiplePdu(
        byte slave,
        ushort startAddress,
        IReadOnlyList<ushort> values)
    {
        ValidateSlave(slave);
        ArgumentNullException.ThrowIfNull(values);
        if (values.Count is 0 or > 123)
        {
            throw RequestInvalid("Write register count must be between 1 and 123.");
        }

        var pdu = new byte[7 + values.Count * 2];
        pdu[0] = slave;
        pdu[1] = WriteMultipleRegisters;
        pdu[2] = High(startAddress);
        pdu[3] = Low(startAddress);
        pdu[4] = High((ushort)values.Count);
        pdu[5] = Low((ushort)values.Count);
        pdu[6] = (byte)(values.Count * 2);

        for (var index = 0; index < values.Count; index++)
        {
            pdu[7 + index * 2] = High(values[index]);
            pdu[8 + index * 2] = Low(values[index]);
        }

        return pdu;
    }

    public static byte[] BuildWriteMultiple(
        byte slave,
        ushort startAddress,
        IReadOnlyList<ushort> values)
    {
        return AppendCrc(BuildWriteMultiplePdu(slave, startAddress, values));
    }

    public static ModbusResponse ParseResponse(
        ReadOnlySpan<byte> frame,
        byte expectedSlave,
        byte expectedFunction,
        int? expectedDataByteCount = null)
    {
        if (frame.Length < 5)
        {
            throw new ModbusException(
                "MODBUS_FRAME_TOO_SHORT",
                "A Modbus RTU response must contain at least five bytes.");
        }

        ValidateCrc(frame);
        if (frame[0] != expectedSlave)
        {
            throw new ModbusException(
                "MODBUS_SLAVE_MISMATCH",
                $"Expected slave {expectedSlave}, received {frame[0]}.");
        }

        if (frame[1] == (byte)(expectedFunction | 0x80))
        {
            if (frame.Length != 5)
            {
                throw new ModbusException(
                    "MODBUS_BYTE_COUNT_INVALID",
                    "A Modbus exception response must contain exactly five bytes.");
            }

            throw new ModbusException(
                "MODBUS_EXCEPTION_RESPONSE",
                $"Slave returned Modbus exception 0x{frame[2]:X2}.",
                frame[2]);
        }

        if (frame[1] != expectedFunction)
        {
            throw new ModbusException(
                "MODBUS_FUNCTION_MISMATCH",
                $"Expected function 0x{expectedFunction:X2}, received 0x{frame[1]:X2}.");
        }

        if (expectedFunction == WriteMultipleRegisters)
        {
            if (frame.Length != 8)
            {
                throw new ModbusException(
                    "MODBUS_FRAME_LENGTH_INVALID",
                    "A write-multiple acknowledgement must contain exactly eight bytes.");
            }

            return new ModbusResponse(frame[0], frame[1], frame.Slice(2, 4).ToArray());
        }

        if (expectedFunction != ReadHoldingRegisters)
        {
            throw RequestInvalid($"Function 0x{expectedFunction:X2} is not supported by this parser.");
        }

        var byteCount = frame[2];
        if (byteCount == 0
            || byteCount % 2 != 0
            || frame.Length != byteCount + 5
            || (expectedDataByteCount.HasValue && byteCount != expectedDataByteCount.Value))
        {
            throw new ModbusException(
                "MODBUS_BYTE_COUNT_INVALID",
                "The response byte count does not match the frame or request.");
        }

        return new ModbusResponse(frame[0], frame[1], frame.Slice(3, byteCount).ToArray());
    }

    public static bool MatchesWriteMultipleAcknowledgement(
        ReadOnlySpan<byte> frame,
        byte expectedSlave,
        ushort expectedStartAddress,
        ushort expectedRegisterCount)
    {
        if (frame.Length != 8 || !HasValidCrc(frame))
        {
            return false;
        }

        return frame[0] == expectedSlave
            && frame[1] == WriteMultipleRegisters
            && ReadWord(frame[2], frame[3]) == expectedStartAddress
            && ReadWord(frame[4], frame[5]) == expectedRegisterCount;
    }

    private static byte[] AppendCrc(ReadOnlySpan<byte> bytes)
    {
        var frame = new byte[bytes.Length + 2];
        bytes.CopyTo(frame);
        var crc = ComputeCrc(bytes);
        frame[^2] = Low(crc);
        frame[^1] = High(crc);
        return frame;
    }

    private static void ValidateCrc(ReadOnlySpan<byte> frame)
    {
        if (!HasValidCrc(frame))
        {
            throw new ModbusException("MODBUS_CRC_INVALID", "The response CRC is invalid.");
        }
    }

    private static bool HasValidCrc(ReadOnlySpan<byte> frame)
    {
        if (frame.Length < 2)
        {
            return false;
        }

        var expected = ComputeCrc(frame[..^2]);
        return frame[^2] == Low(expected) && frame[^1] == High(expected);
    }

    private static void ValidateSlave(byte slave)
    {
        if (slave is 0 or > 247)
        {
            throw RequestInvalid("Slave address must be between 1 and 247.");
        }
    }

    private static ModbusException RequestInvalid(string message)
    {
        return new ModbusException("MODBUS_REQUEST_INVALID", message);
    }

    private static byte High(ushort value) => (byte)(value >> 8);

    private static byte Low(ushort value) => (byte)value;

    private static ushort ReadWord(byte high, byte low) => (ushort)((high << 8) | low);
}
