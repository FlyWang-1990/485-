const toggle = [['0', '关闭'], ['1', '开启']];
const param = (id, name, location, max, options = {}) => ({ id, name, location, min: 0, max, scale: 1, ...options });

export const profiles = {
  xa: { id: 'xa', name: '小安', subtitle: 'UART-485 · V1.32', baud: 9600, address: 16, params: [
    param('soft', '缓启动', 0x15, 1, { choices: toggle, verify: true }),
    param('speedLimit', '最高转速百分比', 0x12, 100, { unit: '%' }),
    param('currentLimit', '限流值', 0x14, 6553.5, { unit: 'A', scale: 10, modelLimit: true }),
    param('lowVoltage', '欠压保护值', 0x13, 6553.5, { unit: 'V', scale: 10, modelLimit: true }),
  ] },
  om: { id: 'om', name: '欧米', subtitle: '自定义 RS-485 · V1.0.2', baud: 9600, address: null, params: [
    param('tail', '尾灯闪烁', 0x18, 1, { choices: toggle }),
    param('speedMode', '速度模式', 0x11, 2, { choices: [['0','低速'],['1','中速'],['2','高速']] }),
    param('lowSpeed', '低速档限速', 0x15, 255, { unit: 'km/h', modelLimit: true }),
    param('midSpeed', '中速档限速', 0x16, 255, { unit: 'km/h', modelLimit: true }),
    param('highSpeed', '高速档限速', 0x17, 255, { unit: 'km/h', modelLimit: true }),
  ] },
  tb: { id: 'tb', name: '泰比特', subtitle: 'Modbus RTU · V1.1.10', baud: 9600, address: 4, params: [
    param('tail', '尾灯闪烁使能', 0xa10a, 1, { choices: toggle, mask: 0xff00, verify: true }),
    param('flashes', '尾灯闪烁次数', 0xa10a, 255, { mask: 0x00ff, verify: true, unit: '次', note: '0 表示持续闪烁。' }),
    param('currentLimit', '控制器限流值', 0xa10d, 255, { min: 1, mask: 0x00ff, verify: true, unit: 'A', modelLimit: true }),
  ] },
  sy: { id: 'sy', name: '赛盈一体机', subtitle: 'Modbus RTU · 一体机', baud: 115200, address: 1, params: [
    param('testWord', '通讯测试寄存器', 0x001a, 65535, { verify: true, note: '用于验证写入与回读。' }),
    param('soft', '软硬启动强度', 0x0118, 9, { verify: true }),
    param('maxSpeed', '最大速度限制', 0x0114, 65535, { unit: 'km/h', verify: true, modelLimit: true }),
    param('lowVoltage', '欠压保护值', 0x0209, 6553.5, { unit: 'V', scale: 10, verify: true, modelLimit: true }),
    param('ratedVoltage', '额定电压', 0x0206, 255, { unit: 'V', mask: 0xff00, verify: true, modelLimit: true }),
  ] },
};

export const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0').toUpperCase()).join(' ');
export const addrText = (n, width = 2) => '0x' + n.toString(16).toUpperCase().padStart(width, '0');
const be16 = (b, i = 0) => (b[i] << 8) | b[i + 1];
const wordBytes = n => [n >> 8, n & 255];
const sum = bytes => bytes.reduce((acc, b) => (acc + b) & 255, 0);
export const isModbus = id => id === 'tb' || id === 'sy';

export function crc16(bytes) {
  let crc = 0xffff;
  for (const value of bytes) {
    crc ^= value;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xa001 : 0);
  }
  return crc;
}

export const rtu = body => {
  const crc = crc16(body);
  return [...body, crc & 255, crc >> 8];
};
export const xiaoan = (address, command, data = []) => {
  const body = [address, command, data.length, ...data];
  return [0xaa, 0x55, ...body, sum(body)];
};
export const omi = (command, data = []) => {
  const body = [command, data.length, ...data];
  return [0x5a, ...body, sum(body)];
};
export const modbusRead = (address, start, count) => rtu([address, 3, ...wordBytes(start), ...wordBytes(count)]);
export const modbusWrite = (address, start, value) => rtu([address, 16, ...wordBytes(start), 0, 1, 2, ...wordBytes(value)]);

