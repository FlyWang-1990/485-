import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const sourcePath = resolve(root, 'docs/protocols/protocol-capability-matrix.md');
const outputPath = resolve(root, '界面方案D/protocol-library-data.js');
const allowedId = /^(XL|XU|XD|OM|TS|T110|IG|IT|IH)\d+$/;

const familyFor = id => id.startsWith('X') ? 'xa' : id.startsWith('OM') ? 'om' : (id.startsWith('TS') || id.startsWith('T110')) ? 'tb' : 'aio';
const familyNameFor = family => ({ xa: '小安科技', om: '欧米 IoT', tb: '泰比特', aio: '一体机' })[family];
const profileFor = (id, text) => text.match(/\b(XA-L|XA-U|XA-D|OM|TB-S|TB-110|IG-G|IG-T|IG-H)\b/)?.[1] || id.replace(/\d+$/, '');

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

if (entries.length !== 254) throw new Error(`expected 254 protocol entries, got ${entries.length}`);
if (entries.some(entry => entry.id.startsWith('T09') || entry.version.includes('V1.0.9'))) throw new Error('TaiBit V1.0.9 must be excluded');

const output = `(function (root) {\n  root.LinkbusProtocolLibraryEntries = ${JSON.stringify(entries, null, 2)};\n})(globalThis);\n`;
await writeFile(outputPath, output, 'utf8');
console.log(`generated ${entries.length} entries -> ${outputPath}`);
