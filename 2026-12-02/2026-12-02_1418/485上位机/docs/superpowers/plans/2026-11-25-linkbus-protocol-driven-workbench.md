# LINKBUS 485 Protocol-Driven Workbench Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Deliver one Windows 485 diagnostic product backed by an auditable four-family protocol/register library, live serial traffic, protocol-aware decoding, mode-specific safety, and traceable reports.

**Architecture:** Replace hard-coded view protocol data with versioned protocol profiles and a unified runtime model. Keep transport, frame codecs, request-response correlation, registry lookup, polling, UI and report generation behind explicit boundaries. Production/service actions are gated by protocol confirmation and hardware verification status.

**Tech Stack:** .NET 8 WPF, WebView2, JavaScript ES modules, Node.js built-in test runner, System.IO.Ports.

**Spec:** `docs/specs/2026-11-25-linkbus-protocol-registry-architecture.md`

## Global Constraints

- 页面不硬编码协议字段、寄存器地址或数据比例。
- 每个显示值必须能追溯到命令、寄存器、字段或位段。
- 未确认字段只允许在研发模式显示，不得用于产线判定。
- 未经真实设备验证的写入、升级和危险操作默认禁用。
- 原始报文、解析结果、设备能力和检测结论必须保留关联关系。
- 小安本地 UART-485、TCP 上行、TCP 下行使用独立适配器。
- MODBUS 响应必须与请求关联后再解释寄存器地址。

---

## File Map

- `src/protocols/registry-schema.json`: canonical registry metadata schema and policy.
- `src/protocols/profiles/*.json`: versioned protocol, command, register, capability and source metadata.
- `src/ui/protocol-registry.mjs`: load, validate, filter and resolve profiles/fields.
- `src/ui/protocol.mjs`: protocol codecs and frame parsing only; remove presentation-owned profiles.
- `src/desktop/Serial/SerialHost.cs`: serial transport lifecycle and raw RX/TX events.
- `src/desktop/Bridge/PageBridge.cs`: typed WebView2 commands/events.
- `src/ui/runtime/*.mjs`: session, correlation, polling, metrics and error models.
- `src/ui/index.html`, `src/ui/workbench.mjs`, `src/ui/workbench.css`: protocol-driven three-tier diagnostic workbench.
- `src/ui/production-workflow.mjs`, `src/ui/service-workflow.mjs`: safe workflows consuming registry policies.
- `src/ui/report.mjs`: evidence-backed report serialization/export.
- `tests/*.test.mjs`: registry, codecs, correlation, polling, mode policies and reports.
- `docs/protocols/*.md`: source-derived protocol references and unresolved/hardware-validation ledger.

---

### Task 1: Audit protocol claims and define registry records

**Files:** Modify `docs/protocols/source-inventory.md`, `docs/protocols/normalized-frame-matrix.md`; create `docs/protocols/protocol-capability-matrix.md`, `docs/protocols/hardware-validation-ledger.md`.

- [ ] For every planned metric/action, record protocol, version, command/register/bit, type, endian, scale, unit, access, source PDF/page, and confidence.
- [ ] Record conflicts, malformed/ambiguous source tables, and fields requiring hardware confirmation.
- [ ] Verify the profile split: XiaoAn local/uplink/downlink; Omi V1.0.2; TaiBit shared bus/V1.0.9/V1.1.10; integrated generic/Tailing/Huahui.
- [ ] Prohibit unverified fields from production criteria in the matrix.

### Task 2: Create registry schema and loader

**Files:** Create `src/protocols/registry-schema.json`, `src/ui/protocol-registry.mjs`, `tests/protocol-registry.test.mjs`.

- [ ] Define `ProtocolProfile`, `RegisterDefinition`, `CommandDefinition`, source refs and verification statuses.
- [ ] Implement `loadProfiles(json)`, `getProfile(id)`, `resolveRegister(profileId, version, address)`, and `isAllowed(field, mode)`.
- [ ] Reject duplicate profile keys, invalid access modes, missing source refs, invalid scale/type combinations, and production-enabled unconfirmed fields.
- [ ] Test profile lookup, version isolation, duplicate rejection, source traceability and production gating.

### Task 3: Populate four protocol-family profiles

**Files:** Create `src/protocols/profiles/xiaoan.json`, `omi.json`, `taibit.json`, `integrated-machine.json`; test `tests/protocol-profiles.test.mjs`.

- [ ] Enter only source-verifiable definitions; keep uncertain values explicitly gated.
- [ ] Preserve XiaoAn local serial and TCP message profiles as distinct transports/codecs.
- [ ] Preserve TaiBit shared-bus OTA and controller MODBUS version profiles separately.
- [ ] Model Omi little-endian multibyte fields separately from MODBUS big-endian register values.
- [ ] Model integrated-machine generic/Tailing/Huahui variants and keep internal debug/upgrade ranges restricted.
- [ ] Assert each profile's defaults, supported capabilities and source locations.

### Task 4: Separate protocol codecs from UI data

