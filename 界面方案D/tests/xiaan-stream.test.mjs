import test from 'node:test';
import assert from 'node:assert/strict';
import { XiaoanStream, xiaoanChecksum } from '../xiaan-stream.mjs';
import { parseXiaoanFrame } from '../frame-parser.mjs';
import { createDeviceState, mergeParsedFrame } from '../live-device-state.mjs';
import { buildMetricModels } from '../live-ui-model.mjs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../protocol-library-data.js');
const faultUi = require('../fault-ui-model.js');

function frame(address, command, payload) {
  const body = [address, command, payload.length, ...payload];
  return [0xAA, 0x55, ...body, xiaoanChecksum(body)];
}

test('Xiaoan stream resynchronizes and extracts an AA55 frame', () => {
  const bytes = frame(0x10, 0x11, [7, 0x31, 0x02, 0x12, 0x01, 0xE6, 0x00, 0x64, 0x00, 0x0A, 25, 0, 0, 0, 0, 10]);
  const stream = new XiaoanStream();
  const result = stream.push([0x00, 0xFF, ...bytes.slice(0, 7)], 1000).concat(stream.push(bytes.slice(7), 1010));
  assert.equal(result.length, 1);
  assert.equal(result[0].checksum, 'valid');
  assert.equal(result[0].bytes[3], 0x11);
});

test('Xiaoan 0x11 response exposes identity and engineering values', () => {
  const bytes = frame(0x10, 0x11, [7, 0x31, 0x02, 0x12, 0x01, 0xE6, 0x00, 0x64, 0x00, 0x0A, 25, 0, 0, 0, 0, 10]);
  const result = parseXiaoanFrame(Uint8Array.from(bytes));
  assert.equal(result.checksum, 'valid');
  assert.equal(result.detectedProfile, 'XA-L');
  assert.equal(result.rows.find(row => row.semantic === 'manufacturerCode')?.value, '0x31');
  assert.equal(result.rows.find(row => row.semantic === 'manufacturer')?.value, '未知厂商 (0x31)');
  assert.equal(result.rows.find(row => row.semantic === 'model')?.value, '0x02');
  assert.equal(result.rows.find(row => row.semantic === 'softwareVersion')?.value, '0x12');
  assert.equal(result.rows.find(row => row.field === '实时电压')?.value, '48.6 V');
  assert.equal(result.rows.find(row => row.field === '实时电流')?.value, '10.0 A');
  assert.equal(result.rows.find(row => row.field === '实时速度')?.value, '25 km/h');
});

test('Xiaoan maps confirmed manufacturer codes without inventing unavailable identity fields', () => {
  const bytes = frame(0x10, 0x11, [7, 0x09, 0x02, 0x12, 0x01, 0xE6, 0x00, 0x64, 0x00, 0x0A, 25, 0, 0, 0, 0, 10]);
  const result = parseXiaoanFrame(Uint8Array.from(bytes));
  assert.equal(result.rows.find(row => row.semantic === 'manufacturer')?.value, '赛盈');
  assert.equal(result.rows.some(row => row.semantic === 'hardwareVersion'), false);
  assert.equal(result.rows.some(row => row.semantic === 'serialNumber'), false);
});

test('Xiaoan 0x27 status response enables the anti-passenger card from documented gravity-motor bit', () => {
  const bytes = frame(0x10, 0x27, [0x06, 0x1D, 0x00, 0x44, 0x00, 0x00, 0, 0, 0, 0, 0, 0]);
  const parsed = parseXiaoanFrame(Uint8Array.from(bytes));
  let state = createDeviceState('xa');
  state = mergeParsedFrame(state, parsed, 1000);

  assert.equal(parsed.rows.find(row => row.semantic === 'passengerProtection')?.value, '开启');
  assert.equal(parsed.rows.find(row => row.semantic === 'overweightThreshold')?.value, '0 kg');
  assert.equal(parsed.rows.find(row => row.semantic === 'overloadThreshold')?.value, '68 kg');
  assert.equal(parsed.rows.find(row => row.field === '空车去皮阈值')?.value, '0.0 kg');
  assert.match(parsed.notice, /0x27 查询响应/);
  const card = buildMetricModels(state, { connected: true }, 'xa')[3];
  assert.equal(card.value, '开启');
  assert.equal(card.tone, 'enabled');
  assert.equal(card.detail, '超重阈值 0 kg · 超载阈值 68 kg');

  const disabled = parseXiaoanFrame(Uint8Array.from(frame(0x10, 0x27, [0x06, 0x1C, 0, 0x44, 0, 0, 0, 0, 0, 0, 0, 0])));
  state = mergeParsedFrame(state, disabled, 1100);
  const disabledCard = buildMetricModels(state, { connected: true }, 'xa')[3];
  assert.equal(disabledCard.value, '关闭');
  assert.equal(disabledCard.tone, 'disabled');
});

test('Xiaoan 0x11 V7 real capture decodes manufacturer and preserves vendor-defined model/version codes', () => {
  const bytes = frame(0x10, 0x11, [0x07, 0x09, 0x1B, 0x6E, 0x01, 0xFF, 0, 0, 0, 0, 0, 0, 0, 0, 0x04, 0]);
  const parsed = parseXiaoanFrame(Uint8Array.from(bytes));

  assert.equal(parsed.rows.find(row => row.field === '厂商代码')?.value, '0x09 · 赛盈');
  assert.equal(parsed.rows.find(row => row.field === '制造厂信息')?.value, '赛盈');
  assert.equal(parsed.rows.find(row => row.field === '型号')?.value, '0x1B');
  assert.match(parsed.rows.find(row => row.field === '型号')?.note || '', /厂商自定义/);
  assert.equal(parsed.rows.find(row => row.field === '软件版本')?.value, '0x6E');
  assert.match(parsed.rows.find(row => row.field === '软件版本')?.note || '', /厂商自定义/);
  assert.equal(parsed.rows.filter(row => /故障/.test(row.field) && row.type === 'Bit' && row.rawValue === '1').length, 0);
  const capture = { checksum: 'SUM 通过', hex: bytes.map(byte => byte.toString(16).padStart(2, '0')).join(' '), rows: parsed.rows };
  const faultState = faultUi.buildFaultState({ entries: globalThis.LinkbusProtocolLibraryEntries, protocol: 'xa', profile: 'XA-L', frames: [capture] });
  assert.equal(faultState.activeCount, 0);
  assert.equal(faultUi.frameHasActiveFault(capture, faultState.catalog), false);
});

test('Xiaoan 0x11 version 7 expands confirmed low fault bits', () => {
  const bytes = frame(0x10, 0x11, [7, 0x09, 0x02, 0x12, 0x01, 0xE6, 0x00, 0x64, 0x00, 0x0A, 25, 0x00, 0x24, 0, 0, 10]);
  const result = parseXiaoanFrame(Uint8Array.from(bytes));

  assert.equal(result.rows.find(row => row.register === '0x11.fault.bit5')?.field, '霍尔故障');
  assert.equal(result.rows.find(row => row.register === '0x11.fault.bit5')?.rawValue, '1');
  assert.equal(result.rows.find(row => row.register === '0x11.fault.bit2')?.field, '欠压故障');
  assert.equal(result.rows.find(row => row.register === '0x11.fault.bit2')?.rawValue, '1');
  assert.equal(result.rows.find(row => row.register === '0x11.fault.bit1')?.rawValue, '0');
});
