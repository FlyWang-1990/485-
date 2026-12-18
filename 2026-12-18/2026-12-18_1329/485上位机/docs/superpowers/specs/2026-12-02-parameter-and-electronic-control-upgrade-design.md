# Production Parameter Transactions and Electronic-Control Upgrade Design

Date: 2026-12-02
Status: recommended architecture approved by the user
Scope: TaiBit parameter writes; TaiBit, XiaoAn, and integrated-controller electronic-control upgrades; OMI upgrade remains out of scope

## Completion criteria

Parameter modification is complete only when the host reads the real current value, writes the target, validates the device acknowledgement, verifies repeated readback, detects an external controller overwriting the value, and records a separate power-cycle persistence result.

Electronic-control upgrade is complete only when the host validates the firmware, enters the bootloader, sends image metadata, performs required erase/preparation, transfers acknowledged chunks with retries, validates the complete image, starts the application, reconnects, and reads the new version.

A clickable button, successful serial write, simulated progress, or injected browser response is not completion evidence.

## Confirmed root causes

The current TB-110 code implements an `A100.lo` read-modify-write-readback transaction, but the vehicle controller continuously transmits Modbus requests. The application is therefore a second master with collision risk. `SerialHost.Write` waits for an RX-idle window but does not reserve the full request/response transaction. One immediate readback also cannot detect a value overwritten shortly afterward by the vehicle controller.

The current desktop upgrade API deliberately returns `UPGRADE_NOT_RELEASED` or `UPGRADE_PROTOCOL_INCOMPLETE` and transmits no upgrade bytes. The frontend is presentation only.

The old WinForms source supplies protocol evidence for three-attempt retries, stage timeouts, firmware metadata validation, checksums, block acknowledgements, failure codes, and TaiBit `0x45`, XiaoAn `AA 55 10 1A/1B/1C`, and Modbus `0x0305/030B/030C/030D` paths. Its shared state, fixed sleeps, timer polling, and buffer discards must not be copied.

## Shared serial transaction coordinator

Add one process-wide `SerialTransactionCoordinator` with `Monitor`, `Interactive`, `Parameter`, and `FirmwareUpgrade` lease modes.

- Parameter and upgrade leases pause all application-originated polling and ordinary writes.
- External vehicle-controller traffic cannot be paused, so requests still wait for an idle window and record contention evidence.
- Match responses by connection token, slave/target, function or command, register or block number, and checksum.
- Connection-generation changes cancel the transaction immediately.
- Every success and failure path releases the lease.

## Reliable parameter transaction

The service accepts only host-registered executable definitions. The first production candidate remains TB-110 `T11003 / A100.lo / slave 0x04`.

```text
acquire Parameter lease
-> observe target slave
-> read complete A100 and save the original 16-bit value
-> replace only the low byte
-> wait for an idle window and send Modbus 0x10
-> validate slave, function, address, count, and CRC
-> perform immediate readback
-> repeat readback during an overwrite-observation window
-> return stable verification or external-controller overwrite
```

If immediate readback differs, restore the original full register once. If immediate readback matches but a later read differs, return `PARAMETER_OVERWRITTEN_BY_CONTROLLER`; never show success.

Persistence is tracked separately as `written-and-stable`, `persisted-after-power-cycle`, or `volatile-or-overwritten`. Power cycling is operator-driven and is never automated.

## Upgrade architecture

`FirmwareUpgradeService` owns the common state machine. Protocol bytes and response parsing live behind `IFirmwareUpgradeProtocol` methods for firmware validation, boot entry, image information, erase, chunks, final verification, application start, and version readback.

Adapters:

- `TaiBit45UpgradeProtocol`
- `XiaoAnLocalUpgradeProtocol`
- `IntegratedModbusUpgradeProtocol`
- No OMI adapter

## Protocol evidence and hard gates

TaiBit old-source evidence confirms enter-upgrade key `0x01`, image information key `0x13`, image data key `0x15`, block acknowledgement key `0x16`, status/failure key `0x14`, and 240-byte chunks. Length-field width must be selected by target profile.

XiaoAn old-source evidence confirms start `AA 55 10 1A`, data `AA 55 10 1B`, finalize `AA 55 10 1C`, blocks starting at one, 240-byte chunks, additive frame checksum, and CRC16-XMODEM final verification. The legacy electronic-control `+100` target/version behavior remains bench-only until successful-log replay and hardware confirmation.

