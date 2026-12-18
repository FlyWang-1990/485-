import test from 'node:test';
import assert from 'node:assert/strict';
import '../protocol-library-data.js';
import { parseImportedFrame, parseLiveRequest, parseLiveResponse, summarizeLiveFrame } from '../frame-parser.mjs';
import { createDeviceState, mergeParsedFrame } from '../live-device-state.mjs';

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
  assert.match(result.rows[0].note, /未定义此寄存器|协议库未找到字段映射/);
});

test('summarizes a valid passive Modbus response for the live parse table', () => {
  const result = summarizeLiveFrame('tb', 'TB-110', Uint8Array.from([0x01, 0x03, 0x02, 0x00, 0x0A, 0x38, 0x43]));
  assert.equal(result.checksum, 'valid');
  assert.deepEqual(result.rows.map(row => row.register), ['从机地址', '功能码', '数据长度', '数据字节', 'CRC16']);
  assert.equal(result.rows[0].value, '01');
  assert.equal(result.rows[3].value, '00 0A');
});

test('maps the real TB-110 B207 response using its preceding passive request', () => {
  const result = parseLiveResponse('tb', 'TB-110', Uint8Array.from([0x04, 0x03, 0x02, 0x4F, 0x4F, 0x01, 0x80]), {
    address: 0x04,
    functionCode: 0x03,
    start: 0xB207,
    count: 1,
  });
  assert.equal(result.checksum, 'valid');
  assert.equal(result.rows.find(row => row.register === '0xB207.hi')?.value, '79%');
  assert.equal(result.rows.find(row => row.register === '0xB207.lo')?.value, '79%');
  assert.equal(result.rows.some(row => row.field === '原始寄存器'), false);
});

test('expands TB-110 A318 passenger configuration into named bit rows', () => {
  const result = parseLiveResponse('tb', '', Uint8Array.from([0x04, 0x03, 0x02, 0xC3, 0x80, 0x25, 0x14]), {
    address: 0x04,
    functionCode: 0x03,
    start: 0xA318,
    count: 1,
  });
  assert.equal(result.detectedProfile, 'TB-110');
  assert.equal(result.rows.find(row => row.register === '0xA318.bit15')?.value, '开启');
  assert.equal(result.rows.find(row => row.register === '0xA318.bit14')?.value, '开启');
  assert.equal(result.rows.find(row => row.register === '0xA318.bit7')?.value, '开启');
  assert.equal(result.rows.some(row => row.field === '原始寄存器'), false);
});

test('decodes documented AIO 0x0104 fault bits instead of leaving a raw word', () => {
  const bytes = Uint8Array.from([0x01, 0x03, 0x02, 0x88, 0x00, 0x00, 0x00]);
  let crc = 0xFFFF;
  for (const byte of bytes.slice(0, -2)) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xA001 : crc >>> 1;
  }
  bytes[bytes.length - 2] = crc & 0xFF;
  bytes[bytes.length - 1] = crc >> 8;

  const result = parseLiveResponse('aio', 'IG-G', bytes, { address: 0x01, functionCode: 3, start: 0x0104, count: 1 });
  assert.equal(result.rows.find(row => row.register === '0x0104.bit15')?.field, '霍尔故障');
  assert.equal(result.rows.find(row => row.register === '0x0104.bit15')?.rawValue, '1');
  assert.equal(result.rows.find(row => row.register === '0x0104.bit11')?.field, '欠压故障');
  assert.equal(result.rows.find(row => row.register === '0x0104.bit11')?.rawValue, '1');
  assert.equal(result.rows.some(row => row.field === '协议未定义'), false);
});

test('decodes TB-110 A319 high and low threshold bytes without inventing units', () => {
  const result = parseLiveResponse('tb', '', Uint8Array.from([0x04, 0x03, 0x02, 0x96, 0x1E, 0x9B, 0xEC]), {
    address: 0x04,
    functionCode: 0x03,
    start: 0xA319,
    count: 1,
  });
  assert.equal(result.rows.find(row => row.register === '0xA319.hi')?.value, '150');
  assert.equal(result.rows.find(row => row.register === '0xA319.lo')?.value, '30');
  assert.doesNotMatch(result.rows.map(row => row.value).join(' '), /kg/);
});

