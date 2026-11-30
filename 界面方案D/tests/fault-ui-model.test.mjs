import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../protocol-library-data.js');
const model = require('../fault-ui-model.js');
const entries = globalThis.LinkbusProtocolLibraryEntries;

test('TB compound register expands into named fault capsules without reserved or bit labels', () => {
  const catalog = model.buildFaultCatalog(entries, 'tb', 'TB-110');
  const names = catalog.map(item => item.name);

  assert.equal(names.includes('霍尔故障'), true);
  assert.equal(names.includes('转把故障'), true);
  assert.equal(names.includes('控制器故障'), true);
  assert.equal(catalog.some(item => /bit|预留/i.test(item.name)), false);
});

test('one active TB bit activates only its matching fault and retains the triggering frame', () => {
  const frame = {
    hex: '04 03 02 80 00 34 44',
    rows: [
      { register: '0xA101.bit15', type: 'Bit', rawValue: '1', value: '开启', field: '霍尔故障', note: '霍尔故障' },
      { register: '0xA101.bit14', type: 'Bit', rawValue: '0', value: '关闭', field: '转把故障', note: '转把故障' },
    ],
  };
  const state = model.buildFaultState({ entries, protocol: 'tb', profile: 'TB-110', frames: [frame] });
  const hall = state.items.find(item => item.name === '霍尔故障');
  const throttle = state.items.find(item => item.name === '转把故障');

  assert.equal(hall.active, true);
  assert.equal(hall.frameHex, frame.hex);
  assert.equal(throttle.active, false);
  assert.equal(state.activeCount, 1);
});

test('multiple active rows from one response activate every matching fault', () => {
  const frame = {
    hex: '04 03 02 C0 00 24 44',
    rows: [
      { register: '0xA101.bit15', type: 'Bit', rawValue: '1', value: '开启', field: '霍尔故障' },
      { register: '0xA101.bit14', type: 'Bit', rawValue: '1', value: '开启', field: '转把故障' },
    ],
  };
  const state = model.buildFaultState({ entries, protocol: 'tb', profile: 'TB-110', frames: [frame] });

  assert.deepEqual(state.items.filter(item => item.active).map(item => item.name).sort(), ['转把故障', '霍尔故障']);
  assert.deepEqual(state.activeFrameHexes, [frame.hex]);
});

test('unknown parsed active fault is appended instead of being discarded', () => {
  const frame = {
    hex: '04 03 02 00 01 74 44',
    rows: [{ register: '0xDEAD.bit2', type: 'Bit', rawValue: '1', value: '故障', field: '通信链路故障', note: '真实设备响应' }],
  };
  const state = model.buildFaultState({ entries, protocol: 'tb', profile: 'TB-110', frames: [frame] });
  const item = state.items.find(candidate => candidate.name === '通信链路故障');

  assert.equal(item?.active, true);
  assert.equal(item?.frameHex, frame.hex);
  assert.equal(item?.source, '当前真实响应');
});

test('a later normal response clears an unknown active fault and its persistent frame marker', () => {
  const active = {
    hex: '5A 10 0A 20 01 00',
    rows: [{ register: '0x20', type: 'Uint8', rawValue: '1', value: '控制器故障', field: '控制器故障', note: '故障码' }],
  };
  const cleared = {
    hex: '5A 10 0A 20 00 00',
    rows: [{ register: '0x20', type: 'Uint8', rawValue: '0', value: '正常', field: '控制器故障', note: '故障码' }],
  };
  const state = model.buildFaultState({ entries, protocol: 'om', profile: 'OM', frames: [active, cleared] });

  assert.equal(state.activeCount, 0);
  assert.deepEqual(state.activeFrameHexes, []);
});

test('ordinary enabled state bits are not reported as unknown faults', () => {
  const frame = {
    checksum: 'CRC 通过',
    hex: '04 10 A3 18 00 01 02 A3 00 71 22',
    rows: [
      { register: '0xA318.bit15', type: 'Bit', rawValue: '1', value: '开启', field: '电机模式' },
      { register: '0xA318.bit9', type: 'Bit', rawValue: '1', value: '开启', field: '超重阈值使能' },
      { register: '0xA318.bit8', type: 'Bit', rawValue: '1', value: '开启', field: '超重功能开关' },
    ],
  };
  const state = model.buildFaultState({ entries, protocol: 'tb', profile: 'TB-110', frames: [frame] });

  assert.equal(state.activeCount, 0);
  assert.equal(state.items.some(item => item.name === '未定义故障'), false);
});

test('checksum-invalid bus fragments never become device faults', () => {
  const frame = {
    checksum: 'CRC 错误',
    hex: '55 06 16 00 1C AA 55 06',
    rows: [{ register: 'CRC16', type: 'CRC16', value: '错误', field: 'CRC16', note: 'CRC 校验错误' }],
  };
  const state = model.buildFaultState({ entries, protocol: 'tb', profile: 'TB-110', frames: [frame] });

  assert.equal(state.activeCount, 0);
  assert.equal(state.items.some(item => item.name === '错误'), false);
  assert.equal(model.frameHasActiveFault(frame, state.catalog), false);
});

test('frame detection marks only frames carrying active faults', () => {
  const active = { rows: [{ register: '0xA101.bit11', type: 'Bit', rawValue: '1', value: '开启', field: '控制器故障' }] };
  const normal = { rows: [{ register: '0xA101.bit11', type: 'Bit', rawValue: '0', value: '关闭', field: '控制器故障' }] };
  const catalog = model.buildFaultCatalog(entries, 'tb', 'TB-110');

  assert.equal(model.frameHasActiveFault(active, catalog), true);
  assert.equal(model.frameHasActiveFault(normal, catalog), false);
});

test('all four supported protocol families expose documented fault catalogs', () => {
  const cases = [['xa', 'XA-U'], ['tb', 'TB-110'], ['om', 'OM'], ['aio', 'IG-G']];

  for (const [protocol, profile] of cases) {
    const catalog = model.buildFaultCatalog(entries, protocol, profile);
    assert.equal(catalog.length > 0, true, `${protocol}/${profile} should have fault definitions`);
    assert.equal(catalog.some(item => /预留|bit/i.test(item.name)), false, `${protocol}/${profile} should hide technical labels`);
  }
});

test('catalog excludes configuration and documentation gaps while keeping explicit fault names', () => {
  const xa = model.buildFaultCatalog(entries, 'xa', 'XA-L');
  const tb = model.buildFaultCatalog(entries, 'tb');
  const om = model.buildFaultCatalog(entries, 'om', 'OM');
  const aio = model.buildFaultCatalog(entries, 'aio', 'IG-G');

  assert.equal(xa.some(item => item.name === '霍尔故障'), true);
  assert.equal(xa.some(item => /升级/.test(item.name)), false);
  assert.equal(tb.some(item => /配置候选|功能位缺失|阈值|设置/.test(item.name)), false);
  assert.equal(tb.some(item => item.name === '欠压故障'), true);
  assert.equal(om.some(item => item.name === '充电过流保护'), true);
  assert.equal(aio.some(item => item.name === '缺相故障'), true);
});
