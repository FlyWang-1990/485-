import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { auditProtocolBaseline } from '../tools/audit-protocol-baseline.mjs';

const hostRegistry = new URL('../../src/desktop/Protocols/parameter-execution-registry.json', import.meta.url);

test('user protocol baseline records all seven designated PDFs and verifies library coverage', async () => {
  const manifestUrl = new URL('../../docs/protocols/user-protocol-baseline.json', import.meta.url);
  const manifest = JSON.parse(await readFile(manifestUrl, 'utf8'));
  const result = await auditProtocolBaseline(manifestUrl);

  assert.equal(manifest.documents.length, 7);
  assert.deepEqual([...new Set(manifest.documents.map(document => document.family))].sort(), ['aio', 'om', 'tb', 'xa']);
  assert.equal(manifest.documents.every(document => /^[a-f0-9]{64}$/.test(document.sha256)), true);
  assert.equal(result.documents.every(document => document.status === 'unchanged'), true);
  assert.deepEqual(result.library, {
    totalEntries: 284,
    counts: { xa: 89, om: 24, tb: 81, aio: 90 },
    coveredSourceIds: ['S1', 'S2', 'S3', 'S5', 'S6', 'S7', 'S8'],
    missingSourceIds: [],
  });
});

test('host parameter registry contains only explicitly encodable definitions', async () => {
  const rows = JSON.parse(await readFile(hostRegistry, 'utf8'));
  const requiredKeys = [
    'id',
    'protocol',
    'profileId',
    'address',
    'access',
    'dataType',
    'endian',
    'scale',
    'offset',
    'range',
    'risk',
    'validationStatus',
    'productionEnabled',
    'encoding',
  ];

  assert.equal(rows.length > 0, true);
  assert.equal(rows.every(row => requiredKeys.every(key => Object.hasOwn(row, key))), true);
  assert.equal(rows.every(row => row.id && row.address && row.encoding), true);
  assert.equal(rows.every(row => /W/.test(row.access)), true);
  assert.equal(rows.every(row => typeof row.encoding.complete === 'boolean'), true);
  assert.equal(rows.some(row => row.encoding.complete === true), true);
  assert.equal(rows.some(row => row.encoding.complete === false), true);
  assert.deepEqual([...new Set(rows.map(row => row.protocol))].sort(), ['aio', 'om', 'tb', 'xa']);
  assert.equal(rows.some(row => row.productionEnabled === true), false);
});

test('registry compiler parses explicit raw offsets without inventing a range', async () => {
  const { compileParameterEncoding } = await import('../tools/generate-protocol-library.mjs');
  const compiled = compileParameterEncoding({
    address: '0103',
    type: 'u8',
    endian: '单字节',
    scale: 'raw-50',
    unit: '℃',
  });

  assert.equal(compiled.scale, 1);
  assert.equal(compiled.offset, -50);
  assert.equal(compiled.range, null);
  assert.equal(compiled.encoding.complete, false);
  assert.deepEqual(compiled.encoding.blockers, ['range-or-enum-not-explicit']);
});
