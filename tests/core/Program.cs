using Linkbus.ProtocolCore.Modbus;
using Linkbus.ProtocolCore.Parameters;

var tests = new (string Name, Action Run)[]
{
    ("definition rejects missing range and enum", DefinitionRejectsMissingConstraint),
    ("definition rejects zero scale", DefinitionRejectsZeroScale),
    ("definition rejects register word count mismatch", DefinitionRejectsWordCountMismatch),
    ("definition rejects enum raw value outside integer width", DefinitionRejectsEnumRawOverflow),
    ("encode applies decimal scale in big endian", EncodeScaledBigEndian),
    ("encode rejects engineering range overflow", EncodeRejectsRangeOverflow),
    ("encode rejects decimal value off exact step", EncodeRejectsNonIntegralStep),
    ("encode applies negative offset", EncodeAppliesNegativeOffset),
    ("enum encode and decode use explicit raw mapping", EnumRoundTrips),
    ("enum rejects value outside mapping", EnumRejectsUnknownValue),
    ("uint32 big endian round trips", UInt32BigEndianRoundTrips),
    ("uint32 little endian round trips", UInt32LittleEndianRoundTrips),
    ("int16 minimum encodes and decodes", Int16MinimumRoundTrips),
    ("int16 maximum encodes and decodes", Int16MaximumRoundTrips),
    ("unsigned type rejects negative raw result", UnsignedRejectsNegative),
    ("integer width overflow is rejected", IntegerWidthOverflowIsRejected),
    ("decode rejects wrong scalar byte width", DecodeRejectsWrongWidth),
    ("CRC16 matches standard Modbus vector", CrcMatchesStandardVector),
    ("BuildRead emits protocol big endian words and low CRC byte first", BuildReadUsesProtocolByteOrder),
    ("BuildRead rejects zero register count", BuildReadRejectsZeroCount),
    ("BuildWriteMultiple PDU emits protocol big endian words", BuildWriteMultiplePduUsesProtocolByteOrder),
    ("BuildWriteMultiple appends valid CRC", BuildWriteMultipleAppendsCrc),
    ("BuildWriteMultiple rejects empty values", BuildWriteMultipleRejectsEmptyValues),
    ("ParseResponse returns validated read data", ParseResponseReturnsReadData),
    ("ParseResponse rejects frame below minimum length", ParseResponseRejectsShortFrame),
    ("ParseResponse rejects bad CRC", ParseResponseRejectsBadCrc),
    ("ParseResponse rejects wrong slave", ParseResponseRejectsWrongSlave),
    ("ParseResponse rejects wrong function", ParseResponseRejectsWrongFunction),
    ("ParseResponse rejects declared byte count length mismatch", ParseResponseRejectsTruncatedByteCount),
    ("ParseResponse rejects unexpected byte count", ParseResponseRejectsUnexpectedByteCount),
    ("ParseResponse rejects zero read byte count", ParseResponseRejectsZeroByteCount),
    ("ParseResponse rejects odd read byte count", ParseResponseRejectsOddByteCount),
    ("ParseResponse returns validated write acknowledgement fields", ParseResponseReturnsWriteAcknowledgement),
    ("ParseResponse exposes Modbus exception code", ParseResponseExposesExceptionCode),
    ("write acknowledgement matches all fields", WriteAcknowledgementMatches),
    ("write acknowledgement rejects wrong slave", WriteAcknowledgementRejectsWrongSlave),
    ("write acknowledgement rejects wrong function", WriteAcknowledgementRejectsWrongFunction),
    ("write acknowledgement rejects wrong address", WriteAcknowledgementRejectsWrongAddress),
    ("write acknowledgement rejects wrong count", WriteAcknowledgementRejectsWrongCount),
};

var failed = 0;
foreach (var test in tests)
{
    try
    {
        test.Run();
        Console.WriteLine($"PASS {test.Name}");
    }
    catch (Exception error)
    {
        failed++;
        Console.Error.WriteLine($"FAIL {test.Name}: {error.Message}");
    }
}

Console.WriteLine($"RESULT {tests.Length - failed}/{tests.Length} passed");
return failed == 0 ? 0 : 1;

static ParameterDefinition Scalar(
    ParameterDataType dataType = ParameterDataType.UInt16,
    ParameterByteOrder byteOrder = ParameterByteOrder.BigEndian,
    decimal scale = 1m,
    decimal offset = 0m,
    ParameterRange? range = null,
    IReadOnlyDictionary<decimal, long>? enumValues = null,
    ushort wordCount = 1)
{
    return new ParameterDefinition(
        "test.parameter",
        dataType,
        byteOrder,
        scale,
        offset,
        range ?? (enumValues is null ? new ParameterRange(0m, 1000m) : null),
        enumValues,
        ParameterRisk.Standard,
        new ParameterRegister(0x0207, wordCount));
}

