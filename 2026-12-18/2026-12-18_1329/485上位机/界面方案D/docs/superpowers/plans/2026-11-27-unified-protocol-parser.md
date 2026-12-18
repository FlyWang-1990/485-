# Unified Protocol Parser Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make all four protocols emit the same seven-column live parsing format and make the four metric cards update from real verified TX or RX protocol data.

**Architecture:** Add a canonical parsed-row/frame normalizer in `frame-parser.js`. Protocol-specific decoders continue to own field meaning, while `hardware-integration.js` renders one common seven-column stream and `live-device-state.js` accumulates only checksum-valid semantic rows. Decode verified Modbus 0x10 TX payloads because the supplied real capture carries voltage and anti-passenger state in write-request data even when no corresponding read response exists.

**Tech Stack:** Browser JavaScript, Node.js test runner, Playwright, .NET 8 Windows desktop host.

**Spec:** `docs/superpowers/specs/2026-11-27-unified-protocol-parser-design.md`

## Global Constraints

- Keep 小安、泰比特、一体机、欧米 protocol meanings isolated.
- Display exactly seven columns: 字节指令、数据类型、单位、字段/位段、解析值、功能/状态、描述.
- Never fabricate engineering values when no verified data bytes exist.
- Do not add or enable write, control, reset, BOOT, erase, lock, drive, polling, or OTA commands.
- A checksum-invalid frame must not update live state or cards.
- Windows 7-11 and 32/64-bit compatibility requirements remain unchanged.

---

### Task 1: Canonical Seven-Column Parsed Model

**Files:**
- Modify: `frame-parser.js`
- Modify: `frame-parser.mjs`
- Test: `tests/frame-parser.test.mjs`

**Interfaces:**
- Produces: `normalizeParsedRow(row)` and parser results with `meta` plus rows containing `bytes,type,unit,field,value,status,description,semantic,tone`.

- [ ] Add failing assertions for the seven keys, A318 bit status/tone, and response metadata.
- [ ] Run `node --test tests/frame-parser.test.mjs` and confirm the new assertions fail.
- [ ] Implement canonical row normalization without changing protocol field ownership.
- [ ] Add Modbus request/response metadata: device, function, start, count, raw data and checksum.
- [ ] Re-run the parser tests and confirm they pass.

### Task 2: Decode Verified Modbus 0x10 TX Payloads

**Files:**
- Modify: `frame-parser.js`
- Modify: `hardware-integration.js`
- Test: `tests/frame-parser.test.mjs`

**Interfaces:**
- Produces: `parseLiveRequest(protocol, profileId, bytes)` returning protocol-specific rows for checksum-valid write payloads.
- Consumes: existing 泰比特 `decodeTaibite(start, words)`.

- [ ] Add a failing test using the real A300/A318/A319 TX frames from the supplied capture.
- [ ] Verify the test fails because current TX parsing returns only request metadata.
- [ ] Decode function 0x10 payload words for the current protocol without transmitting anything.
- [ ] Merge checksum-valid semantic TX rows into `LiveDeviceState`; do not merge read-request metadata.
- [ ] Verify voltage `51.459 V`, protection state and threshold reach state from the real TX frames.

### Task 3: Seven-Column Continuous Parser UI

**Files:**
- Modify: `index.html`
- Modify: `hardware-integration.js`
- Modify: `style.css`
- Modify: `hardware.css`
- Test: `tests/direct-open.test.mjs`

**Interfaces:**
- Consumes: canonical `ParsedFrame.rows` and `meta`.
- Produces: chronological raw-frame lines and seven-column parsed tables for the current protocol.

- [ ] Add browser assertions for all seven headers, TX/RX raw lines, group metadata, bit rows and state classes.
- [ ] Run the targeted browser test and confirm failure.
- [ ] Render each group with raw HEX followed by its canonical table; retain the latest 80 groups.
- [ ] Add horizontal scrolling and expanded mode without hiding columns.
- [ ] Run browser tests at desktop and narrow viewport widths.

### Task 4: Four-Card Protocol-Aware State

**Files:**
- Modify: `live-device-state.js`
- Modify: `live-ui-model.js`
- Modify: `hardware-integration.js`
- Test: `tests/live-ui-model.test.mjs`
- Test: `tests/direct-open.test.mjs`

**Interfaces:**
- Consumes: accumulated semantic rows for exactly the current protocol.
- Produces: protocol-specific four-card models with real values and tones.

- [ ] Add failing tests for 泰比特 TX-derived voltage/protection, protocol switch clearing, and one-device card labels.
- [ ] Preserve real zero values such as `0.0 km/h` while leaving unavailable current as `—`.
- [ ] Use voltage/current/speed/protection for 小安、泰比特、欧米 and voltage/current/motor temperature/controller temperature for 一体机.
- [ ] Verify enabled, disabled, overweight and unavailable card states.

### Task 5: Regression, Release, and Visual Verification

**Files:**
- Verify: all source and test files above
- Build: `src/desktop/Linkbus.DesktopHost.csproj`

**Interfaces:**
- Produces: the Release desktop executable with source-identical UI assets.

- [ ] Run syntax checks and `node --test tests/*.test.mjs`.
- [ ] Capture Playwright screenshots and inspect the seven-column parser at desktop and narrow widths.
- [ ] Stop the old desktop instance, build Release with zero errors, and compare UI SHA-256 hashes.
- [ ] Start exactly one interactive desktop instance and inspect the visible window.
- [ ] Report automated evidence separately from the remaining real-device confirmation; do not claim physical completion without observed frames.
