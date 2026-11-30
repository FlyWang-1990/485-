import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDeviceIdentityItems, buildMetricModels, createModbusRequestTracker, recentParsedFrames, runtimeDeviceModel } from '../live-ui-model.mjs';
import { parseLiveRequest } from '../frame-parser.mjs';
import { createDeviceState, mergeParsedFrame } from '../live-device-state.mjs';

test('Modbus request tracker preserves same-length reads and matches the nearest preceding request', () => {
  const tracker = createModbusRequestTracker();
  tracker.remember({ address: 0x04, functionCode: 3, start: 0xA103, count: 1 }, 1000);
  tracker.remember({ address: 0x04, functionCode: 3, start: 0xA108, count: 1 }, 1100);
  tracker.remember({ address: 0x04, functionCode: 3, start: 0xA109, count: 1 }, 1200);

  assert.equal(tracker.size(), 3);
  assert.equal(tracker.match(Uint8Array.from([0x04, 0x03, 0x02, 0x00, 0x1A, 0xF5, 0x8F]), 1250)?.start, 0xA109);
  assert.equal(tracker.match(Uint8Array.from([0x04, 0x03, 0x02, 0x00, 0x00, 0x74, 0x44]), 1300)?.start, 0xA108);
  assert.equal(tracker.match(Uint8Array.from([0x04, 0x03, 0x02, 0x10, 0x00, 0x79, 0x84]), 1350)?.start, 0xA103);
});

test('recent parsed frames keeps multiple current-protocol groups in chronological order', () => {
  const frames = [
    { protocol: 'tb', dir: 'TX', hidden: false, rows: [{ register: '0xA304' }] },
    { protocol: 'xa', dir: 'RX', hidden: false, rows: [{ register: '0x11' }] },
    { protocol: 'tb', dir: 'RX', hidden: false, rows: [{ register: '0xA304..0xA305' }] },
    { protocol: 'tb', dir: 'RX', hidden: true, rows: [{ register: 'hidden' }] },
    { protocol: 'tb', dir: 'RX', hidden: false, rows: [{ register: '0xA318' }] },
  ];

  assert.deepEqual(recentParsedFrames(frames, 'tb', 'all', 80), [frames[0], frames[2], frames[4]]);
  assert.deepEqual(recentParsedFrames(frames, 'tb', 'RX', 1), [frames[4]]);
});

test('four card models use real semantic values and do not invent unavailable current', () => {
  const deviceState = {
    updatedAt: 1000,
    values: {
      voltage: { value: '51.459 V' },
      speed: { value: '0.0 km/h' },
      passengerProtection: { value: '开启', note: '重力感应电机' },
      overweightThreshold: { value: '68' },
      overweight: { value: '关闭' },
    },
  };

  const metrics = buildMetricModels(deviceState, { connected: true });
  assert.deepEqual(metrics.map(item => item.label), ['实时电压', '实时电流', '实时速度', '防载人']);
  assert.equal(metrics[0].value, '51.459 V');
  assert.equal(metrics[0].detail, '');
  assert.equal(metrics[0].status, '');
  assert.equal(metrics[1].value, '—');
  assert.equal(metrics[1].detail, '');
  assert.equal(metrics[1].status, '');
  assert.equal(metrics[2].value, '0.0 km/h');
  assert.equal(metrics[2].detail, '');
  assert.equal(metrics[2].status, '');
  assert.equal(metrics[3].value, '开启');
  assert.equal(metrics[3].detail, '载人阈值 68');
  assert.equal(metrics[3].status, '重力感应电机');
  assert.equal(metrics[3].tone, 'enabled');
});

test('anti-passenger card becomes warning only from a real overweight state', () => {
  const metrics = buildMetricModels({ values: {
    passengerProtection: { value: '开启', note: '重力感应电机' },
    overweightThreshold: { value: '68' },
    overweight: { value: '开启' },
  } }, { connected: true });
  assert.equal(metrics[3].tone, 'warning');
  assert.equal(metrics[3].status, '超重触发');
});

