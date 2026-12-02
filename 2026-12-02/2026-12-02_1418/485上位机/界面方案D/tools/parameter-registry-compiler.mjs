const allowedProtocols = new Set(['xa', 'om', 'tb', 'aio']);
const blockedCompositeIds = new Set(['OM12', 'OM13', 'OM15']);

const normalizeAccess = access => /(^|[^A-Z])RW([^A-Z]|$)/.test(access) || access.includes('R/W') ? 'RW' : 'W';

const isWritable = access => /(^|[^A-Z])(?:W|RW)([^A-Z]|$)|R\/W/.test(access);

const isActionOrWorkflow = entry => {
  const text = `${entry.field} ${entry.address} ${entry.access}`;
  return /升级|复位|重启|心跳|临时触点|远程调试|内部调试|透传|绑定|解绑|恢复出厂|清除|校准|标定|开ACC|启动\/熄火|断动力|功能控制|防盗|电机锁|电池仓锁|车辆\/电池锁|外部锁操作|锁电机|电池锁驱动|进入模式|大灯|前灯|尾灯/.test(text)
    || /W\/(?:锁|复位|绑定|标定|工程|升级)/.test(entry.access);
};

const isCompoundDefinition = entry => {
  if (/[；、/+×]/.test(entry.address)) return true;
  return /[×/+]|各|数组|object|opaque|string|位域|bits|候选|等/.test(entry.type);
};

export const isAtomicParameterCandidate = entry => {
  if (!allowedProtocols.has(entry.protocol)) return false;
  if (entry.status === 'unsupported') return false;
  if (!isWritable(entry.access)) return false;
  if (entry.access.includes('禁W') && !entry.access.includes(' RW')) return false;
  if (/已作废|禁止新流程使用/.test(entry.access)) return false;
  if (entry.address === '—' || entry.type === '—' || entry.type === 'empty') return false;
  if (isActionOrWorkflow(entry)) return false;
  return !isCompoundDefinition(entry);
};

const candidateKindFor = entry => {
  if (blockedCompositeIds.has(entry.id)) return 'blocked-composite';
  return isAtomicParameterCandidate(entry) ? 'atomic' : null;
};

const parseDataType = text => {
  if (/[×/+]|各|数组|object|opaque|string|位域|bits|候选|等/.test(text)) return null;
  return text.match(/^(u8|u16|u32|i8|i16|i32|integer)(?:\b|（|；|$)/)?.[1] || null;
};

const parseEndian = text => {
  if (/候选|待核|未定义|内层|字节序列|BE-word|高字节/.test(text)) return null;
  if (text === '单字节') return 'none';
  if (text === 'BE' || text === 'LE' || text === 'JSON') return text;
  return null;
};

const parseScale = text => {
  const first = text.split('；')[0].trim();
  if (/^raw\s*-\s*\d+(?:\.\d+)?$/i.test(first)) return 1;
  if (first.includes('/')) return null;
  const match = first.match(/^(-?\d+(?:\.\d+)?)(?:（[^）]+）)?$/);
  return match ? Number(match[1]) : null;
};

const parseOffset = text => {
  const match = text.match(/offset\s*=\s*(-?\d+(?:\.\d+)?)/i);
  if (match) return Number(match[1]);
  const rawOffset = text.match(/^raw\s*(-\s*\d+(?:\.\d+)?)/i);
  return rawOffset ? Number(rawOffset[1].replace(/\s/g, '')) : 0;
};

const parseRange = text => {
  const match = text.match(/(?:^|；)\s*(-?\d+)\s*[–-]\s*(-?\d+)(?=；|，|,|\s|$)/);
  return match ? { min: Number(match[1]), max: Number(match[2]) } : null;
};

export const parseNamedEnum = (text, unit) => {
  if (!unit.includes('枚举')) return null;
  const parts = text.split('；').map(part => part.trim());
  if (parts.length !== 2 || !/^-?\d+(?:\.\d+)?$/.test(parts[0])) return null;

  const tokens = parts[1].split('/');
  if (tokens.length < 2) return null;
  const values = tokens.map(token => token.match(/^(-?\d+)([\p{Script=Han}A-Za-z][\p{Script=Han}A-Za-z_-]*)$/u));
  if (values.some(value => !value)) return null;

  const result = values.map(value => ({ value: Number(value[1]), name: value[2] }));
  if (new Set(result.map(item => item.value)).size !== result.length) return null;
  if (new Set(result.map(item => item.name)).size !== result.length) return null;
  return result;
};

