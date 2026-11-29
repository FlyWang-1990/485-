import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('production scripts contain no simulated connection owner', async () => {
  const app = await readFile(new URL('../app.js', import.meta.url), 'utf8');
  assert.doesNotMatch(app, /模拟已连接|connected\s*=\s*!connected|protocols\[current\]\.frames/);
});

test('protocol display metadata exposes four families without runtime frame arrays', async () => {
  await import(`../protocol-data.js?delivery-ui=${Date.now()}`);
  const protocols = globalThis.LinkbusProtocolView.protocols;

  assert.deepEqual(Object.keys(protocols), ['xa', 'tb', 'om', 'aio']);
  for (const [family, metadata] of Object.entries(protocols)) {
    assert.equal(Object.hasOwn(metadata, 'frames'), false, `${family} must not expose runtime frames`);
  }
  assert.deepEqual(
    { name: protocols.aio.name, detail: protocols.aio.detail, baud: protocols.aio.baud },
    { name: '一体机', detail: 'MODBUS RTU · 2026-04-15', baud: 115200 },
  );
});

test('product UI keeps all four protocol choices in every protocol selector', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  for (const id of ['protocol', 'libraryProtocol', 'debugProtocol', 'serviceProtocol']) {
    const select = html.match(new RegExp(`<select id="${id}">([\\s\\S]*?)<\\/select>`))?.[1] || '';
    assert.deepEqual([...select.matchAll(/value="(xa|tb|om|aio)"/g)].map(match => match[1]), ['xa', 'tb', 'om', 'aio']);
  }
  assert.doesNotMatch(html, /模拟只读请求|演示数据 · 当前未连接真实串口|诊断只读取当前模拟响应/);
});

test('device selector code uses protocol roles instead of profile-role cartesian products', async () => {
  const source = await readFile(new URL('../hardware-integration.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /uniqueDevices\.flatMap/);
  assert.match(source, /自动识别/);
});

test('parser has direct controls and no duplicate raw frame strip', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const source = await readFile(new URL('../hardware-integration.js', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /class="raw"/);
  for (const id of ['parserDirection', 'pauseParserButton', 'exportParserButton', 'clearParserButton']) {
    assert.match(html, new RegExp(`id="${id}"`));
  }
  assert.doesNotMatch(source, /name === 'pause-capture'[\s\S]{0,500}showMessage\(/);
  assert.doesNotMatch(source, /\$\(['"](?:rawHex|parseState|parseBadge)['"]\)/);
  for (const id of ['parserDirection', 'pauseParserButton', 'exportParserButton', 'clearParserButton']) {
    assert.match(source, new RegExp(`\\$\\('${id}'\\)\\.addEventListener`));
  }
});

test('operational pages expose independent frame docks and remove audit-only pages', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const workspace = await readFile(new URL('../workspace.js', import.meta.url), 'utf8');
  for (const page of ['service', 'library', 'report']) {
    assert.match(html, new RegExp(`id="${page}FrameDock"`));
  }
  assert.doesNotMatch(html, /id="parameterAuditTab"|id="upgradeAuditTab"|id="parameterAuditPanel"|id="upgradeAuditPanel"/);
  assert.doesNotMatch(html, /class="simulation-note"|class="safety-note"/);
  assert.match(workspace, /function renderPageFrameDock/);
  assert.doesNotMatch(workspace, /parameterAuditTab|upgradeAuditTab|parameterAuditPanel|upgradeAuditPanel|debugRuntimeState/);
});

test('parameter execution gate uses the current desktop runtime instead of a missing bridge global', async () => {
  const workspace = await readFile(new URL('../workspace.js', import.meta.url), 'utf8');
  assert.match(workspace, /function serialGate\(\)[\s\S]{0,800}LinkbusRuntime/);
  assert.doesNotMatch(workspace, /未检测到真实通信桥 LinkbusSerialBridge/);
});

test('generated protocol library retains the documented TaiBit V1.0.9 compatibility profile', async () => {
  await import('../protocol-library-data.js');
  const entries = globalThis.LinkbusProtocolLibraryEntries;
  const legacy = entries.filter(entry => entry.profileId === 'TB-09');

  assert.equal(entries.length, 284);
  assert.equal(legacy.length, 30);
  assert.equal(legacy.some(entry => entry.id === 'T0901' && entry.source.includes('S4 p.3')), true);
});