**Files:** Modify `src/ui/protocol.mjs`; create `src/ui/runtime/frame-codecs.mjs`; test `tests/frame-codecs.test.mjs`.

- [ ] Implement codecs for XiaoAn serial, Omi RS485 and MODBUS RTU as separate codecs.
- [ ] Provide `encodeRequest(profile, command, args)`, `scanFrames(profile, bytes, flush)`, and `validateFrame(profile, frame)`.
- [ ] Preserve partial frames across reads and retain malformed/checksum-failed frames with explicit error status.
- [ ] Add golden vector tests from source examples and known CRC/sum vectors.
- [ ] Keep TCP XiaoAn framing out of the RS485 serial adapter.

### Task 5: Implement serial session and request-response correlation

**Files:** Modify `src/desktop/Serial/SerialHost.cs`, `src/desktop/Bridge/PageBridge.cs`; create `src/ui/runtime/session.mjs`, `correlator.mjs`; test `tests/correlation.test.mjs`.

- [ ] Expose port enumeration, connect, disconnect, configure, send and raw receive through typed bridge messages.
- [ ] Emit timestamped RX/TX records including port settings and session id.
- [ ] Implement one outstanding transaction per half-duplex session, timeout, retry policy and cancellation.
- [ ] Correlate MODBUS responses with the matching request before assigning register addresses.
- [ ] Retain unsolicited, orphaned, exception and malformed responses as log records rather than discarding them.
- [ ] Test timeout, retry limit, disconnect cleanup, orphan response and matched transaction cases.

### Task 6: Add registry-driven polling and unified metrics

**Files:** Create `src/ui/runtime/poller.mjs`, `metric-model.mjs`; test `tests/poller.test.mjs`, `tests/metric-model.test.mjs`.

- [ ] Build polling plans only from profile capability and `pollGroup` metadata.
- [ ] Enforce single-flight requests and configured period/timeout/retry values.
- [ ] Produce metric state `{value, unit, updatedAt, quality, sourceRef}`.
- [ ] Use profile roles to render XiaoAn/TaiBit/Omi voltage/current/speed/passenger where supported and integrated-machine voltage/current/motor/controller temperatures.
- [ ] Return explicit unsupported/unknown/stale/timeout/checksum-error states; never substitute mock values in production sessions.
- [ ] Test profile-specific metrics and missing-capability behavior.

### Task 7: Rebuild live detection workbench

**Files:** Modify `src/ui/index.html`, `src/ui/workbench.mjs`, `src/ui/workbench.css`; test `tests/workbench.mjs`.

- [ ] Replace prototype simulation binding with the typed serial/session runtime.
- [ ] Add top connection/profile controls, dynamic metrics, left live-frame table and right decoder.
- [ ] Add TX/RX/error filters, pause/autoscroll, clear/export, selected-frame inspection and request-response links.
- [ ] Add decoder tabs for raw bytes, fields and registers, including source, type, raw value, scale, converted value, unit and bit explanation.
- [ ] Keep protocol library, research tools and service workflows as secondary navigation.
- [ ] Verify the 45/55 traffic/parser split at 1440x900 and stacked layout at 1024px.

### Task 8: Implement production and service safety workflows

**Files:** Modify `src/ui/production-workflow.mjs`, `src/ui/service-workflow.mjs`; create `tests/production-workflow.test.mjs`, `tests/service-workflow.test.mjs`.

- [ ] Production templates may contain only confirmed reads and explicitly verified test writes.
- [ ] Disable arbitrary HEX/register writes in production.
- [ ] Service parameter changes require old-value read, range check, confirmation, write, readback and audit result.
- [ ] Display `result unknown` when write acknowledgement or readback is missing.
- [ ] Gate high-risk lock/power/binding/reset/upgrade actions behind engineer permission and verified profile metadata.

### Task 9: Add protocol library and evidence-backed reports

**Files:** Modify `src/ui/index.html`, `src/ui/workbench.mjs`; create `src/ui/report.mjs`; test `tests/report.test.mjs`.

- [ ] Add searchable protocol/register library filtered by protocol, version, model, access, mode and verification status.
- [ ] Show source PDF, page, field/register definition, access and verification status.
- [ ] Build reports from actual session records, parser outcomes, metrics and workflow results.
- [ ] Export CSV and JSON with protocol profile/version and source-backed test evidence.
- [ ] Never present simulation traffic as real-device evidence.

### Task 10: Verify integration and hardware readiness

**Files:** Modify `使用说明.md`, `docs/protocols/hardware-validation-ledger.md`; tests: all protocol/runtime/workflow/report suites.

- [ ] Run `node --test tests/*.test.mjs`.
- [ ] Build the Windows host in Release mode.
- [ ] Use a serial loopback or virtual COM pair to verify open/send/receive/close, split frames, concatenated frames, invalid checksum, timeout and cancellation.
- [ ] Verify all protocol profiles in simulation without labeling them as hardware-validated.
- [ ] Mark each hardware-validation ledger row only after the matching physical controller test and saved capture.
- [ ] Document prerequisites and explicitly list functions still disabled pending hardware validation.