test('real A102 bit6 passenger trigger overrides the configured anti-passenger idle presentation', () => {
  let state = createDeviceState('tb');
  state = mergeParsedFrame(state, parseLiveRequest('tb', '', Uint8Array.from([
    0x04, 0x10, 0xA3, 0x18, 0x00, 0x01, 0x02, 0xA3, 0x00, 0x71, 0x22,
  ])), 1000);
  state = mergeParsedFrame(state, globalThis.LinkbusFrameParser.parseLiveResponse('tb', '', Uint8Array.from([
    0x04, 0x03, 0x18, 0xC0, 0x19, 0x00, 0x00, 0x00, 0x40, 0x10, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x1A,
    0x00, 0x00, 0x00, 0x00, 0x16, 0x3A,
  ]), null), 1100);

  const card = buildMetricModels(state, { connected: true }, 'tb')[3];
  assert.equal(state.values.passenger.value, '开启');
  assert.equal(state.values.overweight.value, '关闭');
  assert.equal(card.value, '已载人');
  assert.equal(card.status, '载人触发');
  assert.equal(card.tone, 'warning');
});

test('runtime device identity prefers parsed semantic values', () => {
  const values = {
    protocolVersion: { value: '7' }, manufacturer: { value: 'sine-power-20b03' },
    manufacturerCode: { value: '9' }, model: { value: '0x0D1B' },
    hardwareModel: { value: '0x0D' }, customerModel: { value: '0x1B' },
    hardwareVersion: { value: 'V1.0' }, softwareVersion: { value: 'V1.0.9.0' },
    serialNumber: { value: '2021-21-09-00010' },
  };
  const device = runtimeDeviceModel({ values, rows: [] }, { name: '泰比特' });
  assert.equal(device.manufacturer, 'sine-power-20b03');
  assert.equal(device.model, '0x0D1B');
  assert.equal(device.hardwareModel, '0x0D');
  assert.equal(device.customerModel, '0x1B');
  assert.equal(device.softwareVersion, 'V1.0.9.0');
  assert.equal(device.hardwareVersion, 'V1.0');
  assert.equal(device.serialNumber, '2021-21-09-00010');
});

test('Taibite device identity follows the photographed A000-A015 register table', () => {
  const taibite = buildDeviceIdentityItems({
    protocolVersion: 'V1.1.10', deviceType: 'MC (04)', manufacturer: 'sine-power-20b03', manufacturerCode: '0x09',
    model: '0x0D1B', hardwareModel: '0x0D', customerModel: '0x1B', hardwareVersion: 'V1.0',
    softwareVersion: 'V1.0.9.0', serialNumber: '2021-21-09-00010',
  }, 'tb');

  assert.deepEqual(taibite, [
    { label: '设备类型', value: 'MC (04)' },
    { label: '厂商', value: 'sine-power-20b03' },
    { label: '软件版本', value: 'V1.0.9.0' },
    { label: '硬件版本', value: 'V1.0' },
    { label: '设备序列号', value: '2021-21-09-00010' },
    { label: '硬件型号', value: '0x0D' },
    { label: '客户型号', value: '0x1B' },
  ]);
  assert.equal(taibite.some(item => ['协议版本', '厂商代码', '型号'].includes(item.label)), false);
});

test('each protocol identity omits unsupported and unread values instead of placeholders', () => {
  const xiaoan = buildDeviceIdentityItems({
    protocolVersion: 'V7', manufacturer: '赛盈', manufacturerCode: '0x09', model: '0x02', softwareVersion: '0x12',
  }, 'xa');
  assert.deepEqual(xiaoan.map(item => item.label), ['协议版本', '厂商', '厂商代码', '型号', '软件版本']);

  const aio = buildDeviceIdentityItems({ manufacturer: '华慧', model: '', softwareVersion: 'V2.3' }, 'aio');
  assert.deepEqual(aio, [{ label: '厂商', value: '华慧' }, { label: '软件版本', value: 'V2.3' }]);
  assert.equal([...xiaoan, ...aio].some(item => item.value === '—' || !item.value), false);
});

