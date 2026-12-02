import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createRuntimeStore } = require('../runtime-state.js');

test('protocol change clears protocol-bound state but retains session identity', () => {
  const store = createRuntimeStore({
    protocol: 'tb', profile: 'TB-110', detectedProfile: 'TB-110', connectionGeneration: 4,
    frames: [{ protocol: 'tb', connectionGeneration: 4 }],
    latestFrame: { protocol: 'tb', connectionGeneration: 4 },
    deviceState: { voltage: 48 }, device: { model: 'controller' }, identity: { serialNumber: 'old' },
    parsedState: { register: 1 }, metrics: [{ value: 48 }], faults: [{ active: true }],
    parameterDraft: { register: '0xA300' }, parameterTransactions: [{ status: 'complete' }],
    upgradeDraft: { file: 'firmware.bin' }, upgradeTransactions: [{ status: 'complete' }],
    evidence: { realRxCount: 1 },
  });
  const { sessionId, startedAt } = store.getState();
  store.transition({ type: 'protocol-selected', protocol: 'aio' });
  assert.equal(store.getState().protocol, 'aio');
  assert.deepEqual(store.getState().frames, []);
  assert.equal(store.getState().latestFrame, null);
  assert.equal(store.getState().deviceState, null);
  assert.equal(store.getState().device, null);
  assert.equal(store.getState().identity, null);
  assert.equal(store.getState().parsedState, null);
  assert.deepEqual(store.getState().metrics, []);
  assert.deepEqual(store.getState().faults, []);
  assert.equal(store.getState().parameterDraft, null);
  assert.deepEqual(store.getState().parameterTransactions, []);
  assert.equal(store.getState().upgradeDraft, null);
  assert.deepEqual(store.getState().upgradeTransactions, []);
  assert.equal(store.getState().evidence, null);
  assert.equal(store.getState().profile, '');
  assert.equal(store.getState().sessionId, sessionId);
  assert.equal(store.getState().startedAt, startedAt);
});

test('stale connection generation cannot publish a frame', () => {
  const store = createRuntimeStore({ connectionGeneration: 8, protocol: 'tb' });
  store.transition({ type: 'frame-recorded', connectionGeneration: 7, frame: { protocol: 'tb' } });
  assert.equal(store.getState().frames.length, 0);
});

test('connect and disconnect invalidate prior generations and accumulated context', () => {
  const store = createRuntimeStore({
    protocol: 'tb', connectionGeneration: 3,
    frames: [{ protocol: 'tb', connectionGeneration: 3 }],
    parameterDraft: { register: '0xA300' }, parameterTransaction: { status: 'pending' },
    upgradeDraft: { file: 'firmware.bin' }, upgradeTransaction: { status: 'pending' }, evidence: { frameCount: 1 },
  });
  store.transition({ type: 'serial-connected', connectionGeneration: 4 });
  assert.equal(store.getState().connected, true);
  assert.equal(store.getState().connectionGeneration, 4);
  assert.deepEqual(store.getState().frames, []);
  assert.equal(store.getState().parameterDraft, null);
  assert.equal(store.getState().parameterTransaction, null);
  assert.equal(store.getState().upgradeDraft, null);
  assert.equal(store.getState().upgradeTransaction, null);
  assert.equal(store.getState().evidence, null);
  store.transition({ type: 'serial-disconnected' });
  assert.equal(store.getState().connected, false);
  assert.equal(store.getState().connectionGeneration, 5);
  store.transition({ type: 'frame-recorded', connectionGeneration: 4, frame: { protocol: 'tb' } });
  assert.deepEqual(store.getState().frames, []);
});

test('profile detection clears state scoped to the prior profile', () => {
  const store = createRuntimeStore({
    protocol: 'tb', profile: 'TB-09', detectedProfile: 'TB-09', connectionGeneration: 5,
    frames: [{ protocol: 'tb', connectionGeneration: 5 }],
    identity: { model: 'legacy' }, parsedState: { register: 1 }, metrics: [{ label: 'voltage' }], faults: [{ name: 'fault' }],
  });
  store.transition({ type: 'profile-detected', profile: 'TB-110' });
  assert.equal(store.getState().profile, 'TB-110');
  assert.equal(store.getState().detectedProfile, 'TB-110');
  assert.deepEqual(store.getState().frames, []);
  assert.equal(store.getState().identity, null);
  assert.equal(store.getState().parsedState, null);
  assert.deepEqual(store.getState().metrics, []);
  assert.deepEqual(store.getState().faults, []);
});

