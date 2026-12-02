import test from 'node:test';
import assert from 'node:assert/strict';
import { profiles, xiaoan, omi, modbusRead, modbusWrite, hex, scan, readPlan, parseReply, mergeWord, makeWrite, acknowledge } from '../src/ui/protocol.mjs';

test('小安 0x11 请求与三个版本的信息响应', () => {
  assert.equal(hex(xiaoan(0x10, 0x11)), 'AA 55 10 11 00 21');
  for (const version of [5, 6, 7]) {
    const payload = [version, 1, 2, 3, 1, 230, 0, 12, 0, 4, 7, ...(version === 5 ? [1] : [0, 1]), ...(version === 7 ? [0, 1] : [1]), 10];
    const plan = readPlan(profiles.xa, 0x10)[0];
    const values = parseReply(plan, xiaoan(0x10, 0x11, payload));
    assert.equal(values.voltage, '48.6');
    assert.equal(values.current, '1.2');
    assert.equal(values.fault, '堵转');
    assert.equal(values.soft, 1);
  }
});

test('欧米帧没有从站字段，双字节软件版本为小端', () => {
  assert.equal(hex(omi(0x21)), '5A 21 00 21');
  assert.equal(parseReply(readPlan(profiles.om, null)[0], omi(0x21, [1, 2])).firmware, 'V2.0.1');
});

test('两种 Modbus 配置使用不同设备地址和寄存器', () => {
  assert.equal(hex(modbusRead(1, 0x006b, 3)), '01 03 00 6B 00 03 74 17');
  assert.equal(profiles.tb.address, 4);
  assert.equal(profiles.sy.address, 1);
  assert.equal(hex(modbusWrite(1, 0x001a, 0x1234)).slice(0, 23), '01 10 00 1A 00 01 02 12');
  assert.equal(mergeWord(0x00a5, 0xff00, 1), 0x01a5);
  assert.equal(mergeWord(0xff00, 0x00ff, 37), 0xff25);
});

test('分包、粘包、噪声和校验失败不会丢掉后续有效帧', () => {
  const first = xiaoan(16, 0x11);
  const second = xiaoan(16, 0x15, [0]);
  const broken = second.slice(); broken[broken.length - 1] ^= 1;
  const partial = scan('xa', [0x91, ...first.slice(0, 3)]);
  assert.deepEqual(partial.rest, first.slice(0, 3));
  const result = scan('xa', [...partial.rest, ...first.slice(3), ...broken, ...second]);
  assert.deepEqual(result.frames.map(f => f.valid), [true, false, true]);
  assert.deepEqual(result.frames[2].bytes, second);
});

test('写入回执语义和输入校验', () => {
  const switching = profiles.xa.params.find(p => p.id === 'soft');
  const speed = profiles.xa.params.find(p => p.id === 'speedLimit');
  assert.throws(() => makeWrite(profiles.xa, 16, speed, 101));
  assert.throws(() => makeWrite(profiles.xa, 16, speed, ''));
  const request = makeWrite(profiles.xa, 16, switching, 1);
  assert.equal(acknowledge(request, xiaoan(16, 0x15, [0])), true);
  assert.throws(() => acknowledge(request, xiaoan(16, 0x15, [1])), /拒绝/);
});
