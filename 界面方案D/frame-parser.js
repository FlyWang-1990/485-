(function (root) {
  const modbusFamilies = new Set(['tb', 'aio']);
  function parseHex(input) {
    const rawHex = String(input ?? '').trim().toUpperCase();
    const compact = rawHex.replace(/[\s,:;_-]/g, '');
    if (!compact || !/^[0-9A-F]+$/.test(compact) || compact.length % 2 !== 0) return { rawHex, bytes: null };
    const pairs = compact.match(/.{2}/g);
    return { rawHex: pairs.join(' '), bytes: Uint8Array.from(pairs, value => Number.parseInt(value, 16)) };
  }
  function modbusCrc(bytes) {
    let crc = 0xFFFF;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xA001 : crc >>> 1;
    }
    return crc;
  }
  function verifyModbusFrame(bytes) {
    if (!bytes || bytes.length < 5) return 'incomplete';
    const functionCode = bytes[1];
    if (functionCode === 3 && bytes.length === 8) return modbusCrc(bytes.slice(0, -2)) === (bytes.at(-2) | (bytes.at(-1) << 8)) ? 'valid' : 'invalid';
    if (functionCode === 16 && bytes.length > 8) {
      const expectedLength = (bytes[6] || 0) + 9;
      if (bytes.length !== expectedLength) return 'incomplete';
      return modbusCrc(bytes.slice(0, -2)) === (bytes.at(-2) | (bytes.at(-1) << 8)) ? 'valid' : 'invalid';
    }
    const dataLength = functionCode & 0x80 ? 1 : functionCode === 3 ? (bytes[2] || 0) : functionCode === 6 || functionCode === 16 ? 4 : -1;
    if (dataLength < 0) return 'unknown';
    if (functionCode === 3 && bytes.length !== dataLength + 5) return 'incomplete';
    if (functionCode !== 3 && bytes.length !== dataLength + 4) return 'incomplete';
    return modbusCrc(bytes.slice(0, -2)) === (bytes.at(-2) | (bytes.at(-1) << 8)) ? 'valid' : 'invalid';
  }
  function unitFromValue(value) {
    const match = String(value ?? '').match(/\s(V|A|km\/h|%|in|kg|℃|K)$/i);
    return match?.[1] || '~';
  }
  function formatUtc8Timestamp(seconds) {
    const date = new Date((seconds + 8 * 60 * 60) * 1000);
    const pad = value => String(value).padStart(2, '0');
    return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
  }
  function normalizeParsedRow(row) {
    const bit = String(row.register || '').match(/\.bit(\d+)$/i);
    const status = row.status || (row.value === '开启' || row.value === '关闭' ? row.value : '—');
    return {
      ...row,
      bytes: row.bytes || (bit ? `Bit${bit[1]}` : row.register || '—'),
      type: row.type || '原始值',
      unit: row.unit || unitFromValue(row.value),
      field: row.field || row.register || '未命名字段',
      value: row.value ?? '—',
      status,
      description: row.description || row.note || '—',
      tone: row.tone || (status === '开启' ? 'enabled' : status === '关闭' ? 'disabled' : /错误|故障/.test(status) ? 'error' : /告警|超重/.test(status) ? 'warning' : 'normal'),
    };
  }
  function finishParsed(result, meta = {}) {
    return { ...result, rows: (result.rows || []).map(normalizeParsedRow), meta: { ...(result.meta || {}), ...meta } };
  }
  function modbusMeta(bytes, direction, start = 0, count = 0, registerValue = null) {
    const meta = {
      direction,
      deviceAddress: bytes[0]?.toString(16).padStart(2, '0').toUpperCase() || '—',
      functionCode: bytes[1] === undefined ? '—' : `0x${bytes[1].toString(16).padStart(2, '0').toUpperCase()}`,
      startAddress: `0x${start.toString(16).padStart(4, '0').toUpperCase()}`,
      registerCount: count,
    };
    if (registerValue !== null) meta.registerValue = `0x${registerValue.toString(16).padStart(4, '0').toUpperCase()}`;
    return meta;
  }
  function parseLiveRequest(protocol, profileId, bytes) {
    if (protocol instanceof Uint8Array || Array.isArray(protocol)) {
      bytes = protocol;
      protocol = '';
      profileId = '';
    }
    const checksum = verifyModbusFrame(bytes);
    const fn = bytes[1];
    const start = bytes.length >= 4 ? (bytes[2] << 8) | bytes[3] : 0;
    const dataWord = bytes.length >= 6 ? (bytes[4] << 8) | bytes[5] : 0;
    const isWriteSingle = fn === 0x06;
    const count = isWriteSingle ? 0 : dataWord;
    const functionNote = fn === 0x03 ? '读保持寄存器请求'
      : fn === 0x06 ? '写单个寄存器请求'
      : fn === 0x10 ? '写多个寄存器请求'
      : '当前功能码请求';
    const requestRows = [
      { register: '从机地址', type: 'Uint8', value: bytes[0].toString(16).padStart(2, '0').toUpperCase(), note: '当前总线请求目标' },
      { register: '功能码', type: 'Uint8', value: `0x${fn.toString(16).padStart(2, '0').toUpperCase()}`, note: functionNote },
      { register: '起始寄存器', type: 'Uint16 · BE', value: `0x${start.toString(16).padStart(4, '0').toUpperCase()}`, note: '来自真实总线请求' },
    ];
    requestRows.push(isWriteSingle
      ? { register: '写入值', field: '写入值', type: 'Uint16 · BE', value: `0x${dataWord.toString(16).padStart(4, '0').toUpperCase()}`, note: '写单个寄存器的数据值' }
      : { register: '寄存器数量', field: '寄存器数量', type: 'Uint16', value: String(count), note: '来自真实总线请求' });
    requestRows.push({ register: 'CRC16', type: 'Modbus RTU', value: checksum === 'valid' ? '通过' : '错误', note: '请求帧校验' });
    const rows = checksum === 'valid' ? requestRows : [];
    if (checksum === 'valid' && fn === 16 && bytes.length === (bytes[6] || 0) + 9 && bytes[6] === count * 2) {
      const words = Array.from({ length: count }, (_, index) => (bytes[7 + index * 2] << 8) | bytes[8 + index * 2]);
      if (protocol === 'tb') rows.push(...decodeTaibite(start, words));
    }
    const notice = checksum !== 'valid' ? 'Modbus CRC 校验失败；该字节段可能从报文中间开始，已保留原始字节并停止字段解析。'
      : fn === 16 && rows.length > 5 ? '已解析校验通过的真实写请求数据区；仅监听和转换，不执行写命令。'
      : fn === 6 ? '已识别写单个寄存器请求；写入值按 Uint16 显示。'
      : '已识别真实总线请求；等待匹配响应后按起始寄存器解析返回值。';
    return finishParsed({ checksum, protocol, rows, notice }, modbusMeta(bytes, 'TX', start, count, isWriteSingle ? dataWord : null));
  }
  function summarizeLiveFrame(protocol, profileId, bytes) {
    const checksum = verifyModbusFrame(bytes);
    const hex = [...bytes].map(byte => byte.toString(16).padStart(2, '0').toUpperCase()).join(' ');
    const functionCode = bytes.length > 1 ? bytes[1] : null;
    const dataLength = functionCode === 3 && bytes.length > 2 ? bytes[2] : Math.max(0, bytes.length - 4);
    const dataStart = functionCode === 3 ? 3 : 2;
    const dataEnd = checksum === 'valid' || checksum === 'invalid' ? Math.max(dataStart, bytes.length - 2) : bytes.length;
    const dataHex = [...bytes.slice(dataStart, dataEnd)].map(byte => byte.toString(16).padStart(2, '0').toUpperCase()).join(' ') || '—';
    const checksumLabel = checksum === 'valid' ? '通过' : checksum === 'invalid' ? '错误' : '待确认';
    const rows = [
      { register: '从机地址', type: 'Uint8', value: bytes.length ? bytes[0].toString(16).padStart(2, '0').toUpperCase() : '—', note: '来自当前 RX 报文' },
      { register: '功能码', type: 'Uint8', value: functionCode === null ? '—' : `0x${functionCode.toString(16).padStart(2, '0').toUpperCase()}`, note: functionCode === 3 ? '读保持寄存器响应' : '按当前协议库继续核对' },
      { register: '数据长度', type: '字节数', value: String(dataLength), note: '报文声明或实际数据区长度' },
      { register: '数据字节', type: 'HEX', value: dataHex, note: '被动监听无请求地址，不推测寄存器编号' },
      { register: 'CRC16', type: 'Modbus RTU', value: checksumLabel, note: checksum === 'valid' ? 'CRC 校验通过' : checksum === 'invalid' ? 'CRC 校验失败，不更新工程量' : '帧尚不完整或功能码未支持' },
    ];
    return { checksum, hex, rows, notice: checksum === 'valid' ? 'CRC 通过；已实时显示报文结构。被动监听没有请求寄存器地址时，仅显示可确认的字节数据。' : '已显示当前 RX 的原始结构；校验通过后再进行字段映射。' };
  }
  function bitRows(register, value, definitions) {
    return definitions.map(([bit, field, semantic]) => ({
      register: `${register}.bit${bit}`,
      type: 'Bit',
      value: value & (1 << bit) ? '开启' : '关闭',
      rawValue: String((value >> bit) & 1),
      field,
      semantic,
      note: `${field} · 泰比特 V1.1.10 协议定义`,
    }));
  }
  function decodeTaibite(start, words) {
    const rows = [];
    const register = offset => `0x${(start + offset).toString(16).padStart(4, '0').toUpperCase()}`;
    const indexOf = address => address - start;
    const contains = (address, count = 1) => indexOf(address) >= 0 && indexOf(address) + count <= words.length;
    const wordAt = address => words[indexOf(address)];
    const nameOf = address => `0x${address.toString(16).padStart(4, '0').toUpperCase()}`;
    const bytesAt = (address, count) => {
      const values = [];
      for (let offset = 0; offset < count; offset++) {
        const word = wordAt(address + offset);
        values.push(word >> 8, word & 0xFF);
      }
      return values;
    };
    const hexBytes = values => values.map(value => value.toString(16).padStart(2, '0').toUpperCase()).join(' ');
    const sourceBytesFor = registerName => {
      const text = String(registerName || '');
      const addresses = [...text.matchAll(/0x([0-9a-f]{4})/ig)].map(match => Number.parseInt(match[1], 16));
      if (!addresses.length) return '';
      const first = addresses[0];
      const last = addresses.length > 1 ? addresses.at(-1) : first;
      if (!contains(first, last - first + 1)) return '';
      const bytes = bytesAt(first, last - first + 1);
      if (/\.hi(?:\.|$)/i.test(text)) return hexBytes(bytes.slice(0, 1));
      if (/\.lo(?:\.|$)/i.test(text)) return hexBytes(bytes.slice(1, 2));
      const bit = text.match(/\.bit(\d+)$/i);
      return `${hexBytes(bytes)}${bit ? ` · Bit${bit[1]}` : ''}`;
    };
    const uint32At = address => wordAt(address) * 0x10000 + wordAt(address + 1);
    const byteRow = (registerName, value, field, note, unit = '~') => rows.push({ register: registerName, type: 'Uint8', unit, value: String(value), rawValue: String(value), field, note });
    const vehicleControlRows = address => {
      const word = wordAt(address);
      const high = word >> 8;
      const low = word & 0xFF;
      const modes = { 1: '纯助力', 2: '纯电动', 3: '混合' };
      const delays = [0, 1, 3, 5, 10, 15, 30, 60];
      rows.push({ register: `${nameOf(address)}.hi.bit7~6`, type: 'BitField', value: modes[(high >> 6) & 3] || '保留', rawValue: String((high >> 6) & 3), field: '车辆工作模式', note: '01=纯助力，10=纯电动，11=混合' });
      rows.push({ register: `${nameOf(address)}.hi.bit5`, type: 'Bit', value: high & 0x20 ? '非零启动' : '零启动', rawValue: String((high >> 5) & 1), field: '启动模式', note: '非零启动时需先蹬行再启用转把' });
      rows.push({ register: `${nameOf(address)}.hi.bit4~2`, type: 'BitField', unit: 's', value: `${delays[(high >> 2) & 7]} s`, rawValue: String((high >> 2) & 7), field: '转把关闭等待时间', note: '停车后关闭转把的等待时间' });
      rows.push({ register: `${nameOf(address)}.hi.bit1`, type: 'Bit', value: high & 2 ? '上锁' : '解锁', rawValue: String((high >> 1) & 1), field: '电机锁状态', note: '控制器锁电机信号' });
      rows.push({ register: `${nameOf(address)}.hi.bit0`, type: 'Bit', value: high & 1 ? '禁用' : '允许', rawValue: String(high & 1), field: '动力输出', note: '1=不输出动力，0=输出动力' });
      rows.push({ register: `${nameOf(address)}.lo`, type: 'Uint8', unit: 'km/h', value: `${low} km/h`, rawValue: String(low), field: '车辆最大速度', note: '车辆最大速度设置' });
    };
    const asciiAt = (address, count) => String.fromCharCode(...bytesAt(address, count)).replace(/\0+$/g, '').trim();
    const tbManufacturer = value => {
      const names = { '01': '晶汇', '02': '高标', '03': '松正', '04': '浩悦', '05': '赛盈', '06': '未定义', '07': '金丰' };
      if (/^sine-power(?:-|$)/i.test(value)) return '赛盈';
      return names[value] ? `${value} ${names[value]}` : value;
    };
    if (contains(0xA000, 2)) {
      const code = wordAt(0xA000) * 0x10000 + wordAt(0xA001);
      const labels = { 3: 'BMS', 4: 'MC' };
      rows.push({ register: '0xA000..0xA001', type: 'Uint32 · BE', value: `${labels[code] || '设备'} (${code.toString(16).padStart(2, '0').toUpperCase()})`, rawValue: String(code), field: '设备类型', semantic: 'deviceType', note: '03=BMS，04=电机控制器 MC' });
    }
    if (contains(0xA002, 2)) {
      const version = bytesAt(0xA002, 2);
      rows.push({ register: '0xA002..0xA003', type: 'Uint32 · 版本字节', value: `V${version.join('.')}`, rawValue: version.join(','), field: '软件版本', semantic: 'softwareVersion', note: '主版本.次版本.小版本.保留' });
    }
    if (contains(0xA004)) {
      const word = wordAt(0xA004);
      rows.push({ register: '0xA004', type: 'Uint8×2 · 版本字节', value: `V${word >> 8}.${word & 0xFF}`, rawValue: String(word), field: '硬件版本', semantic: 'hardwareVersion', note: '硬件主版本.次版本' });
    }
    if (contains(0xA005, 8)) {
      const manufacturerRaw = asciiAt(0xA005, 8);
      rows.push({ register: '0xA005..0xA00C', type: 'ASCII · 16 bytes', value: tbManufacturer(manufacturerRaw), rawValue: manufacturerRaw, field: '制造厂信息', semantic: 'manufacturer', note: '控制器返回的制造厂字符串或厂商序号' });
    }
    if (contains(0xA00D, 8)) rows.push({ register: '0xA00D..0xA014', type: 'ASCII · 16 bytes', value: asciiAt(0xA00D, 8), field: '设备序列号', semantic: 'serialNumber', note: '从机设备 SN' });
    if (contains(0xA015)) {
      const word = wordAt(0xA015);
      rows.push({ register: '0xA015', type: 'Uint16 · BE', value: `0x${word.toString(16).padStart(4, '0').toUpperCase()}`, rawValue: String(word), field: '型号', semantic: 'model', note: '硬件型号编号，由从机厂家定义' });
      rows.push({ register: '0xA015.hi', type: 'Uint8', value: `0x${(word >> 8).toString(16).padStart(2, '0').toUpperCase()}`, rawValue: String(word >> 8), field: '硬件型号', semantic: 'hardwareModel', note: '硬件型号编号，由从机厂家定义' });
      rows.push({ register: '0xA015.lo', type: 'Uint8', value: `0x${(word & 0xFF).toString(16).padStart(2, '0').toUpperCase()}`, rawValue: String(word & 0xFF), field: '客户型号', semantic: 'customerModel', note: '客户型号编号，由从机厂家定义' });
    }
    if (contains(0xA100)) vehicleControlRows(0xA100);
    if (contains(0xA101)) rows.push(...bitRows(nameOf(0xA101), wordAt(0xA101), [[15, '霍尔故障'], [14, '转把故障'], [13, '刹车故障'], [11, '控制器故障'], [10, '电机故障'], [9, '欠压故障'], [8, '过压故障'], [7, '过流故障'], [4, '载人传感器故障']]));
    if (contains(0xA102)) rows.push(...bitRows(nameOf(0xA102), wordAt(0xA102), [[6, '载人状态', 'passenger'], [5, '防飞车状态', 'antiRunaway'], [4, '超重状态', 'overweight'], [3, '空车标定'], [2, '堵转状态'], [1, '电机运行状态'], [0, '刹车状态']]));
    for (const address of [0xA110, 0xA318]) if (contains(address)) {
      const word = wordAt(address);
      rows.push({ register: nameOf(address), type: 'Uint16 · BE', value: `0x${word.toString(16).padStart(4, '0').toUpperCase()} (${word})`, rawValue: String(word), field: '防载人感应参数状态', note: '完整寄存器原始值；下方按协议位定义展开' });
      rows.push(...bitRows(nameOf(address), word, [[15, '电机模式'], [14, '超载阈值使能'], [13, '超重阈值使能'], [12, '空车标定使能'], [11, '静止超载功能开关'], [10, '运行超载功能开关'], [9, '超重功能开关'], [8, '主动禁转把'], [7, '防飞车功能开关'], [6, '防飞车阈值使能']]));
      rows.push({ register: nameOf(address), type: '综合状态', value: word & 0x8000 ? '开启' : '关闭', rawValue: String((word >> 15) & 1), field: '防载人功能', semantic: 'passengerProtection', note: word & 0x8000 ? '重力感应电机' : '普通电机' });
    }
    if (contains(0xA316)) rows.push(...bitRows(nameOf(0xA316), wordAt(0xA316), [[10, '单踏板'], [9, 'EABS'], [8, 'TCS'], [7, '缓降'], [6, '电池识别'], [5, '鉴权'], [4, '巡航']]));
    for (const address of [0xA111, 0xA319]) if (contains(address)) {
      const word = wordAt(address);
      rows.push({ register: `${nameOf(address)}.hi`, type: 'Uint8', value: String(word >> 8), rawValue: String(word >> 8), field: '超重阈值', semantic: 'overweightThreshold', note: '原始阈值码 · 协议未定义物理单位' });
      rows.push({ register: `${nameOf(address)}.lo`, type: 'Uint8', value: String(word & 0xFF), rawValue: String(word & 0xFF), field: '超载阈值', semantic: 'overloadThreshold', note: '原始阈值码 · 协议未定义物理单位' });
    }
    for (const address of [0xA112, 0xA320]) if (contains(address)) { const word = wordAt(address); rows.push({ register: `${nameOf(address)}.lo`, type: 'Uint8', value: String(word & 0xFF), rawValue: String(word & 0xFF), field: '防飞车阈值', note: '原始阈值码 · 协议未定义物理单位' }); }
    if (contains(0xA317)) { const word = wordAt(0xA317); rows.push({ register: nameOf(0xA317), type: 'Uint16 · 0.1 V', value: `${(word * 0.1).toFixed(1)} V`, rawValue: String(word), field: '欠压阈值', note: '仪表欠压配置' }); }
    if (contains(0xA103)) {
      const word = wordAt(0xA103);
      const inches = word >> 8;
      rows.push({ register: '0xA103.hi', type: 'Uint8', value: `${inches} in`, rawValue: String(inches), field: '轮径', semantic: 'wheelDiameter', note: '轮径英寸，用于速度计算' });
      rows.push({ register: '0xA103.lo.bit7', type: 'Bit', value: word & 0x80 ? '按下' : '未按下', rawValue: String((word >> 7) & 1), field: '一键还车', note: '一键还车按键状态' });
      rows.push({ register: '0xA103.lo.bit6', type: 'Bit', value: word & 0x40 ? '开启' : '关闭', rawValue: String((word >> 6) & 1), field: '定速巡航识别状态', note: '控制器定速巡航识别状态' });
    }
    if (contains(0xA104, 2)) rows.push({ register: '0xA104..0xA105', type: 'Uint32 · BE-word', unit: 'm', value: `${uint32At(0xA104)} m`, rawValue: String(uint32At(0xA104)), field: '单次里程', note: '车辆本次上电/骑行里程' });
    if (contains(0xA106, 2)) rows.push({ register: '0xA106..0xA107', type: 'Uint32 · BE-word', unit: 'm', value: `${uint32At(0xA106)} m`, rawValue: String(uint32At(0xA106)), field: '车辆总里程', note: '车辆累计里程' });
    if (contains(0xA108)) {
      const pulses = wordAt(0xA108);
      rows.push({ register: '0xA108', type: 'Uint16', value: String(pulses), rawValue: String(pulses), field: '霍尔脉冲', semantic: 'hallPulses', note: '0.5 秒采样窗内霍尔脉冲跳变数' });
    }
    if (contains(0xA109)) {
      const pairs = wordAt(0xA109);
      rows.push({ register: '0xA109', type: 'Uint16', value: String(pairs), rawValue: String(pairs), field: '极对数', semantic: 'polePairs', note: '电机极对数，用于速度计算' });
    }
    if (contains(0xA10A)) {
      const word = wordAt(0xA10A);
      rows.push({ register: '0xA10A.hi', type: 'Uint8', value: word >> 8 ? '开启' : '关闭', rawValue: String(word >> 8), field: '尾灯使能', note: '1=闪烁或常亮，0=关灯' });
      byteRow('0xA10A.lo', word & 0xFF, '尾灯闪烁次数', '0=持续闪烁，其他值=闪烁次数');
    }
    if (contains(0xA10B)) {
      const word = wordAt(0xA10B);
      rows.push({ register: '0xA10B.hi', type: 'Uint8', unit: 's', value: `${word >> 8} s`, rawValue: String(word >> 8), field: '尾灯灭灯时间', note: '0=常亮，其他值=灭灯秒数' });
      rows.push({ register: '0xA10B.lo', type: 'Uint8', unit: 's', value: `${word & 0xFF} s`, rawValue: String(word & 0xFF), field: '尾灯亮灯时间', note: '尾灯亮灯秒数' });
    }
    if (contains(0xA300)) vehicleControlRows(0xA300);
    if (contains(0xA301, 2)) {
      const timestamp = uint32At(0xA301);
      rows.push({ register: '0xA301..0xA302', type: 'Unix timestamp · UTC+8', unit: '日期时间', value: formatUtc8Timestamp(timestamp), rawValue: String(timestamp), field: '本地时区时间戳', note: `原始时间戳 ${timestamp} · 已转换为北京时间` });
    }
    if (contains(0xA303)) {
      const word = wordAt(0xA303);
      const soc = word >> 8;
      if (soc !== 0xFF) rows.push({ register: '0xA303.hi', type: 'Uint8', value: `${soc}%`, rawValue: String(soc), field: 'BMS SOC', semantic: 'soc', note: '电池相对容量' });
      if ((word & 0xFF) !== 0xFF) rows.push({ register: '0xA303.lo', type: 'Uint8', value: `${word & 0xFF}%`, rawValue: String(word & 0xFF), field: '电池绝对容量', note: '电池绝对容量百分比' });
    }
    if (contains(0xA304, 2)) {
      const raw = wordAt(0xA304) * 0x10000 + wordAt(0xA305);
      rows.push({ register: '0xA304..0xA305', type: 'Uint32 · BE-word · 0.001', value: `${(raw * 0.001).toFixed(3)} V`, rawValue: String(raw), field: '实时电压', semantic: 'voltage', note: '控制器采集的电池总电压' });
    }
    if (contains(0xA306)) {
      const word = wordAt(0xA306);
      const gps = ['从未定位', '实时定位', '历史位置有效', '保留'][word & 3];
      rows.push({ register: '0xA306.D1~D0', type: 'BitField', value: gps, rawValue: String(word & 3), field: 'GPS定位状态', note: '中控信号状态' });
      byteRow('0xA306.D5~D2', (word >> 2) & 0xF, 'GPS锁定卫星数', '0~9，数值越大信号越强');
      byteRow('0xA306.D9~D6', (word >> 6) & 0xF, '备用电池电量', '0~9，数值越大电量越多');
      byteRow('0xA306.D13~D10', (word >> 10) & 0xF, '网络信号强度', '0~9，数值越大信号越强');
    }
    if (contains(0xA307)) {
      const word = wordAt(0xA307);
      const business = ['不支持显示', '正常待租', '已租用', '临时停车', '已报修'];
      const helmet = ['不显示', '未上锁', '在位且已上锁', '不在位且未上锁', '不在位且已上锁'];
      rows.push({ register: '0xA307.hi', type: 'Uint8 · Enum', value: business[word >> 8] || `未知(${word >> 8})`, rawValue: String(word >> 8), field: '车辆业务状态', note: '仪表业务状态' });
      rows.push({ register: '0xA307.lo', type: 'Uint8 · Enum', value: helmet[word & 0xFF] || `未知(${word & 0xFF})`, rawValue: String(word & 0xFF), field: '头盔锁状态', note: '仪表头盔锁状态' });
    }
    if (contains(0xA308)) {
      const word = wordAt(0xA308);
      const rfid = ['不支持/未启用', '读卡成功', '未识别标签', '通信故障'];
      const camera = ['不支持', '识别成功', '识别中', '识别失败', '通信失败'];
      rows.push({ register: '0xA308.hi', type: 'Uint8 · Enum', value: rfid[word >> 8] || `未知(${word >> 8})`, rawValue: String(word >> 8), field: 'RFID识别状态', note: '仪表 RFID 状态' });
      rows.push({ register: '0xA308.lo', type: 'Uint8 · Enum', value: camera[word & 0xFF] || `未知(${word & 0xFF})`, rawValue: String(word & 0xFF), field: '摄像头识别结果', note: '仪表摄像头状态' });
    }
    if (contains(0xA309)) {
      const word = wordAt(0xA309);
      const support = ['不支持', '感应成功', '未识别', '通信失败'];
      rows.push({ register: '0xA309.hi', type: 'Uint8 · Enum', value: support[word >> 8] || `未知(${word >> 8})`, rawValue: String(word >> 8), field: '脚撑检测状态', note: '仪表脚撑状态' });
      rows.push({ register: '0xA309.lo', type: 'Uint8 · Enum', value: support[word & 0xFF] || `未知(${word & 0xFF})`, rawValue: String(word & 0xFF), field: '蓝牙道钉状态', note: '仪表蓝牙道钉状态' });
    }
    if (contains(0xA30A)) {
      const word = wordAt(0xA30A);
      const charge = ['不支持', '充电启动', '充电故障'];
      const bluetooth = ['不支持', '未连接', '已连接'];
      rows.push({ register: '0xA30A.hi', type: 'Uint8 · Enum', value: charge[word >> 8] || `未知(${word >> 8})`, rawValue: String(word >> 8), field: '手机充电支架状态', note: '仪表手机充电状态' });
      rows.push({ register: '0xA30A.lo', type: 'Uint8 · Enum', value: bluetooth[word & 0xFF] || `未知(${word & 0xFF})`, rawValue: String(word & 0xFF), field: '中控蓝牙状态', note: '仪表蓝牙状态' });
    }
    if (contains(0xA30B, 2)) {
      const faults = uint32At(0xA30B);
      rows.push({ register: '0xA30B..0xA30C', type: 'Uint32 · BitMap', value: `0x${faults.toString(16).padStart(8, '0').toUpperCase()}`, rawValue: String(faults), field: '中控故障显示', note: '当前协议仅确认 D0=BMS 通信故障' });
      rows.push({ register: '0xA30B..0xA30C.bit0', type: 'Bit', value: faults & 1 ? '故障' : '正常', rawValue: String(faults & 1), field: 'BMS通信状态', status: faults & 1 ? '故障' : '正常', note: 'D0：BMS 通信故障' });
    }
    if (contains(0xA30D, 2)) {
      const capacity = uint32At(0xA30D);
      rows.push({ register: '0xA30D..0xA30E', type: 'Uint32 · BE-word · ÷1000', unit: 'Ah', value: capacity === 0xFFFFFFFF ? '不支持' : `${(capacity / 1000).toFixed(2)} Ah（${capacity} mAh）`, rawValue: String(capacity), field: '电池剩余容量', note: '同时保留设备返回的 mAh 原始量；0xFFFFFFFF 表示不支持' });
    }
    if (contains(0xA30F)) {
      const word = wordAt(0xA30F);
      byteRow('0xA30F.hi', word >> 8, '仪表故障代码', '0=无故障，其他值按仪表定义');
      rows.push({ register: '0xA30F.lo', type: 'Uint8', unit: 'km', value: (word & 0xFF) === 0xFF ? '不支持' : `${word & 0xFF} km`, rawValue: String(word & 0xFF), field: '剩余里程', note: '0xFF 表示不支持' });
    }
    if (contains(0xB203, 2)) {
      const raw = wordAt(0xB203) * 0x10000 + wordAt(0xB204);
      rows.push({ register: '0xB203..0xB204', type: 'Uint32 · BE-word · 0.001', value: `${(raw * 0.001).toFixed(3)} V`, rawValue: String(raw), field: 'BMS实时电压', semantic: 'voltage', note: 'BMS 实时电压 · S5 p.12' });
    }
    if (contains(0xB205, 2)) {
      const raw = wordAt(0xB205) * 0x10000 + wordAt(0xB206);
      rows.push({ register: '0xB205..0xB206', type: 'Uint32 · BE-word · 0.001', value: `${(raw * 0.001).toFixed(3)} A`, rawValue: String(raw), field: 'BMS实时电流', semantic: 'current', note: 'BMS 实时电流；协议未确认充放电方向' });
    }
    if (contains(0xB207)) {
      const word = wordAt(0xB207);
      rows.push({ register: '0xB207.hi', type: 'Uint8', value: `${word >> 8}%`, rawValue: String(word >> 8), field: 'BMS SOC', semantic: 'soc', note: 'BMS 剩余电量' });
      rows.push({ register: '0xB207.lo', type: 'Uint8', value: `${word & 0xFF}%`, rawValue: String(word & 0xFF), field: 'BMS SOH', semantic: 'soh', note: 'BMS 健康度' });
    }
    const covered = new Set();
    for (const row of rows) {
      const addresses = [...String(row.register || '').matchAll(/0x([0-9A-F]{4})/gi)].map(match => Number.parseInt(match[1], 16));
      if (!addresses.length) continue;
      const first = addresses[0];
      const last = addresses.length > 1 ? addresses.at(-1) : first;
      for (let address = first; address <= last; address++) covered.add(address);
    }
    words.forEach((word, offset) => {
      const address = start + offset;
      if (covered.has(address)) return;
      rows.push({
        register: register(offset),
        bytes: `${(word >> 8).toString(16).padStart(2, '0').toUpperCase()} ${(word & 0xFF).toString(16).padStart(2, '0').toUpperCase()}`,
        type: 'Uint16 · BE 原始值',
        value: `0x${word.toString(16).padStart(4, '0').toUpperCase()}`,
        rawValue: `0x${word.toString(16).padStart(4, '0').toUpperCase()}`,
        field: '协议未定义',
        note: '当前协议版本未定义该寄存器；保留原始值，待实机确认',
      });
    });
    return rows.map(row => ({ ...row, bytes: row.bytes || sourceBytesFor(row.register) || row.register }));
  }
  function decodeAio(start, words, definitions) {
    const rows = [];
    const maps = {
      0x0104: [[15, '霍尔故障'], [14, '缺相故障'], [13, '功率管故障'], [12, '电流故障'], [11, '欠压故障'], [10, '过压故障'], [9, '过温故障'], [8, '堵转故障'], [7, '系统故障'], [3, '15V故障'], [2, '电流基准故障']],
      0x0109: [[15, '霍尔A缺失故障'], [14, '霍尔B缺失故障'], [13, '霍尔C缺失故障'], [5, '软件过流故障'], [4, '上管故障'], [3, '下管故障'], [2, '低温故障'], [1, '相线短路故障']],
    };
    words.forEach((word, offset) => {
      const address = start + offset;
      const register = `0x${address.toString(16).padStart(4, '0').toUpperCase()}`;
      if (maps[address]) {
        rows.push(...maps[address].map(([bit, field]) => {
          const active = (word >> bit) & 1;
          return { register: `${register}.bit${bit}`, type: 'Bit', value: active ? '故障' : '正常', rawValue: String(active), field, status: active ? '故障' : '正常', note: `${field} · 一体机协议已确认位定义` };
        }));
        return;
      }
      const definition = definitions.find(row => Number.parseInt(String(row.address).match(/(?:0x)?([0-9a-f]{4})/i)?.[1] || 'NaN', 16) === address && row.status !== 'unsupported');
      rows.push({ register, type: 'Uint16 · BE 原始值', value: `0x${word.toString(16).padStart(4, '0').toUpperCase()}`, rawValue: String(word), field: definition?.field || '协议未定义', note: definition ? `${definition.source} · 映射待实机验证` : '当前一体机 Profile 未定义该寄存器' });
    });
    return rows;
  }
  function inferPassiveRequest(protocol, profileId, bytes) {
    if (protocol === 'tb' && (!profileId || profileId === 'TB-110') && bytes[0] === 0x04 && bytes[1] === 0x03 && bytes[2] === 0x18) {
      return { address: 0x04, functionCode: 0x03, start: 0xA100, count: 12, inferred: true };
    }
    return null;
  }
  function parseLiveResponse(protocol, profileId, bytes, request) {
    const checksum = verifyModbusFrame(bytes);
    const hex = [...bytes].map(byte => byte.toString(16).padStart(2, '0').toUpperCase()).join(' ');
    if (checksum !== 'valid') return finishParsed({ checksum, hex, rows: [], notice: checksum === 'invalid' ? 'Modbus CRC 错误；已保留原始帧，未更新解析或指标。' : '帧长度或功能码未确认；仅显示原始字节。' }, modbusMeta(bytes, 'RX'));
    const fn = bytes[1];
    if (fn === 0x10 && bytes.length === 8) {
      const start = (bytes[2] << 8) | bytes[3];
      const count = (bytes[4] << 8) | bytes[5];
      if (request && (request.address !== bytes[0] || request.functionCode !== fn || request.start !== start || request.count !== count)) {
        return finishParsed({ checksum, hex, rows: [], notice: '写请求与响应的从机、起始地址或数量不匹配。' }, modbusMeta(bytes, 'RX', start, count));
      }
      return finishParsed({ checksum, hex, protocol, rows: [{ register: `0x${start.toString(16).padStart(4, '0').toUpperCase()}`, type: 'Modbus 0x10', value: `${count} 个寄存器`, rawValue: String(count), field: '写入确认', status: '成功', note: '从机已确认起始地址和寄存器数量；数据内容见对应 TX 请求' }], notice: `从机已确认写入请求 0x${start.toString(16).padStart(4, '0').toUpperCase()}，共 ${count} 个寄存器。` }, modbusMeta(bytes, 'RX', start, count));
    }
    const inferredRequest = request ? null : inferPassiveRequest(protocol, profileId, bytes);
    request ||= inferredRequest;
    if (!request) return finishParsed({ ...summarizeLiveFrame(protocol, profileId, bytes), protocol }, modbusMeta(bytes, 'RX'));
    if (request.address !== bytes[0] || request.functionCode !== fn || fn !== 3 || request.count * 2 !== bytes[2]) return finishParsed({ checksum, hex, rows: [], notice: '请求与响应从机、功能码或寄存器数量不匹配；不解析字段。' }, modbusMeta(bytes, 'RX', request.start, request.count));
    const detectedProfile = protocol === 'tb' && request.start >= 0xA000 ? 'TB-110' : profileId;
    const words = Array.from({ length: request.count }, (_, index) => (bytes[3 + index * 2] << 8) | bytes[4 + index * 2]);
    if (protocol === 'tb' && detectedProfile === 'TB-110') return finishParsed({ checksum, hex, protocol, detectedProfile, inferredRequest, rows: decodeTaibite(request.start, words), notice: inferredRequest ? '已按泰比特 TB-110 周期帧签名解析 A100–A10B 寄存器、字节和位状态。' : '已按泰比特 V1.1.10 与真实请求地址解析寄存器、字节和位状态。' }, modbusMeta(bytes, 'RX', request.start, request.count));
    const definitions = (root.LinkbusProtocolLibraryEntries || []).filter(row => row.protocol === protocol && row.profileId === detectedProfile);
    if (protocol === 'aio') return finishParsed({ checksum, hex, protocol, detectedProfile, rows: decodeAio(request.start, words, definitions), notice: '已按一体机当前协议解析已确认故障位；其他寄存器保留原始值等待实机核验。' }, modbusMeta(bytes, 'RX', request.start, request.count));
    const rows = [];
    for (let i = 0; i < request.count; i++) {
      const address = request.start + i;
      const rawValue = `0x${((bytes[3 + i * 2] << 8) | bytes[4 + i * 2]).toString(16).padStart(4, '0').toUpperCase()}`;
      const definition = definitions.find(row => Number.parseInt(String(row.address).match(/(?:0x)?([0-9a-f]{4})/i)?.[1] || 'NaN', 16) === address && row.status !== 'unsupported');
      rows.push({ register: `0x${address.toString(16).padStart(4, '0').toUpperCase()}`, type: 'Uint16 · BE 原始值', value: rawValue, rawValue, note: definition ? `${definition.field} · ${definition.source} · 映射待实机验证` : '该 Profile 未定义此寄存器；仅显示原始寄存器值' });
    }
    return finishParsed({ checksum, hex, protocol, detectedProfile, rows, notice: '完整帧 CRC 正确且与本机会话请求匹配；映射与工程量仍需按该 Profile 核验。' }, modbusMeta(bytes, 'RX', request.start, request.count));
  }
  function parseXiaoanFrame(bytes) {
    const hex = [...bytes].map(byte => byte.toString(16).padStart(2, '0').toUpperCase()).join(' ');
    if (bytes.length < 6 || bytes[0] !== 0xAA || bytes[1] !== 0x55 || bytes.length !== bytes[4] + 6) return { checksum: 'incomplete', hex, protocol: 'xa', rows: [], notice: '小安帧头或长度不完整。' };
    const expected = [...bytes.slice(2, -1)].reduce((sum, value) => (sum + value) & 0xFF, 0);
    if (expected !== bytes.at(-1)) return { checksum: 'invalid', hex, protocol: 'xa', rows: [], notice: '小安累加校验错误。' };
    const command = bytes[3];
    const payload = bytes.slice(5, -1);
    const rows = [
      { register: '地址', type: 'Uint8', value: `0x${bytes[2].toString(16).padStart(2, '0').toUpperCase()}`, field: '控制器地址', note: '真实小安帧地址' },
      { register: '命令', type: 'Uint8', value: `0x${command.toString(16).padStart(2, '0').toUpperCase()}`, field: '命令字', note: command === 0x11 ? '控制器状态响应' : '协议命令' },
    ];
    let detectedProfile = '';
    if (command === 0x11 && payload.length >= 11) {
      detectedProfile = 'XA-L';
      const protocolVersion = payload[0];
      const manufacturerCode = payload[1];
      const manufacturerNames = { 1: '晶汇', 2: '高标', 3: '松正', 4: '浩悦', 5: 'ourmeter', 6: '金丰', 7: '永卓', 8: '元朗', 9: '赛盈', 10: '南京东玫', 11: '一如控制器', 12: '协昌控制器' };
      const manufacturerHex = `0x${manufacturerCode.toString(16).padStart(2, '0').toUpperCase()}`;
      const voltage = (payload[4] << 8) | payload[5];
      const current = (payload[6] << 8) | payload[7];
      const pulse = (payload[8] << 8) | payload[9];
      rows.push(
        { register: '0x11.protocolVer', type: 'Uint8', value: `V${protocolVersion}`, rawValue: String(protocolVersion), field: '协议版本', semantic: 'protocolVersion', note: '小安控制器协议版本' },
        { register: '0x11.manufacturer', type: 'Uint8', value: manufacturerNames[manufacturerCode] ? `${manufacturerHex} · ${manufacturerNames[manufacturerCode]}` : manufacturerHex, rawValue: String(manufacturerCode), field: '厂商代码', semantic: 'manufacturerCode', note: '按小安 V1.32 厂商代码表转换' },
        { register: '0x11.manufacturer.name', type: 'Enum', value: manufacturerNames[manufacturerCode] || `未知厂商 (${manufacturerHex})`, rawValue: String(manufacturerCode), field: '制造厂信息', semantic: 'manufacturer', note: '按小安 V1.32 厂商代码表转换' },
        { register: '0x11.model', type: 'Uint8', value: `0x${payload[2].toString(16).padStart(2, '0').toUpperCase()}`, rawValue: String(payload[2]), field: '型号', semantic: 'model', note: '型号代码由厂商自定义；协议未提供型号码转换表，按原始代码显示' },
        { register: '0x11.software', type: 'Uint8', value: `0x${payload[3].toString(16).padStart(2, '0').toUpperCase()}`, rawValue: String(payload[3]), field: '软件版本', semantic: 'softwareVersion', note: '软件版本码由厂商自定义；协议未提供版本码转换表，按原始代码显示' },
        { register: '0x11.voltage', type: 'Uint16 · BE · 0.1', value: `${(voltage * 0.1).toFixed(1)} V`, rawValue: String(voltage), field: '实时电压', semantic: 'voltage', note: '控制器实时电压' },
        { register: '0x11.current', type: 'Uint16 · BE · 0.1', value: `${(current * 0.1).toFixed(1)} A`, rawValue: String(current), field: '实时电流', semantic: 'current', note: '控制器实时电流' },
        { register: '0x11.pulse', type: 'Uint16 · BE', value: String(pulse), rawValue: String(pulse), field: '霍尔脉冲', note: '0.5 秒采样窗' },
        { register: '0x11.speed', type: 'Uint8', value: `${payload[10]} km/h`, rawValue: String(payload[10]), field: '实时速度', semantic: 'speed', note: '控制器实时速度' },
      );
      const faultWidth = protocolVersion >= 6 ? 2 : 1;
      if (payload.length >= 11 + faultWidth) {
        const fault = faultWidth === 2 ? (payload[11] << 8) | payload[12] : payload[11];
        const faultBits = [[0, '堵转故障'], [1, '转把故障'], [2, '欠压故障'], [3, '过压故障'], [4, '刹车故障'], [5, '霍尔故障'], [6, '车辆超速'], [7, '升级状态']];
        rows.push(...faultBits.map(([bit, field]) => {
          const active = (fault >> bit) & 1;
          const status = bit === 7 ? active ? '升级中' : '正常' : bit === 6 ? active ? '超速' : '正常' : active ? '故障' : '正常';
          return { register: `0x11.fault.bit${bit}`, type: 'Bit', value: status, rawValue: String(active), field, status, note: `${field} · 小安控制器协议已确认低位定义` };
        }));
      }
    }
    if (command === 0x27 && payload.length >= 6) {
      detectedProfile = 'XA-L';
      const sw = (payload[0] << 8) | payload[1];
      const overweightThreshold = payload[2];
      const overloadThreshold = payload[3];
      const peelThreshold = (payload[4] << 8) | payload[5];
      const gravityMotorEnabled = sw & 0x0001 ? 1 : 0;
      rows.push(
        { register: '0x27.sw', type: 'Uint16 · BE · BitMap', value: `0x${sw.toString(16).padStart(4, '0').toUpperCase()}`, rawValue: String(sw), field: '超载参数开关原始值', note: '小安 0x27 查询响应；保留原始开关字' },
        { register: '0x27.sw.bit0', type: 'Bit', value: gravityMotorEnabled ? '开启' : '关闭', rawValue: String(gravityMotorEnabled), field: '防载人功能', semantic: 'passengerProtection', note: 'Bit0：1 重力感应电机模式（防载人检测）；0 普通电机模式' },
        { register: '0x27.overWeightThs', type: 'Uint8', value: `${overweightThreshold} kg`, rawValue: String(overweightThreshold), field: '超重阈值', semantic: 'overweightThreshold', note: '重力感应超重阈值，单位 kg' },
        { register: '0x27.overLoadThs', type: 'Uint8', value: `${overloadThreshold} kg`, rawValue: String(overloadThreshold), field: '超载阈值', semantic: 'overloadThreshold', note: '重力感应超载阈值，单位 kg' },
        { register: '0x27.peelWeightThs', type: 'Uint16 · BE · 0.1', value: `${(peelThreshold * 0.1).toFixed(1)} kg`, rawValue: String(peelThreshold), field: '空车去皮阈值', semantic: 'peelWeightThreshold', note: '空车去皮阈值，单位 0.1 kg' },
      );
    }
    const notice = command === 0x11 && detectedProfile ? '已按小安 0x11 状态响应解析身份、实时工程量和故障位。'
      : command === 0x27 && detectedProfile ? '已按小安 0x27 查询响应解析防载人模式及重量阈值。'
      : '小安帧校验通过；当前命令保留原始字段。';
    return finishParsed({ checksum: 'valid', hex, protocol: 'xa', detectedProfile, rows, notice }, { direction: 'RX', deviceAddress: bytes[2]?.toString(16).padStart(2, '0').toUpperCase() || '—', functionCode: `0x${command.toString(16).padStart(2, '0').toUpperCase()}`, startAddress: '—', registerCount: rows.length });
  }
  function parseImportedFrame(protocol, input) {
    const paired = String(input ?? '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    if (paired.length === 2 && /^TX\s*:/i.test(paired[0]) && /^RX\s*:/i.test(paired[1])) {
      const request = parseHex(paired[0].replace(/^TX\s*:\s*/i, ''));
      const response = parseHex(paired[1].replace(/^RX\s*:\s*/i, ''));
      const rawHex = `TX: ${request.rawHex}\nRX: ${response.rawHex}`;
      if (!request.bytes || !response.bytes) return { source: 'import', protocol, rawHex, bytes: [], checksum: 'unavailable', rows: [], notice: 'TX/RX HEX 格式无效；原始输入已保留。' };
      const tx = [...request.bytes]; const rx = [...response.bytes];
      const validCrc = bytes => bytes.length >= 5 && modbusCrc(bytes.slice(0, -2)) === (bytes.at(-2) | (bytes.at(-1) << 8));
      if (!validCrc(tx) || !validCrc(rx)) return { source: 'import', protocol, rawHex, bytes: [...tx, ...rx], checksum: 'invalid', rows: [], notice: 'TX 或 RX 的 Modbus CRC 校验失败；未解析寄存器。' };
      if (tx.length !== 8 || tx[1] !== 3 || rx[0] !== tx[0] || rx[1] !== tx[1] || rx[2] !== rx.length - 5 || rx[2] % 2 !== 0) return { source: 'import', protocol, rawHex, bytes: [...tx, ...rx], checksum: 'valid', rows: [], notice: 'CRC 通过，但不是匹配的 Modbus 03 读寄存器请求/响应。' };
      const start = (tx[2] << 8) | tx[3]; const count = (tx[4] << 8) | tx[5];
      if (count * 2 !== rx[2]) return { source: 'import', protocol, rawHex, bytes: [...tx, ...rx], checksum: 'valid', rows: [], notice: 'CRC 通过，但响应寄存器数量与请求数量不一致。' };
      const parsedResponse = parseLiveResponse(protocol, '', response.bytes, { address: tx[0], functionCode: tx[1], start, count });
      return { ...parsedResponse, source: 'import', protocol, rawHex, bytes: [...tx, ...rx], checksum: 'valid', notice: parsedResponse.notice || '请求/响应匹配且 CRC 通过，已按当前协议转换。' };
    }
    const parsed = parseHex(input);
    if (!parsed.bytes) return { source: 'import', protocol, rawHex: parsed.rawHex, bytes: [], checksum: 'unavailable', rows: [], notice: 'HEX 格式无效；原始输入已保留。' };
    const bytes = [...parsed.bytes];
    if (!modbusFamilies.has(protocol)) return { source: 'import', protocol, rawHex: parsed.rawHex, bytes, checksum: 'unavailable', rows: [], notice: '当前协议的帧校验规则尚未核实；仅保留原始报文。' };
    if (bytes.length < 5) return { source: 'import', protocol, rawHex: parsed.rawHex, bytes, checksum: 'invalid', rows: [], notice: 'Modbus RTU 报文长度不足。' };
    const expected = modbusCrc(bytes.slice(0, -2));
    const received = bytes.at(-2) | (bytes.at(-1) << 8);
    if (expected !== received) return { source: 'import', protocol, rawHex: parsed.rawHex, bytes, checksum: 'invalid', rows: [], notice: 'Modbus CRC 校验失败；未解析字段。' };
    const functionCode = bytes[1];
    const byteCount = bytes[2];
    const structurallyValid = (functionCode & 0x80) !== 0 ? bytes.length === 5 : byteCount === bytes.length - 5 && byteCount % 2 === 0;
    if (!structurallyValid) return { source: 'import', protocol, rawHex: parsed.rawHex, bytes, checksum: 'valid', rows: [], notice: 'CRC 正确，但响应长度与帧结构不符。' };
    return { source: 'import', protocol, rawHex: parsed.rawHex, bytes, checksum: 'valid', rows: [], notice: 'CRC 校验通过。响应帧不包含请求起始寄存器，且协议库缺少已核实的寄存器映射，因此不推测字段值。' };
  }
  root.LinkbusFrameParser = { normalizeParsedRow, parseImportedFrame, verifyModbusFrame, parseLiveRequest, parseLiveResponse, summarizeLiveFrame, parseXiaoanFrame };
})(globalThis);
