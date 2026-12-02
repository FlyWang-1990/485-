# LINKBUS Serial Bridge Contract

The browser UI does not guess controller write or upgrade frames. A desktop host must expose `globalThis.LinkbusSerialBridge` after opening and validating a real serial connection.

```js
globalThis.LinkbusSerialBridge = {
  getState() {
    return {
      connected: true,
      identityMatched: true,
      powerStable: true,
      upgradeAllowed: true,
      device: { manufacturer: '...', model: '...', hardware: '...', serialNumber: '...', firmware: '...' }
    };
  },

  async writeParameters({ protocol, profile, changes, verifyReadback }) {
    // Build frames from the verified protocol implementation, send them,
    // then read every value back and compare the engineering values.
    return { verified: true, message: '写入及回读验证通过' };
  },

  async upgradeFirmware({ protocol, profile, file, deviceBefore, definitions, onProgress }) {
    // Validate file and identity, enter boot mode, erase, transfer with
    // timeout/retry, verify the complete image, run APP and read version back.
    onProgress({ percent: 50, message: '正在传输固件' });
    return {
      verified: true,
      message: '升级及版本回读验证通过',
      deviceAfter: {
        manufacturer: '...', manufacturerCode: '...', model: '...', hardware: '...',
        protocolVersion: '...', softwareVersion: '...', serialNumber: '...'
      }
    };
  }
};
```

## Required host guarantees

- Read device identity from the controller; never trust an operator selection alone.
- Provide a stable `serialNumber`, `sn` or device `id`; batch mode uses it to prevent burning the same controller twice.
- Set `identityMatched=true` only after manufacturer, model, hardware revision and Profile match.
- Set `powerStable=true` only after the host has verified stable controller supply voltage.
- Set `upgradeAllowed=true` only when the controller is idle and its current state permits firmware upgrade.
- Execute only definitions marked `source-confirmed`, `hardware=实机已验证` and `productionEnabled=true`.
- Parameter writes require write-before-read and write-after-read comparison.
- Firmware transfer requires timeout, retry, cancellation, disconnect detection and recovery logging.
- `deviceBefore` is the controller identity/version snapshot read immediately before upgrade. Return `deviceAfter` only after reconnecting and reading the identity/version back from the controller; do not construct it from the selected file or operator input.
- On upgrade failure, throw an `Error` with a human-readable `message`, stable `code`, failed `phase`, and actionable `recommendation` when known. The UI displays these fields and retains the original detail in the batch log.
- BOOT, erase, reset and drive-control operations require an isolated test device and explicit confirmation.
