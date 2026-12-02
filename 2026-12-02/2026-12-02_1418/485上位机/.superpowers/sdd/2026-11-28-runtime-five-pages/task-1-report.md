# Task 1 Report - Normalize Session Transitions

Date: 2026-11-28
Status: Complete
Work directory: `D:/ChatGPT/485上位机/界面方案D`

## Implementation Summary

- Replaced the global patch-only singleton with a normalized runtime store factory while preserving direct browser script loading.
- Exposed `createRuntimeStore(initial)` through CommonJS for Node tests and installed the default browser store as `globalThis.LinkbusRuntime`.
- Implemented `getState()`, `publish(patch)`, `transition(event)`, and `subscribe(listener)`.
- Implemented the required transitions: `protocol-selected`, `serial-connected`, `serial-disconnected`, `profile-detected`, `frame-recorded`, and `frames-cleared`.
- Restricted protocol state to exactly `xa`, `tb`, `aio`, and `om`.
- Preserved `sessionId` and `startedAt` across protocol, profile, connection-generation, and frame-clear transitions.
- Cleared incompatible frame, device, identity, parsed, metric, fault, parameter, upgrade, and evidence state when protocol/profile/connection context changes.
- Made connection generations monotonic across connect/disconnect and rejected frames with missing, stale, or mismatched protocol/generation scope.
- Kept imported frames marked with their original `source: "import"`; no sample frames or execution unlocks were added.
- Kept `publish(patch)` for compatibility, with protocol clamping, context clearing, collection replacement, and frame filtering.
- Preserved listener notification/unsubscribe behavior and the existing role-control synchronization.

## Files Changed

- `D:/ChatGPT/485上位机/界面方案D/runtime-state.js`
- `D:/ChatGPT/485上位机/界面方案D/tests/runtime-state.test.mjs`
- `D:/ChatGPT/485上位机/.superpowers/sdd/2026-11-28-runtime-five-pages/task-1-report.md`

No other files were modified and no commit was created.

## RED Evidence

Command:

```powershell
node --test tests/runtime-state.test.mjs
```

Observed result before implementation:

```text
tests 9
pass 0
fail 9
TypeError: createRuntimeStore is not a function
```

The failure was expected and directly identified the missing factory/transition boundary.

Additional safety RED after initial GREEN:

```powershell
node --test tests/runtime-state.test.mjs --test-name-pattern="publish rejects frames without a connection generation"
```

Observed result:

```text
tests 10
pass 9
fail 1
Expected frames [], received an unscoped frame normalized to connectionGeneration 0
```

The implementation was then tightened so every accepted frame requires explicit current-generation scope.

## GREEN Evidence

Required command:

```powershell
node --test tests/runtime-state.test.mjs tests/delivery-ui.test.mjs
```

Final observed result:

```text
tests 16
pass 16
fail 0
cancelled 0
skipped 0
todo 0
duration_ms 132.5871
```

Additional verification:

```text
node --check runtime-state.js
Exit code: 0

Module-free VM browser load exposed:
getState,publish,subscribe,transition
```

## Self-Review

- Protocol changes clear prior protocol/profile data and retain session identity.
- Profile changes clear prior profile-scoped data and install one normalized profile value.
- Connect/disconnect always advance or establish a newer generation and clear prior connection-scoped data.
- Frame acceptance checks both event and frame protocol/generation fields when supplied; any mismatch rejects the frame without notifying subscribers.
- Compatibility publishing cannot restore stale context after a protocol/profile/generation change and cannot attach unscoped frames.
- Arrays and state objects are replaced instead of mutating caller-owned collections.
- `frames-cleared` removes frame-derived state without fabricating replacement data or changing session identity.
- Parameter and upgrade execution gates were not enabled or changed.
- No static/sample data was added.

## Concerns

- Existing legacy callers that use `publish({ frames, latestFrame })` must include the current `connectionGeneration` on each frame. Task 3 is expected to replace those publishers with deterministic serial transitions; until then, unscoped legacy frames are intentionally rejected by the Task 1 safety contract.

## Fix Round 1

Date: 2026-11-28

### Findings Addressed

- Prevented `publish()` from rolling `connectionGeneration` backward and validating bundled stale frames against the rolled-back generation.
- Prevented a context-changing compatibility patch from restoring frames, device/identity/parsed state, metrics, faults, parameter drafts/transactions, upgrade drafts/transactions, or evidence after context clearing.
- Corrected protocol/profile/frame-clear test fixtures so their initial frames carry matching connection generations and are present before the clearing transition.
- Added focused regression tests for generation rollback with stale bundled frames and for context-bound fields bundled with a protocol/profile/generation-changing publish patch.

### RED Evidence

Command:

```powershell
node --test tests/runtime-state.test.mjs
```

Observed output before the fix:

```text
tests 12
pass 10
fail 2
cancelled 0
skipped 0
todo 0
duration_ms 104.41

publish rejects connection generation rollback and bundled stale frames
AssertionError: 7 !== 8

context-changing publish cannot restore bundled context-bound state
AssertionError: expected frames [], received the bundled aio/generation-4 frame
```

The failures demonstrated both reported defects: the compatibility path accepted a lower generation, and the unrestricted patch merge repopulated state that the context reset had cleared.

### Changes

- Compatibility generation normalization now accepts only generations greater than or equal to the current generation; lower requested generations retain the current generation.
- Stale frames bundled with a rejected lower generation are validated against the unchanged current generation and are discarded.
- Added an explicit context-bound field set covering frames, device/identity/parsed state, metrics, faults, parameter state, upgrade state, and evidence.
- On protocol, profile, or forward-generation changes, `publish()` removes those context-bound fields before merging the patch. Validated protocol/profile/generation selectors and non-context metadata remain compatible.
- Same-context patches continue to normalize and publish compatible scoped state.

### GREEN Evidence

Required command:

```powershell
node --test tests/runtime-state.test.mjs tests/delivery-ui.test.mjs
```

Observed output:

```text
tests 18
pass 18
fail 0
cancelled 0
skipped 0
todo 0
duration_ms 170.9873
```

Additional syntax verification:

```text
node --check runtime-state.js
Exit code: 0
```
