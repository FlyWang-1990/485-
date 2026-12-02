import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';

const compilerUrl = new URL('../tools/parameter-registry-compiler.mjs', import.meta.url);
const browserLibrary = new URL('../protocol-library-data.js', import.meta.url);
const hostRegistry = new URL('../../src/desktop/Protocols/parameter-execution-registry.json', import.meta.url);

test('compiler module import has no generated-file side effects', async () => {
  const before = await Promise.all([browserLibrary, hostRegistry].map(async url => ({
    content: await readFile(url),
    mtimeMs: (await stat(url)).mtimeMs,
  })));

  await import(`${compilerUrl.href}?side-effect-check=${Date.now()}`);

  const after = await Promise.all([browserLibrary, hostRegistry].map(async url => ({
    content: await readFile(url),
    mtimeMs: (await stat(url)).mtimeMs,
  })));
  assert.deepEqual(after, before);
});

test('compiler parses only protocol-specific executable addresses', async () => {
  const { parseParameterAddress } = await import(compilerUrl);

  assert.deepEqual(parseParameterAddress({ protocol: 'tb', address: 'A304' }), {
    kind: 'modbus-register',
    register: 0xA304,
  });
  assert.deepEqual(parseParameterAddress({ protocol: 'aio', address: '0103' }), {
    kind: 'modbus-register',
    register: 0x0103,
  });
  assert.deepEqual(parseParameterAddress({ protocol: 'xa', address: '0x12 speed' }), {
    kind: 'xiaan-field',
    command: 0x12,
    field: 'speed',
  });
  assert.deepEqual(parseParameterAddress({ protocol: 'xa', address: 'c=45 param.speed' }), {
    kind: 'xiaan-json-field',
    command: 45,
    field: 'param.speed',
  });
  assert.equal(parseParameterAddress({ protocol: 'tb', address: 'A100.lo' }), null);
  assert.equal(parseParameterAddress({ protocol: 'aio', address: '0112/0113' }), null);
  assert.equal(parseParameterAddress({ protocol: 'xa', address: '0x17 magic=A5' }), null);
  assert.equal(parseParameterAddress({ protocol: 'om', address: '0x15 byte[1]' }), null);
});

test('compiler accepts only complete enum syntax and rejects embedded explanations', async () => {
  const { parseNamedEnum } = await import(compilerUrl);

  assert.deepEqual(parseNamedEnum('1；0关/1开', '枚举'), [
    { value: 0, name: '关' },
    { value: 1, name: '开' },
  ]);
  assert.equal(parseNamedEnum('1；sw0开1关；c82状态依锁型', '枚举'), null);
  assert.equal(parseNamedEnum('1；112超时0–10s默认5；113默认60s', '枚举'), null);
  assert.equal(parseNamedEnum('1；0关/0开', '枚举'), null);
});

test('compiler excludes actions, workflows, debugging, and unsplit compound parameters', async () => {
  const { compileParameterRegistry } = await import(compilerUrl);
  const base = {
    protocol: 'xa',
    profileId: 'XA-D',
    version: 'test',
    type: 'integer',
    endian: 'JSON',
    scale: '1；0关/1开',
    unit: '枚举',
    access: 'W',
    status: 'needs-hardware-verification',
  };
  const rows = compileParameterRegistry([
    { ...base, id: 'ATOMIC', field: '缓启动', address: 'c=48 sw' },
    { ...base, id: 'XD24', field: '后轮/仓/电池/头盔/钢丝/尾箱锁', address: 'c=28/40/84/82/86/102 param.sw；c29为仅开启' },
    { ...base, id: 'XD34', field: '串口发送调试/临时触点测试', address: 'c=112 debugCmd/debugPort/hexData/timeout；c=113 stateCmd/timeout' },
    { ...base, id: 'RESET', field: '重启/复位', address: 'c=21 state' },
    { ...base, id: 'BIND', field: '绑定/解绑', address: 'c=107 state' },
    { ...base, id: 'LIGHT', field: '大灯', address: 'c=56 sw' },
  ]);

  assert.deepEqual(rows.map(row => row.id), ['ATOMIC']);
});