static void DefinitionRejectsMissingConstraint()
{
    Throws<ParameterException>(
        () => new ParameterDefinition(
            "incomplete",
            ParameterDataType.UInt16,
            ParameterByteOrder.BigEndian,
            1m,
            0m,
            null,
            null,
            ParameterRisk.Standard,
            new ParameterRegister(0x0207, 1)),
        "PARAMETER_DEFINITION_INCOMPLETE");
}

static void DefinitionRejectsZeroScale()
{
    Throws<ParameterException>(() => Scalar(scale: 0m), "PARAMETER_DEFINITION_INCOMPLETE");
}

static void DefinitionRejectsWordCountMismatch()
{
    Throws<ParameterException>(
        () => Scalar(ParameterDataType.UInt32, ParameterByteOrder.BigEndian, wordCount: 1),
        "PARAMETER_DEFINITION_INCOMPLETE");
}

static void DefinitionRejectsEnumRawOverflow()
{
    Throws<ParameterException>(
        () => Scalar(
            ParameterDataType.UInt8,
            ParameterByteOrder.None,
            range: null,
            enumValues: new Dictionary<decimal, long> { [0m] = 256 }),
        "PARAMETER_DEFINITION_INCOMPLETE");
}

static void EncodeScaledBigEndian()
{
    var voltage01V = Scalar(scale: 0.1m, range: new ParameterRange(0m, 100m));
    Equal(new byte[] { 0x01, 0xF4 }, ParameterCodec.Encode(voltage01V, 50.0m));
}

static void EncodeRejectsRangeOverflow()
{
    var voltage01V = Scalar(scale: 0.1m, range: new ParameterRange(0m, 100m));
    Throws<ParameterException>(() => ParameterCodec.Encode(voltage01V, 5000m), "PARAMETER_VALUE_INVALID");
}

static void EncodeRejectsNonIntegralStep()
{
    var stepped = Scalar(scale: 0.1m, range: new ParameterRange(0m, 10m));
    Throws<ParameterException>(() => ParameterCodec.Encode(stepped, 1.05m), "PARAMETER_VALUE_INVALID");
}

static void EncodeAppliesNegativeOffset()
{
    var shifted = Scalar(scale: 0.5m, offset: -10m, range: new ParameterRange(-10m, 10m));
    Equal(new byte[] { 0x00, 0x0A }, ParameterCodec.Encode(shifted, -5m));
    Equal(-5m, ParameterCodec.Decode(shifted, new byte[] { 0x00, 0x0A }));
}

static void EnumRoundTrips()
{
    var definition = Scalar(
        ParameterDataType.UInt8,
        ParameterByteOrder.None,
        range: null,
        enumValues: new Dictionary<decimal, long> { [0m] = 5, [1m] = 9 });

    Equal(new byte[] { 0x09 }, ParameterCodec.Encode(definition, 1m));
    Equal(1m, ParameterCodec.Decode(definition, new byte[] { 0x09 }));
}

static void EnumRejectsUnknownValue()
{
    var definition = Scalar(
        ParameterDataType.UInt8,
        ParameterByteOrder.None,
        range: null,
        enumValues: new Dictionary<decimal, long> { [0m] = 5, [1m] = 9 });

    Throws<ParameterException>(() => ParameterCodec.Encode(definition, 2m), "PARAMETER_VALUE_INVALID");
    Throws<ParameterException>(() => ParameterCodec.Decode(definition, new byte[] { 0x08 }), "PARAMETER_VALUE_INVALID");
}

static void UInt32BigEndianRoundTrips()
{
    var definition = Scalar(
        ParameterDataType.UInt32,
        ParameterByteOrder.BigEndian,
        range: new ParameterRange(0m, uint.MaxValue),
        wordCount: 2);

    Equal(new byte[] { 0x12, 0x34, 0x56, 0x78 }, ParameterCodec.Encode(definition, 305419896m));
    Equal(305419896m, ParameterCodec.Decode(definition, new byte[] { 0x12, 0x34, 0x56, 0x78 }));
}

static void UInt32LittleEndianRoundTrips()
{
    var definition = Scalar(
        ParameterDataType.UInt32,
        ParameterByteOrder.LittleEndian,
        range: new ParameterRange(0m, uint.MaxValue),
        wordCount: 2);

    Equal(new byte[] { 0x78, 0x56, 0x34, 0x12 }, ParameterCodec.Encode(definition, 305419896m));
    Equal(305419896m, ParameterCodec.Decode(definition, new byte[] { 0x78, 0x56, 0x34, 0x12 }));
}

