# 485 Protocol Consolidation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Convert the seven source PDFs into four traceable protocol specifications without collapsing distinct frame layers or inventing unverified fields.

**Architecture:** Inventory and extract the PDFs, normalize frame and field definitions, publish four merged specifications with source mapping, then expose only confirmed fields to production rules.

**Tech Stack:** PDF extraction/rendering tools, Markdown, JSON protocol metadata, Node.js tests.

**Spec:** `docs/specs/2026-11-25-linkbus-485-product-design.md`

## Global Constraints

- Preserve XiaoAn local controller, uplink, and downlink distinctions.
- Preserve TaiBit shared-bus and MODBUS differences.
- Unconfirmed addresses, scales, ranges, and write semantics cannot become production criteria.
- Every merged section retains source PDF and page references.

---

### Task 1: Build source inventory

**Files:** Create `docs/protocols/source-inventory.md` and `docs/protocols/source-text/`.

- [ ] Record seven PDFs, page counts, versions, and merge groups.
- [ ] Extract or render every PDF and record extraction failures.
- [ ] Mark tables requiring visual review.
- [ ] Verify exactly 3 XiaoAn, 1 Omi, 2 TaiBit, and 1 integrated MODBUS source.

### Task 2: Normalize frame definitions

**Files:** Create `docs/protocols/normalized-frame-matrix.md` and `.json`.

- [ ] Record direction, address, command, length, payload, checksum, byte order, timeout, and response rules.
- [ ] Give each field a stable identifier.
- [ ] Mark each field confirmed, conflicting, or needing hardware verification.
- [ ] Add valid and invalid examples for each frame family.

### Task 3: Publish four merged specifications

**Files:** Create `docs/protocols/01-xiaoan-complete.md`, `02-omi-iot-rs485.md`, `03-taibit-shared-modbus.md`, and `04-integrated-machine-modbus.md`.

- [ ] Merge the three XiaoAn documents while retaining local, uplink, and downlink sections.
- [ ] Keep Omi independent.
- [ ] Merge the two TaiBit documents while retaining frame differences.
- [ ] Keep integrated-machine vendor extensions separate.
- [ ] Add source mapping and unresolved-items tables.

### Task 4: Gate parser inputs

**Files:** Create `src/protocols/protocol-manifest.json`, modify `src/ui/protocol.mjs`, test `tests/protocol-manifest.test.mjs`.

- [ ] Expose confirmed fields to production rules only.
- [ ] Keep unverified fields visible only in research mode.
- [ ] Fail tests when production rules reference unverified fields.