export const parseParameterAddress = entry => {
  if (entry.protocol === 'tb' || entry.protocol === 'aio') {
    const match = entry.address.match(/^[0-9A-Fa-f]{4}$/);
    return match ? { kind: 'modbus-register', register: Number.parseInt(match[0], 16) } : null;
  }

  if (entry.protocol === 'xa') {
    const local = entry.address.match(/^0x([0-9A-Fa-f]{2}) ([A-Za-z_][A-Za-z0-9_]*)$/);
    if (local) {
      return { kind: 'xiaan-field', command: Number.parseInt(local[1], 16), field: local[2] };
    }

    const json = entry.address.match(/^c=(\d+) ([A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*)$/);
    if (json) {
      return { kind: 'xiaan-json-field', command: Number.parseInt(json[1], 10), field: json[2] };
    }
  }

  return null;
};

const riskFor = entry => /动力|锁|供电/.test(`${entry.field} ${entry.access}`) ? 'high' : 'standard';

const categoryFor = entry => {
  const text = `${entry.field} ${entry.address}`;
  if (/速度|轮径|限速|动力|电机|启动|扭矩/.test(text)) return '行驶与动力';
  if (/电池|欠压|过压|电压|电流|充电|放电/.test(text)) return '电池与保护';
  if (/载人|超载|超重|刹车|制动|防盗|锁/.test(text)) return '安全保护';
  if (/灯|声音|喇叭|蜂鸣|辅助/.test(text)) return '灯光与辅助';
  return '基础参数';
};

export const compileParameterEncoding = entry => {
  const parsedAddress = parseParameterAddress(entry);
  const dataType = parseDataType(entry.type);
  const endian = parseEndian(entry.endian);
  const scale = parseScale(entry.scale);
  const range = parseRange(entry.scale);
  const namedEnum = parseNamedEnum(entry.scale, entry.unit);
  const blockers = [];

  if (!parsedAddress) blockers.push('address-not-executable');
  if (!dataType) blockers.push('data-type-not-scalar');
  if (!endian) blockers.push('endian-not-explicit');
  if (scale === null) blockers.push('scale-not-explicit');
  if (!range && !namedEnum) blockers.push('range-or-enum-not-explicit');

  return {
    parsedAddress,
    dataType,
    endian,
    scale,
    offset: parseOffset(entry.scale),
    range,
    encoding: {
      complete: blockers.length === 0,
      kind: namedEnum ? 'enum' : 'scalar',
      enum: namedEnum,
      blockers,
    },
  };
};

export const compileParameterRegistry = entries => entries.map(entry => ({ entry, candidateKind: candidateKindFor(entry) }))
  .filter(candidate => candidate.candidateKind)
  .map(({ entry, candidateKind }) => {
  const compiled = compileParameterEncoding(entry);
  const encoding = candidateKind === 'blocked-composite' ? {
    ...compiled.encoding,
    complete: false,
    blockers: [...new Set([
      'compound-definition-not-split',
      'address-not-executable',
      ...compiled.encoding.blockers,
    ])],
  } : compiled.encoding;
  return {
    id: entry.id,
    protocol: entry.protocol,
    profileId: entry.profileId,
    kind: 'parameter',
    category: categoryFor(entry),
    address: entry.address,
    parsedAddress: candidateKind === 'atomic' ? compiled.parsedAddress : null,
    candidateKind,
    access: normalizeAccess(entry.access),
    dataType: compiled.dataType,
    endian: compiled.endian,
    scale: compiled.scale,
    offset: compiled.offset,
    range: compiled.range,
    risk: riskFor(entry),
    validationStatus: entry.status,
    read: {
      kind: normalizeAccess(entry.access) === 'RW' ? 'declared-unverified' : 'not-declared',
    },
    write: {
      kind: 'declared-unverified',
    },
    verify: {
      kind: 'readback-equals-target',
    },
    validationEvidence: {
      source: entry.source || '',
      ledger: entry.ledger || '',
    },
    hardwareVerified: false,
    productionEnabled: false,
    executable: false,
    encoding,
  };
});