static void Int16MinimumRoundTrips()
{
    var definition = Scalar(
        ParameterDataType.Int16,
        ParameterByteOrder.BigEndian,
        range: new ParameterRange(short.MinValue, short.MaxValue));

    Equal(new byte[] { 0x80, 0x00 }, ParameterCodec.Encode(definition, short.MinValue));
    Equal((decimal)short.MinValue, ParameterCodec.Decode(definition, new byte[] { 0x80, 0x00 }));
}

static void Int16MaximumRoundTrips()
{
    var definition = Scalar(
        ParameterDataType.Int16,
        ParameterByteOrder.BigEndian,
        range: new ParameterRange(short.MinValue, short.MaxValue));

    Equal(new byte[] { 0x7F, 0xFF }, ParameterCodec.Encode(definition, short.MaxValue));
    Equal((decimal)short.MaxValue, ParameterCodec.Decode(definition, new byte[] { 0x7F, 0xFF }));
}

static void UnsignedRejectsNegative()
{
    var definition = Scalar(range: new ParameterRange(-1m, 10m));
    Throws<ParameterException>(() => ParameterCodec.Encode(definition, -1m), "PARAMETER_VALUE_INVALID");
}

static void IntegerWidthOverflowIsRejected()
{
    var definition = Scalar(range: new ParameterRange(0m, 70000m));
    Throws<ParameterException>(() => ParameterCodec.Encode(definition, 65536m), "PARAMETER_VALUE_INVALID");
}

static void DecodeRejectsWrongWidth()
{
    Throws<ParameterException>(
        () => ParameterCodec.Decode(Scalar(), new byte[] { 0x01 }),
        "PARAMETER_DATA_INVALID");
}

static void CrcMatchesStandardVector()
{
    Equal((ushort)0xCDC5, ModbusRtu.ComputeCrc(new byte[] { 0x01, 0x03, 0x00, 0x00, 0x00, 0x0A }));
}

static void BuildReadUsesProtocolByteOrder()
{
    Equal(
        "01 03 00 00 00 0A C5 CD",
        Hex(ModbusRtu.BuildRead(0x01, 0x0000, 0x000A)));
}

static void BuildReadRejectsZeroCount()
{
    Throws<ModbusException>(() => ModbusRtu.BuildRead(1, 0x0207, 0), "MODBUS_REQUEST_INVALID");
}

static void BuildWriteMultiplePduUsesProtocolByteOrder()
{
    Equal(
        "01 10 02 07 00 01 02 01 F4",
        Hex(ModbusRtu.BuildWriteMultiplePdu(1, 0x0207, new ushort[] { 500 })));
}

static void BuildWriteMultipleAppendsCrc()
{
    Equal(
        "01 10 02 07 00 01 02 01 F4 84 30",
        Hex(ModbusRtu.BuildWriteMultiple(1, 0x0207, new ushort[] { 500 })));
}

static void BuildWriteMultipleRejectsEmptyValues()
{
    Throws<ModbusException>(
        () => ModbusRtu.BuildWriteMultiple(1, 0x0207, Array.Empty<ushort>()),
        "MODBUS_REQUEST_INVALID");
}

static void ParseResponseReturnsReadData()
{
    var response = ModbusRtu.ParseResponse(
        Bytes("01 03 04 00 0A 01 F4 DA 26"),
        1,
        0x03,
        expectedDataByteCount: 4);

    Equal((byte)1, response.Slave);
    Equal((byte)0x03, response.Function);
    Equal(new byte[] { 0x00, 0x0A, 0x01, 0xF4 }, response.Data);
}

static void ParseResponseRejectsShortFrame()
{
    Throws<ModbusException>(
        () => ModbusRtu.ParseResponse(new byte[] { 0x01, 0x03, 0x00, 0x00 }, 1, 0x03),
        "MODBUS_FRAME_TOO_SHORT");
}

static void ParseResponseRejectsBadCrc()
{
    Throws<ModbusException>(
        () => ModbusRtu.ParseResponse(Bytes("01 03 02 00 0A 38 42"), 1, 0x03),
        "MODBUS_CRC_INVALID");
}

static void ParseResponseRejectsWrongSlave()
{
    Throws<ModbusException>(
        () => ModbusRtu.ParseResponse(Bytes("02 03 02 00 01 3D 84"), 1, 0x03),
        "MODBUS_SLAVE_MISMATCH");
}

