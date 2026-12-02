# SDD ledger — plan: D:/ChatGPT/485上位机/docs/superpowers/plans/2026-11-28-parameter-transactions.md

Spec: D:/ChatGPT/485上位机/docs/superpowers/specs/2026-11-28-five-page-runtime-parameter-upgrade-design.md

Ruling: The plan says the directory is not a Git repository, but the repository now exists on `feature/runtime-parameter-upgrade`; use Git commits plus isolated project copies and retain all plan safety gates — if wrong, only provenance workflow changes, not parameter execution behavior.
Ruling: No registry row may be production-enabled in this plan without a separate real-hardware validation ledger promotion; generated definitions are descriptive/executable metadata, not release approval — if wrong, writes remain conservatively blocked.

## Preflight Conflict Table

| Tasks | Shared file/interface | Producer / consumer relationship | Finding / ruling |
| --- | --- | --- | --- |
| 1 and 4 | `parameter-execution-registry.json` | Task 1 produces host-owned definitions; Task 4 resolves every request by ID | Clean; browser fields never override registry metadata. |
| 1 and 5 | Definition IDs and address metadata | Task 1 emits stable IDs; Task 5 binds current values and submits IDs only | Clean; UI must not submit address/scale/access/production flags. |
| 2 and 3 | Modbus framing and response matcher | Task 2 produces pure builders/parsers; Task 3 transports and matches responses | Clean; transport must not duplicate protocol decoding. |
| 2 and 4 | Codec and transaction semantics | Task 2 produces validation/encoding; Task 4 orchestrates read-write-readback | Clean; stable error codes remain core-owned where applicable. |
| 3 and 4 | Connection token and exchange API | Task 3 produces generation-bound exchange; Task 4 consumes it | Clean; any connection change cancels the transaction. |
| 4 and 5 | Parameter API | Task 4 produces capability/execute endpoints; Task 5 consumes structured results | Clean; imported frames cannot affect host execution gates. |
| 1 | Generator vs registry test | Test requires explicit encodings and all rows blocked; generator emits stable JSON | Internally consistent. |
| 2 | Pure tests vs implementation | Tests cover scale/offset/enum/overflow/CRC/ack mismatch | Internally consistent. |
| 3 | In-memory exchange tests vs serial host | Tests require waiter-before-write and generation cancellation | Internally consistent. |
| 4 | Service tests vs production gates | Tests require rejection of unknown/unverified/mismatched requests | Internally consistent. |
| 5 | UI tests vs runtime/import isolation | Tests require exact definition/address binding and per-row status | Internally consistent. |

## Progress

Task 1: fix round 1/5 (4 addressed, 2 new Important open; commits `91f13b0..cd3d1f9`).
Task 1: fix round 2/5 (2 addressed, 0 open; commit `b82d2b6`; scoped re-review clean).
Task 1: complete (commits `6d7cb06..b82d2b6`, review clean; 24 definitions, complete 8, blocked 16, all productionEnabled=false; frontend 114/114).
Ruling: Retain OM12/OM13/OM15 as `blocked-composite` definitions to preserve four-protocol traceability without inventing sub-definitions; host execution must reject non-atomic or incomplete rows — if wrong, OM parameter capability remains conservatively unavailable rather than unsafe.
Ruling: Retain IG15/IT15/IH15 as high-risk atomic definitions because one register and encoding are explicit, but keep production disabled and exclude them from normal batch writes — if wrong, later host gates still block real execution.

