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
