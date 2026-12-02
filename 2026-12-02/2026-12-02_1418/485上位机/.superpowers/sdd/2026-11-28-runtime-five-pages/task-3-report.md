# Task 3 Patch Report

## Status

Implemented as a patch artifact without modifying `D:/ChatGPT/485上位机`.

- Patch: `D:/ChatGPT/task-3.patch`
- Patch SHA-256: `AD74BD95A5EA9F26AC003C64BACB27519E55F80CA9BF16CD72B5EA08023CDBBA`
- Base commit: `3bf8ddb4f63c87840aa03a1f095a143f79918d0f`
- Development copy: `D:/ChatGPT/task-3-work`
- Fresh patch verification copy: `D:/ChatGPT/task-3-verify`

## Implementation Summary

- Replaced serial context publication with `LinkbusRuntime.transition(event)`:
  - `protocol-selected` on main protocol changes.
  - edge-detected `serial-connected` and `serial-disconnected` events.
  - `profile-detected` when a real parser identifies a changed profile.
  - generation-scoped `frame-recorded` for accepted device frames.
  - `frames-cleared` for new-session and clear-frame actions.
- Added connection-edge detection against runtime state so 400 ms polling does not repeatedly increment the connection generation.
- Added the current `connectionGeneration` to both each device frame and its `frame-recorded` event.
- Restricted compatibility `publish()` in hardware integration to same-context presentation fields: role, host availability, baud, device state, and device identity model.
- Preserved imported frames locally and normalized frames loaded from session JSON/ZIP to `source: "import"`, removing connection-generation metadata.
- Kept pause semantics: the serial cursor advances before paused data is skipped, so paused-period bytes are neither recorded nor replayed.
- Migrated direct-open fixtures from unscoped frame/context patches to normalized transitions followed by derived-field publication.
- Added a browser regression proving protocol selection emits a transition and that disconnect invalidates late-generation frames and clears device identity.

## Files In Patch

- `界面方案D/hardware-integration.js`
- `界面方案D/tests/direct-open.test.mjs`

Patch stat:

```text
 .../hardware-integration.js"                       |  144 +++++++++++++++-----
 .../tests/direct-open.test.mjs"                    |   75 ++++++++--
 2 files changed, 168 insertions(+), 51 deletions(-)
```

## TDD Evidence

### RED

The test was added and run before production edits.

Command:

```powershell
node --test --test-name-pattern "runtime transitions reject late serial frames" tests/direct-open.test.mjs
```

Working directory:

```text
D:\ChatGPT\task-3-work\界面方案D
```

Output:

```text
✖ runtime transitions reject late serial frames and clear identity after disconnect (1922.3818ms)
ℹ tests 1
ℹ suites 0
ℹ pass 0
ℹ fail 1
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 2354.9039

✖ failing tests:

test at tests\direct-open.test.mjs:260:1
✖ runtime transitions reject late serial frames and clear identity after disconnect (1922.3818ms)
  AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:

  false !== true

      at TestContext.<anonymous> (...direct-open.test.mjs:282:12)
```

Expected reason: changing the main protocol did not emit a `protocol-selected` transition.

### Focused GREEN

Command:

```powershell
node --test --test-name-pattern "runtime transitions reject late serial frames" tests/direct-open.test.mjs
```

Output:

```text
✔ runtime transitions reject late serial frames and clear identity after disconnect (4294.3534ms)
ℹ tests 1
ℹ suites 0
ℹ pass 1
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 5157.653
```

### Final GREEN From Fresh Applied Copy

Patch application commands:

```powershell
git apply --check D:\ChatGPT\task-3.patch
git apply D:\ChatGPT\task-3.patch
```

Both commands exited with code 0 in `D:/ChatGPT/task-3-verify`.

Test command:

```powershell
node --test tests/direct-open.test.mjs
```

Working directory:

```text
D:\ChatGPT\task-3-verify\界面方案D
```

Output:

```text
✔ index.html can render when opened directly from the file system (5662.8713ms)
✔ live hardware screen keeps metrics and removes duplicate settings entry (4.818ms)
✔ live hardware toolbar requires an explicit profile and device role (3.3044ms)
✔ stream parser follows latest frame without fabricating engineering metrics (1874.6046ms)
✔ runtime state carries real frames across live, debug, and service views (2011.0435ms)
✔ runtime transitions reject late serial frames and clear identity after disconnect (2421.8214ms)
✔ hardware capture always streams Modbus bytes even before a profile is selected (3.7087ms)
✔ capture pause consumes serial cursor without recording RX or retaining partial frames (3.7392ms)
✔ frame stream hides description column and renders direction groups (6.0703ms)
✔ parser keeps multiple recent frame groups instead of replacing the previous result (2218.8269ms)
✔ imported real TB request and response renders seven columns with expanded bit states (2010.4531ms)
✔ AIO firmware upgrade target is explicit and other protocols keep the original workflow (2396.084ms)
✔ verified serial bridge can execute parameter write and firmware upgrade workflows (2297.2904ms)
✔ 欧米升级保持阻断且不调用升级桥 (2195.8847ms)
✔ 桌面桥明确报告固件升级尚未放行 (7.9679ms)
ℹ tests 15
ℹ suites 0
ℹ pass 15
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 23630.9563
```

