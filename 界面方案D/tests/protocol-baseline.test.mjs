import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { auditProtocolBaseline } from '../tools/audit-protocol-baseline.mjs';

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
