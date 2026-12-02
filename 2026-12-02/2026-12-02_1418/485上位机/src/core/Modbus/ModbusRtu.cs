namespace Linkbus.ProtocolCore.Modbus;

public sealed record ModbusResponse(byte Slave, byte Function, byte[] Data);

public sealed record ModbusRequestContext
{
    public ModbusRequestContext(
        byte slave,
        byte function,
        ushort startAddress,
        ushort registerCount)
    {
        if (slave is 0 or > 247)
        {
            throw new ModbusException(
                "MODBUS_REQUEST_INVALID",
                "Slave address must be between 1 and 247.");
        }

        var maximumCount = function switch
        {
            0x03 => 125,
            0x10 => 123,
            _ => throw new ModbusException(
                "MODBUS_REQUEST_INVALID",
                $"Function 0x{function:X2} is not supported by the core response validator."),
        };

        if (registerCount is 0 || registerCount > maximumCount)
        {
            throw new ModbusException(
                "MODBUS_REQUEST_INVALID",
                $"Register count must be between 1 and {maximumCount} for function 0x{function:X2}.");
        }

        if ((uint)startAddress + registerCount - 1 > ushort.MaxValue)
        {
            throw new ModbusException(
                "MODBUS_REQUEST_INVALID",
                "The requested register range exceeds address 0xFFFF.");
        }

        Slave = slave;
        Function = function;
        StartAddress = startAddress;
        RegisterCount = registerCount;
    }

    public byte Slave { get; }

    public byte Function { get; }

    public ushort StartAddress { get; }

    public ushort RegisterCount { get; }

    public int ExpectedDataByteCount => Function == 0x03 ? RegisterCount * 2 : 4;
}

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
        var context = CreateReadContext(slave, startAddress, registerCount);

        return AppendCrc(new byte[]
        {
            context.Slave,
            ReadHoldingRegisters,
            High(context.StartAddress),
            Low(context.StartAddress),
            High(context.RegisterCount),
            Low(context.RegisterCount),
        });
    }

    public static byte[] BuildWriteMultiplePdu(
        byte slave,
        ushort startAddress,
        IReadOnlyList<ushort> values)
    {
        ArgumentNullException.ThrowIfNull(values);
        if (values.Count > ushort.MaxValue)
        {
            throw RequestInvalid("Write register count exceeds the request context width.");
        }

        var context = CreateWriteMultipleContext(slave, startAddress, (ushort)values.Count);

        var pdu = new byte[7 + values.Count * 2];
        pdu[0] = context.Slave;
        pdu[1] = WriteMultipleRegisters;
        pdu[2] = High(context.StartAddress);
        pdu[3] = Low(context.StartAddress);
        pdu[4] = High(context.RegisterCount);
        pdu[5] = Low(context.RegisterCount);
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

    public static ModbusRequestContext CreateReadContext(
        byte slave,
        ushort startAddress,
        ushort registerCount)
    {
        return new ModbusRequestContext(slave, ReadHoldingRegisters, startAddress, registerCount);
    }

    public static ModbusRequestContext CreateWriteMultipleContext(
        byte slave,
        ushort startAddress,
        ushort registerCount)
    {
        return new ModbusRequestContext(slave, WriteMultipleRegisters, startAddress, registerCount);
    }

    public static ModbusResponse ParseResponse(
        ReadOnlySpan<byte> frame,
        ModbusRequestContext request)
    {
        ArgumentNullException.ThrowIfNull(request);
        if (frame.Length < 5)
        {
            throw new ModbusException(
                "MODBUS_FRAME_TOO_SHORT",
                "A Modbus RTU response must contain at least five bytes.");
        }

        ValidateCrc(frame);
        if (frame[0] != request.Slave)
        {
            throw new ModbusException(
                "MODBUS_SLAVE_MISMATCH",
                $"Expected slave {request.Slave}, received {frame[0]}.");
        }

        if (frame[1] == (byte)(request.Function | 0x80))
        {
            if (frame.Length != 5)
            {
                throw new ModbusException(
                    "MODBUS_FRAME_LENGTH_INVALID",
                    "A Modbus exception response must contain exactly five bytes.");
            }

            throw new ModbusException(
                "MODBUS_EXCEPTION_RESPONSE",
                $"Slave returned Modbus exception 0x{frame[2]:X2}.",
                frame[2]);
        }

        if (frame[1] != request.Function)
        {
            throw new ModbusException(
                "MODBUS_FUNCTION_MISMATCH",
                $"Expected function 0x{request.Function:X2}, received 0x{frame[1]:X2}.");
        }

        if (request.Function == WriteMultipleRegisters)
        {
            return ParseWriteMultipleAcknowledgement(frame, request);
        }

        var byteCount = frame[2];
        if (byteCount != request.ExpectedDataByteCount || frame.Length != byteCount + 5)
        {
            throw new ModbusException(
                "MODBUS_BYTE_COUNT_INVALID",
                "The response byte count does not exactly match the read request.");
        }

        return new ModbusResponse(frame[0], frame[1], frame.Slice(3, byteCount).ToArray());
    }

    public static ModbusResponse ValidateWriteMultipleAcknowledgement(
        ReadOnlySpan<byte> frame,
        ModbusRequestContext request)
    {
        ArgumentNullException.ThrowIfNull(request);
        if (request.Function != WriteMultipleRegisters)
        {
            throw RequestInvalid("Write acknowledgement validation requires a function 0x10 context.");
        }

        return ParseResponse(frame, request);
    }

    public static bool MatchesWriteMultipleAcknowledgement(
        ReadOnlySpan<byte> frame,
        byte expectedSlave,
        ushort expectedStartAddress,
        ushort expectedRegisterCount)
    {
        try
        {
            var request = CreateWriteMultipleContext(
                expectedSlave,
                expectedStartAddress,
                expectedRegisterCount);
            ValidateWriteMultipleAcknowledgement(frame, request);
            return true;
        }
        catch (ModbusException)
        {
            return false;
        }
    }

    private static ModbusResponse ParseWriteMultipleAcknowledgement(
        ReadOnlySpan<byte> frame,
        ModbusRequestContext request)
    {
        if (frame.Length != 8)
        {
            throw new ModbusException(
                "MODBUS_FRAME_LENGTH_INVALID",
                "A write-multiple acknowledgement must contain exactly eight bytes.");
        }

        var startAddress = ReadWord(frame[2], frame[3]);
        var registerCount = ReadWord(frame[4], frame[5]);
        if (startAddress != request.StartAddress || registerCount != request.RegisterCount)
        {
            throw new ModbusException(
                "MODBUS_ACK_MISMATCH",
                "The write acknowledgement start address or register count does not match the request.");
        }

        return new ModbusResponse(frame[0], frame[1], frame.Slice(2, 4).ToArray());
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

    private static ModbusException RequestInvalid(string message)
    {
        return new ModbusException("MODBUS_REQUEST_INVALID", message);
    }

    private static byte High(ushort value) => (byte)(value >> 8);

    private static byte Low(ushort value) => (byte)value;

    private static ushort ReadWord(byte high, byte low) => (ushort)((high << 8) | low);
}
