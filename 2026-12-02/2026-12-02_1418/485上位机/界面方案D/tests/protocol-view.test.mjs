import test from 'node:test';
import assert from 'node:assert/strict';
import { metricsFor, parseFrame } from '../protocol-view.mjs';

test('小安、泰比特、欧米显示电压电流速度和防载人', () => {
  for (const id of ['xa','tb','om']) assert.deepEqual(metricsFor(id).map(x=>x.key), ['voltage','current','speed','passenger']);
});

test('一体机将速度和防载人替换为电机与电控温度', () => {
  assert.deepEqual(metricsFor('aio').map(x=>x.key), ['voltage','current','motorTemp','controllerTemp']);
});

test('报文解析使用当前协议的字段定义', () => {
  const frames = {
    tb: { valid: true, rows: [['0xA101', 'Uint16', '无故障', '车辆故障']] },
    aio: { valid: true, rows: [['0x0100', 'Uint16', '52.70 V', '母线电压 · 0.01V']] },
  };

  assert.equal(parseFrame('tb', frames.tb).rows[0].register, '0xA101');
  assert.equal(parseFrame('aio', frames.aio).rows[0].register, '0x0100');
});

