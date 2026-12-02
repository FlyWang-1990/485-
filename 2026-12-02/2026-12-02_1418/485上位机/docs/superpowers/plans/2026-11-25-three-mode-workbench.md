# LINKBUS 485 Three-Mode Workbench Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Productize one Windows 485 workbench with simple workflows for research debugging, production testing, and service diagnosis.

**Architecture:** Keep the shared serial/protocol core and add a mode shell controlling navigation, permissions, visible operations, and report templates. Research exposes the full workbench, production runs a locked workflow, and service presents safe guided actions.

**Tech Stack:** .NET 8 WPF host, WebView2 UI, HTML/CSS/JavaScript, Node.js tests, Windows portable publish.

**Spec:** `docs/specs/2026-11-25-linkbus-485-product-design.md`

## Global Constraints

- One installer and one connection workflow serve all modes.
- Mode switching preserves connection, device, logs, and session data.
- Production mode cannot expose arbitrary HEX or register writes.
- Service writes require backup, before/after comparison, confirmation, and audit logging.
- UI must remain usable at 1366x768 and above.

---

### Task 1: Add mode model and startup selection

**Files:** Modify `src/ui/index.html`, `src/ui/workbench.mjs`, `src/ui/workbench.css`; test `tests/workbench.mjs`.

- [ ] Add `research`, `production`, and `service` identifiers.
- [ ] Add startup mode selector and current-mode indicator.
- [ ] Preserve protocol, port, session, and log state during mode switches.
- [ ] Test each mode's default page.

### Task 2: Implement research mode

**Files:** Modify `src/ui/index.html`, `src/ui/workbench.mjs`, `src/ui/workbench.css`; test `tests/workbench.mjs`.

- [ ] Keep manual HEX, parser details, periodic polling, register browsing, and raw logs.
- [ ] Show checksum result, timeout, and request/response pairing.
- [ ] Block writes when the selected field is unverified.
- [ ] Test manual send, parser display, and write verification.

### Task 3: Implement production workflow

**Files:** Create `src/ui/production-workflow.mjs`; modify `src/ui/index.html`, `src/ui/workbench.mjs`, `src/ui/workbench.css`; test `tests/production-workflow.test.mjs`.

- [ ] Add barcode binding and fixed test sequence.
- [ ] Represent each item with id, label, request, pass predicate, retry limit, and failure message.
- [ ] Prevent arbitrary frame input and register writes.
- [ ] Store raw TX/RX evidence.
- [ ] Export product, controller, operator, station, time, items, and conclusion.

### Task 4: Implement service workflow

**Files:** Create `src/ui/service-workflow.mjs`; modify `src/ui/index.html`, `src/ui/workbench.mjs`, `src/ui/workbench.css`; test `tests/service-workflow.test.mjs`.

- [ ] Add device overview, fault diagnosis, live data, parameter backup/restore, and guided tests.
- [ ] Require a parameter snapshot before writes.
- [ ] Show before/after values and confirm destructive actions.
- [ ] Export device state, faults, actions, changes, and notes.

### Task 5: Verify and package

**Files:** Modify `src/desktop/MainWindow.xaml`, `src/desktop/AppPaths.cs`, and `使用说明.md`; test all Node suites.

- [ ] Run all Node tests.
- [ ] Build the .NET 8 Windows host in Release mode.
- [ ] Verify mode switching, connection status, report export, and failure states.
- [ ] Verify 1366x768 and smaller-window layouts.
- [ ] Update the user guide with the three modes and hardware-verification limits.
