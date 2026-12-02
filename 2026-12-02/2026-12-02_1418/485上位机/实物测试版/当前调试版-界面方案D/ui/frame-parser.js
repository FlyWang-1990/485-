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
    const dataLength = functionCode & 0x80 ? 1 : functionCode === 3 ? (bytes[2] || 0) : functionCode === 6 || functionCode === 16 ? 4 : -1;
    if (dataLength < 0) return 'unknown';
    if (functionCode === 3 && bytes.length !== dataLength + 5) return 'incomplete';
    if (functionCode !== 3 && bytes.length !== dataLength + 4) return 'incomplete';
    return modbusCrc(bytes.slice(0, -2)) === (bytes.at(-2) | (bytes.at(-1) << 8)) ? 'valid' : 'invalid';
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
  function parseLiveResponse(protocol, profileId, bytes, request) {
    const checksum = verifyModbusFrame(bytes);
    const hex = [...bytes].map(byte => byte.toString(16).padStart(2, '0').toUpperCase()).join(' ');
    if (checksum !== 'valid') return { checksum, hex, rows: [], notice: checksum === 'invalid' ? 'Modbus CRC 错误；已保留原始帧，未更新解析或指标。' : '帧长度或功能码未确认；仅显示原始字节。' };
    if (!request) return summarizeLiveFrame(protocol, profileId, bytes);
    const fn = bytes[1];
    if (request.address !== bytes[0] || request.functionCode !== fn || fn !== 3 || request.count * 2 !== bytes[2]) return { checksum, hex, rows: [], notice: '请求与响应从机、功能码或寄存器数量不匹配；不解析字段。' };
    const definitions = (root.LinkbusProtocolLibraryEntries || []).filter(row => row.protocol === protocol && row.profileId === profileId);
    const rows = [];
    for (let i = 0; i < request.count; i++) {
      const address = request.start + i;
      const rawValue = `0x${((bytes[3 + i * 2] << 8) | bytes[4 + i * 2]).toString(16).padStart(4, '0').toUpperCase()}`;
      const definition = definitions.find(row => Number.parseInt(String(row.address).match(/(?:0x)?([0-9a-f]{4})/i)?.[1] || 'NaN', 16) === address && row.status !== 'unsupported');
      rows.push({ register: `0x${address.toString(16).padStart(4, '0').toUpperCase()}`, type: 'Uint16 · BE 原始值', value: rawValue, rawValue, note: definition ? `${definition.field} · ${definition.source} · 映射待实机验证` : '该 Profile 未定义此寄存器；仅显示原始寄存器值' });
    }
    return { checksum, hex, rows, notice: '完整帧 CRC 正确且与本机会话请求匹配；映射与工程量仍需按该 Profile 核验。' };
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
      const definitions = root.LinkbusProtocolLibraryEntries || [];
      const rows = [];
      for (let index = 0; index < count; index++) {
        const address = start + index;
        const rawValue = `0x${((rx[3 + index * 2] << 8) | rx[4 + index * 2]).toString(16).padStart(4, '0').toUpperCase()}`;
        const definition = definitions.find(row => row.protocol === protocol && Number.parseInt(String(row.address).replace(/^0x/i, ''), 16) === address);
        rows.push({ register: `0x${address.toString(16).padStart(4, '0').toUpperCase()}`, type: definition?.type || 'Uint16 · 原始值', value: rawValue, rawValue, note: definition ? `${definition.field} · ${definition.source} · ${definition.status === 'source-confirmed' ? '文档确认，实机未验证' : '待实机验证'}；仅显示原始寄存器值` : '协议库未找到字段映射；仅显示原始寄存器值' });
      }
      return { source: 'import', protocol, rawHex, bytes: [...tx, ...rx], checksum: 'valid', rows, notice: '请求/响应匹配且 CRC 通过。解析值保留为原始寄存器数据；未应用未验证的比例或单位换算。' };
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
  root.LinkbusFrameParser = { parseImportedFrame, verifyModbusFrame, parseLiveResponse, summarizeLiveFrame };
})(globalThis);