static void ParseResponseRejectsWrongFunction()
{
    Throws<ModbusException>(
        () => ModbusRtu.ParseResponse(Bytes("01 04 02 00 01 78 F0"), 1, 0x03),
        "MODBUS_FUNCTION_MISMATCH");
}

static void ParseResponseRejectsTruncatedByteCount()
{
    Throws<ModbusException>(
        () => ModbusRtu.ParseResponse(Bytes("01 03 04 00 0A D8 42"), 1, 0x03),
        "MODBUS_BYTE_COUNT_INVALID");
}

static void ParseResponseRejectsUnexpectedByteCount()
{
    Throws<ModbusException>(
        () => ModbusRtu.ParseResponse(
            Bytes("01 03 02 00 0A 38 43"),
            1,
            0x03,
            expectedDataByteCount: 4),
        "MODBUS_BYTE_COUNT_INVALID");
}

static void ParseResponseRejectsZeroByteCount()
{
    Throws<ModbusException>(
        () => ModbusRtu.ParseResponse(Bytes("01 03 00 20 F0"), 1, 0x03),
        "MODBUS_BYTE_COUNT_INVALID");
}

static void ParseResponseRejectsOddByteCount()
{
    Throws<ModbusException>(
        () => ModbusRtu.ParseResponse(Bytes("01 03 01 0A 70 4F"), 1, 0x03),
        "MODBUS_BYTE_COUNT_INVALID");
}

static void ParseResponseReturnsWriteAcknowledgement()
{
    var response = ModbusRtu.ParseResponse(
        Bytes("01 10 02 07 00 01 B1 B0"),
        1,
        0x10);

    Equal(new byte[] { 0x02, 0x07, 0x00, 0x01 }, response.Data);
}

static void ParseResponseExposesExceptionCode()
{
    var error = Throws<ModbusException>(
        () => ModbusRtu.ParseResponse(Bytes("01 83 02 C0 F1"), 1, 0x03),
        "MODBUS_EXCEPTION_RESPONSE");

    Equal((byte?)0x02, error.ExceptionCode);
}

static void WriteAcknowledgementMatches()
{
    Equal(
        true,
        ModbusRtu.MatchesWriteMultipleAcknowledgement(
            Bytes("01 10 02 07 00 01 B1 B0"),
            1,
            0x0207,
            1));
}

static void WriteAcknowledgementRejectsWrongSlave()
{
    Equal(
        false,
        ModbusRtu.MatchesWriteMultipleAcknowledgement(
            Bytes("02 10 02 07 00 01 B1 83"),
            1,
            0x0207,
            1));
}

static void WriteAcknowledgementRejectsWrongFunction()
{
    Equal(
        false,
        ModbusRtu.MatchesWriteMultipleAcknowledgement(
            Bytes("01 06 02 07 00 01 F8 73"),
            1,
            0x0207,
            1));
}

static void WriteAcknowledgementRejectsWrongAddress()
{
    Equal(
        false,
        ModbusRtu.MatchesWriteMultipleAcknowledgement(
            Bytes("01 10 02 08 00 01 81 B3"),
            1,
            0x0207,
            1));
}

static void WriteAcknowledgementRejectsWrongCount()
{
    Equal(
        false,
        ModbusRtu.MatchesWriteMultipleAcknowledgement(
            Bytes("01 10 02 07 00 02 F1 B1"),
            1,
            0x0207,
            1));
}

static TException Throws<TException>(Action action, string expectedCode)
    where TException : Exception
{
    try
    {
        action();
    }
    catch (TException error)
    {
        var actualCode = error switch
        {
            ParameterException parameter => parameter.Code,
            ModbusException modbus => modbus.Code,
            _ => null,
        };

        Equal(expectedCode, actualCode);
        return error;
    }

    throw new InvalidOperationException($"Expected {typeof(TException).Name} with code {expectedCode}.");
}

static byte[] Bytes(string hex)
{
    return hex.Split(' ', StringSplitOptions.RemoveEmptyEntries)
        .Select(value => Convert.ToByte(value, 16))
        .ToArray();
}

static string Hex(IEnumerable<byte> bytes)
{
    return string.Join(" ", bytes.Select(value => value.ToString("X2")));
}

static void Equal<T>(T expected, T actual)
{
    if (expected is byte[] expectedBytes && actual is byte[] actualBytes)
    {
        if (!expectedBytes.SequenceEqual(actualBytes))
        {
            throw new InvalidOperationException($"Expected {Hex(expectedBytes)}, got {Hex(actualBytes)}.");
        }

        return;
    }

    if (!EqualityComparer<T>.Default.Equals(expected, actual))
    {
        throw new InvalidOperationException($"Expected {expected}, got {actual}.");
    }
}
