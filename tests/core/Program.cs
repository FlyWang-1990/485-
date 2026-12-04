using Linkbus.ProtocolCore.Modbus;
using Linkbus.ProtocolCore.Parameters;
using Linkbus.ProtocolCore.Serial;

var tests = new (string Name, Action Run)[]
{
    ("definition rejects missing range and enum", DefinitionRejectsMissingConstraint),
    ("definition rejects zero scale", DefinitionRejectsZeroScale),
    ("definition rejects register word count mismatch", DefinitionRejectsWordCountMismatch),
    ("definition rejects enum raw value outside integer width", DefinitionRejectsEnumRawOverflow),
    ("definition copies enum mapping into read only storage", DefinitionCopiesEnumMapping),
    ("definition rejects 8 bit Modbus register binding", DefinitionRejectsEightBitRegisterBinding),
    ("encode applies decimal scale in big endian", EncodeScaledBigEndian),
    ("encode rejects engineering range overflow", EncodeRejectsRangeOverflow),
    ("encode rejects decimal value off exact step", EncodeRejectsNonIntegralStep),
    ("encode applies negative offset", EncodeAppliesNegativeOffset),
    ("enum encode and decode use explicit raw mapping", EnumRoundTrips),
    ("enum rejects value outside mapping", EnumRejectsUnknownValue),
    ("decode rejects unknown enum raw as device data", DecodeRejectsUnknownEnumAsDataInvalid),
    ("decode rejects engineering range violation as device data", DecodeRejectsRangeViolationAsDataInvalid),
    ("encode maps decimal subtraction overflow", EncodeMapsDecimalSubtractionOverflow),
    ("encode maps decimal division overflow", EncodeMapsDecimalDivisionOverflow),
    ("decode maps decimal multiplication overflow", DecodeMapsDecimalMultiplicationOverflow),
    ("decode maps decimal addition overflow", DecodeMapsDecimalAdditionOverflow),
    ("uint32 big endian round trips", UInt32BigEndianRoundTrips),
    ("uint32 little endian round trips", UInt32LittleEndianRoundTrips),
    ("uint32 maximum round trips", UInt32MaximumRoundTrips),
    ("int32 minimum round trips", Int32MinimumRoundTrips),
    ("int32 maximum round trips", Int32MaximumRoundTrips),
    ("int8 minimum round trips without register binding", Int8MinimumRoundTrips),
    ("int8 maximum round trips without register binding", Int8MaximumRoundTrips),
    ("int16 minimum encodes and decodes", Int16MinimumRoundTrips),
    ("int16 maximum encodes and decodes", Int16MaximumRoundTrips),
    ("unsigned type rejects negative raw result", UnsignedRejectsNegative),
    ("integer width overflow is rejected", IntegerWidthOverflowIsRejected),
    ("decode rejects wrong scalar byte width", DecodeRejectsWrongWidth),
    ("CRC16 matches standard Modbus vector", CrcMatchesStandardVector),
    ("BuildRead emits protocol big endian words and low CRC byte first", BuildReadUsesProtocolByteOrder),
    ("BuildRead rejects zero register count", BuildReadRejectsZeroCount),
    ("BuildRead accepts 125 registers at address boundary", BuildReadAcceptsMaximumAtAddressBoundary),
    ("BuildRead rejects 126 registers", BuildReadRejectsCountAboveMaximum),
    ("BuildRead rejects address range overflow", BuildReadRejectsAddressRangeOverflow),
    ("BuildRead accepts slave 247", BuildReadAcceptsMaximumSlave),
    ("BuildRead rejects slave 0", BuildReadRejectsZeroSlave),
    ("BuildRead rejects slave 248", BuildReadRejectsSlaveAboveMaximum),
    ("BuildWriteMultiple PDU emits protocol big endian words", BuildWriteMultiplePduUsesProtocolByteOrder),
    ("BuildWriteMultiple appends valid CRC", BuildWriteMultipleAppendsCrc),
    ("BuildWriteMultiple rejects empty values", BuildWriteMultipleRejectsEmptyValues),
    ("BuildWriteMultiple accepts 123 registers at address boundary", BuildWriteMultipleAcceptsMaximumAtAddressBoundary),
    ("BuildWriteMultiple rejects 124 registers", BuildWriteMultipleRejectsCountAboveMaximum),
    ("BuildWriteMultiple rejects address range overflow", BuildWriteMultipleRejectsAddressRangeOverflow),
    ("BuildWriteMultiple rejects slave 0", BuildWriteMultipleRejectsZeroSlave),
    ("BuildWriteMultiple rejects slave 248", BuildWriteMultipleRejectsSlaveAboveMaximum),
    ("read context derives exact byte count", ReadContextDerivesExactByteCount),
    ("read context accepts maximum 250 data bytes", ReadContextAcceptsMaximumDataBytes),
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
    ("write acknowledgement validation returns response", ValidateWriteAcknowledgementReturnsResponse),
    ("write acknowledgement validation rejects bad CRC", ValidateWriteAcknowledgementRejectsBadCrc),
    ("write acknowledgement validation rejects wrong length", ValidateWriteAcknowledgementRejectsWrongLength),
    ("write acknowledgement validation rejects wrong slave", ValidateWriteAcknowledgementRejectsWrongSlave),
    ("write acknowledgement validation rejects wrong function", ValidateWriteAcknowledgementRejectsWrongFunction),
    ("write acknowledgement validation rejects wrong address with stable code", ValidateWriteAcknowledgementRejectsWrongAddress),
    ("write acknowledgement validation rejects wrong count with stable code", ValidateWriteAcknowledgementRejectsWrongCount),
    ("write acknowledgement validation exposes 0x90 exception", ValidateWriteAcknowledgementExposesException),
    ("write acknowledgement matches all fields", WriteAcknowledgementMatches),
    ("write acknowledgement rejects wrong slave", WriteAcknowledgementRejectsWrongSlave),
    ("write acknowledgement rejects wrong function", WriteAcknowledgementRejectsWrongFunction),
    ("write acknowledgement rejects wrong address", WriteAcknowledgementRejectsWrongAddress),
    ("write acknowledgement rejects wrong count", WriteAcknowledgementRejectsWrongCount),
    ("serial exchange ignores unmatched responses", SerialExchangeIgnoresUnmatchedResponses),
    ("serial exchange rejects stale connection generation", SerialExchangeRejectsStaleGeneration),
    ("serial exchange cancels after connection changes", SerialExchangeCancelsAfterConnectionChanges),
    ("serial exchange serializes writes and matches each response", SerialExchangeSerializesWrites),
    ("serial transaction lease blocks competing transaction kinds", SerialTransactionLeaseBlocksCompetingKinds),
    ("serial transaction lease releases the next waiter", SerialTransactionLeaseReleasesNextWaiter),
    ("serial transaction lease rejects changed connection generation", SerialTransactionLeaseRejectsChangedGeneration),
    ("Modbus stream assembler joins fragmented frames and skips noise", ModbusStreamAssemblerJoinsFragmentedFrames),
    ("Modbus stream assembler extracts concatenated requests and responses", ModbusStreamAssemblerExtractsConcatenatedFrames),
    ("TB-110 speed limit read returns A100 low byte", TaiBitSpeedLimitReadReturnsLowByte),
    ("TB-110 speed limit write preserves A100 high byte and verifies readback", TaiBitSpeedLimitWritePreservesHighByte),
    ("TB-110 speed limit detects controller overwrite after initial success", TaiBitSpeedLimitDetectsControllerOverwrite),
    ("TB-110 speed limit mismatch restores the original register once", TaiBitSpeedLimitMismatchRestoresOnce),
    ("generic Modbus scalar write preserves unrelated register bits", GenericModbusScalarPreservesUnrelatedBits),
    ("generic Modbus scalar rejects values outside configured step", GenericModbusScalarRejectsOffStepValue),
    ("generic Modbus scalar mismatch restores original register", GenericModbusScalarMismatchRestoresOriginal),
    ("XiaoAn parameter frame uses AA55 sum and validates zero result", XiaoAnParameterFrameAndAck),
    ("Omi parameter frame uses 5A sum and validates empty acknowledgement", OmiParameterFrameAndAck),
    ("parameter catalog exposes executable atomic controls for all four protocols", ParameterCatalogCoversFourProtocols),
    ("command stream assembler joins fragmented XiaoAn and Omi acknowledgements", CommandStreamAssemblerJoinsFrames),
    ("parameter persistence requires a later connection generation", ParameterPersistenceRequiresLaterGeneration),
    ("parameter persistence records retained and changed values", ParameterPersistenceRecordsRetainedAndChangedValues),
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
    ushort? wordCount = null,
    bool bindRegister = true)
{
    var byteWidth = dataType is ParameterDataType.UInt8 or ParameterDataType.Int8 ? 1
        : dataType is ParameterDataType.UInt16 or ParameterDataType.Int16 ? 2
        : 4;
    var register = bindRegister
        ? new ParameterRegister(0x0207, wordCount ?? (ushort)Math.Max(1, byteWidth / 2))
        : null;

    return new ParameterDefinition(
        "test.parameter",
        dataType,
        byteOrder,
        scale,
        offset,
        range ?? (enumValues is null ? new ParameterRange(0m, 1000m) : null),
        enumValues,
        ParameterRisk.Standard,
        register);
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

static void DefinitionCopiesEnumMapping()
{
    var source = new Dictionary<decimal, long> { [0m] = 5, [1m] = 9 };
    var definition = Scalar(
        ParameterDataType.UInt8,
        ParameterByteOrder.None,
        range: null,
        enumValues: source,
        bindRegister: false);

    source[1m] = 10;
    Equal((long)9, definition.EnumValues![1m]);

    var mutableView = (IDictionary<decimal, long>)definition.EnumValues;
    try
    {
        mutableView[1m] = 10;
    }
    catch (NotSupportedException)
    {
        Equal((long)9, definition.EnumValues[1m]);
        return;
    }

    throw new InvalidOperationException("Enum mapping accepted mutation through IDictionary.");
}

static void DefinitionRejectsEightBitRegisterBinding()
{
    Throws<ParameterException>(
        () => Scalar(
            ParameterDataType.UInt8,
            ParameterByteOrder.None,
            bindRegister: true),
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
        enumValues: new Dictionary<decimal, long> { [0m] = 5, [1m] = 9 },
        bindRegister: false);

    Equal(new byte[] { 0x09 }, ParameterCodec.Encode(definition, 1m));
    Equal(1m, ParameterCodec.Decode(definition, new byte[] { 0x09 }));
}

static void EnumRejectsUnknownValue()
{
    var definition = Scalar(
        ParameterDataType.UInt8,
        ParameterByteOrder.None,
        range: null,
        enumValues: new Dictionary<decimal, long> { [0m] = 5, [1m] = 9 },
        bindRegister: false);

    Throws<ParameterException>(() => ParameterCodec.Encode(definition, 2m), "PARAMETER_VALUE_INVALID");
}

static void DecodeRejectsUnknownEnumAsDataInvalid()
{
    var definition = Scalar(
        ParameterDataType.UInt8,
        ParameterByteOrder.None,
        range: null,
        enumValues: new Dictionary<decimal, long> { [0m] = 5, [1m] = 9 },
        bindRegister: false);

    Throws<ParameterException>(() => ParameterCodec.Decode(definition, new byte[] { 0x08 }), "PARAMETER_DATA_INVALID");
}

static void DecodeRejectsRangeViolationAsDataInvalid()
{
    var definition = Scalar(range: new ParameterRange(0m, 10m));
    Throws<ParameterException>(() => ParameterCodec.Decode(definition, new byte[] { 0x00, 0x0B }), "PARAMETER_DATA_INVALID");
}

static void EncodeMapsDecimalSubtractionOverflow()
{
    var definition = Scalar(
        ParameterDataType.Int32,
        scale: 1m,
        offset: decimal.MinValue,
        range: new ParameterRange(decimal.MinValue, decimal.MaxValue),
        wordCount: 2);

    Throws<ParameterException>(() => ParameterCodec.Encode(definition, decimal.MaxValue), "PARAMETER_VALUE_INVALID");
}

static void EncodeMapsDecimalDivisionOverflow()
{
    var definition = Scalar(
        ParameterDataType.Int32,
        scale: 0.1m,
        range: new ParameterRange(decimal.MinValue, decimal.MaxValue),
        wordCount: 2);

    Throws<ParameterException>(() => ParameterCodec.Encode(definition, decimal.MaxValue), "PARAMETER_VALUE_INVALID");
}

static void DecodeMapsDecimalMultiplicationOverflow()
{
    var definition = Scalar(
        ParameterDataType.UInt32,
        scale: decimal.MaxValue,
        range: new ParameterRange(decimal.MinValue, decimal.MaxValue),
        wordCount: 2);

    Throws<ParameterException>(
        () => ParameterCodec.Decode(definition, new byte[] { 0x00, 0x00, 0x00, 0x02 }),
        "PARAMETER_DATA_INVALID");
}

static void DecodeMapsDecimalAdditionOverflow()
{
    var definition = Scalar(
        ParameterDataType.UInt16,
        scale: decimal.MaxValue,
        offset: decimal.MaxValue,
        range: new ParameterRange(decimal.MinValue, decimal.MaxValue));

    Throws<ParameterException>(
        () => ParameterCodec.Decode(definition, new byte[] { 0x00, 0x01 }),
        "PARAMETER_DATA_INVALID");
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

static void UInt32MaximumRoundTrips()
{
    var definition = Scalar(
        ParameterDataType.UInt32,
        ParameterByteOrder.BigEndian,
        range: new ParameterRange(0m, uint.MaxValue),
        wordCount: 2);

    Equal(new byte[] { 0xFF, 0xFF, 0xFF, 0xFF }, ParameterCodec.Encode(definition, uint.MaxValue));
    Equal((decimal)uint.MaxValue, ParameterCodec.Decode(definition, new byte[] { 0xFF, 0xFF, 0xFF, 0xFF }));
}

static void Int32MinimumRoundTrips()
{
    var definition = Scalar(
        ParameterDataType.Int32,
        ParameterByteOrder.BigEndian,
        range: new ParameterRange(int.MinValue, int.MaxValue),
        wordCount: 2);

    Equal(new byte[] { 0x80, 0x00, 0x00, 0x00 }, ParameterCodec.Encode(definition, int.MinValue));
    Equal((decimal)int.MinValue, ParameterCodec.Decode(definition, new byte[] { 0x80, 0x00, 0x00, 0x00 }));
}

static void Int32MaximumRoundTrips()
{
    var definition = Scalar(
        ParameterDataType.Int32,
        ParameterByteOrder.BigEndian,
        range: new ParameterRange(int.MinValue, int.MaxValue),
        wordCount: 2);

    Equal(new byte[] { 0x7F, 0xFF, 0xFF, 0xFF }, ParameterCodec.Encode(definition, int.MaxValue));
    Equal((decimal)int.MaxValue, ParameterCodec.Decode(definition, new byte[] { 0x7F, 0xFF, 0xFF, 0xFF }));
}

static void Int8MinimumRoundTrips()
{
    var definition = Scalar(
        ParameterDataType.Int8,
        ParameterByteOrder.None,
        range: new ParameterRange(sbyte.MinValue, sbyte.MaxValue),
        bindRegister: false);

    Equal(new byte[] { 0x80 }, ParameterCodec.Encode(definition, sbyte.MinValue));
    Equal((decimal)sbyte.MinValue, ParameterCodec.Decode(definition, new byte[] { 0x80 }));
}

static void Int8MaximumRoundTrips()
{
    var definition = Scalar(
        ParameterDataType.Int8,
        ParameterByteOrder.None,
        range: new ParameterRange(sbyte.MinValue, sbyte.MaxValue),
        bindRegister: false);

    Equal(new byte[] { 0x7F }, ParameterCodec.Encode(definition, sbyte.MaxValue));
    Equal((decimal)sbyte.MaxValue, ParameterCodec.Decode(definition, new byte[] { 0x7F }));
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

static void BuildReadAcceptsMaximumAtAddressBoundary()
{
    Equal(8, ModbusRtu.BuildRead(1, 0xFF83, 125).Length);
}

static void BuildReadRejectsCountAboveMaximum()
{
    Throws<ModbusException>(() => ModbusRtu.BuildRead(1, 0, 126), "MODBUS_REQUEST_INVALID");
}

static void BuildReadRejectsAddressRangeOverflow()
{
    Throws<ModbusException>(() => ModbusRtu.BuildRead(1, 0xFF84, 125), "MODBUS_REQUEST_INVALID");
}

static void BuildReadAcceptsMaximumSlave()
{
    Equal((byte)247, ModbusRtu.BuildRead(247, 0, 1)[0]);
}

static void BuildReadRejectsZeroSlave()
{
    Throws<ModbusException>(() => ModbusRtu.BuildRead(0, 0, 1), "MODBUS_REQUEST_INVALID");
}

static void BuildReadRejectsSlaveAboveMaximum()
{
    Throws<ModbusException>(() => ModbusRtu.BuildRead(248, 0, 1), "MODBUS_REQUEST_INVALID");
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

static void BuildWriteMultipleAcceptsMaximumAtAddressBoundary()
{
    var values = Enumerable.Repeat((ushort)0, 123).ToArray();
    Equal(253, ModbusRtu.BuildWriteMultiplePdu(247, 0xFF85, values).Length);
    Equal(255, ModbusRtu.BuildWriteMultiple(247, 0xFF85, values).Length);
}

static void BuildWriteMultipleRejectsCountAboveMaximum()
{
    var values = Enumerable.Repeat((ushort)0, 124).ToArray();
    Throws<ModbusException>(
        () => ModbusRtu.BuildWriteMultiplePdu(1, 0, values),
        "MODBUS_REQUEST_INVALID");
}

static void BuildWriteMultipleRejectsAddressRangeOverflow()
{
    var values = Enumerable.Repeat((ushort)0, 123).ToArray();
    Throws<ModbusException>(
        () => ModbusRtu.BuildWriteMultiple(1, 0xFF86, values),
        "MODBUS_REQUEST_INVALID");
}

static void BuildWriteMultipleRejectsZeroSlave()
{
    Throws<ModbusException>(
        () => ModbusRtu.BuildWriteMultiplePdu(0, 0, new ushort[] { 1 }),
        "MODBUS_REQUEST_INVALID");
}

static void BuildWriteMultipleRejectsSlaveAboveMaximum()
{
    Throws<ModbusException>(
        () => ModbusRtu.BuildWriteMultiplePdu(248, 0, new ushort[] { 1 }),
        "MODBUS_REQUEST_INVALID");
}

static void ReadContextDerivesExactByteCount()
{
    var context = ModbusRtu.CreateReadContext(1, 0x0207, 2);
    Equal(4, context.ExpectedDataByteCount);
}

static void ReadContextAcceptsMaximumDataBytes()
{
    var context = ModbusRtu.CreateReadContext(1, 0xFF83, 125);
    var data = new byte[250];
    var responseWithoutCrc = new byte[3 + data.Length];
    responseWithoutCrc[0] = 1;
    responseWithoutCrc[1] = 0x03;
    responseWithoutCrc[2] = 250;
    data.CopyTo(responseWithoutCrc, 3);

    var response = ModbusRtu.ParseResponse(AppendTestCrc(responseWithoutCrc), context);
    Equal(250, response.Data.Length);
}

static void ParseResponseReturnsReadData()
{
    var response = ModbusRtu.ParseResponse(
        Bytes("01 03 04 00 0A 01 F4 DA 26"),
        ModbusRtu.CreateReadContext(1, 0x0207, 2));

    Equal((byte)1, response.Slave);
    Equal((byte)0x03, response.Function);
    Equal(new byte[] { 0x00, 0x0A, 0x01, 0xF4 }, response.Data);
}

static void ParseResponseRejectsShortFrame()
{
    Throws<ModbusException>(
        () => ModbusRtu.ParseResponse(
            new byte[] { 0x01, 0x03, 0x00, 0x00 },
            ModbusRtu.CreateReadContext(1, 0, 1)),
        "MODBUS_FRAME_TOO_SHORT");
}

static void ParseResponseRejectsBadCrc()
{
    Throws<ModbusException>(
        () => ModbusRtu.ParseResponse(
            Bytes("01 03 02 00 0A 38 42"),
            ModbusRtu.CreateReadContext(1, 0, 1)),
        "MODBUS_CRC_INVALID");
}

static void ParseResponseRejectsWrongSlave()
{
    Throws<ModbusException>(
        () => ModbusRtu.ParseResponse(
            Bytes("02 03 02 00 01 3D 84"),
            ModbusRtu.CreateReadContext(1, 0, 1)),
        "MODBUS_SLAVE_MISMATCH");
}

static void ParseResponseRejectsWrongFunction()
{
    Throws<ModbusException>(
        () => ModbusRtu.ParseResponse(
            Bytes("01 04 02 00 01 78 F0"),
            ModbusRtu.CreateReadContext(1, 0, 1)),
        "MODBUS_FUNCTION_MISMATCH");
}

static void ParseResponseRejectsTruncatedByteCount()
{
    Throws<ModbusException>(
        () => ModbusRtu.ParseResponse(
            Bytes("01 03 04 00 0A D8 42"),
            ModbusRtu.CreateReadContext(1, 0, 2)),
        "MODBUS_BYTE_COUNT_INVALID");
}

static void ParseResponseRejectsUnexpectedByteCount()
{
    Throws<ModbusException>(
        () => ModbusRtu.ParseResponse(
            Bytes("01 03 02 00 0A 38 43"),
            ModbusRtu.CreateReadContext(1, 0, 2)),
        "MODBUS_BYTE_COUNT_INVALID");
}

static void ParseResponseRejectsZeroByteCount()
{
    Throws<ModbusException>(
        () => ModbusRtu.ParseResponse(
            Bytes("01 03 00 20 F0"),
            ModbusRtu.CreateReadContext(1, 0, 1)),
        "MODBUS_BYTE_COUNT_INVALID");
}

static void ParseResponseRejectsOddByteCount()
{
    Throws<ModbusException>(
        () => ModbusRtu.ParseResponse(
            Bytes("01 03 01 0A 70 4F"),
            ModbusRtu.CreateReadContext(1, 0, 1)),
        "MODBUS_BYTE_COUNT_INVALID");
}

static void ParseResponseReturnsWriteAcknowledgement()
{
    var response = ModbusRtu.ParseResponse(
        Bytes("01 10 02 07 00 01 B1 B0"),
        ModbusRtu.CreateWriteMultipleContext(1, 0x0207, 1));

    Equal(new byte[] { 0x02, 0x07, 0x00, 0x01 }, response.Data);
}

static void ParseResponseExposesExceptionCode()
{
    var error = Throws<ModbusException>(
        () => ModbusRtu.ParseResponse(
            Bytes("01 83 02 C0 F1"),
            ModbusRtu.CreateReadContext(1, 0, 1)),
        "MODBUS_EXCEPTION_RESPONSE");

    Equal((byte?)0x02, error.ExceptionCode);
}

static void ValidateWriteAcknowledgementReturnsResponse()
{
    var context = ModbusRtu.CreateWriteMultipleContext(1, 0x0207, 1);
    var response = ModbusRtu.ValidateWriteMultipleAcknowledgement(
        Bytes("01 10 02 07 00 01 B1 B0"),
        context);

    Equal(new byte[] { 0x02, 0x07, 0x00, 0x01 }, response.Data);
}

static void ValidateWriteAcknowledgementRejectsBadCrc()
{
    var context = ModbusRtu.CreateWriteMultipleContext(1, 0x0207, 1);
    Throws<ModbusException>(
        () => ModbusRtu.ValidateWriteMultipleAcknowledgement(
            Bytes("01 10 02 07 00 01 B1 B1"),
            context),
        "MODBUS_CRC_INVALID");
}

static void ValidateWriteAcknowledgementRejectsWrongLength()
{
    var context = ModbusRtu.CreateWriteMultipleContext(1, 0x0207, 1);
    Throws<ModbusException>(
        () => ModbusRtu.ValidateWriteMultipleAcknowledgement(
            AppendTestCrc(new byte[] { 0x01, 0x10, 0x02, 0x07, 0x00 }),
            context),
        "MODBUS_FRAME_LENGTH_INVALID");
}

static void ValidateWriteAcknowledgementRejectsWrongSlave()
{
    var context = ModbusRtu.CreateWriteMultipleContext(1, 0x0207, 1);
    Throws<ModbusException>(
        () => ModbusRtu.ValidateWriteMultipleAcknowledgement(
            Bytes("02 10 02 07 00 01 B1 83"),
            context),
        "MODBUS_SLAVE_MISMATCH");
}

static void ValidateWriteAcknowledgementRejectsWrongFunction()
{
    var context = ModbusRtu.CreateWriteMultipleContext(1, 0x0207, 1);
    Throws<ModbusException>(
        () => ModbusRtu.ValidateWriteMultipleAcknowledgement(
            Bytes("01 06 02 07 00 01 F8 73"),
            context),
        "MODBUS_FUNCTION_MISMATCH");
}

static void ValidateWriteAcknowledgementRejectsWrongAddress()
{
    var context = ModbusRtu.CreateWriteMultipleContext(1, 0x0207, 1);
    Throws<ModbusException>(
        () => ModbusRtu.ValidateWriteMultipleAcknowledgement(
            Bytes("01 10 02 08 00 01 81 B3"),
            context),
        "MODBUS_ACK_MISMATCH");
}

static void ValidateWriteAcknowledgementRejectsWrongCount()
{
    var context = ModbusRtu.CreateWriteMultipleContext(1, 0x0207, 1);
    Throws<ModbusException>(
        () => ModbusRtu.ValidateWriteMultipleAcknowledgement(
            Bytes("01 10 02 07 00 02 F1 B1"),
            context),
        "MODBUS_ACK_MISMATCH");
}

static void ValidateWriteAcknowledgementExposesException()
{
    var context = ModbusRtu.CreateWriteMultipleContext(1, 0x0207, 1);
    var error = Throws<ModbusException>(
        () => ModbusRtu.ValidateWriteMultipleAcknowledgement(
            Bytes("01 90 02 CD C1"),
            context),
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

static void SerialExchangeIgnoresUnmatchedResponses()
{
    var token = new SerialConnectionToken("COM7", 100, 4);
    var exchange = new SerialExchangeCoordinator(token);
    var pending = exchange.ExchangeAsync(
        token,
        new byte[] { 0x01, 0x03 },
        frame => frame.SequenceEqual(new byte[] { 0x01, 0x03, 0x02, 0x00, 0x2A }),
        TimeSpan.FromSeconds(1),
        CancellationToken.None,
        _ => Task.CompletedTask);

    exchange.PublishRx(token, new byte[] { 0x02, 0x03, 0x02, 0x00, 0x2A });
    exchange.PublishRx(token, new byte[] { 0x01, 0x03, 0x02, 0x00, 0x2A });
    Equal(new byte[] { 0x01, 0x03, 0x02, 0x00, 0x2A }, pending.GetAwaiter().GetResult());
}

static void SerialExchangeRejectsStaleGeneration()
{
    var token = new SerialConnectionToken("COM7", 100, 4);
    var exchange = new SerialExchangeCoordinator(token);
    var pending = exchange.ExchangeAsync(
        token,
        new byte[] { 0x01, 0x03 },
        _ => true,
        TimeSpan.FromMilliseconds(80),
        CancellationToken.None,
        _ => Task.CompletedTask);

    exchange.PublishRx(new SerialConnectionToken("COM7", 100, 3), new byte[] { 0x01, 0x03, 0x02, 0x00, 0x2A });
    Throws<SerialExchangeException>(() => pending.GetAwaiter().GetResult(), "SERIAL_EXCHANGE_TIMEOUT");
}

static void SerialExchangeCancelsAfterConnectionChanges()
{
    var token = new SerialConnectionToken("COM7", 100, 4);
    var exchange = new SerialExchangeCoordinator(token);
    var pending = exchange.ExchangeAsync(
        token,
        new byte[] { 0x01, 0x03 },
        _ => true,
        TimeSpan.FromSeconds(2),
        CancellationToken.None,
        _ => Task.CompletedTask);

    exchange.UpdateConnection(new SerialConnectionToken("COM8", 200, 5));
    Throws<SerialExchangeException>(() => pending.GetAwaiter().GetResult(), "SERIAL_CONNECTION_CHANGED");
}

static void SerialExchangeSerializesWrites()
{
    var token = new SerialConnectionToken("COM7", 100, 4);
    var exchange = new SerialExchangeCoordinator(token);
    var firstWriteStarted = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
    var releaseFirstWrite = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
    var secondWriteStarted = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);

    async Task Write(byte[] request)
    {
        if (request.SequenceEqual(new byte[] { 0x01 }))
        {
            firstWriteStarted.TrySetResult();
            await releaseFirstWrite.Task;
        }
        else
        {
            secondWriteStarted.TrySetResult();
        }
    }

    var first = exchange.ExchangeAsync(token, new byte[] { 0x01 }, frame => frame.SequenceEqual(new byte[] { 0xA1 }), TimeSpan.FromSeconds(1), CancellationToken.None, Write);
    firstWriteStarted.Task.GetAwaiter().GetResult();
    var second = exchange.ExchangeAsync(token, new byte[] { 0x02 }, frame => frame.SequenceEqual(new byte[] { 0xA2 }), TimeSpan.FromSeconds(1), CancellationToken.None, Write);
    var serialized = !secondWriteStarted.Task.Wait(TimeSpan.FromMilliseconds(80));

    exchange.PublishRx(token, new byte[] { 0xA1 });
    releaseFirstWrite.TrySetResult();
    secondWriteStarted.Task.WaitAsync(TimeSpan.FromSeconds(1)).GetAwaiter().GetResult();
    exchange.PublishRx(token, new byte[] { 0xA2 });
    Equal(new byte[] { 0xA1 }, first.GetAwaiter().GetResult());
    Equal(new byte[] { 0xA2 }, second.GetAwaiter().GetResult());
    if (!serialized) throw new Exception("第二个事务在第一个完成前提前写入");
}

static void SerialTransactionLeaseBlocksCompetingKinds()
{
    var token = new SerialConnectionToken("COM7", 100, 4);
    var coordinator = new SerialTransactionCoordinator(token);
    using var parameter = coordinator.AcquireAsync(
        token,
        SerialTransactionKind.Parameter,
        CancellationToken.None).GetAwaiter().GetResult();
    using var cancellation = new CancellationTokenSource(TimeSpan.FromMilliseconds(80));

    Throws<SerialExchangeException>(
        () => coordinator.AcquireAsync(
            token,
            SerialTransactionKind.Interactive,
            cancellation.Token).GetAwaiter().GetResult(),
        "SERIAL_EXCHANGE_CANCELLED");
}

static void SerialTransactionLeaseReleasesNextWaiter()
{
    var token = new SerialConnectionToken("COM7", 100, 4);
    var coordinator = new SerialTransactionCoordinator(token);
    var parameter = coordinator.AcquireAsync(
        token,
        SerialTransactionKind.Parameter,
        CancellationToken.None).GetAwaiter().GetResult();
    var interactive = coordinator.AcquireAsync(
        token,
        SerialTransactionKind.Interactive,
        CancellationToken.None);

    if (interactive.Wait(TimeSpan.FromMilliseconds(60)))
        throw new Exception("interactive lease entered while parameter lease was active");

    parameter.Dispose();
    using var acquired = interactive.WaitAsync(TimeSpan.FromSeconds(1)).GetAwaiter().GetResult();
    Equal(SerialTransactionKind.Interactive, acquired.Kind);
}

static void SerialTransactionLeaseRejectsChangedGeneration()
{
    var token = new SerialConnectionToken("COM7", 100, 4);
    var coordinator = new SerialTransactionCoordinator(token);
    using var parameter = coordinator.AcquireAsync(
        token,
        SerialTransactionKind.Parameter,
        CancellationToken.None).GetAwaiter().GetResult();
    var waiting = coordinator.AcquireAsync(
        token,
        SerialTransactionKind.Interactive,
        CancellationToken.None);

    coordinator.UpdateConnection(new SerialConnectionToken("COM7", 200, 5));
    parameter.Dispose();

    Throws<SerialExchangeException>(
        () => waiting.GetAwaiter().GetResult(),
        "SERIAL_CONNECTION_CHANGED");
}

static void ModbusStreamAssemblerJoinsFragmentedFrames()
{
    var assembler = new ModbusRtuStreamAssembler();
    Equal(0, assembler.Append(Bytes("AA 55 04 03 02")).Count);
    var frames = assembler.Append(Bytes("C0 19 E5 8E"));
    Equal(1, frames.Count);
    Equal(Bytes("04 03 02 C0 19 E5 8E"), frames[0]);
}

static void ModbusStreamAssemblerExtractsConcatenatedFrames()
{
    var assembler = new ModbusRtuStreamAssembler();
    var frames = assembler.Append(Bytes("04 03 A1 00 00 01 A7 A3 04 03 02 C0 19 E5 8E 04 10 A1 00 00 01 22 60"));
    Equal(3, frames.Count);
    Equal(Bytes("04 03 A1 00 00 01 A7 A3"), frames[0]);
    Equal(Bytes("04 03 02 C0 19 E5 8E"), frames[1]);
    Equal(Bytes("04 10 A1 00 00 01 22 60"), frames[2]);
}

static void TaiBitSpeedLimitReadReturnsLowByte()
{
    var token = new SerialConnectionToken("COM7", 100, 4);
    var exchange = new SerialExchangeCoordinator(token);
    var transaction = new TaiBitParameterTransaction(exchange, request =>
    {
        Equal(ModbusRtu.BuildRead(4, 0xA100, 1), request);
        exchange.PublishRx(token, ModbusFrame(0x04, 0x03, 0x02, 0xC0, 0x19));
        return Task.CompletedTask;
    });

    var snapshot = transaction.ReadSpeedLimitAsync(token, 4, CancellationToken.None).GetAwaiter().GetResult();
    Equal((ushort)0xC019, snapshot.RegisterValue);
    Equal((byte)25, snapshot.SpeedLimit);
}

static void TaiBitSpeedLimitWritePreservesHighByte()
{
    var token = new SerialConnectionToken("COM7", 100, 4);
    var exchange = new SerialExchangeCoordinator(token);
    var writes = new List<byte[]>();
    var step = 0;
    var transaction = new TaiBitParameterTransaction(exchange, request =>
    {
        writes.Add(request);
        step++;
        if (step == 1) exchange.PublishRx(token, ModbusFrame(0x04, 0x03, 0x02, 0xC0, 0x19));
        if (step == 2) exchange.PublishRx(token, ModbusFrame(0x04, 0x10, 0xA1, 0x00, 0x00, 0x01));
        if (step == 3) exchange.PublishRx(token, ModbusFrame(0x04, 0x03, 0x02, 0xC0, 0x1E));
        if (step == 4) exchange.PublishRx(token, ModbusFrame(0x04, 0x03, 0x02, 0xC0, 0x1E));
        if (step == 5) exchange.PublishRx(token, ModbusFrame(0x04, 0x03, 0x02, 0xC0, 0x1E));
        return Task.CompletedTask;
    }, observationDelay: TimeSpan.Zero);

    var result = transaction.WriteSpeedLimitAsync(token, 4, 30, CancellationToken.None).GetAwaiter().GetResult();
    Equal(true, result.Verified);
    Equal(false, result.Restored);
    Equal((ushort)0xC019, result.OriginalRegisterValue);
    Equal((ushort)0xC01E, result.AppliedRegisterValue);
    Equal("written-and-stable", result.Stability);
    Equal(3, result.ObservationReadbacks);
    Equal(ModbusRtu.BuildWriteMultiple(4, 0xA100, new ushort[] { 0xC01E }), writes[1]);
}

static void TaiBitSpeedLimitDetectsControllerOverwrite()
{
    var token = new SerialConnectionToken("COM7", 100, 4);
    var exchange = new SerialExchangeCoordinator(token);
    var step = 0;
    var transaction = new TaiBitParameterTransaction(exchange, request =>
    {
        step++;
        if (step == 1) exchange.PublishRx(token, ModbusFrame(0x04, 0x03, 0x02, 0xC0, 0x19));
        if (step == 2) exchange.PublishRx(token, ModbusFrame(0x04, 0x10, 0xA1, 0x00, 0x00, 0x01));
        if (step == 3) exchange.PublishRx(token, ModbusFrame(0x04, 0x03, 0x02, 0xC0, 0x1E));
        if (step == 4) exchange.PublishRx(token, ModbusFrame(0x04, 0x03, 0x02, 0xC0, 0x19));
        return Task.CompletedTask;
    }, observationDelay: TimeSpan.Zero);

    var error = Throws<ParameterTransactionException>(
        () => transaction.WriteSpeedLimitAsync(token, 4, 30, CancellationToken.None).GetAwaiter().GetResult(),
        "PARAMETER_OVERWRITTEN_BY_CONTROLLER");
    Equal(false, error.Restored);
    Equal(4, step);
}

static void TaiBitSpeedLimitMismatchRestoresOnce()
{
    var token = new SerialConnectionToken("COM7", 100, 4);
    var exchange = new SerialExchangeCoordinator(token);
    var writes = new List<byte[]>();
    var step = 0;
    var transaction = new TaiBitParameterTransaction(exchange, request =>
    {
        writes.Add(request);
        step++;
        if (step == 1) exchange.PublishRx(token, ModbusFrame(0x04, 0x03, 0x02, 0xC0, 0x19));
        if (step == 2) exchange.PublishRx(token, ModbusFrame(0x04, 0x10, 0xA1, 0x00, 0x00, 0x01));
        if (step == 3) exchange.PublishRx(token, ModbusFrame(0x04, 0x03, 0x02, 0xC0, 0x1B));
        if (step == 4) exchange.PublishRx(token, ModbusFrame(0x04, 0x10, 0xA1, 0x00, 0x00, 0x01));
        return Task.CompletedTask;
    });

    var error = Throws<ParameterTransactionException>(
        () => transaction.WriteSpeedLimitAsync(token, 4, 30, CancellationToken.None).GetAwaiter().GetResult(),
        "PARAMETER_VERIFY_MISMATCH_RESTORED");
    Equal(true, error.Restored);
    Equal(4, writes.Count);
    Equal(ModbusRtu.BuildWriteMultiple(4, 0xA100, new ushort[] { 0xC019 }), writes[3]);
}

static void GenericModbusScalarPreservesUnrelatedBits()
{
    var token = new SerialConnectionToken("COM8", 200, 9);
    var exchange = new SerialExchangeCoordinator(token);
    var writes = new List<byte[]>();
    var step = 0;
    var transaction = new ModbusScalarParameterTransaction(exchange, request =>
    {
        writes.Add(request);
        step++;
        if (step == 1) exchange.PublishRx(token, ModbusFrame(0x01, 0x03, 0x02, 0x12, 0x34));
        if (step == 2) exchange.PublishRx(token, ModbusFrame(0x01, 0x10, 0x02, 0x06, 0x00, 0x01));
        if (step >= 3) exchange.PublishRx(token, ModbusFrame(0x01, 0x03, 0x02, 0x48, 0x34));
        return Task.CompletedTask;
    }, observationReadCount: 2, observationDelay: TimeSpan.Zero);

    var binding = new ModbusScalarBinding(0x0206, 0xFF00, 8, 1m, 0m, 0m, 255m);
    var result = transaction.WriteAsync(token, 0x01, binding, 72m, CancellationToken.None).GetAwaiter().GetResult();
    Equal((ushort)0x1234, result.OriginalRegisterValue);
    Equal((ushort)0x4834, result.AppliedRegisterValue);
    Equal(72m, result.Value);
    Equal(ModbusRtu.BuildWriteMultiple(1, 0x0206, new ushort[] { 0x4834 }), writes[1]);
}

static void GenericModbusScalarMismatchRestoresOriginal()
{
    var token = new SerialConnectionToken("COM8", 200, 9);
    var exchange = new SerialExchangeCoordinator(token);
    var writes = new List<byte[]>();
    var step = 0;
    var transaction = new ModbusScalarParameterTransaction(exchange, request =>
    {
        writes.Add(request);
        step++;
        if (step == 1) exchange.PublishRx(token, ModbusFrame(0x01, 0x03, 0x02, 0x00, 0x05));
        if (step == 2) exchange.PublishRx(token, ModbusFrame(0x01, 0x10, 0x01, 0x18, 0x00, 0x01));
        if (step == 3) exchange.PublishRx(token, ModbusFrame(0x01, 0x03, 0x02, 0x00, 0x07));
        if (step == 4) exchange.PublishRx(token, ModbusFrame(0x01, 0x10, 0x01, 0x18, 0x00, 0x01));
        return Task.CompletedTask;
    });

    var binding = new ModbusScalarBinding(0x0118, 0xFFFF, 0, 1m, 0m, 0m, 9m);
    var error = Throws<ParameterTransactionException>(
        () => transaction.WriteAsync(token, 1, binding, 9m, CancellationToken.None).GetAwaiter().GetResult(),
        "PARAMETER_VERIFY_MISMATCH_RESTORED");
    Equal(true, error.Restored);
    Equal(ModbusRtu.BuildWriteMultiple(1, 0x0118, new ushort[] { 0x0005 }), writes[3]);
}

static void GenericModbusScalarRejectsOffStepValue()
{
    var token = new SerialConnectionToken("COM8", 200, 9);
    var exchange = new SerialExchangeCoordinator(token);
    var transaction = new ModbusScalarParameterTransaction(exchange, _ => Task.CompletedTask);
    var binding = new ModbusScalarBinding(0xA315, 0x00FF, 0, 1m, 0m, 0m, 40m, 5m);

    Throws<ParameterTransactionException>(
        () => transaction.WriteAsync(token, 4, binding, 7m, CancellationToken.None).GetAwaiter().GetResult(),
        "PARAMETER_VALUE_INVALID");
}

static void XiaoAnParameterFrameAndAck()
{
    var frame = ParameterCommandCodec.BuildXiaoAn(0x10, 0x12, new byte[] { 80 });
    Equal(Bytes("AA 55 10 12 01 50 73"), frame);
    Equal(true, ParameterCommandCodec.IsXiaoAnAcknowledgement(Bytes("AA 55 10 12 04 00 00 00 00 26"), 0x10, 0x12));
    Equal(false, ParameterCommandCodec.IsXiaoAnAcknowledgement(Bytes("AA 55 10 12 04 00 00 00 01 27"), 0x10, 0x12));
    Equal(false, ParameterCommandCodec.IsXiaoAnAcknowledgement(Bytes("AA 55 10 12 01 00 23"), 0x10, 0x12));
}

static void OmiParameterFrameAndAck()
{
    var frame = ParameterCommandCodec.BuildOmi(0x15, new byte[] { 25 });
    Equal(Bytes("5A 15 01 19 2F"), frame);
    Equal(true, ParameterCommandCodec.IsOmiAcknowledgement(Bytes("5A 15 00 15"), 0x15));
    Equal(false, ParameterCommandCodec.IsOmiAcknowledgement(Bytes("5A 16 00 16"), 0x15));
}

static void ParameterCatalogCoversFourProtocols()
{
    var xa = ParameterExecutionCatalog.For("xa", "XA-L");
    var tb = ParameterExecutionCatalog.For("tb", "TB-110");
    var om = ParameterExecutionCatalog.For("om", "OM");
    var aio = ParameterExecutionCatalog.For("aio", "IG-G");
    Equal(true, xa.Any(item => item.Id == "XL17" && item.Mode == ParameterExecutionMode.XiaoAnCommand && !item.ReadAvailable));
    Equal(true, tb.Count >= 18);
    Equal(true, tb.All(item => item.ValidationEnabled));
    Equal(false, xa.Any(item => item.ValidationEnabled));
    Equal(false, om.Any(item => item.ValidationEnabled));
    Equal(false, aio.Any(item => item.ValidationEnabled));
    Equal(true, tb.Any(item => item.Id == "TB-A300-RIDE" && item.Register == 0xA300 && item.Mask == 0x0100 && item.Shift == 8));
    Equal(true, tb.Any(item => item.Id == "TB-A300-LOCK" && item.Register == 0xA300 && item.Mask == 0x0200 && item.Shift == 9));
    Equal(true, tb.Any(item => item.Id == "TB-A300-SPEED" && item.Register == 0xA300 && item.Mask == 0x00FF && item.Minimum == 0 && item.Maximum == 60));
    Equal(true, tb.Any(item => item.Id == "TB-A315-CURRENT-LIMIT" && item.Register == 0xA315 && item.Mask == 0x00FF && item.Step == 1 && !item.HardwareVerified && !item.ProductionEnabled));
    Equal(true, tb.Any(item => item.Id == "TB-A316-START-MODE" && item.Register == 0xA316 && item.Mask == 0x0001 && item.HardwareVerified && item.ProductionEnabled));
    Equal(true, tb.Any(item => item.Id == "TB-A316-TCS" && item.Register == 0xA316 && item.Mask == 0x0100 && !item.HardwareVerified && !item.ProductionEnabled));
    Equal(true, tb.Any(item => item.Id == "TB-A317-LOW-VOLTAGE" && item.Register == 0xA317 && item.Scale == 0.1m && !item.HardwareVerified && !item.ProductionEnabled));
    Equal(true, tb.Any(item => item.Id == "TB-A100-WORK-MODE" && item.Register == 0xA100 && item.Mask == 0xC000 && item.Shift == 14));
    Equal(true, tb.Any(item => item.Id == "TB-A100-SPEED" && item.Register == 0xA100 && item.Mask == 0x00FF));
    Equal(true, tb.Any(item => item.Id == "TB-A110-MOTOR-MODE" && item.Register == 0xA110 && item.Mask == 0x8000 && item.Shift == 15));
    Equal(true, tb.Any(item => item.Id == "TB-A111-OVERWEIGHT-THRESHOLD" && item.Register == 0xA111 && item.Mask == 0xFF00 && item.Shift == 8));
    Equal(true, tb.Any(item => item.Id == "TB-A315-RATED-VOLTAGE" && item.Register == 0xA315 && item.Mask == 0xFF00 && item.Shift == 8));
    Equal(true, tb.Any(item => item.Id == "TB-A329-HARD-START-THRESHOLD" && item.Register == 0xA329 && item.Mask == 0xFF00 && item.Shift == 8));
    Equal(true, tb.Any(item => item.Id == "TB-A32A-DOWNHILL-SPEED" && item.Register == 0xA32A && item.Mask == 0x00FF));
    Equal(false, tb.Any(item => item.Register is 0xA102 or 0xA30F));
    Equal(false, tb.Any(item => item.Register == 0xA10D));
    Equal(true, om.Any(item => item.Id == "OM-SPEED-MODE" && item.Command == 0x11 && !item.ReadAvailable));
    Equal(true, aio.Any(item => item.Id == "IG15" && item.Register == 0x0111 && item.ReadAvailable));
    Equal(true, ParameterExecutionCatalog.For("aio", "IG-T").Any(item => item.Id == "IT18"));
    Equal(true, ParameterExecutionCatalog.For("aio", "IG-H").Any(item => item.Id == "IH18"));
}

static void CommandStreamAssemblerJoinsFrames()
{
    var assembler = new ParameterCommandStreamAssembler();
    Equal(0, assembler.Append(Bytes("AA 55 10 12")).Count);
    var xa = assembler.Append(Bytes("01 00 23 5A 15"));
    Equal(1, xa.Count);
    Equal(Bytes("AA 55 10 12 01 00 23"), xa[0]);
    var om = assembler.Append(Bytes("00 15"));
    Equal(1, om.Count);
    Equal(Bytes("5A 15 00 15"), om[0]);
}
static void ParameterPersistenceRequiresLaterGeneration()
{
    var store = new ParameterVerificationStore();
    store.RecordStableWrite(new ParameterVerificationRecord(
        "tb",
        "TB-110",
        "T11003",
        "COM7",
        4,
        30,
        25));

    Throws<ParameterTransactionException>(
        () => store.Verify("tb", "TB-110", "T11003", "COM7", 4, 30),
        "PARAMETER_PERSISTENCE_NOT_VERIFIED");
}

static void ParameterPersistenceRecordsRetainedAndChangedValues()
{
    var store = new ParameterVerificationStore();
    store.RecordStableWrite(new ParameterVerificationRecord(
        "tb",
        "TB-110",
        "T11003",
        "COM7",
        4,
        30,
        25));

    var retained = store.Verify("tb", "TB-110", "T11003", "COM7", 5, 30);
    Equal("persisted-after-power-cycle", retained.State);
    Equal((byte)30, retained.ActualValue);

    store.RecordStableWrite(new ParameterVerificationRecord(
        "tb",
        "TB-110",
        "T11003",
        "COM7",
        5,
        35,
        30));
    var changed = store.Verify("tb", "TB-110", "T11003", "COM7", 6, 30);
    Equal("volatile-or-overwritten", changed.State);
    Equal((byte)30, changed.ActualValue);
}

static byte[] ModbusFrame(params byte[] body)
{
    var result = new byte[body.Length + 2];
    body.CopyTo(result, 0);
    var crc = ModbusRtu.ComputeCrc(body);
    result[^2] = (byte)crc;
    result[^1] = (byte)(crc >> 8);
    return result;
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
            SerialExchangeException serial => serial.Code,
            ParameterTransactionException transaction => transaction.Code,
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

static byte[] AppendTestCrc(byte[] bytes)
{
    var frame = new byte[bytes.Length + 2];
    bytes.CopyTo(frame, 0);
    var crc = ModbusRtu.ComputeCrc(bytes);
    frame[^2] = (byte)crc;
    frame[^1] = (byte)(crc >> 8);
    return frame;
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
