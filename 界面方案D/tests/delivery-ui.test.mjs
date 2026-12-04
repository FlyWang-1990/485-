import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const verifierUrl = new URL('../tools/verify-release-ui.mjs', import.meta.url);
const desktopProject = fileURLToPath(new URL('../../src/desktop/Linkbus.DesktopHost.csproj', import.meta.url));
const sourceUiDirectory = fileURLToPath(new URL('..', import.meta.url));

async function withReleaseUi(run) {
  const directory = await mkdtemp(join(tmpdir(), 'linkbus-release-ui-'));
  try {
    const releaseFiles = (await readdir(sourceUiDirectory, { withFileTypes: true }))
      .filter(entry => entry.isFile() && /\.(?:html|css|js)$/i.test(entry.name))
      .map(entry => entry.name);
    for (const file of releaseFiles) {
      await copyFile(new URL(`../${file}`, import.meta.url), join(directory, file));
    }
    await run(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

function verifyReleaseUi(directory) {
  return spawnSync(process.execPath, [fileURLToPath(verifierUrl), directory], { encoding: 'utf8' });
}

test('build identity matches the desktop project version', async () => {
  const [html, project] = await Promise.all([
    readFile(new URL('../index.html', import.meta.url), 'utf8'),
    readFile(desktopProject, 'utf8'),
  ]);
  const identity = html.match(/<[^>]+id="buildIdentity"[^>]*>([^<]+)<\/[^>]+>/)?.[1]?.trim();
  const version = project.match(/<Version>([^<]+)<\/Version>/)?.[1]?.trim();

  assert.ok(version, 'desktop project version must be present');
  assert.equal(identity, `LINKBUS UI ${version}`);
});

test('build identity verifier accepts all matching runtime assets and rejects non-core hash drift', async () => {
  await withReleaseUi(async directory => {
    const matching = verifyReleaseUi(directory);
    assert.equal(matching.status, 0, matching.stderr || matching.stdout);
    assert.match(matching.stdout, /PASS/);

    await writeFile(join(directory, 'protocol-data.js'), '// stale release file\n', 'utf8');
    const stale = verifyReleaseUi(directory);
    assert.notEqual(stale.status, 0);
    assert.match(`${stale.stdout}\n${stale.stderr}`, /protocol-data\.js.*hash mismatch/i);
  });
});

test('build identity verifier rejects missing and extra runtime assets', async () => {
  await withReleaseUi(async directory => {
    await unlink(join(directory, 'protocol-data.js'));
    const missing = verifyReleaseUi(directory);
    assert.notEqual(missing.status, 0);
    assert.match(`${missing.stdout}\n${missing.stderr}`, /missing.*protocol-data\.js/i);

    await copyFile(new URL('../protocol-data.js', import.meta.url), join(directory, 'protocol-data.js'));
    await writeFile(join(directory, 'unexpected.js'), 'globalThis.unexpected = true;\n', 'utf8');
    const extra = verifyReleaseUi(directory);
    assert.notEqual(extra.status, 0);
    assert.match(`${extra.stdout}\n${extra.stderr}`, /extra.*unexpected\.js/i);
  });
});

test('build identity verifier rejects banned delivery text', async () => {
  await withReleaseUi(async directory => {
    await writeFile(join(directory, 'runtime-state.js'), 'const label = "参数审计";\n', 'utf8');
    const result = verifyReleaseUi(directory);

    assert.notEqual(result.status, 0);
    assert.match(`${result.stdout}\n${result.stderr}`, /runtime-state\.js.*参数审计/);
  });
});

test('build identity verifier recursively rejects banned text in extra delivered runtime files', async () => {
  await withReleaseUi(async directory => {
    const nestedDirectory = join(directory, 'nested');
    await mkdir(nestedDirectory);
    await writeFile(join(nestedDirectory, 'diagnostics.js'), 'const label = "升级审计";\n', 'utf8');
    const result = verifyReleaseUi(directory);

    assert.notEqual(result.status, 0);
    assert.match(`${result.stdout}\n${result.stderr}`, /nested[\\/]diagnostics\.js.*升级审计/);
  });
});

test('Release UI content includes every root runtime asset and no development artifacts', async () => {
  const result = spawnSync('dotnet', [
    'msbuild',
    desktopProject,
    '-getItem:Content',
    '-property:Configuration=Release',
  ], { encoding: 'utf8', cwd: dirname(desktopProject) });
  assert.equal(result.status, 0, result.stderr || result.stdout);

  const content = JSON.parse(result.stdout).Items.Content;
  const delivered = content
    .filter(item => /^ui[\\/]/.test(item.Link || ''))
    .map(item => ({
      file: item.Link.replace(/^ui[\\/]/, '').replaceAll('\\', '/'),
      output: item.CopyToOutputDirectory,
      publish: item.CopyToPublishDirectory,
    }))
    .sort((left, right) => left.file.localeCompare(right.file));
  const expected = (await readdir(sourceUiDirectory, { withFileTypes: true }))
    .filter(entry => entry.isFile() && /\.(?:html|css|js)$/i.test(entry.name))
    .map(entry => ({ file: entry.name, output: 'Always', publish: 'Always' }))
    .concat([{ file: 'parameter-execution-registry.json', output: 'Always', publish: 'Always' }])
    .sort((left, right) => left.file.localeCompare(right.file));

  assert.deepEqual(delivered, expected);
});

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

test('XiaoAn interface labels identify the retained controller protocol', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  await import(`../protocol-data.js?xiaan-label=${Date.now()}`);

  assert.equal(globalThis.LinkbusProtocolView.protocols.xa.name, '小安控制器');
  for (const id of ['protocol', 'libraryProtocol', 'debugProtocol', 'serviceProtocol']) {
    const select = html.match(new RegExp(`<select id="${id}">([\\s\\S]*?)<\\/select>`))?.[1] || '';
    assert.match(select, /<option value="xa">小安控制器<\/option>/);
    assert.doesNotMatch(select, /<option value="xa">小安科技<\/option>/);
  }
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

test('generated protocol library exposes only XiaoAn controller and TaiBit V1.1.10 profiles', async () => {
  await import('../protocol-library-data.js');
  const entries = globalThis.LinkbusProtocolLibraryEntries;
  const profiles = [...new Set(entries.map(entry => entry.profileId))].sort();

  assert.equal(entries.length, 187);
  assert.deepEqual(profiles, ['IG-G', 'IG-H', 'IG-T', 'OM', 'TB-110', 'XA-L']);
  assert.equal(entries.some(entry => ['XA-U', 'XA-D', 'TB-S', 'TB-09'].includes(entry.profileId)), false);
});

test('parameter UI renders host atomic capabilities and accepts command acknowledgement verification', async () => {
  const workspace = await readFile(new URL('../workspace.js', import.meta.url), 'utf8');
  assert.match(workspace, /parameterRowsForCurrentContext/);
  assert.match(workspace, /acknowledged-by-device/);
  assert.match(workspace, /协议不支持读取/);
  assert.match(workspace, /verificationMode/);
});

test('parser default surface is bright with semantic TX RX warning and error colors', async () => {
  const css = await readFile(new URL('../hardware.css', import.meta.url), 'utf8');
  assert.match(css, /\.parser \.parse-rows\{[^}]*background:#f[0-9a-f]{5}/i);
  assert.match(css, /direction-tx[^}]*color:#(?:1769c6|1267d6)/i);
  assert.match(css, /direction-rx[^}]*color:#(?:07824d|087648)/i);
  assert.match(css, /tone-warning[^}]*background:#fff/i);
  assert.match(css, /tone-error[^}]*background:#fff/i);
  assert.doesNotMatch(css, /\.parser \.parse-rows\{background:#020817/);
});