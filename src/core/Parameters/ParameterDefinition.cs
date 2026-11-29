namespace Linkbus.ProtocolCore.Parameters;

public enum ParameterDataType
{
    UInt8,
    Int8,
    UInt16,
    Int16,
    UInt32,
    Int32,
}

public enum ParameterByteOrder
{
    None,
    BigEndian,
    LittleEndian,
}

public enum ParameterRisk
{
    Standard,
    High,
}

public sealed record ParameterRange(decimal Minimum, decimal Maximum);

public sealed record ParameterRegister(ushort Address, ushort WordCount);

public sealed class ParameterDefinition
{
    public ParameterDefinition(
        string id,
        ParameterDataType dataType,
        ParameterByteOrder byteOrder,
        decimal scale,
        decimal offset,
        ParameterRange? range,
        IReadOnlyDictionary<decimal, long>? enumValues,
        ParameterRisk risk,
        ParameterRegister register)
    {
        var byteWidth = GetByteWidth(dataType);
        if (string.IsNullOrWhiteSpace(id)
            || scale <= 0m
            || register.WordCount == 0
            || register.WordCount != (byteWidth + 1) / 2
            || (byteWidth > 1 && byteOrder == ParameterByteOrder.None)
            || (range is null && (enumValues is null || enumValues.Count == 0))
            || (range is not null && range.Minimum > range.Maximum)
            || (enumValues is not null && enumValues.Values.Distinct().Count() != enumValues.Count)
            || (enumValues is not null && enumValues.Values.Any(value => !IsRawValueValid(dataType, value))))
        {
            throw new ParameterException(
                "PARAMETER_DEFINITION_INCOMPLETE",
                "The parameter definition does not contain a complete scalar encoding contract.");
        }

        Id = id;
        DataType = dataType;
        ByteOrder = byteOrder;
        Scale = scale;
        Offset = offset;
        Range = range;
        EnumValues = enumValues is null
            ? null
            : new Dictionary<decimal, long>(enumValues);
        Risk = risk;
        Register = register;
    }

    public string Id { get; }

    public ParameterDataType DataType { get; }

    public ParameterByteOrder ByteOrder { get; }

    public decimal Scale { get; }

    public decimal Offset { get; }

    public ParameterRange? Range { get; }

    public IReadOnlyDictionary<decimal, long>? EnumValues { get; }

    public ParameterRisk Risk { get; }

    public ParameterRegister Register { get; }

    public int ByteWidth => GetByteWidth(DataType);

    private static int GetByteWidth(ParameterDataType dataType)
    {
        return dataType switch
        {
            ParameterDataType.UInt8 or ParameterDataType.Int8 => 1,
            ParameterDataType.UInt16 or ParameterDataType.Int16 => 2,
            ParameterDataType.UInt32 or ParameterDataType.Int32 => 4,
            _ => throw new ArgumentOutOfRangeException(nameof(dataType)),
        };
    }

    internal static bool IsRawValueValid(ParameterDataType dataType, long rawValue)
    {
        return dataType switch
        {
            ParameterDataType.UInt8 => rawValue is >= byte.MinValue and <= byte.MaxValue,
            ParameterDataType.Int8 => rawValue is >= sbyte.MinValue and <= sbyte.MaxValue,
            ParameterDataType.UInt16 => rawValue is >= ushort.MinValue and <= ushort.MaxValue,
            ParameterDataType.Int16 => rawValue is >= short.MinValue and <= short.MaxValue,
            ParameterDataType.UInt32 => rawValue is >= uint.MinValue and <= uint.MaxValue,
            ParameterDataType.Int32 => rawValue is >= int.MinValue and <= int.MaxValue,
            _ => false,
        };
    }
}

public sealed class ParameterException : Exception
{
    public ParameterException(string code, string message)
        : base(message)
    {
        Code = code;
    }

    public string Code { get; }
}