test('frame recording accepts only current protocol and generation and preserves import source', () => {
  const store = createRuntimeStore({ protocol: 'tb', connected: true, connectionGeneration: 9 });
  const imported = { protocol: 'tb', connectionGeneration: 9, source: 'import', hex: '01 02' };
  store.transition({ type: 'frame-recorded', protocol: 'aio', connectionGeneration: 9, frame: imported });
  store.transition({ type: 'frame-recorded', protocol: 'tb', connectionGeneration: 9, frame: imported });
  assert.equal(store.getState().frames.length, 1);
  assert.equal(store.getState().latestFrame.source, 'import');
  assert.notEqual(store.getState().frames, store.getState().latestFrame);
});

test('frame batch recording appends current frames with one notification', () => {
  const store = createRuntimeStore({ protocol: 'tb', connected: true, connectionGeneration: 9 });
  let notifications = 0;
  store.subscribe(() => { notifications += 1; });
  store.transition({
    type: 'frames-recorded',
    protocol: 'tb',
    connectionGeneration: 9,
    frames: [
      { protocol: 'tb', connectionGeneration: 9, hex: '01' },
      { protocol: 'aio', connectionGeneration: 9, hex: '02' },
      { protocol: 'tb', connectionGeneration: 8, hex: '03' },
      { protocol: 'tb', connectionGeneration: 9, hex: '04' },
    ],
  });
  assert.deepEqual(store.getState().frames.map(frame => frame.hex), ['01', '04']);
  assert.equal(store.getState().latestFrame.hex, '04');
  assert.equal(notifications, 1);
});

test('frames-cleared removes frame-derived state without changing session identity', () => {
  const store = createRuntimeStore({
    protocol: 'tb', connectionGeneration: 6,
    frames: [{ protocol: 'tb', connectionGeneration: 6 }],
    latestFrame: { protocol: 'tb', connectionGeneration: 6 }, deviceState: { voltage: 48 },
    identity: { model: 'controller' }, parsedState: { register: 1 }, metrics: [{ value: 48 }], faults: [{ active: true }],
  });
  const { sessionId, startedAt, protocol } = store.getState();
  store.transition({ type: 'frames-cleared' });
  assert.deepEqual(store.getState().frames, []);
  assert.equal(store.getState().latestFrame, null);
  assert.equal(store.getState().deviceState, null);
  assert.equal(store.getState().identity, null);
  assert.equal(store.getState().parsedState, null);
  assert.deepEqual(store.getState().metrics, []);
  assert.deepEqual(store.getState().faults, []);
  assert.equal(store.getState().sessionId, sessionId);
  assert.equal(store.getState().startedAt, startedAt);
  assert.equal(store.getState().protocol, protocol);
});

test('publish clamps protocols and filters incompatible frame patches', () => {
  const store = createRuntimeStore({ protocol: 'tb', connected: true, connectionGeneration: 2 });
  const valid = { protocol: 'tb', connectionGeneration: 2, hex: 'valid' };
  const wrongProtocol = { protocol: 'aio', connectionGeneration: 2, hex: 'wrong protocol' };
  const stale = { protocol: 'tb', connectionGeneration: 1, hex: 'stale' };
  store.publish({ protocol: 'invalid', frames: [valid, wrongProtocol, stale], latestFrame: stale });
  assert.equal(store.getState().protocol, 'tb');
  assert.deepEqual(store.getState().frames, [valid]);
  assert.equal(store.getState().latestFrame, null);
});

test('publish rejects frames without a connection generation', () => {
  const store = createRuntimeStore({ protocol: 'tb' });
  const unscoped = { protocol: 'tb', hex: 'unscoped' };
  store.publish({ frames: [unscoped], latestFrame: unscoped });
  assert.deepEqual(store.getState().frames, []);
  assert.equal(store.getState().latestFrame, null);
});