test('accumulated device state retains semantic values across later register frames', () => {
  let state = createDeviceState('tb');
  state = mergeParsedFrame(state, parseLiveResponse('tb', '', Uint8Array.from([0x04, 0x03, 0x04, 0x00, 0x00, 0xBB, 0x80, 0xDC, 0x63]), { address: 0x04, functionCode: 3, start: 0xB203, count: 2 }), 1000);
  state = mergeParsedFrame(state, parseLiveResponse('tb', '', Uint8Array.from([0x04, 0x03, 0x02, 0x4F, 0x4F, 0x01, 0x80]), { address: 0x04, functionCode: 3, start: 0xB207, count: 1 }), 1100);
  assert.equal(state.values.voltage.value, '48.000 V');
  assert.equal(state.values.soc.value, '79%');
  assert.equal(state.values.soh.value, '79%');
  assert.equal(state.detectedProfile, 'TB-110');
});

test('decodes semantic registers when they appear inside a multi-register response range', () => {
  const bytes = Uint8Array.from([0x04, 0x03, 0x08, 0x00, 0x00, 0x00, 0x00, 0x00, 0x50, 0x12, 0x34, 0x00, 0x00]);
  const crc = (() => { let value = 0xFFFF; for (const byte of bytes.slice(0, -2)) { value ^= byte; for (let bit = 0; bit < 8; bit++) value = value & 1 ? (value >>> 1) ^ 0xA001 : value >>> 1; } return value; })();
  bytes[bytes.length - 2] = crc & 0xFF;
  bytes[bytes.length - 1] = crc >> 8;
  const result = parseLiveResponse('tb', '', bytes, { address: 0x04, functionCode: 3, start: 0xA100, count: 4 });
  assert.equal(result.rows.find(row => row.register === '0xA102.bit6')?.value, '开启');
  assert.equal(result.rows.find(row => row.register === '0xA102.bit4')?.value, '开启');
  assert.equal(result.rows.find(row => row.register === '0xA103.hi')?.value, '18 in');
  assert.equal(result.rows.find(row => row.register === '0xA103.lo.bit7')?.value, '未按下');
});

test('decodes the confirmed TB-110 passive A100 cycle without a captured request', () => {
  const bytes = Uint8Array.from([
    0x04, 0x03, 0x18,
    0xC0, 0x19, 0x00, 0x00, 0x00, 0x00, 0x10, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x1A, 0x00, 0x00, 0x00, 0x00, 0x03,
    0xF5, 0x00,
  ]);
  let crc = 0xFFFF;
  for (const byte of bytes.slice(0, -2)) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xA001 : crc >>> 1;
  }
  bytes[bytes.length - 2] = crc & 0xFF;
  bytes[bytes.length - 1] = crc >> 8;

  const result = parseLiveResponse('tb', '', bytes, null);
  assert.equal(result.detectedProfile, 'TB-110');
  assert.equal(result.inferredRequest?.start, 0xA100);
  assert.equal(result.rows.find(row => row.field === '车辆工作模式')?.value, '混合');
  assert.equal(result.rows.find(row => row.field === '车辆最大速度')?.value, '25 km/h');
  assert.equal(result.rows.find(row => row.register === '0xA102.bit4')?.value, '关闭');
  assert.match(result.notice, /周期帧签名/);
});

test('decodes the real TB-110 A000 identity block from the supplied capture', () => {
  const bytes = Uint8Array.from([
    0x04, 0x03, 0x2C, 0x00, 0x00, 0x00, 0x04, 0x01, 0x00, 0x09, 0x00, 0x01, 0x00,
    0x73, 0x69, 0x6E, 0x65, 0x2D, 0x70, 0x6F, 0x77, 0x65, 0x72, 0x2D, 0x32, 0x30, 0x62, 0x30, 0x33,
    0x32, 0x30, 0x32, 0x31, 0x2D, 0x32, 0x31, 0x2D, 0x30, 0x39, 0x2D, 0x30, 0x30, 0x30, 0x31, 0x30,
    0x0D, 0x1B, 0xE5, 0x4D,
  ]);
  const result = parseLiveResponse('tb', '', bytes, { address: 0x04, functionCode: 3, start: 0xA000, count: 22 });
  assert.equal(result.rows.find(row => row.semantic === 'deviceType')?.value, 'MC (04)');
  assert.equal(result.rows.find(row => row.semantic === 'softwareVersion')?.value, 'V1.0.9.0');
  assert.equal(result.rows.find(row => row.semantic === 'hardwareVersion')?.value, 'V1.0');
  assert.equal(result.rows.find(row => row.semantic === 'manufacturer')?.value, '赛盈');
  assert.equal(result.rows.find(row => row.semantic === 'manufacturer')?.rawValue, 'sine-power-20b03');
  assert.equal(result.rows.find(row => row.semantic === 'serialNumber')?.value, '2021-21-09-00010');
  assert.equal(result.rows.find(row => row.semantic === 'model')?.value, '0x0D1B');
  assert.equal(result.rows.find(row => row.semantic === 'hardwareModel')?.value, '0x0D');
  assert.equal(result.rows.find(row => row.semantic === 'customerModel')?.value, '0x1B');
});

