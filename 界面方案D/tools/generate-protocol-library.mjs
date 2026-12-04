import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileParameterRegistry } from './parameter-registry-compiler.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const sourcePath = resolve(root, 'docs/protocols/protocol-capability-matrix.md');
const outputPath = resolve(root, '界面方案D/protocol-library-data.js');
const registryPath = resolve(root, 'src/desktop/Protocols/parameter-execution-registry.json');
const allowedId = /^(XL|XU|XD|OM|TS|T09|T110|IG|IT|IH)\d+$/;
const activeProfiles = new Set(['XA-L', 'OM', 'TB-110', 'IG-G', 'IG-T', 'IG-H']);

const familyFor = id => id.startsWith('X') ? 'xa' : id.startsWith('OM') ? 'om' : (id.startsWith('TS') || id.startsWith('T09') || id.startsWith('T110')) ? 'tb' : 'aio';
const familyNameFor = family => ({ xa: '小安控制器', om: '欧米 IoT', tb: '泰比特', aio: '一体机' })[family];
const profileFor = (id, text) => text.match(/\b(XA-L|XA-U|XA-D|OM|TB-S|TB-09|TB-110|IG-G|IG-T|IG-H)\b/)?.[1] || id.replace(/\d+$/, '');

const markdown = await readFile(sourcePath, 'utf8');
const sourceEntries = markdown.split(/\r?\n/).flatMap(line => {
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

if (sourceEntries.length !== 284) throw new Error(`expected 284 source protocol entries, got ${sourceEntries.length}`);
const entries = sourceEntries.filter(entry => activeProfiles.has(entry.profileId));
if (entries.length !== 187) throw new Error(`expected 187 active protocol entries, got ${entries.length}`);

const registry = compileParameterRegistry(entries);

const output = `(function (root) {\n  root.LinkbusProtocolLibraryEntries = ${JSON.stringify(entries, null, 2)};\n})(globalThis);\n`;
await writeFile(outputPath, output, 'utf8');
await mkdir(dirname(registryPath), { recursive: true });
await writeFile(registryPath, `${JSON.stringify(registry, null, 2)}\n`, 'utf8');
console.log(`generated ${entries.length} entries -> ${outputPath}`);
console.log(`generated ${registry.length} parameter candidates -> ${registryPath}`);
