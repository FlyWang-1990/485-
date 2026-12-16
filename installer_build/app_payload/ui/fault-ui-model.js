(function (root, factory) {
  const api = factory();
  root.LinkbusFaultUiModel = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis, function () {
  const faultWords = /故障|异常|保护|错误|失效|过压|欠压|过流|堵转|断路|短路|超温|缺相|缺失|超速/;
  const inactiveWords = /无故障|无异常|正常|关闭|未触发|未发现|通过|未激活|未保护|^0(?:\.0+)?$/;

  function registerBase(value) {
    const text = String(value || '');
    const full = text.match(/(?:0x)?([0-9a-f]{4})\b/i);
    if (full) return `0x${full[1].toUpperCase()}`;
    const short = text.match(/0x([0-9a-f]{2})\b/i);
    return short ? `0x${short[1].toUpperCase()}` : text.split('.')[0].toUpperCase();
  }

  function bitNumber(value) {
    const match = String(value || '').match(/\.bit\s*(\d+)/i);
    return match ? Number(match[1]) : null;
  }

  function isFaultDefinition(row) {
    const text = `${row.test || ''} ${row.field || ''}`;
    const setting = /阈值|设置|参数|保护值|配置|候选|功能位缺失|资料缺失|写入|复位|清故障/.test(text) || /(^|\/)W|RW/.test(row.access || '');
    return row.status !== 'unsupported' && faultWords.test(text) && !setting;
  }

  function finishName(value, parent) {
    let name = String(value || '')
      .replace(/^bit\s*\d+(?:\s*[–~-]\s*\d+)?/i, '')
      .replace(/^[\s.:：-]+|[；;,，。]+$/g, '')
      .replace(/^为(?=\d)/, '')
      .replace(/等$/, '')
      .trim();
    if (!name || /预留|无法检测|空白/.test(name)) return '';
    const aliases = { etcFault: '中控故障', bmsFault: 'BMS故障', ecuFault: '控制器故障' };
    if (aliases[name]) return aliases[name];
    if (!/故障|保护|异常|错误|失效/.test(name)) name += /保护/.test(parent) ? '保护' : '故障';
    return name;
  }

  function expandRangeNames(start, end, body, parent) {
    const bits = [];
    for (let bit = start; bit >= end; bit--) bits.push(bit);
    if (/霍尔A\/B\/C缺失/.test(body) && bits.length === 3) {
      return bits.map((bit, index) => ({ bit, name: `霍尔${'ABC'[index]}缺失故障` }));
    }
    const labels = body.split('/').map(part => part.trim()).filter(Boolean);
    if (labels.length !== bits.length) return [{ bit: start, name: finishName(body, parent) }];
    return bits.map((bit, index) => ({ bit, name: finishName(labels[index], parent) }));
  }

  function expandBitDefinition(row) {
    const address = String(row.address || '');
    const start = address.search(/bit\s*\d/i);
    if (start < 0) return [];
    const parent = `${row.test || ''} ${row.field || ''}`;
    const clauses = address.slice(start).split(/[；;]/).map(clause => clause.trim()).filter(Boolean);
    const expanded = [];

    for (const clause of clauses) {
      const range = clause.match(/^bit\s*(\d+)\s*[–~-]\s*(\d+)\s*(.+)$/i);
      if (range) {
        expanded.push(...expandRangeNames(Number(range[1]), Number(range[2]), range[3], parent));
        continue;
      }
      for (const part of clause.split('/')) {
        const match = part.trim().match(/^(?:bit\s*)?(\d+)\s*(.+)$/i);
        if (!match) continue;
        expanded.push({ bit: Number(match[1]), name: finishName(match[2], parent) });
      }
    }
    return expanded.filter(item => item.name && !/升级/.test(item.name));
  }

  function expandNamedDefinition(row) {
    const address = String(row.address || '');
    const parent = `${row.test || ''} ${row.field || ''}`;
    if (/etcFault|bmsFault|ecuFault/i.test(address)) {
      return address.split(/[\s/]+/).filter(part => /fault$/i.test(part)).map(name => ({ bit: null, name: finishName(name, parent) }));
    }
    const enumNames = String(row.scale || '').split('、').map(part => part.match(/^([0-9a-f]{2})\s*(.+)$/i)).filter(Boolean)
      .filter(match => Number.parseInt(match[1], 16) !== 0)
      .map(match => ({ bit: null, name: finishName(match[2], parent) }));
    if (enumNames.length) return enumNames;
    return [{ bit: null, name: finishName(row.field || row.test, parent) }].filter(item => item.name);
  }

  function buildFaultCatalog(entries, protocol, profile = '') {
    const definitions = (entries || []).filter(row => row.protocol === protocol && (!profile || row.profileId === profile) && isFaultDefinition(row));
    const catalog = [];
    const seen = new Set();
    for (const definition of definitions) {
      const base = registerBase(definition.address);
      const expanded = expandBitDefinition(definition);
      const items = expanded.length ? expanded : expandNamedDefinition(definition);
      for (const item of items) {
        const key = `${base}|${item.bit ?? ''}|${item.name}`;
        if (seen.has(key)) continue;
        seen.add(key);
        catalog.push({
          key,
          protocol,
          profile: definition.profileId,
          register: base,
          bit: item.bit,
          name: item.name,
          source: `${definition.id} · ${definition.source}`,
          definition,
        });
      }
    }
    return catalog;
  }

  function rowIsActive(row) {
    const raw = row.rawValue;
    const value = String(row.value ?? row.status ?? '').trim();
    const text = `${row.field || ''} ${row.note || ''} ${value}`;
    if (row.type === 'Bit' || bitNumber(row.register) !== null) {
      if (raw !== undefined && raw !== null && raw !== '') return Number(raw) === 1;
      if (inactiveWords.test(value)) return false;
      return /开启|触发|故障|异常|报警|保护/.test(value);
    }
    if (!faultWords.test(text) || inactiveWords.test(value)) return false;
    if (raw !== undefined && raw !== null && raw !== '' && !Number.isNaN(Number(raw))) return Number(raw) !== 0;
    return true;
  }

  function comparableName(value) {
    return String(value || '').replace(/状态|代码|信息|当前|车辆|扩展|中控|BMS|故障|保护|异常|错误|\s/g, '').toLowerCase();
  }

  function rowMatchesFault(row, item) {
    const rowBase = registerBase(row.register);
    if (item.register && rowBase && item.register !== rowBase) return false;
    const rowBit = bitNumber(row.register);
    if (item.bit !== null) {
      if (rowBit !== item.bit) return false;
      if (/\.fault\.bit/i.test(String(row.register || ''))) return true;
      const rowName = comparableName(`${row.field || ''} ${row.note || ''}`);
      const itemName = comparableName(item.name);
      return rowDescribesFault(row) && !!rowName && !!itemName && (rowName.includes(itemName) || itemName.includes(rowName));
    }
    if (rowBit !== null) {
      const rowName = comparableName(`${row.field || ''} ${row.note || ''}`);
      const itemName = comparableName(item.name);
      return !!rowName && !!itemName && (rowName.includes(itemName) || itemName.includes(rowName));
    }
    const rowName = comparableName(`${row.value || ''} ${row.field || ''} ${row.note || ''}`);
    const itemName = comparableName(item.name);
    return !itemName || rowName.includes(itemName) || itemName.includes(rowName);
  }

  function unknownName(row) {
    const candidates = [row.field, row.note, row.value].map(value => String(value || '').trim());
    return candidates.find(value => faultWords.test(value) && !/协议|定义|响应/.test(value)) || '未定义故障';
  }

  function frameCanProveFault(frame) {
    const checksum = String(frame?.checksum || '').trim();
    return !checksum || /通过|valid/i.test(checksum);
  }

  function rowDescribesFault(row) {
    return faultWords.test(`${row?.field || ''} ${row?.note || ''} ${row?.value || ''} ${row?.status || ''}`);
  }

  function frameHasActiveFault(frame, catalog) {
    if (!frameCanProveFault(frame)) return false;
    return (frame?.rows || []).some(row => rowIsActive(row) && (catalog.some(item => rowMatchesFault(row, item)) || rowDescribesFault(row)));
  }

  function buildFaultState({ entries, protocol, profile = '', frames = [] }) {
    const catalog = buildFaultCatalog(entries, protocol, profile);
    const items = catalog.map(item => ({ ...item, active: false, value: '正常', frameHex: '', row: null }));
    const unknown = new Map();

    for (const frame of frames || []) {
      if (!frameCanProveFault(frame)) continue;
      for (const row of frame?.rows || []) {
        const matches = items.filter(item => rowMatchesFault(row, item));
        if (matches.length) {
          for (const item of matches) {
            item.active = rowIsActive(row);
            item.value = item.active ? String(row.value || row.status || '故障') : '正常';
            item.frameHex = item.active ? String(frame.hex || '') : '';
            item.row = row;
          }
        } else if (rowDescribesFault(row)) {
          const name = unknownName(row);
          const key = `${registerBase(row.register)}|${bitNumber(row.register) ?? ''}|${name}`;
          if (!rowIsActive(row)) {
            unknown.delete(key);
            continue;
          }
          unknown.set(key, {
            key,
            protocol,
            profile,
            register: registerBase(row.register),
            bit: bitNumber(row.register),
            name,
            source: '当前真实响应',
            active: true,
            value: String(row.value || row.status || '故障'),
            frameHex: String(frame.hex || ''),
            row,
          });
        }
      }
    }

    const allItems = [...items, ...unknown.values()];
    const activeFrameHexes = [...new Set(allItems.filter(item => item.active && item.frameHex).map(item => item.frameHex))];
    return { items: allItems, activeCount: allItems.filter(item => item.active).length, activeFrameHexes, catalog };
  }

  return { buildFaultCatalog, buildFaultState, frameHasActiveFault, rowIsActive, rowMatchesFault };
});