test('maps a two-digit TB manufacturer sequence while preserving normal ASCII names', () => {
  const result = parseLiveResponse('tb', '', Uint8Array.from([
    0x04, 0x03, 0x10, 0x30, 0x35, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xC9, 0x96,
  ]), { address: 0x04, functionCode: 3, start: 0xA005, count: 8 });
  assert.equal(result.rows.find(row => row.semantic === 'manufacturer')?.value, '05 赛盈');
});

test('decodes the real TB-110 A304 controller voltage', () => {
  const result = parseLiveResponse('tb', '', Uint8Array.from([0x04, 0x03, 0x04, 0x00, 0x00, 0xC9, 0x03, 0xB9, 0x62]), {
    address: 0x04, functionCode: 3, start: 0xA304, count: 2,
  });
  assert.equal(result.rows.find(row => row.semantic === 'voltage')?.value, '51.459 V');
});

test('derives TB-110 speed from wheel diameter, hall pulses, and pole pairs across frames', () => {
  let state = createDeviceState('tb');
  state = mergeParsedFrame(state, parseLiveResponse('tb', '', Uint8Array.from([0x04, 0x03, 0x02, 0x10, 0x00, 0x79, 0x84]), { address: 0x04, functionCode: 3, start: 0xA103, count: 1 }), 1000);
  state = mergeParsedFrame(state, parseLiveResponse('tb', '', Uint8Array.from([0x04, 0x03, 0x02, 0x00, 0x1A, 0xF5, 0x8F]), { address: 0x04, functionCode: 3, start: 0xA109, count: 1 }), 1100);
  state = mergeParsedFrame(state, parseLiveResponse('tb', '', Uint8Array.from([0x04, 0x03, 0x02, 0x00, 0x00, 0x74, 0x44]), { address: 0x04, functionCode: 3, start: 0xA108, count: 1 }), 1200);
  assert.equal(state.values.wheelDiameter.value, '16 in');
  assert.equal(state.values.polePairs.value, '26');
  assert.equal(state.values.speed.value, '0.0 km/h');
});

test('combines TB-110 A318 and A319 into the anti-passenger card state', () => {
  let state = createDeviceState('tb');
  state = mergeParsedFrame(state, parseLiveResponse('tb', '', Uint8Array.from([0x04, 0x03, 0x02, 0xA3, 0x00, 0x0C, 0xB4]), { address: 0x04, functionCode: 3, start: 0xA318, count: 1 }), 1000);
  state = mergeParsedFrame(state, parseLiveResponse('tb', '', Uint8Array.from([0x04, 0x03, 0x02, 0x44, 0x00, 0x47, 0x44]), { address: 0x04, functionCode: 3, start: 0xA319, count: 1 }), 1100);
  assert.equal(state.values.passengerProtection.value, '开启');
  assert.equal(state.values.passengerProtection.note, '重力感应电机');
  assert.equal(state.values.overweightThreshold.value, '68');
});

test('every parsed row exposes the seven-column display model and bit status tone', () => {
  const result = parseLiveResponse('tb', '', Uint8Array.from([0x04, 0x03, 0x02, 0xA3, 0x00, 0x0C, 0xB4]), {
    address: 0x04, functionCode: 3, start: 0xA318, count: 1,
  });
  const bit = result.rows.find(row => row.register === '0xA318.bit15');
  assert.deepEqual(Object.keys(bit).filter(key => ['bytes', 'type', 'unit', 'field', 'value', 'status', 'description', 'tone'].includes(key)).sort(),
    ['bytes', 'description', 'field', 'status', 'tone', 'type', 'unit', 'value']);
  assert.equal(bit.status, '开启');
  assert.equal(bit.tone, 'enabled');
  assert.equal(bit.bytes, 'A3 00 · Bit15');
  assert.equal(result.meta.startAddress, '0xA318');
  assert.equal(result.meta.registerCount, 1);
});

