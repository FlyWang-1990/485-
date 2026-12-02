### Task 2: Implement Parameter and Modbus Pure Core

**Files:**
- Create: `D:/ChatGPT/485上位机/src/core/Linkbus.ProtocolCore.csproj`
- Create: `D:/ChatGPT/485上位机/src/core/Parameters/ParameterDefinition.cs`
- Create: `D:/ChatGPT/485上位机/src/core/Parameters/ParameterCodec.cs`
- Create: `D:/ChatGPT/485上位机/src/core/Modbus/ModbusRtu.cs`
- Create: `D:/ChatGPT/485上位机/tests/core/Linkbus.ProtocolCore.Tests.csproj`
- Create: `D:/ChatGPT/485上位机/tests/core/Program.cs`

**Interfaces:**
- Produces: `ParameterCodec.Encode(ParameterDefinition, decimal)`, `Decode(...)`, `ModbusRtu.BuildRead`, `BuildWriteMultiple`, `ParseResponse`.

- [ ] **Step 1: Write failing core tests**

```csharp
Equal(new byte[] { 0x01, 0xF4 }, ParameterCodec.Encode(voltage01V, 50.0m));
Throws<ParameterException>(() => ParameterCodec.Encode(voltage01V, 5000m), "PARAMETER_VALUE_INVALID");
Equal("01 10 02 07 00 01", Hex(ModbusRtu.BuildWriteMultiplePdu(1, 0x0207, new ushort[] { 500 })));
```

Add tests for negative offset, enum, big-endian words, overflow, invalid scale, CRC, exception response, and mismatched acknowledgement.

- [ ] **Step 2: Verify RED**

Run: `dotnet run --project tests/core/Linkbus.ProtocolCore.Tests.csproj`

- [ ] **Step 3: Implement minimal pure core**

Use explicit decimal math and checked integer conversion. Return stable error codes through `ParameterException.Code`.

- [ ] **Step 4: Verify GREEN**

Run: `dotnet run --project tests/core/Linkbus.ProtocolCore.Tests.csproj`

Expected: console prints all parameter/Modbus cases as PASS.