function candidates(id, bytes) {
  if (id === 'xa') {
    if (bytes[0] !== 0xaa || (bytes.length > 1 && bytes[1] !== 0x55)) return [];
    return bytes.length < 5 ? [Infinity] : [6 + bytes[4]];
  }
  if (id === 'om') {
    if (bytes[0] !== 0x5a) return [];
    return bytes.length < 3 ? [Infinity] : [4 + bytes[2]];
  }
  if (bytes[0] < 1 || bytes[0] > 247) return [];
  if (bytes.length < 2) return [Infinity];
  if (bytes[1] === 0x83 || bytes[1] === 0x90) return [5];
  if (bytes[1] === 3) {
    const count = bytes[2];
    return count >= 2 && count <= 250 && !(count % 2) ? [count + 5, 8] : [8];
  }
  if (bytes[1] === 16) {
    const count = bytes[6];
    return count >= 2 && count <= 246 && !(count % 2) ? [8, 9 + count] : [8];
  }
  return [];
}

function good(id, frame) {
  if (isModbus(id)) return crc16(frame) === 0;
  return sum(frame.slice(id === 'xa' ? 2 : 1, -1)) === frame.at(-1);
}

export function scan(id, input, flush = false) {
  let rest = input;
  const frames = [];
  let noise = [];
  while (rest.length) {
    const lengths = candidates(id, rest);
    const length = lengths.find(size => size <= rest.length && good(id, rest.slice(0, size)));
    if (length) {
      if (noise.length) frames.push({ bytes: noise, valid: false, noise: true });
      noise = [];
      frames.push({ bytes: rest.slice(0, length), valid: true });
      rest = rest.slice(length);
    } else if (!flush && lengths.some(size => size > rest.length)) {
      break;
    } else if (lengths.length && lengths[0] <= rest.length && !isModbus(id)) {
      if (noise.length) frames.push({ bytes: noise, valid: false, noise: true });
      noise = [];
      frames.push({ bytes: rest.slice(0, lengths[0]), valid: false });
      const frame = lengths[0];
      const nextHeader = rest.slice(1, frame).findIndex((byte, index) =>
        id === 'xa' ? byte === 0xaa && rest[index + 2] === 0x55 : byte === 0x5a);
      rest = rest.slice(nextHeader < 0 ? frame : nextHeader + 1);
    } else {
      noise.push(rest[0]);
      rest = rest.slice(1);
    }
  }
  if (noise.length) frames.push({ bytes: noise, valid: false, noise: true });
  return { frames, rest };
}

const faults = {
  xa: ['堵转','转把','欠压','过压','刹车','霍尔','超速','升级中','控制器故障','电机超载','电机超重','薄膜超载'],
  tb: [null,null,null,null,'载人传感器','尾灯','按键','过流','过压','欠压','电机','控制器','助力','刹车','转把','霍尔'],
  sy: [null,null,'电流基准','15V',null,null,null,'系统','堵转','过温','过压','欠压','硬件电流','功率管','缺相','霍尔'],
};
const omiFaults = { 0:'无故障', 1:'控制器故障', 4:'电机霍尔错误', 6:'电池欠压', 10:'油门故障', 11:'刹车故障', 13:'缺相故障', 16:'IoT 无心跳', 32:'尾灯故障', 33:'彩灯故障', 34:'电池 1 故障', 35:'电池 2 故障' };
function mapFault(id, value) {
  if (!value) return '无故障';
  return Array.from({ length: 16 }, (_, bit) => value & (1 << bit) ? (faults[id][bit] || 'Bit ' + bit) : '').filter(Boolean).join(' · ');
}

function frameRequest(profile, addr, cmd, length, label, decode) {
  return { profile, addr, cmd, length, label, decode, bytes: profile.id === 'xa' ? xiaoan(addr, cmd) : omi(cmd) };
}
export function registerRequest(profile, addr, start, count, label, decode = words => ({ registers: words })) {
  return { profile, addr, cmd: 3, start, count, label, decode, bytes: modbusRead(addr, start, count) };
}
const firmwareWord = n => 'V' + (n >> 8) + '.' + (n & 255);