test('real TB passenger trigger rows retain the source register bytes in the parser display model', () => {
  const result = parseLiveResponse('tb', '', Uint8Array.from([
    0x04, 0x03, 0x18, 0xC0, 0x19, 0x00, 0x00, 0x00, 0x40, 0x10, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x1A,
    0x00, 0x00, 0x00, 0x00, 0x16, 0x3A,
  ]), null);
  const passenger = result.rows.find(row => row.semantic === 'passenger');
  const overweight = result.rows.find(row => row.semantic === 'overweight');

  assert.equal(passenger.bytes, '00 40 · Bit6');
  assert.equal(passenger.rawValue, '1');
  assert.equal(passenger.status, '开启');
  assert.equal(overweight.bytes, '00 40 · Bit4');
  assert.equal(overweight.rawValue, '0');
  assert.equal(overweight.status, '关闭');
});

test('decodes real TB-110 Modbus 0x10 TX payloads into live semantic values', () => {
  const a300 = parseLiveRequest('tb', '', Uint8Array.from([
    0x04, 0x10, 0xA3, 0x00, 0x00, 0x10, 0x20,
    0xC0, 0x19, 0x6A, 0xF2, 0x82, 0x6E, 0x38, 0x38, 0x00, 0x00, 0xC9, 0x03, 0x26, 0x40,
    0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x1A, 0x40, 0x00, 0x35, 0xE1, 0x49,
  ]));
  const a318 = parseLiveRequest('tb', '', Uint8Array.from([0x04, 0x10, 0xA3, 0x18, 0x00, 0x01, 0x02, 0xA3, 0x00, 0x71, 0x22]));
  const a319 = parseLiveRequest('tb', '', Uint8Array.from([0x04, 0x10, 0xA3, 0x19, 0x00, 0x02, 0x04, 0x44, 0x00, 0x44, 0x00, 0xE8, 0x02]));

  assert.equal(a300.rows.find(row => row.semantic === 'voltage')?.value, '51.459 V');
  assert.equal(a318.rows.find(row => row.semantic === 'passengerProtection')?.value, '开启');
  assert.equal(a319.rows.find(row => row.semantic === 'overweightThreshold')?.value, '68');
  assert.equal(a300.meta.direction, 'TX');
  assert.equal(a300.meta.functionCode, '0x10');
});

test('Modbus 0x06 request exposes a register value instead of a fake register count', () => {
  const bytes = Uint8Array.from([0x04, 0x06, 0xA1, 0x00, 0x1C, 0x04, 0x00, 0x00]);
  let crc = 0xFFFF;
  for (const byte of bytes.slice(0, -2)) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xA001 : crc >>> 1;
  }
  bytes[bytes.length - 2] = crc & 0xFF;
  bytes[bytes.length - 1] = crc >> 8;

  const result = parseLiveRequest('tb', 'TB-110', bytes);

  assert.equal(result.checksum, 'valid');
  assert.equal(result.meta.functionCode, '0x06');
  assert.equal(result.meta.registerValue, '0x1C04');
  assert.equal(result.rows.some(row => row.field === '寄存器数量' || row.register === '寄存器数量'), false);
  assert.equal(result.rows.find(row => row.field === '写入值')?.value, '0x1C04');
});

test('TB passenger configuration never overwrites live overweight state', () => {
  const config = parseLiveRequest('tb', '', Uint8Array.from([0x04, 0x10, 0xA3, 0x18, 0x00, 0x01, 0x02, 0xA3, 0x00, 0x71, 0x22]));
  const bit9 = config.rows.find(row => row.register === '0xA318.bit9');
  const bit7 = config.rows.find(row => row.register === '0xA318.bit7');
  assert.equal(bit9.field, '超重功能开关');
  assert.equal(bit9.semantic, undefined);
  assert.equal(bit7.field, '防飞车功能开关');
  assert.equal(bit7.semantic, undefined);
});