test('real checksum-valid TB write traffic updates the four-card state without fabricating current', () => {
  let state = createDeviceState('tb');
  state = mergeParsedFrame(state, parseLiveRequest('tb', '', Uint8Array.from([
    0x04, 0x10, 0xA3, 0x00, 0x00, 0x10, 0x20,
    0xC0, 0x19, 0x6A, 0xF2, 0x82, 0x6E, 0x38, 0x38, 0x00, 0x00, 0xC9, 0x03, 0x26, 0x40,
    0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x1A, 0x40, 0x00, 0x35, 0xE1, 0x49,
  ])), 1000);
  state = mergeParsedFrame(state, parseLiveRequest('tb', '', Uint8Array.from([0x04, 0x10, 0xA3, 0x18, 0x00, 0x01, 0x02, 0xA3, 0x00, 0x71, 0x22])), 1100);
  state = mergeParsedFrame(state, parseLiveRequest('tb', '', Uint8Array.from([0x04, 0x10, 0xA3, 0x19, 0x00, 0x02, 0x04, 0x44, 0x00, 0x44, 0x00, 0xE8, 0x02])), 1200);
  const metrics = buildMetricModels(state, { connected: true }, 'tb');
  assert.equal(metrics[0].value, '51.459 V');
  assert.equal(metrics[1].value, '—');
  assert.equal(metrics[3].value, '开启');
  assert.equal(metrics[3].detail, '载人阈值 68');
});

test('AIO uses temperature cards and does not retain another protocol state', () => {
  const metrics = buildMetricModels({ protocol: 'aio', values: {
    voltage: { value: '48.0 V' }, current: { value: '1.2 A' },
    motorTemperature: { value: '36 ℃' }, controllerTemperature: { value: '31 ℃' },
    speed: { value: '12 km/h' },
  } }, { connected: true }, 'aio');
  assert.deepEqual(metrics.map(item => item.label), ['实时电压', '实时电流', '电机温度', '电控温度']);
  assert.deepEqual(metrics.map(item => item.value), ['48.0 V', '1.2 A', '36 ℃', '31 ℃']);
});

test('live passenger card does not flash warning when configuration and runtime frames alternate', () => {
  let state = createDeviceState('tb');
  state = mergeParsedFrame(state, parseLiveRequest('tb', '', Uint8Array.from([0x04, 0x10, 0xA3, 0x18, 0x00, 0x01, 0x02, 0xA3, 0x00, 0x71, 0x22])), 1000);
  const configured = buildMetricModels(state, { connected: true }, 'tb')[3];
  state = mergeParsedFrame(state, globalThis.LinkbusFrameParser.parseLiveResponse('tb', '', Uint8Array.from([
    0x04, 0x03, 0x18, 0xC0, 0x19, 0x00, 0x00, 0x00, 0x00, 0x10, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x1A,
    0x00, 0x00, 0x00, 0x00, 0x03, 0xF5,
  ]), null), 1100);
  const runtime = buildMetricModels(state, { connected: true }, 'tb')[3];
  assert.equal(configured.tone, 'enabled');
  assert.equal(runtime.tone, 'enabled');
  assert.notEqual(configured.status, '超重触发');
  assert.notEqual(runtime.status, '超重触发');
});

test('request tracker matches Modbus 0x10 acknowledgements by address and range', () => {
  const tracker = createModbusRequestTracker();
  tracker.remember({ address: 0x04, functionCode: 0x10, start: 0xA318, count: 1 }, 1000);
  const matched = tracker.match(Uint8Array.from([0x04, 0x10, 0xA3, 0x18, 0x00, 0x01, 0xA3, 0xDF]), 1100);
  assert.equal(matched?.start, 0xA318);
  assert.equal(matched?.count, 1);
});
