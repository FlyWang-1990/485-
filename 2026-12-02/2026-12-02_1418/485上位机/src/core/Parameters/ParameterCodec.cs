namespace Linkbus.ProtocolCore.Parameters;

public static class ParameterCodec
{
    public static byte[] Encode(ParameterDefinition definition, decimal engineeringValue)
    {
        ArgumentNullException.ThrowIfNull(definition);
        ValidateEngineeringRange(definition, engineeringValue);

        long rawValue;
        if (definition.EnumValues is not null)
        {
            if (!definition.EnumValues.TryGetValue(engineeringValue, out rawValue))
            {
                throw ValueInvalid(definition, engineeringValue);
            }
        }
        else
        {
            try
            {
                var rawDecimal = (engineeringValue - definition.Offset) / definition.Scale;
                if (decimal.Truncate(rawDecimal) != rawDecimal)
                {
                    throw ValueInvalid(definition, engineeringValue);
                }

                rawValue = checked((long)rawDecimal);
            }
            catch (OverflowException)
            {
                throw ValueInvalid(definition, engineeringValue);
            }
        }

        ValidateRawRange(definition, rawValue, engineeringValue);
        return WriteInteger(definition, rawValue);
    }

    public static decimal Decode(ParameterDefinition definition, ReadOnlySpan<byte> encodedValue)
    {
        ArgumentNullException.ThrowIfNull(definition);
        if (encodedValue.Length != definition.ByteWidth)
        {
            throw new ParameterException(
                "PARAMETER_DATA_INVALID",
                $"Parameter {definition.Id} requires exactly {definition.ByteWidth} encoded bytes.");
        }

        var rawValue = ReadInteger(definition, encodedValue);
        if (definition.EnumValues is not null)
        {
            foreach (var pair in definition.EnumValues)
            {
                if (pair.Value == rawValue)
                {
                    return pair.Key;
                }
            }

            throw new ParameterException(
                "PARAMETER_DATA_INVALID",
                $"Raw value {rawValue} is not defined for enum parameter {definition.Id}.");
        }

        try
        {
            var engineeringValue = rawValue * definition.Scale + definition.Offset;
            ValidateDecodedEngineeringRange(definition, engineeringValue);
            return engineeringValue;
        }
        catch (OverflowException)
        {
            throw DataInvalid(definition, "Decoded engineering value overflowed decimal arithmetic.");
        }
    }

    private static void ValidateEngineeringRange(ParameterDefinition definition, decimal engineeringValue)
    {
        if (definition.Range is not null
            && (engineeringValue < definition.Range.Minimum || engineeringValue > definition.Range.Maximum))
        {
            throw ValueInvalid(definition, engineeringValue);
        }
    }

    private static void ValidateRawRange(
        ParameterDefinition definition,
        long rawValue,
        decimal engineeringValue)
    {
        if (!ParameterDefinition.IsRawValueValid(definition.DataType, rawValue))
        {
            throw ValueInvalid(definition, engineeringValue);
        }
    }

    private static void ValidateDecodedEngineeringRange(
        ParameterDefinition definition,
        decimal engineeringValue)
    {
        if (definition.Range is not null
            && (engineeringValue < definition.Range.Minimum || engineeringValue > definition.Range.Maximum))
        {
            throw DataInvalid(
                definition,
                $"Decoded engineering value {engineeringValue} is outside the declared range.");
        }
    }

    private static byte[] WriteInteger(ParameterDefinition definition, long rawValue)
    {
        var result = new byte[definition.ByteWidth];
        var bits = definition.DataType switch
        {
            ParameterDataType.UInt8 => (ulong)rawValue,
            ParameterDataType.Int8 => unchecked((byte)(sbyte)rawValue),
            ParameterDataType.UInt16 => (ulong)rawValue,
            ParameterDataType.Int16 => unchecked((ushort)(short)rawValue),
            ParameterDataType.UInt32 => (ulong)rawValue,
            ParameterDataType.Int32 => unchecked((uint)(int)rawValue),
            _ => throw new ArgumentOutOfRangeException(nameof(definition)),
        };

        for (var index = 0; index < result.Length; index++)
        {
            var shiftIndex = definition.ByteOrder == ParameterByteOrder.LittleEndian
                ? index
                : result.Length - 1 - index;
            result[index] = (byte)(bits >> (shiftIndex * 8));
        }

        return result;
    }

    private static long ReadInteger(ParameterDefinition definition, ReadOnlySpan<byte> encodedValue)
    {
        ulong bits = 0;
        for (var index = 0; index < encodedValue.Length; index++)
        {
            var sourceIndex = definition.ByteOrder == ParameterByteOrder.LittleEndian
                ? encodedValue.Length - 1 - index
                : index;
            bits = (bits << 8) | encodedValue[sourceIndex];
        }

        return definition.DataType switch
        {
            ParameterDataType.UInt8 => (byte)bits,
            ParameterDataType.Int8 => unchecked((sbyte)(byte)bits),
            ParameterDataType.UInt16 => (ushort)bits,
            ParameterDataType.Int16 => unchecked((short)(ushort)bits),
            ParameterDataType.UInt32 => (uint)bits,
            ParameterDataType.Int32 => unchecked((int)(uint)bits),
            _ => throw new ArgumentOutOfRangeException(nameof(definition)),
        };
    }

    private static ParameterException ValueInvalid(
        ParameterDefinition definition,
        decimal engineeringValue)
    {
        return new ParameterException(
            "PARAMETER_VALUE_INVALID",
            $"Engineering value {engineeringValue} cannot be encoded for parameter {definition.Id}.");
    }

    private static ParameterException DataInvalid(ParameterDefinition definition, string reason)
    {
        return new ParameterException(
            "PARAMETER_DATA_INVALID",
            $"Device data for parameter {definition.Id} is invalid. {reason}");
    }
}
