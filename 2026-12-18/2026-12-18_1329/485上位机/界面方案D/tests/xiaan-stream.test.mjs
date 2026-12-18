import test from 'node:test';
import assert from 'node:assert/strict';
import { XiaoanStream, xiaoanChecksum } from '../xiaan-stream.mjs';
import { parseXiaoanFrame } from '../frame-parser.mjs';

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

test('Xiaoan 0x11 version 7 expands confirmed low fault bits', () => {
  const bytes = frame(0x10, 0x11, [7, 0x09, 0x02, 0x12, 0x01, 0xE6, 0x00, 0x64, 0x00, 0x0A, 25, 0x00, 0x24, 0, 0, 10]);
  const result = parseXiaoanFrame(Uint8Array.from(bytes));

  assert.equal(result.rows.find(row => row.register === '0x11.fault.bit5')?.field, '霍尔故障');
  assert.equal(result.rows.find(row => row.register === '0x11.fault.bit5')?.rawValue, '1');
  assert.equal(result.rows.find(row => row.register === '0x11.fault.bit2')?.field, '欠压故障');
  assert.equal(result.rows.find(row => row.register === '0x11.fault.bit2')?.rawValue, '1');
  assert.equal(result.rows.find(row => row.register === '0x11.fault.bit1')?.rawValue, '0');
});
