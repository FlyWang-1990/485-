import test from 'node:test';
import assert from 'node:assert/strict';
import { ModbusRtuStream } from '../modbus-stream.mjs';

test('reassembles a split response as soon as its declared length is complete', () => {
  const stream = new ModbusRtuStream();
  assert.deepEqual(stream.push([0x04, 0x03, 0x02], 1000), []);
  const frames = stream.push([0x00, 0x0A, 0xF4, 0x43], 1010);
  assert.equal(frames.length, 1);
  assert.equal(frames[0].hex, '04 03 02 00 0A F4 43');
  assert.equal(frames[0].checksum, 'valid');
});

test('keeps CRC-invalid complete frame as an error instead of parsing it', () => {
  const stream = new ModbusRtuStream();
  const [frame] = stream.push([0x04, 0x03, 0x02, 0x00, 0x0A, 0, 0], 2000);
  assert.equal(frame.checksum, 'invalid');
  assert.equal(frame.bytes.length, 7);
});

test('emits unknown or incomplete data as a residual, never as a decoded frame', () => {
  const stream = new ModbusRtuStream();
  stream.push([0x04, 0x03, 0x02], 3000);
  const [residual] = stream.flush(3050);
  assert.equal(residual.checksum, 'incomplete');
  assert.equal(residual.hex, '04 03 02');
});

test('extracts a complete response immediately without waiting for another serial read', () => {
  const stream = new ModbusRtuStream();
  const frames = stream.push([0x04, 0x03, 0x02, 0x00, 0x0A, 0xF4, 0x43], 4000);
  assert.equal(frames.length, 1);
  assert.equal(frames[0].checksum, 'valid');
});

test('extracts real TB-110 read and variable-length write requests from mixed bus bytes', () => {
  const stream = new ModbusRtuStream();
  const frames = stream.push([
    0xF5, 0xAA, 0x55, 0x06, 0x16, 0x00, 0x1C,
    0x04, 0x03, 0xB2, 0x07, 0x00, 0x01, 0x12, 0xE6,
    0x04, 0x03, 0x02, 0x4F, 0x4F, 0x01, 0x80,
    0x04, 0x10, 0xA1, 0x00, 0x00, 0x01, 0x02, 0xC0, 0x19, 0xB8, 0x00,
  ], 5000);
  assert.deepEqual(frames.map(frame => [frame.kind, frame.hex, frame.checksum]), [
    ['residual', 'F5 AA 55 06 16 00 1C', 'unknown'],
    ['request', '04 03 B2 07 00 01 12 E6', 'valid'],
    ['response', '04 03 02 4F 4F 01 80', 'valid'],
    ['request', '04 10 A1 00 00 01 02 C0 19 B8 00', 'valid'],
  ]);
});

test('does not turn non-device 55 06 byte fragments into fake Modbus CRC failures', () => {
  const stream = new ModbusRtuStream(40, [0x03, 0x04, 0x05]);
  const frames = stream.push([
    0x55, 0x06, 0x16, 0x00, 0x1C, 0xAA, 0x55, 0x06,
    0x16, 0x00, 0x1C, 0x04, 0x03, 0xA1,
  ], 6000);

  assert.deepEqual(frames.map(frame => [frame.kind, frame.hex, frame.checksum]), [
    ['residual', '55 06 16 00 1C AA 55 06 16 00 1C', 'unknown'],
  ]);
  assert.deepEqual(stream.pending, [0x04, 0x03, 0xA1]);
});