test('compiler distinguishes atomic candidates from retained blocked composites', async () => {
  const { compileParameterRegistry } = await import(compilerUrl);
  const rows = compileParameterRegistry([
    {
      id: 'IG15',
      protocol: 'aio',
      profileId: 'IG-G',
      field: '目标速度/使能动力',
      address: '0111',
      type: 'u16',
      endian: 'BE',
      scale: '1；0–1500；0禁止驱动，>1000弱磁',
      unit: '‰',
      access: 'RW/动力',
      status: 'needs-hardware-verification',
    },
    {
      id: 'OM12',
      protocol: 'om',
      profileId: 'OM',
      field: '速度模式/巡航/启动方式',
      address: '0x11模式；0x12巡航；0x13启动',
      type: 'u8',
      endian: '单字节',
      scale: '1；模式0/1/2；巡航0/1；启动0非零1零',
      unit: '枚举',
      access: 'W',
      status: 'needs-hardware-verification',
    },
    {
      id: 'OM14',
      protocol: 'om',
      profileId: 'OM',
      field: '心跳控制',
      address: '0x30 油门/刹车/状态',
      type: 'u8×3',
      endian: '单字节',
      scale: '1；油门刹车0–255，正值可启动/刹车',
      unit: '原始控制量',
      access: 'W/动力',
      status: 'needs-hardware-verification',
    },
  ]);

  assert.deepEqual(rows.map(row => row.id), ['IG15', 'OM12']);
  assert.deepEqual(rows[0].parsedAddress, { kind: 'modbus-register', register: 0x0111 });
  assert.equal(rows[0].candidateKind, 'atomic');
  assert.equal(rows[0].encoding.complete, true);
  assert.equal(rows[0].risk, 'high');
  assert.equal(rows[0].productionEnabled, false);
  assert.equal(rows[1].candidateKind, 'blocked-composite');
  assert.equal(rows[1].parsedAddress, null);
  assert.equal(rows[1].encoding.complete, false);
  assert.equal(rows[1].encoding.blockers.includes('compound-definition-not-split'), true);
  assert.equal(rows[1].encoding.blockers.includes('address-not-executable'), true);
});

test('compiler parses raw offsets but keeps missing ranges blocked', async () => {
  const { compileParameterEncoding } = await import(compilerUrl);
  const compiled = compileParameterEncoding({
    protocol: 'aio',
    address: '0103',
    type: 'u8',
    endian: '单字节',
    scale: 'raw-50',
    unit: '℃',
  });

  assert.deepEqual(compiled.parsedAddress, { kind: 'modbus-register', register: 0x0103 });
  assert.equal(compiled.scale, 1);
  assert.equal(compiled.offset, -50);
  assert.equal(compiled.range, null);
  assert.equal(compiled.encoding.complete, false);
  assert.deepEqual(compiled.encoding.blockers, ['range-or-enum-not-explicit']);
});

test('compiled execution records carry explicit transaction contracts and stay gated', async () => {
  const { compileParameterRegistry } = await import(compilerUrl);
  const rows = compileParameterRegistry([{
    id: 'IG15',
    protocol: 'aio',
    profileId: 'IG-G',
    field: '目标速度',
    address: '0111',
    type: 'u16',
    endian: 'BE',
    scale: '1；0–1500',
    unit: '‰',
    access: 'RW/动力',
    status: 'needs-hardware-verification',
    source: 'S8 p.8',
    ledger: 'H18',
  }]);

  assert.equal(rows.length, 1);
  const row = rows[0];
  assert.equal(row.kind, 'parameter');
  assert.equal(row.category, '行驶与动力');
  assert.deepEqual(row.read, { kind: 'declared-unverified' });
  assert.deepEqual(row.write, { kind: 'declared-unverified' });
  assert.deepEqual(row.verify, { kind: 'readback-equals-target' });
  assert.equal(row.validationEvidence.ledger, 'H18');
  assert.equal(row.validationEvidence.source, 'S8 p.8');
  assert.equal(row.hardwareVerified, false);
  assert.equal(row.productionEnabled, false);
  assert.equal(row.executable, false);
});