export function readPlan(profile, addr) {
  if (profile.id === 'xa') return [frameRequest(profile, addr, 0x11, [14, 15, 16], '控制器状态', b => {
    const version = b[0];
    if ({5:14,6:15,7:16}[version] !== b.length) throw new Error('小安协议版本或字段长度不支持');
    const fault = version === 5 ? b[11] : be16(b, 11);
    return {
      protocol: 'V' + version, maker: b[1], model: b[2], firmware: String(b[3]),
      voltage: (be16(b, 4) / 10).toFixed(1), current: (be16(b, 6) / 10).toFixed(1),
      pulse: be16(b, 8), speed: b[10], speedUnit: 'km/h',
      fault: mapFault('xa', fault), faultWord: addrText(fault, version === 5 ? 2 : 4),
      functions: version === 7 ? addrText(be16(b, 13), 4) : addrText(b[version === 5 ? 12 : 13]),
      soft: b[b.length - 2] & 1, ratio: b.at(-1),
    };
  })];
  if (profile.id === 'om') return [
    frameRequest(profile, addr, 0x21, [2], '控制器软件版本', b => ({ firmware: 'V' + b[1] + '.' + (b[0] >> 4) + '.' + (b[0] & 15) })),
    frameRequest(profile, addr, 0x20, [1], '故障信息', b => ({ fault: omiFaults[b[0]] || '未知故障', faultWord: addrText(b[0]) })),
  ];
  if (profile.id === 'tb') return [
    registerRequest(profile, addr, 0xa101, 2, '故障与运行状态', ([fault, status]) => ({ fault: mapFault('tb', fault), faultWord: addrText(fault, 4), running: status & 2 ? '运行' : '停止', functions: addrText(status, 4) })),
    registerRequest(profile, addr, 0xa108, 1, '电机霍尔脉冲', ([pulse]) => ({ pulse })),
  ];
  return [
    registerRequest(profile, addr, 0x0100, 6, '母线与电机状态', ([voltage, current, speed, temp, fault, status]) => ({
      voltage: (voltage / 100).toFixed(2), current: (current / 100).toFixed(2), speed, speedUnit: 'RPM',
      temperature: (temp >> 8) - 50, fault: mapFault('sy', fault), faultWord: addrText(fault, 4), functions: addrText(status, 4),
    })),
    registerRequest(profile, addr, 0x0000, 3, '软件与协议版本', ([firmware, , protocol]) => ({ firmware: firmwareWord(firmware), protocol: firmwareWord(protocol) })),
  ];
}

export function matches(request, b) {
  const { profile, addr, cmd } = request;
  if (!good(profile.id, b)) return false;
  if (profile.id === 'xa') return b[2] === addr && b[3] === cmd && request.length.includes(b[4]);
  if (profile.id === 'om') return b[1] === cmd && request.length.includes(b[2]);
  if (b[0] !== addr) return false;
  if (b[1] === (cmd | 0x80)) return b.length === 5;
  if (b[1] !== cmd) return false;
  if (cmd === 3) return b[2] === 2 * request.count && b.length === b[2] + 5;
  return b.length === 8 && be16(b, 2) === request.start && be16(b, 4) === 1;
}

export function parseReply(request, b) {
  if (!matches(request, b)) throw new Error('设备回包与请求不匹配');
  if (isModbus(request.profile.id)) {
    if (b[1] & 0x80) throw new Error('Modbus 设备异常 ' + addrText(b[2]));
    return request.decode(Array.from({ length: request.count }, (_, i) => be16(b, 3 + 2 * i)));
  }
  return request.decode(b.slice(request.profile.id === 'xa' ? 5 : 3, -1));
}

export function encodeValue(parameter, value) {
  const numeric = Number(value);
  const raw = numeric * parameter.scale;
  if (String(value).trim() === '' || !Number.isFinite(numeric) || numeric < parameter.min || numeric > parameter.max || Math.abs(raw - Math.round(raw)) > 1e-8) {
    throw new Error('输入有效值（' + parameter.min + '–' + parameter.max + '，步进 ' + 1 / parameter.scale + '）');
  }
  return Math.round(raw);
}

export function mergeWord(previous, mask, next) {
  if (!mask) return next;
  const shifted = mask === 0xff00 ? next << 8 : next;
  return (previous & ~mask) | (shifted & mask);
}

export function parameterValue(parameter, word) {
  const raw = parameter.mask === 0xff00 ? word >>> 8 : (parameter.mask ? word & parameter.mask : word);
  return raw / parameter.scale;
}

export function makeWrite(profile, addr, parameter, value, previous) {
  const raw = encodeValue(parameter, value);
  const cmd = parameter.location;
  if (profile.id === 'xa') {
    const payload = parameter.scale === 10 ? wordBytes(raw) : [raw];
    return { profile, addr, cmd, length: [1], bytes: xiaoan(addr, cmd, payload) };
  }
  if (profile.id === 'om') return { profile, addr, cmd, length: [0], bytes: omi(cmd, [raw]) };
  if (parameter.mask && !Number.isInteger(previous)) throw new Error('需要先读取整个寄存器');
  return { profile, addr, cmd: 16, start: cmd, bytes: modbusWrite(addr, cmd, mergeWord(previous, parameter.mask, raw)) };
}

export function acknowledge(request, b) {
  if (!matches(request, b)) throw new Error('设备回包与写入请求不匹配');
  if (request.profile.id === 'xa' && b[5]) throw new Error('控制器拒绝，错误码 ' + addrText(b[5]));
  if (isModbus(request.profile.id) && b[1] & 0x80) throw new Error('控制器拒绝，Modbus 异常 ' + addrText(b[2]));
  return true;
}
