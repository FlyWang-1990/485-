import test from 'node:test';
import assert from 'node:assert/strict';
import { parseImportedFrame, summarizeLiveFrame } from '../frame-parser.mjs';

test('parses imported Modbus response and preserves source/raw bytes', () => {
  const result = parseImportedFrame('tb', '01 03 02 00 0A 38 43');
  assert.equal(result.source, 'import');
  assert.equal(result.rawHex, '01 03 02 00 0A 38 43');
  assert.equal(result.checksum, 'valid');
  assert.equal(result.rows.length, 0);
  assert.match(result.notice, /寄存器映射/);
});

test('rejects invalid hex without dropping original input', () => {
  const result = parseImportedFrame('tb', '04 03 GG');
  assert.equal(result.rawHex, '04 03 GG');
  assert.equal(result.checksum, 'unavailable');
  assert.match(result.notice, /HEX/);
});

test('does not label a bad Modbus checksum as valid', () => {
  const result = parseImportedFrame('aio', '01 03 02 00 01 00 00');
  assert.equal(result.checksum, 'invalid');
  assert.equal(result.rows.length, 0);
  assert.match(result.notice, /CRC/);
});

test('maps paired request and response to library register definitions only after both CRCs pass', () => {
  const result = parseImportedFrame('tb', 'TX: 11 03 00 6B 00 01 F7 46\nRX: 11 03 02 00 0A F9 80');
  assert.equal(result.checksum, 'valid');
  assert.equal(result.rows[0].register, '0x006B');
  assert.equal(result.rows[0].rawValue, '0x000A');
  assert.match(result.rows[0].note, /协议库未找到字段映射/);
});

test('summarizes a valid passive Modbus response for the live parse table', () => {
  const result = summarizeLiveFrame('tb', 'TB-110', Uint8Array.from([0x01, 0x03, 0x02, 0x00, 0x0A, 0x38, 0x43]));
  assert.equal(result.checksum, 'valid');
  assert.deepEqual(result.rows.map(row => row.register), ['从机地址', '功能码', '数据长度', '数据字节', 'CRC16']);
  assert.equal(result.rows[0].value, '01');
  assert.equal(result.rows[3].value, '00 0A');
});