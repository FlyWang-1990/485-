import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const sourcePath = resolve(root, 'docs/protocols/protocol-capability-matrix.md');
const outputPath = resolve(root, '界面方案D/protocol-library-data.js');
const registryPath = resolve(root, 'src/desktop/Protocols/parameter-execution-registry.json');
const allowedId = /^(XL|XU|XD|OM|TS|T09|T110|IG|IT|IH)\d+$/;

const familyFor = id => id.startsWith('X') ? 'xa' : id.startsWith('OM') ? 'om' : (id.startsWith('TS') || id.startsWith('T09') || id.startsWith('T110')) ? 'tb' : 'aio';
const familyNameFor = family => ({ xa: '小安科技', om: '欧米 IoT', tb: '泰比特', aio: '一体机' })[family];
const profileFor = (id, text) => text.match(/\b(XA-L|XA-U|XA-D|OM|TB-S|TB-09|TB-110|IG-G|IG-T|IG-H)\b/)?.[1] || id.replace(/\d+$/, '');

const normalizeAccess = access => /(^|[^A-Z])RW([^A-Z]|$)/.test(access) || access.includes('R/W') ? 'RW' : 'W';

const isParameterCandidate = entry => {
  if (entry.status === 'unsupported') return false;
  if (!/(^|[^A-Z])(?:W|RW)([^A-Z]|$)|R\/W/.test(entry.access)) return false;
  if (entry.access.includes('禁W') && !entry.access.includes(' RW')) return false;
  if (/升级/.test(`${entry.field} ${entry.access}`)) return false;
  if (/已作废|禁止新流程使用/.test(entry.access)) return false;
  return entry.address !== '—' && entry.type !== '—' && entry.type !== 'empty';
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

const parseNamedEnum = (text, unit) => {
  if (!unit.includes('枚举')) return null;
  const values = [...text.matchAll(/(-?\d+)\s*([\p{Script=Han}A-Za-z][^/；，,]*)/gu)]
    .map(match => ({ value: Number(match[1]), name: match[2].trim() }));
  return values.length >= 2 ? values : null;
};

const hasSimpleAddress = address => !/[、；/]/.test(address) && !/候选|未定义|无直接|任意|等/.test(address);

const riskFor = entry => /动力|锁|复位|供电|绑定|标定|工程|研发|调试/.test(`${entry.field} ${entry.access}`) ? 'high' : 'standard';

export const compileParameterEncoding = entry => {
  const dataType = parseDataType(entry.type);
  const endian = parseEndian(entry.endian);
  const scale = parseScale(entry.scale);
  const range = parseRange(entry.scale);
  const namedEnum = parseNamedEnum(entry.scale, entry.unit);
  const blockers = [];

  if (!hasSimpleAddress(entry.address)) blockers.push('address-not-scalar');
  if (!dataType) blockers.push('data-type-not-scalar');
  if (!endian) blockers.push('endian-not-explicit');
  if (scale === null) blockers.push('scale-not-explicit');
  if (!range && !namedEnum) blockers.push('range-or-enum-not-explicit');

  return {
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

const markdown = await readFile(sourcePath, 'utf8');
const entries = markdown.split(/\r?\n/).flatMap(line => {
  if (!line.startsWith('|')) return [];
  const cells = line.slice(1, -1).split('|').map(cell => cell.trim());
  if (cells.length !== 14 || !allowedId.test(cells[0])) return [];
  const [id, profileText, version, operation, address, dataType, endian, scale, unit, access, source, status, productionEnabled, ledger] = cells;
  const family = familyFor(id);
  return [{
    id,
    protocol: family,
    family: familyNameFor(family),
    profile: profileText,
    profileId: profileFor(id, profileText),
    version,
    test: operation,
    address,
    field: operation,
    type: dataType,
    endian,
    scale,
    unit,
    access,
    source,
    status,
    productionEnabled,
    hardware: '未实机验证',
    ledger,
    difference: `${ledger} · ${profileFor(id, profileText)} 独立版本边界`,
  }];
});

if (entries.length !== 284) throw new Error(`expected 284 protocol entries, got ${entries.length}`);

const registry = entries.filter(isParameterCandidate).map(entry => {
  const compiled = compileParameterEncoding(entry);
  return {
    id: entry.id,
    protocol: entry.protocol,
    profileId: entry.profileId,
    address: entry.address,
    access: normalizeAccess(entry.access),
    dataType: compiled.dataType,
    endian: compiled.endian,
    scale: compiled.scale,
    offset: compiled.offset,
    range: compiled.range,
    risk: riskFor(entry),
    validationStatus: entry.status,
    productionEnabled: false,
    encoding: compiled.encoding,
  };
});

if (new Set(registry.map(entry => entry.protocol)).size !== 4) throw new Error('expected parameter registry to contain exactly four protocols');

const output = `(function (root) {\n  root.LinkbusProtocolLibraryEntries = ${JSON.stringify(entries, null, 2)};\n})(globalThis);\n`;
await writeFile(outputPath, output, 'utf8');
await mkdir(dirname(registryPath), { recursive: true });
await writeFile(registryPath, `${JSON.stringify(registry, null, 2)}\n`, 'utf8');
console.log(`generated ${entries.length} entries -> ${outputPath}`);
console.log(`generated ${registry.length} parameter candidates -> ${registryPath}`);