The integrated-controller PDF dated 2026-04-15 confirms 115200 8N1, metadata at `0305/0306/0308`, separate boot/erase/run commands at `030A/030B/030C`, and `030D` packets containing a two-byte block number plus 228 data bytes. The old program instead uses 240-byte Modbus blocks. The current-PDF profile therefore uses 228 bytes; the legacy 240-byte behavior is a separate profile and is never auto-selected. Trigger values, CRC32 parameters, and MCU1/MCU2 mapping require successful-log or bench evidence before any boot command is sent.

## Firmware validation

The host reads the complete file and validates length, four-byte alignment for the legacy format, initial stack pointer, reset vector, device code and complement, protocol code and complement, and connected-device compatibility. It records SHA-256, CRC32, CRC16-MODBUS, and CRC16-XMODEM; each adapter uses only its specified checksum. Filename and operator selection never substitute for image metadata or device identity.

## Upgrade state machine

```text
idle -> preflight -> acquire exclusive lease -> validate identity
-> validate firmware -> switch baud/reconnect when required
-> enter boot -> send image information -> erase when required
-> transfer chunks -> finalize/verify -> run application
-> reconnect application -> read version -> complete
```

Each stage has an exact matcher, a stage-specific timeout, and at most three attempts. A retry repeats only the current stage or current block. Progress is `confirmedChunks / totalChunks`; sent but unacknowledged chunks do not advance it.

Success requires all chunks acknowledged, complete-image verification, application start, application reconnection, matching identity, and expected version readback.

## Stable errors

Parameter errors include `PARAMETER_BUS_BUSY`, `PARAMETER_RESPONSE_TIMEOUT`, `PARAMETER_ACK_MISMATCH`, `PARAMETER_READBACK_MISMATCH`, `PARAMETER_RESTORE_FAILED`, `PARAMETER_OVERWRITTEN_BY_CONTROLLER`, `PARAMETER_PERSISTENCE_NOT_VERIFIED`, and `SERIAL_CONNECTION_CHANGED`.

Upgrade errors include `UPGRADE_PROTOCOL_INCOMPLETE`, `UPGRADE_TARGET_UNCONFIRMED`, `FIRMWARE_FILE_INVALID`, `FIRMWARE_DEVICE_MISMATCH`, `BOOT_ENTRY_TIMEOUT`, `IMAGE_INFO_REJECTED`, `ERASE_FAILED`, `CHUNK_TIMEOUT`, `CHUNK_ACK_MISMATCH`, `IMAGE_CHECKSUM_FAILED`, `RUN_APPLICATION_FAILED`, `RECONNECT_FAILED`, `VERSION_READBACK_FAILED`, and `UPGRADE_CANCELLED`.

Errors record stage, protocol, target, port, connection generation, request/response summary, last acknowledged block, and recovery guidance.

## Safety

- Startup, protocol selection, capability refresh, and current-value reads never auto-write or enter boot.
- Parameter writes and upgrades require explicit user actions.
- Protocol switching, serial reconfiguration, and concurrent transactions are blocked during a transaction.
- Cancellation occurs only at a protocol-safe point.
- Production transactions retain exportable raw TX/RX and structured stage logs.

## Tests and hardware acceptance

Parameter tests cover busy-bus waiting, wrong response identity, A100 high-byte preservation, restore on mismatch, overwrite after initial success, connection-generation cancellation, and post-reconnect persistence states.

Upgrade tests replay successful and failed old-program logs, reject invalid firmware before transmission, cover every stage timeout and exception, enforce three-attempt exhaustion, reject duplicate/skipped/stale acknowledgements, fail on disconnect, and require post-upgrade version readback.

Parameter hardware acceptance reads the real A100 value, writes a safe value, verifies repeated readback, detects external overwrite, verifies power-cycle persistence, and restores the original value.

Upgrade hardware acceptance reads pre-upgrade identity/version, uses a known recoverable target-matched image, completes acknowledged stages, reconnects and reads the new version, and verifies explicit failures for wrong firmware, packet loss, checksum error, and disconnect.

Until hardware acceptance passes, `hardwareVerified` and `productionEnabled` remain false. Research mode may expose bench validation with an explicit risk notice.

## Implementation order

1. Shared serial lease, parameter overwrite detection, persistence records, and hardware evidence.
2. Common firmware parser and upgrade state machine.
3. TaiBit and XiaoAn adapters using source and log replay evidence.
4. Integrated Modbus adapter after trigger values, CRC32 parameters, and MCU mapping are confirmed.
5. Desktop APIs, UI progress/errors, packaging checks, and recoverable hardware acceptance.