`git diff --check` also exited with code 0 in the fresh applied copy.

## Self-Review

- Scope is limited to the two required files; `git diff --name-only` reports only those files.
- The source project worktree remains unchanged and clean.
- No changes were made to `runtime-state.js`, `workspace.js`, `app.js`, `protocol-data.js`, `index.html`, or desktop host files.
- No unscoped hardware publication of protocol, profile, connection status, frames, or latest frame remains.
- Device frames are accepted only while both host state and runtime state are connected and protocol-aligned.
- Late frames carry the old generation and are rejected after disconnect increments the runtime generation.
- Imported data does not create device evidence, establish a connection, or enter runtime frame state.
- Parameter and firmware production gates were not changed or enabled.
- No static/sample device frames were added.

## Concerns

- The automated suite verifies browser/runtime behavior and normalized fixture contracts, but no physical RS-485 device or desktop serial host was available. Real COM-port connect/disconnect timing and parser-driven profile changes still require hardware integration testing.

## Fix Round 1

### Status

Implemented as a follow-up patch relative to commit `ca4a8d64f1bfb604c4e43c6743c5379a8384252d` without modifying `D:/ChatGPT/485上位机`.

- Patch: `D:/ChatGPT/task-3-fix-1.patch`
- Isolated work directory: `D:/ChatGPT/task-3-fix-1-work`
- Files changed: `界面方案D/hardware-integration.js`, `界面方案D/tests/direct-open.test.mjs`

### Fixes

- Defined connection identity as normalized active port plus positive `connectedAt`.
- A connected-to-connected identity change now emits `serial-disconnected` followed by one `serial-connected`, invalidating the prior generation and resetting real-session state.
- RX cursor advancement is monotonic and occurs before filtering; accepted RX must match the active port when supplied and have `ts >= connectedAt`.
- New-session clearing no longer resets RX/event cursors to zero, avoiding host backlog replay.
- Serialized status polling with an in-flight promise and operation epoch. Explicit connect/disconnect invalidates responses started under an older epoch.
- Removed the same-identity connect fallback that cleared runtime frames and local device state.
- Profile detection now resets device state before merging the triggering frame, so registers and identity from the previous profile are not republished.
- Added browser tests that load the actual hardware integration at `https://app.local`, mock only serial HTTP endpoints, and exercise the production connect/disconnect/poll/frame paths.

### RED Evidence

Command:

```powershell
node --test --test-name-pattern "hardware polling rotates|stale poll response|profile changes keep|connect completion" tests/direct-open.test.mjs
```

Output summary before production edits:

```text
tests 4
pass 0
fail 4

hardware polling: generation was 1, expected 3
stale poll: connected was true after explicit disconnect
profile change: old manufacturer register remained
connect completion: accepted frame count became 0, expected 1
```

### GREEN Evidence

Focused command:

```powershell
node --test --test-name-pattern "hardware polling rotates|stale poll response|profile changes keep|connect completion" tests/direct-open.test.mjs
```

Output:

```text
tests 4
pass 4
fail 0
duration_ms 16141.5711
```

Direct-open command:

```powershell
node --test tests/direct-open.test.mjs
```

Output:

```text
tests 19
pass 19
fail 0
duration_ms 43965.5156
```

### Self-Review

- The patch is relative to `ca4a8d6` and contains only the two scoped files.
- Runtime generation validation remains unchanged; frames still carry matching protocol and connection generation in event and frame.
- Imported frames remain local/offline and parameter and upgrade gates remain unchanged.
- The behavioral tests cover identity replacement, old timestamp/wrong-port RX rejection, stale and coalesced polling, profile-state reset, and connect/poll frame preservation.

### Concerns

- The full multi-file suite was not completed in this round. After the 19/19 direct-open run, Windows process creation returned `CreateProcessWithLogonW failed: 1909`; the escalated retry was interrupted before test output. The focused production-path and complete direct-open results above are valid.
- Physical serial hardware timing remains untested.

## Fix Round 1 Applied Verification (Controller)

- Applied `D:/ChatGPT/task-3-fix-1.patch` after `git apply --check` passed.
- `node --test tests/direct-open.test.mjs`: 19 passed, 0 failed.
- `node --test tests/*.test.mjs`: 94 passed, 0 failed.
- `git diff --check`: passed.