test('publish rejects connection generation rollback and bundled stale frames', () => {
  const store = createRuntimeStore({ protocol: 'tb', connected: true, connectionGeneration: 8 });
  const stale = { protocol: 'tb', connectionGeneration: 7, hex: 'stale' };
  store.publish({ connectionGeneration: 7, frames: [stale], latestFrame: stale });
  assert.equal(store.getState().connectionGeneration, 8);
  assert.deepEqual(store.getState().frames, []);
  assert.equal(store.getState().latestFrame, null);
});

test('publish applies the same context clearing when protocol changes', () => {
  const store = createRuntimeStore({
    protocol: 'tb', profile: 'TB-110', connectionGeneration: 3,
    frames: [{ protocol: 'tb', connectionGeneration: 3 }],
    deviceState: { voltage: 48 }, parameterDraft: { register: '0xA300' },
  });
  store.publish({ protocol: 'aio' });
  assert.equal(store.getState().protocol, 'aio');
  assert.equal(store.getState().profile, '');
  assert.deepEqual(store.getState().frames, []);
  assert.equal(store.getState().deviceState, null);
  assert.equal(store.getState().parameterDraft, null);
});

test('context-changing publish cannot restore bundled context-bound state', () => {
  const store = createRuntimeStore({ protocol: 'tb', profile: 'TB-110', connectionGeneration: 3 });
  const bundledFrame = { protocol: 'aio', connectionGeneration: 4, hex: 'bundled' };
  store.publish({
    protocol: 'aio', profile: 'AIO-1', detectedProfile: 'AIO-1', connectionGeneration: 4,
    frames: [bundledFrame], latestFrame: bundledFrame,
    deviceState: { voltage: 52 }, device: { model: 'bundled' }, identity: { serialNumber: 'bundled' },
    deviceIdentity: { model: 'bundled' }, parsedState: { register: 1 },
    metrics: [{ value: 52 }], faults: [{ active: true }],
    parameterDraft: { register: '0xA300' }, parameterDrafts: [{ register: '0xA301' }],
    parameterTransaction: { status: 'complete' }, parameterTransactions: [{ status: 'complete' }],
    upgradeDraft: { file: 'firmware.bin' }, upgradeDrafts: [{ file: 'firmware-2.bin' }],
    upgradeTransaction: { status: 'complete' }, upgradeTransactions: [{ status: 'complete' }],
    evidence: { realRxCount: 1 },
  });
  const state = store.getState();
  assert.equal(state.protocol, 'aio');
  assert.equal(state.profile, 'AIO-1');
  assert.equal(state.connectionGeneration, 4);
  assert.deepEqual(state.frames, []);
  assert.equal(state.latestFrame, null);
  assert.equal(state.deviceState, null);
  assert.equal(state.device, null);
  assert.equal(state.identity, null);
  assert.equal(state.deviceIdentity, null);
  assert.equal(state.parsedState, null);
  assert.deepEqual(state.metrics, []);
  assert.deepEqual(state.faults, []);
  assert.equal(state.parameterDraft, null);
  assert.deepEqual(state.parameterDrafts, []);
  assert.equal(state.parameterTransaction, null);
  assert.deepEqual(state.parameterTransactions, []);
  assert.equal(state.upgradeDraft, null);
  assert.deepEqual(state.upgradeDrafts, []);
  assert.equal(state.upgradeTransaction, null);
  assert.deepEqual(state.upgradeTransactions, []);
  assert.equal(state.evidence, null);
});

test('state collections are replaced and subscribers receive normalized state', () => {
  const inputFrames = [{ protocol: 'tb', connectionGeneration: 1 }];
  const store = createRuntimeStore({ protocol: 'tb', connected: true, connectionGeneration: 1 });
  const notifications = [];
  const unsubscribe = store.subscribe(state => notifications.push(state));
  const published = store.publish({ frames: inputFrames });
  inputFrames.push({ protocol: 'tb', connectionGeneration: 1 });
  assert.equal(published.frames.length, 1);
  assert.equal(notifications.length, 1);
  assert.equal(notifications[0], published);
  unsubscribe();
  store.transition({ type: 'frames-cleared' });
  assert.equal(notifications.length, 1);
});
