import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { auditProtocolBaseline } from '../tools/audit-protocol-baseline.mjs';

const hostRegistry = new URL('../../src/desktop/Protocols/parameter-execution-registry.json', import.meta.url);

test('active protocol baseline keeps only the four runtime protocol documents', async () => {
  const manifestUrl = new URL('../../docs/protocols/user-protocol-baseline.json', import.meta.url);
  const manifest = JSON.parse(await readFile(manifestUrl, 'utf8'));
  const result = await auditProtocolBaseline(manifestUrl);

  assert.equal(manifest.documents.filter(document => document.runtimeEnabled !== false).length, 4);
  assert.deepEqual([...new Set(manifest.documents.map(document => document.family))].sort(), ['aio', 'om', 'tb', 'xa']);
  assert.equal(manifest.documents.every(document => /^[a-f0-9]{64}$/.test(document.sha256)), true);
  assert.equal(result.documents.every(document => document.status === 'unchanged'), true);
  assert.deepEqual(result.library, {
    totalEntries: 187,
    counts: { xa: 33, om: 24, tb: 40, aio: 90 },
    coveredSourceIds: ['S1', 'S2', 'S5', 'S8'],
    missingSourceIds: [],
  });
});

test('runtime protocol library excludes retired XiaoAn and TaiBit profiles', async () => {
  await import(`../protocol-library-data.js?profile-scope=${Date.now()}`);
  const entries = globalThis.LinkbusProtocolLibraryEntries;
  const profiles = [...new Set(entries.map(entry => entry.profileId))].sort();

  assert.deepEqual(profiles, ['IG-G', 'IG-H', 'IG-T', 'OM', 'TB-110', 'XA-L']);
  assert.equal(entries.filter(entry => entry.protocol === 'xa').every(entry => entry.family === '小安控制器'), true);
  assert.equal(entries.some(entry => ['XA-U', 'XA-D', 'TB-S', 'TB-09'].includes(entry.profileId)), false);
  assert.equal(entries.some(entry => ['S3', 'S4', 'S6', 'S7'].some(source => entry.source.includes(source))), false);
});

test('host parameter registry contains only explicitly encodable definitions', async () => {
  const rows = JSON.parse(await readFile(hostRegistry, 'utf8'));
  const requiredKeys = [
    'id',
    'protocol',
    'profileId',
    'address',
    'parsedAddress',
    'candidateKind',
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
  assert.equal(new Set(rows.map(row => row.id)).size, rows.length);
  assert.equal(rows.every(row => /W/.test(row.access)), true);
  assert.equal(rows.every(row => typeof row.encoding.complete === 'boolean'), true);
  assert.equal(rows.some(row => row.encoding.complete === true), true);
  assert.equal(rows.some(row => row.encoding.complete === false), true);
  assert.deepEqual([...new Set(rows.map(row => row.protocol))].sort(), ['aio', 'om', 'tb', 'xa']);
  assert.equal(rows.every(row => ['aio', 'om', 'tb', 'xa'].includes(row.protocol)), true);
  assert.equal(rows.some(row => ['XA-U', 'XA-D', 'TB-S', 'TB-09'].includes(row.profileId)), false);
  assert.equal(rows.every(row => row.productionEnabled === false), true);
  assert.equal(rows.every(row => !row.encoding.complete || (
    row.candidateKind === 'atomic'
    &&
    row.parsedAddress
    && row.dataType
    && row.endian
    && row.scale !== null
    && (row.range || row.encoding.enum)
  )), true);

  const omRows = rows.filter(row => row.protocol === 'om');
  assert.deepEqual(omRows.map(row => row.id), ['OM12', 'OM13', 'OM15']);
  assert.equal(omRows.every(row => (
    row.candidateKind === 'blocked-composite'
    && row.parsedAddress === null
    && row.encoding.complete === false
    && row.productionEnabled === false
    && row.encoding.blockers.includes('compound-definition-not-split')
    && row.encoding.blockers.includes('address-not-executable')
  )), true);

  for (const id of ['IG15', 'IT15', 'IH15']) {
    const row = rows.find(item => item.id === id);
    assert.deepEqual(row.parsedAddress, {
      kind: 'modbus-register',
      register: 0x0111,
    });
    assert.equal(row.candidateKind, 'atomic');
    assert.equal(row.risk, 'high');
    assert.equal(row.productionEnabled, false);
    assert.equal(row.encoding.complete, true);
  }

  const excludedActions = ['XL21', 'XL22', 'XL24', 'XD24', 'XD28', 'XD32', 'XD34', 'OM14', 'OM16', 'OM17', 'OM18', 'IG13', 'IG28'];
  assert.deepEqual(rows.filter(row => excludedActions.includes(row.id)), []);
});