test('decodes all confirmed fields carried by the live A100 cycle', () => {
  const result = parseLiveResponse('tb', '', Uint8Array.from([
    0x04, 0x03, 0x18, 0xC0, 0x19, 0x00, 0x00, 0x00, 0x00, 0x10, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x1A,
    0x00, 0x00, 0x00, 0x00, 0x03, 0xF5,
  ]), null);
  assert.equal(result.rows.find(row => row.field === '车辆工作模式')?.value, '混合');
  assert.equal(result.rows.find(row => row.field === '车辆最大速度')?.value, '25 km/h');
  assert.equal(result.rows.find(row => row.field === '单次里程')?.value, '0 m');
  assert.equal(result.rows.find(row => row.field === '车辆总里程')?.value, '0 m');
  assert.equal(result.rows.find(row => row.field === '尾灯使能')?.value, '关闭');
  assert.equal(result.rows.find(row => row.field === '尾灯亮灯时间')?.value, '0 s');
});

test('decodes all confirmed fields carried by the live A300 display block', () => {
  const result = parseLiveRequest('tb', '', Uint8Array.from([
    0x04, 0x10, 0xA3, 0x00, 0x00, 0x10, 0x20,
    0xC0, 0x19, 0x6B, 0x09, 0x4B, 0x4E, 0x4F, 0x4F, 0x00, 0x00, 0xC5, 0x00, 0x26, 0x40,
    0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x25, 0x08, 0x00, 0x4B, 0x7E, 0xBE,
  ]));
  assert.equal(result.rows.find(row => row.semantic === 'voltage')?.value, '50.432 V');
  assert.equal(result.rows.find(row => row.semantic === 'voltage')?.rawValue, '50432');
  assert.equal(result.rows.find(row => row.field === '本地时区时间戳')?.rawValue, String(0x6B094B4E));
  assert.equal(result.rows.find(row => row.field === '本地时区时间戳')?.value, '2026-11-27 17:20:14');
  assert.equal(result.rows.find(row => row.field === 'GPS定位状态')?.value, '从未定位');
  assert.equal(result.rows.find(row => row.field === '网络信号强度')?.value, '9');
  assert.equal(result.rows.find(row => row.field === '车辆业务状态')?.value, '不支持显示');
  assert.equal(result.rows.find(row => row.field === '剩余里程')?.value, '75 km');
  assert.equal(result.rows.find(row => row.field === '电池剩余容量')?.value, '9.48 Ah（9480 mAh）');
});

test('defined TB registers replace raw fallback rows while undefined registers keep traceable raw values', () => {
  const defined = parseLiveRequest('tb', '', Uint8Array.from([
    0x04, 0x10, 0xA3, 0x00, 0x00, 0x10, 0x20,
    0xC0, 0x19, 0x6B, 0x09, 0x4B, 0x4E, 0x4F, 0x4F, 0x00, 0x00, 0xC5, 0x00, 0x26, 0x40,
    0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x25, 0x08, 0x00, 0x4B, 0x7E, 0xBE,
  ]));
  const undefinedRegister = parseLiveResponse('tb', 'TB-110', Uint8Array.from([
    0x04, 0x03, 0x02, 0x12, 0x34, 0x79, 0x33,
  ]), { address: 0x04, functionCode: 0x03, start: 0xA321, count: 1 });

  assert.equal(defined.rows.filter(row => row.field === '原始寄存器').length, 0);
  assert.equal(defined.rows.some(row => row.semantic === 'voltage' && row.value === '50.432 V'), true);
  assert.deepEqual(undefinedRegister.rows.map(row => ({ register: row.register, field: row.field, value: row.value })), [
    { register: '0xA321', field: '协议未定义', value: '0x1234' },
  ]);
  assert.match(undefinedRegister.rows[0].note, /待实机确认/);
});

test('write response uses its matched request address and count', () => {
  const result = parseLiveResponse('tb', '', Uint8Array.from([0x04, 0x10, 0xA3, 0x18, 0x00, 0x01, 0xA3, 0xDF]), {
    address: 0x04, functionCode: 0x10, start: 0xA318, count: 1,
  });
  assert.equal(result.meta.startAddress, '0xA318');
  assert.equal(result.meta.registerCount, 1);
  assert.equal(result.rows.find(row => row.field === '写入确认')?.value, '1 个寄存器');
  assert.match(result.notice, /A318/);
});
