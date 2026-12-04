import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const playwrightUrl = pathToFileURL(resolve(dirname(dirname(process.execPath)), 'node_modules/playwright/index.mjs')).href;
const { chromium } = await import(playwrightUrl);

const appUrl = new URL('../index.html', import.meta.url).href;

const serialSnapshot = (overrides = {}) => ({
  state: 'offline', connected: false, busState: 'idle', connectedAt: 0, enabled: true,
  port: '', requestedPort: 'COM8', error: '', ports: [{ device: 'COM8', description: 'Test Port' }],
  rx: [], events: [], ...overrides,
});

async function openMockedSerialHost(page, handleApi) {
  await page.addInitScript(() => {
    localStorage.clear();
    const nativeSetInterval = globalThis.setInterval.bind(globalThis);
    globalThis.setInterval = (callback, delay, ...args) => {
      if (delay === 400) { globalThis.__runHardwarePoll = callback; return 400; }
      return nativeSetInterval(callback, delay, ...args);
    };
  });
  await page.route('https://app.local/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/api/')) return handleApi(route, url);
    const pathname = url.pathname === '/' ? '/index.html' : url.pathname;
    const body = await readFile(new URL(`..${pathname}`, import.meta.url));
    const contentType = pathname.endsWith('.html') ? 'text/html; charset=utf-8'
      : pathname.endsWith('.css') ? 'text/css; charset=utf-8'
        : pathname.endsWith('.js') ? 'text/javascript; charset=utf-8'
          : 'application/octet-stream';
    await route.fulfill({ status: 200, contentType, body });
  });
  await page.goto('https://app.local/index.html');
  await page.waitForFunction(() => typeof globalThis.__runHardwarePoll === 'function');
}

test('index.html can render when opened directly from the file system', async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    headless: true,
  });

  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('linkbus-test-reset')) {
        localStorage.clear();
        sessionStorage.setItem('linkbus-test-reset', '1');
      }
    });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(appUrl);
    await page.waitForTimeout(500);

    assert.equal(await page.locator('#metrics > div').count(), 4);
    assert.equal(await page.locator('#deviceIdentity').count(), 0);
    assert.equal(await page.locator('#frameList .frame').count(), 0);
    assert.match(await page.locator('#frameList').innerText(), /设备未连接，请连接设备/);
    assert.doesNotMatch(await page.locator('#frameList').innerText(), /演示帧/);
    assert.equal(await page.locator('#metrics em').first().innerText(), '');
    assert.equal(await page.locator('#pollMode option[value="active"]').evaluate(option => option.disabled), true);
    await page.getByRole('button', { name: '视图', exact: true }).click();
    assert.equal(await page.locator('[data-menu-panel="view"]').isVisible(), true);
    await page.getByRole('menuitem', { name: '协议库' }).click();
    assert.equal(await page.locator('#protocolLibrary').isVisible(), true);

    await page.getByRole('button', { name: '连接', exact: true }).click();
    await page.getByRole('menuitem', { name: '断开设备' }).click();
    assert.match(await page.locator('#sessionState').innerText(), /未连接/);

    await page.getByRole('button', { name: '工具', exact: true }).click();
    await page.getByRole('menuitem', { name: '清空报文' }).click();
    assert.equal(await page.locator('#frameList .frame').count(), 0);
    assert.deepEqual(errors, []);
    await page.evaluate(() => {
      const protocol = document.querySelector('#protocol');
      protocol.value = 'tb';
      protocol.dispatchEvent(new Event('change', { bubbles: true }));
    });
    assert.equal(await page.locator('#frameList .frame').count(), 0);
    assert.deepEqual(errors, []);
    await page.evaluate(() => {
      const protocol = document.querySelector('#protocol');
      protocol.value = 'xa';
      protocol.dispatchEvent(new Event('change', { bubbles: true }));
    });

    await page.getByRole('button', { name: '工具', exact: true }).click();
    await page.getByRole('menuitem', { name: '插入 / 导入报文并解析' }).click();
    await page.locator('#importHexInput').fill('TX: 11 03 00 6B 00 01 F7 46\nRX: 11 03 02 00 0A F9 80');
    await page.locator('#parseImportedButton').click();
    assert.equal(await page.locator('#frameList .frame').count(), 1);
    assert.match(await page.locator('#frameList').innerText(), /文件导入报文/);
    assert.match(await page.locator('#parseRows').innerText(), /0x006B/);
    assert.match(await page.locator('#parseRows').innerText(), /0x000A/);
    await page.locator('#dialogClose').click();

    await page.getByRole('button', { name: '视图', exact: true }).click();
    await page.getByRole('menuitem', { name: '实时检测' }).click();
    assert.equal(await page.locator('#liveView').isVisible(), true);
    await page.getByRole('button', { name: '帮助', exact: true }).click();
    assert.equal(await page.locator('[data-menu-panel="help"]').isVisible(), true);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('[data-menu-panel="help"]').isVisible(), false);

    await page.getByRole('button', { name: '协议库' }).click();
    assert.equal(await page.locator('#protocolLibrary').isVisible(), true);
    assert.equal(await page.locator('#libraryProtocol').inputValue(), 'xa');
    assert.equal(await page.locator('#libraryRows tr').count(), 33);
    assert.equal((await page.locator('#libraryRows').innerText()).includes('V1.0.9'), false);
    assert.equal(await page.locator('#libraryProfile option').count(), 2);
    assert.equal(await page.locator('#libraryProtocol option').count(), 4);

    await page.locator('#libraryProtocol').selectOption('tb');
    assert.equal(await page.locator('#libraryRows tr').count(), 40);
    assert.equal((await page.locator('#libraryRows').innerText()).includes('V1.0.9'), false);
    assert.equal(await page.locator('#protocol').inputValue(), 'tb');
    await page.reload();
    assert.equal(await page.locator('#protocol').inputValue(), 'tb');
    await page.getByRole('button', { name: '协议库' }).click();
    assert.equal(await page.locator('#libraryProtocol').inputValue(), 'tb');
    assert.equal(await page.locator('#libraryRows tr').count(), 40);

    await page.locator('#librarySearch').fill('A101');
    assert.equal(await page.locator('#libraryRows tr').count(), 1);
    assert.match(await page.locator('#libraryRows').innerText(), /TB-110[\s\S]*A101/);

    await page.locator('#librarySearch').fill('');
    await page.locator('#libraryProtocol').selectOption('aio');
    assert.equal(await page.locator('#libraryRows tr').count() >= 1, true);
    assert.match(await page.locator('#libraryRows').innerText(), /0100/);
    await page.locator('#libraryProfile').selectOption('IG-H');
    assert.match(await page.locator('#libraryRows tr').first().innerText(), /IG-H/);

    await page.getByRole('button', { name: '研发调试' }).click();
    assert.equal(await page.locator('#debugView').isVisible(), true);
    assert.equal(await page.locator('#debugFrameDock [data-dock-frame]').count(), 0);
    assert.equal(await page.locator('#debugRuntimeState').count(), 0);
    assert.equal(await page.locator('#debugWriteButton').isDisabled(), true);
    assert.equal(await page.getByRole('tab', { name: '参数修改' }).count(), 1);
    assert.equal(await page.getByRole('tab', { name: '升级程序' }).count(), 1);
    await page.locator('#debugProtocol').selectOption('xa');
    await page.getByRole('tab', { name: '参数修改' }).click();
    assert.equal(await page.locator('#parameterEditorPanel').isVisible(), true);
    assert.equal(await page.locator('#parameterEditorRows .parameter-editor-row').count() > 0, true);
    const voltageEditorRow = page.locator('#parameterEditorRows .parameter-editor-row').filter({ hasText: '实时电压' }).first();
    assert.match(await voltageEditorRow.innerText(), /未读取/);
    assert.match(await page.locator('#parameterEditorSummary').innerText(), /可修改|暂不可修改|无需修改/);
    assert.equal(await page.locator('#parameterApplyButton').isDisabled(), true);
    assert.match(await page.locator('#parameterExecutionGate').innerText(), /真实通信|身份|验证|放行/);
    await page.getByRole('tab', { name: '升级程序' }).click();
    assert.equal(await page.locator('#firmwareUpgradePanel').isVisible(), true);
    assert.equal(await page.locator('#firmwareStartButton').isDisabled(), true);
    assert.equal(await page.evaluate(() => {
      const checkbox = document.querySelector('#batchMode').getBoundingClientRect();
      const number = document.querySelector('#batchTargetCount').getBoundingClientRect();
      return checkbox.width <= 18 && checkbox.height <= 18 && number.width <= 90 && number.height <= 36;
    }), true);
    await page.locator('#firmwareFile').setInputFiles({
      name: 'controller-v1.2.3.bin',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from([0x01, 0x02, 0x03, 0x04]),
    });
    await page.waitForFunction(() => document.querySelector('#firmwareFileSummary').textContent.includes('controller-v1.2.3.bin'));
    assert.match(await page.locator('#firmwareFileSummary').innerText(), /controller-v1.2.3.bin/);
    assert.match(await page.locator('#firmwareFileSummary').innerText(), /4 B/);
    assert.match(await page.locator('#firmwareExecutionGate').innerText(), /真实通信|升级定义|身份/);
    await page.locator('#debugProtocol').selectOption('om');
    assert.equal(await page.locator('#protocol').inputValue(), 'om');
    assert.equal(await page.locator('#debugFrameDock [data-dock-frame]').count(), 0);
    assert.equal(await page.locator('#libraryProtocol').inputValue(), 'om');
    assert.equal(await page.locator('#serviceProtocol').inputValue(), 'om');
    assert.equal(await page.getByRole('tab', { name: '参数审计' }).count(), 0);
    assert.equal(await page.getByRole('tab', { name: '升级审计' }).count(), 0);
    assert.doesNotMatch(await page.locator('#debugFrameDock').innerText(), /模拟|演示/);
    await page.reload();
    assert.equal(await page.locator('#protocol').inputValue(), 'om');
    assert.equal(await page.locator('#libraryProtocol').inputValue(), 'om');

    await page.getByRole('button', { name: '售后诊断' }).click();
    assert.equal(await page.locator('#serviceView').isVisible(), true);
    assert.doesNotMatch(await page.locator('#serviceView').innerText(), /模拟诊断/);
    assert.match(await page.locator('#serviceSummary').innerText(), /协议库诊断视图/);
    assert.doesNotMatch(await page.locator('#serviceSummary').innerText(), /未连接|请连接设备/);
    assert.doesNotMatch(await page.locator('#serviceSummary').innerText(), /模拟诊断|演示数据|样例响应/);
    assert.doesNotMatch(await page.locator('#serviceValues').innerText(), /0x006B|演示响应/);
    assert.equal(await page.locator('#serviceWriteButton').isDisabled(), true);
    assert.equal(await page.locator('#serviceValues .service-value-capsule').count(), 0);
    assert.equal(await page.locator('#serviceEvidence').count(), 0);
    assert.equal(await page.getByRole('heading', { name: '故障状态' }).count(), 0);
    assert.equal(await page.locator('#serviceFindings .fault-capsule').count(), 0);
    assert.equal((await page.locator('#serviceFindings').innerText()).includes('预留'), false);
    assert.doesNotMatch(await page.locator('#serviceFindings').innerText(), /bit\s*\d+/i);
    await page.locator('#serviceExportButton').click();
    const diagnosisExport = await page.evaluate(async () => await globalThis.__lastDiagnosisExport?.text());
    assert.match(diagnosisExport, /无真实设备采集数据/);
    assert.doesNotMatch(diagnosisExport, /样例解析|演示响应|0x006B/);
    await page.evaluate(() => {
      globalThis.LinkbusRuntime.transition({ type: 'protocol-selected', protocol: 'om' });
      globalThis.LinkbusRuntime.transition({ type: 'serial-connected', port: 'COM8', connectedAt: 100 });
      const connectionGeneration = globalThis.LinkbusRuntime.getState().connectionGeneration;
      const profile = document.querySelector('#debugProfile').value;
      if (profile) globalThis.LinkbusRuntime.transition({ type: 'profile-detected', profile });
      const frame = { dir: 'RX', time: '12:00:00', ts: Date.now(), hex: '5A 10 0A 20 01 00', source: 'device', protocol: 'om', connectionGeneration, rows: [{ register: '0x20', type: 'Uint8', rawValue: '1', value: '控制器故障', field: '控制器故障', note: '故障码' }] };
      globalThis.LinkbusRuntime.transition({ type: 'frame-recorded', protocol: 'om', connectionGeneration, frame });
    });
    assert.equal(await page.locator('#serviceFindings .fault-capsule.active-fault').count() > 0, true);
    assert.equal(await page.locator('#serviceValues').evaluate(element => element.closest('.panel') === document.querySelector('#serviceFindings').closest('.panel')), true);
    assert.equal(await page.locator('#serviceFrameDock .page-frame-row.fault-frame-active').count() > 0, true);
    assert.equal(await page.locator('#serviceFrameDock .page-parse-row.fault-byte-active').count() > 0, true);
    await page.locator('#serviceRefreshButton').click();
    assert.equal(await page.locator('#serviceFindings .fault-capsule.active-fault').count() > 0, true);
    assert.match(await page.locator('#serviceFindings .fault-capsule.active-fault').first().innerText(), /故障帧/);
    assert.match(await page.locator('#serviceFindings .fault-capsule.active-fault code').first().innerText(), /5A 10 0A/);
    await page.evaluate(() => {
      const connectionGeneration = globalThis.LinkbusRuntime.getState().connectionGeneration;
      const frame = { dir: 'RX', time: '12:00:01', ts: Date.now() + 1, hex: '5A 10 0A 20 00 00', source: 'device', protocol: 'om', connectionGeneration, rows: [{ register: '0x20', type: 'Uint8', rawValue: '0', value: '正常', field: '控制器故障', note: '故障码' }] };
      globalThis.LinkbusRuntime.transition({ type: 'frame-recorded', protocol: 'om', connectionGeneration, frame });
    });
    assert.equal(await page.locator('#serviceFindings .fault-capsule').count(), 0);
    assert.equal(await page.locator('#serviceFrameDock .fault-frame-active').count(), 0);
    assert.equal(await page.locator('#serviceFrameDock .fault-byte-active').count(), 0);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});

test('live hardware screen keeps metrics and removes duplicate settings entry', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /id="settingsButton"/);
  assert.match(html, /id="metrics" class="metrics"/);
  assert.match(html, /id="scanPortsButton"[\s\S]*?刷新串口/);
  assert.doesNotMatch(html, /id="parseBadge"|id="rawHex"|id="parseState"/);
});
test('live hardware toolbar requires an explicit profile and device role', () => {
  return readFile(new URL('../index.html', import.meta.url), 'utf8').then(html => {
    assert.match(html, /id="protocolProfile"/);
    assert.match(html, /id="modbusSlave"/);
    assert.match(html, /id="followLatestFrame"[^>]*checked/);
    assert.match(html, /src="\.\/modbus-stream\.js"/);
  });
});

test('stream parser follows latest frame without fabricating engineering metrics', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(appUrl);
    await page.selectOption('#protocol', 'tb');
    await page.selectOption('#deviceConfig', '04');
    const result = await page.evaluate(() => {
      const stream = new globalThis.LinkbusModbusStream();
      const frames = [...stream.push([0x11, 0x03, 0x02], 1000), ...stream.push([0x00, 0x0A, 0xF9, 0x80], 1010)];
      return { profile: document.querySelector('#protocolProfile').value, parsed: globalThis.LinkbusFrameParser.parseLiveResponse('tb', 'TB-110', frames[0].bytes, null), order: [...document.querySelectorAll('.workspace > .panel')].map(panel => panel.classList.contains('frames') ? 'frames' : 'parser') };
    });
    assert.equal(result.profile, '');
    assert.equal(result.parsed.checksum, 'valid');
    assert.match(result.parsed.notice, /被动监听.*请求寄存器地址/);
    assert.deepEqual(result.order, ['frames', 'parser']);
  } finally { await browser.close(); }
});

test('runtime state carries real frames across live, debug, and service views', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(appUrl);
    const result = await page.evaluate(() => {
      const protocol = document.querySelector('#protocol');
      protocol.value = 'tb';
      protocol.dispatchEvent(new Event('change', { bubbles: true }));
      const row = { register: '0xB207.hi', type: 'Uint8', value: '79%', field: 'BMS SOC', note: '真实响应', timestamp: 1 };
      globalThis.LinkbusRuntime.transition({ type: 'serial-connected', port: 'COM8', connectedAt: 100 });
      globalThis.LinkbusRuntime.transition({ type: 'profile-detected', profile: 'TB-110' });
      const connectionGeneration = globalThis.LinkbusRuntime.getState().connectionGeneration;
      const frame = { dir: 'RX', time: '12:00:00', hex: '04 03 02 4F 4F 01 80', source: 'device', checksum: 'CRC 通过', protocol: 'tb', connectionGeneration, rows: [row] };
      globalThis.LinkbusRuntime.transition({ type: 'frame-recorded', protocol: 'tb', connectionGeneration, frame });
      globalThis.LinkbusRuntime.publish({ role: '04', deviceState: { protocol: 'tb', detectedProfile: 'TB-110', values: { soc: row }, registers: { '0xB207.hi': row }, rows: [row], updatedAt: 1 } });
      document.querySelector('[data-view="service"]').click();
      return { protocol: document.querySelector('#protocol').value, service: document.querySelector('#serviceSummary').textContent, values: document.querySelector('#serviceValues').textContent };
    });
    assert.equal(result.protocol, 'tb');
    assert.match(result.service, /真实设备响应/);
    assert.doesNotMatch(result.service, /模拟诊断|演示数据/);
    assert.match(result.values, /79%/);
  } finally { await browser.close(); }
});

test('debug frame controls filter the current TB runtime without changing session context', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(appUrl);
    await page.locator('#protocol').selectOption('tb');
    await page.evaluate(() => {
      globalThis.LinkbusRuntime.transition({ type: 'serial-connected', port: 'COM8', connectedAt: 100 });
      globalThis.LinkbusRuntime.transition({ type: 'profile-detected', profile: 'TB-110' });
      const connectionGeneration = globalThis.LinkbusRuntime.getState().connectionGeneration;
      globalThis.LinkbusRuntime.transition({
        type: 'frame-recorded', protocol: 'tb', connectionGeneration,
        frame: { dir: 'RX', time: '12:00:00', ts: 1000, hex: '04 03 02 00 79 74 66', source: 'device', protocol: 'tb', connectionGeneration, label: 'TB-CONTROL-EVENT', rows: [] },
      });
      document.querySelector('[data-view="debug"]').click();
    });
    const dock = page.locator('#debugFrameDock');
    await dock.locator('[data-dock-direction="RX"]').click();
    assert.equal(await page.locator('#debugProtocol').inputValue(), 'tb');
    assert.match(await dock.innerText(), /04 03 02 00 79 74 66/);
    await dock.locator('[data-dock-pause]').click();
    assert.match(await dock.locator('[data-dock-pause]').innerText(), /继续/);
  } finally { await browser.close(); }
});

test('firmware digest completion cannot restore a TB draft after switching runtime context to AIO', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage();
    await page.addInitScript(() => {
      const digest = crypto.subtle.digest.bind(crypto.subtle);
      crypto.subtle.digest = async (...args) => {
        await new Promise(resolve => { globalThis.__releaseDigest = resolve; });
        return digest(...args);
      };
    });
    await page.goto(appUrl);
    await page.locator('#protocol').selectOption('tb');
    await page.locator('[data-view="debug"]').click();
    await page.getByRole('tab', { name: '升级程序' }).click();
    await page.locator('#firmwareFile').setInputFiles({ name: 'TB-RACE.bin', mimeType: 'application/octet-stream', buffer: Buffer.from([1, 2, 3]) });
    await page.waitForFunction(() => typeof globalThis.__releaseDigest === 'function');
    await page.evaluate(() => globalThis.LinkbusRuntime.transition({ type: 'protocol-selected', protocol: 'aio' }));
    await page.evaluate(() => globalThis.__releaseDigest());
    await page.waitForTimeout(50);
    const result = await page.evaluate(() => ({
      protocol: globalThis.LinkbusRuntime.getState().protocol,
      draft: globalThis.LinkbusRuntime.getState().upgradeDraft,
      drafts: globalThis.LinkbusRuntime.getState().upgradeDrafts,
      summary: document.querySelector('#firmwareFileSummary').textContent,
      input: document.querySelector('#firmwareFile').value,
    }));
    assert.deepEqual(result, { protocol: 'aio', draft: null, drafts: [], summary: '尚未选择固件文件', input: '' });
  } finally { await browser.close(); }
});

test('imported frames are visibly labeled in page docks and generated reports', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage();
    await page.addInitScript(() => {
      globalThis.__downloads = [];
      const createObjectURL = URL.createObjectURL.bind(URL);
      URL.createObjectURL = blob => { globalThis.__downloads.push(blob); return createObjectURL(blob); };
    });
    await page.goto(appUrl);
    await page.locator('#protocol').selectOption('tb');
    await page.evaluate(() => document.querySelector('[data-command="import-frame"]').click());
    await page.fill('#importHexInput', '04 03 02 00 79 74 66');
    await page.click('#parseImportedButton');
    await page.locator('#dialogClose').click();
    for (const view of ['service', 'library', 'report']) {
      await page.locator(`[data-view="${view}"]`).click();
      const dock = page.locator(`#${view}FrameDock [data-dock-frame]`).first();
      assert.match(await dock.innerText(), /导入/);
    }
    await page.locator('#reportExportButton').click();
    await page.locator('#reportSessionButton').click();
    const downloads = await page.evaluate(async () => Promise.all(globalThis.__downloads.map(blob => blob.text())));
    assert.equal(downloads.some(text => /<td>导入<\/td>/.test(text)), true);
    assert.equal(downloads.some(text => /"source":\s*"import"/.test(text) && /导入/.test(text)), true);
    assert.equal(downloads.some(text => /<td>设备<\/td>/.test(text)), false);
  } finally { await browser.close(); }
});

test('runtime-originated protocol transitions refresh library rows for the new family', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(appUrl);
    await page.locator('#protocol').selectOption('xa');
    await page.locator('[data-view="library"]').click();
    assert.equal(await page.locator('#libraryRows tr').count(), 33);
    await page.evaluate(() => globalThis.LinkbusRuntime.transition({ type: 'protocol-selected', protocol: 'tb' }));
    await page.waitForFunction(() => document.querySelector('#libraryProtocol').value === 'tb');
    assert.equal(await page.locator('#libraryRows tr').count(), 40);
    assert.equal(await page.locator('#libraryCount').innerText(), '40');
    assert.doesNotMatch(await page.locator('#libraryRows').innerText(), /V1\.0\.9/);
  } finally { await browser.close(); }
});

test('five pages discard TB production session evidence when production selector switches to AIO', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(appUrl);
    await page.locator('#protocol').selectOption('tb');
    await page.evaluate(() => {
      globalThis.LinkbusRuntime.transition({ type: 'serial-connected', port: 'COM8', connectedAt: 100 });
      globalThis.LinkbusRuntime.transition({ type: 'profile-detected', profile: 'TB-110' });
      const connectionGeneration = globalThis.LinkbusRuntime.getState().connectionGeneration;
      const identityRow = { register: '0xA101', type: 'ASCII', field: '设备型号', value: 'TB-110', note: '真实身份响应', timestamp: 1 };
      const metricRow = { register: '0xB207.hi', type: 'Uint8', field: 'BMS SOC', value: '79%', note: '真实指标 TB-METRIC-79', timestamp: 1 };
      const faultRow = { register: '0xA304.bit0', type: 'Bit', field: '控制器故障', value: '开启', rawValue: 1, status: '开启', note: 'A304 故障状态', timestamp: 1 };
      const rows = [identityRow, metricRow, faultRow];
      const frame = {
        dir: 'RX', time: '12:00:00', ts: 1000, hex: '04 03 06 54 42 4F 01 A3 04', source: 'device', checksum: 'CRC 通过',
        protocol: 'tb', connectionGeneration, label: 'TB-110 A304 production response', rows,
      };
      globalThis.LinkbusRuntime.transition({ type: 'frame-recorded', protocol: 'tb', connectionGeneration, frame });
      globalThis.LinkbusRuntime.publish({
        role: '04',
        deviceState: { protocol: 'tb', detectedProfile: 'TB-110', values: { model: identityRow, soc: metricRow, fault: faultRow }, registers: { '0xA101': identityRow, '0xB207.hi': metricRow, '0xA304.bit0': faultRow }, rows, updatedAt: 1 },
        device: { manufacturer: '泰比特', model: 'TB-110', softwareVersion: 'TB-SW-1.0' },
        identity: { model: 'TB-110', serialNumber: 'TB-SN-001' }, deviceIdentity: { model: 'TB-110', serialNumber: 'TB-SN-001' },
        metrics: [{ id: 'soc', label: 'TB-METRIC', value: '79%' }], faults: [{ id: 'A304', active: true, value: '开启', frameHex: frame.hex }],
        parameterDraft: { definitionId: 'TB-PARAM', value: '41' }, parameterDrafts: [{ definitionId: 'TB-PARAM', value: '41' }],
        parameterTransaction: { id: 'TB-PARAM-TX', state: 'blocked' }, parameterTransactions: [{ id: 'TB-PARAM-TX', state: 'blocked' }],
        upgradeDraft: { fileName: 'TB-UPGRADE-FW.bin' }, upgradeDrafts: [{ fileName: 'TB-UPGRADE-FW.bin' }],
        upgradeTransaction: { id: 'TB-UPGRADE-TX', state: 'blocked' }, upgradeTransactions: [{ id: 'TB-UPGRADE-TX', state: 'blocked' }],
        evidence: { realRxCount: 1, realTxCount: 0, importedCount: 0, sourceDefinitionIds: ['A101', 'A304', 'B207'] },
      });
    });
    await page.locator('[data-view="live"]').click();
    assert.equal(await page.locator('#protocol').inputValue(), 'tb');
    await page.locator('[data-view="debug"]').click();
    assert.equal(await page.locator('#debugFrameDock [data-dock-frame]').count(), 1);
    await page.evaluate(() => {
      const input = document.querySelector('#parameterEditorRows input[data-parameter-id]');
      input.value = 'TB-PARAM-DRAFT-41';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.getByRole('tab', { name: '升级程序' }).click();
    await page.locator('#firmwareFile').setInputFiles({
      name: 'TB-UPGRADE-FW.bin', mimeType: 'application/octet-stream', buffer: Buffer.from([0x54, 0x42, 0x11, 0x00]),
    });
    await page.waitForFunction(() => document.querySelector('#firmwareFileSummary').textContent.includes('TB-UPGRADE-FW.bin'));
    await page.locator('[data-view="service"]').click();
    assert.match(await page.locator('#serviceView').innerText(), /TB-110/);
    assert.match(await page.locator('#serviceView').innerText(), /A304/);
    await page.locator('[data-view="library"]').click();
    assert.equal(await page.locator('#libraryFrameDock [data-dock-frame]').count(), 1);
    await page.locator('[data-view="report"]').click();
    assert.equal(await page.locator('#reportFrameDock [data-dock-frame]').count(), 1);

    await page.locator('[data-view="live"]').click();
    await page.locator('#protocol').selectOption('aio');
    await page.waitForFunction(() => {
      const ids = ['protocol', 'libraryProtocol', 'debugProtocol', 'serviceProtocol'];
      return globalThis.LinkbusRuntime.getState().protocol === 'aio' && ids.every(id => document.getElementById(id).value === 'aio');
    });

    await page.locator('[data-view="service"]').click();
    assert.doesNotMatch(await page.locator('#serviceView').innerText(), /TB-110|A304/);
    assert.equal(await page.locator('#serviceFrameDock [data-dock-frame]').count(), 0);
    await page.locator('[data-view="library"]').click();
    assert.equal(await page.locator('#libraryFrameDock [data-dock-frame]').count(), 0);
    await page.locator('[data-view="report"]').click();
    assert.equal(await page.locator('#reportFrameDock [data-dock-frame]').count(), 0);
    await page.locator('[data-view="debug"]').click();
    await page.getByRole('tab', { name: '升级程序' }).click();
    const residue = await page.evaluate(() => {
      const state = globalThis.LinkbusRuntime.getState();
      const text = id => document.getElementById(id).textContent;
      return {
        selectors: ['protocol', 'libraryProtocol', 'debugProtocol', 'serviceProtocol'].map(id => document.getElementById(id).value),
        runtime: {
          profile: state.profile, detectedProfile: state.detectedProfile, frames: state.frames.length,
          deviceState: state.deviceState, identity: state.identity, deviceIdentity: state.deviceIdentity,
          metrics: state.metrics, faults: state.faults,
          parameterDraft: state.parameterDraft, parameterDrafts: state.parameterDrafts,
          parameterTransaction: state.parameterTransaction, parameterTransactions: state.parameterTransactions,
          upgradeDraft: state.upgradeDraft, upgradeDrafts: state.upgradeDrafts,
          upgradeTransaction: state.upgradeTransaction, upgradeTransactions: state.upgradeTransactions,
          evidence: state.evidence,
        },
        live: `${text('frameList')} ${text('parseRows')} ${text('metrics')}`,
        debug: `${text('debugFrameDock')} ${text('debugDetectedProfile')} ${text('parameterEditorPanel')} ${text('firmwareUpgradePanel')}`,
        service: text('serviceView'),
        library: `${text('protocolLibrary')} ${text('libraryFrameDock')}`,
        report: text('placeholderView'),
      };
    });
    assert.deepEqual(residue.selectors, ['aio', 'aio', 'aio', 'aio']);
    assert.deepEqual(residue.runtime, {
      profile: '', detectedProfile: '', frames: 0, deviceState: null, identity: null, deviceIdentity: null,
      metrics: [], faults: [], parameterDraft: null, parameterDrafts: [], parameterTransaction: null, parameterTransactions: [],
      upgradeDraft: null, upgradeDrafts: [], upgradeTransaction: null, upgradeTransactions: [], evidence: null,
    });
    for (const [view, text] of Object.entries(residue).filter(([key]) => ['live', 'debug', 'service', 'library', 'report'].includes(key))) {
      assert.doesNotMatch(text, /TB-110|A304|TB-METRIC|TB-PARAM-DRAFT-41|TB-PARAM-TX|TB-UPGRADE-FW\.bin|TB-UPGRADE-TX/, `${view} retained TB session evidence`);
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('runtime transitions reject late serial frames and clear identity after disconnect', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(appUrl);
    const result = await page.evaluate(() => {
      const transition = globalThis.LinkbusRuntime.transition.bind(globalThis.LinkbusRuntime);
      const events = [];
      globalThis.LinkbusRuntime.transition = event => {
        events.push(event);
        return transition(event);
      };
      const protocol = document.querySelector('#protocol');
      protocol.value = 'tb';
      protocol.dispatchEvent(new Event('change', { bubbles: true }));
      globalThis.LinkbusRuntime.transition({ type: 'serial-connected', port: 'COM8', connectedAt: 100 });
      const generation = globalThis.LinkbusRuntime.getState().connectionGeneration;
      globalThis.LinkbusRuntime.publish({ device: { model: 'TB-110' }, deviceIdentity: { model: 'TB-110' } });
      globalThis.LinkbusRuntime.transition({ type: 'serial-disconnected' });
      globalThis.LinkbusRuntime.transition({ type: 'frame-recorded', connectionGeneration: generation, frame: { protocol: 'tb', source: 'device', connectionGeneration: generation } });
      return { events, state: globalThis.LinkbusRuntime.getState() };
    });
    assert.equal(result.events.some(event => event.type === 'protocol-selected' && event.protocol === 'tb'), true);
    assert.deepEqual(result.state.frames, []);
    assert.equal(result.state.latestFrame, null);
    assert.equal(result.state.device, null);
    assert.equal(result.state.deviceIdentity, null);
    assert.equal(result.state.connected, false);
  } finally { await browser.close(); }
});

test('automatic profile detection on the same connection keeps a parameter draft', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(appUrl);
    await page.locator('[data-view=\"debug\"]').click();
    await page.evaluate(() => {
      globalThis.LinkbusRuntime.transition({ type: 'protocol-selected', protocol: 'tb' });
      globalThis.LinkbusRuntime.transition({ type: 'serial-connected', port: 'COM7', connectedAt: 100 });
      globalThis.LinkbusRuntime.publish({ parameterDraft: { definitionId: 'TB-PARAM', value: '17' }, parameterDrafts: [{ definitionId: 'TB-PARAM', value: '17' }] });
      globalThis.LinkbusRuntime.transition({ type: 'profile-detected', profile: 'TB-110' });
    });
    const draft = await page.evaluate(() => globalThis.LinkbusRuntime.getState().parameterDrafts);
    assert.deepEqual(draft, [{ definitionId: 'TB-PARAM', value: '17' }]);
  } finally { await browser.close(); }
});

test('hardware polling adopts host connection generation and rejects old or wrong-port RX', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage();
    const statuses = [
      serialSnapshot({ state: 'connected', connected: true, port: 'COM8', connectedAt: 1000, connectionGeneration: 7 }),
      serialSnapshot({ state: 'connected', connected: true, port: 'COM9', requestedPort: 'COM9', connectedAt: 2000, connectionGeneration: 11, ports: [{ device: 'COM9' }], rx: [
        { seq: 1, ts: 1500, port: 'COM9', hex: '01 02 03' },
        { seq: 2, ts: 2100, port: 'COM8', hex: '04 05 06' },
        { seq: 3, ts: 2200, port: 'COM9', hex: '07 08 09' },
      ] }),
    ];
    await openMockedSerialHost(page, async (route, url) => {
      if (url.pathname === '/api/serial/scan') return route.fulfill({ json: serialSnapshot() });
      if (url.pathname === '/api/serial/status') return route.fulfill({ json: statuses.shift() || statuses.at(-1) || serialSnapshot({ state: 'connected', connected: true, port: 'COM9', requestedPort: 'COM9', connectedAt: 2000, connectionGeneration: 11 }) });
      return route.fulfill({ json: serialSnapshot() });
    });
    await page.selectOption('#protocol', 'om');
    await page.evaluate(() => globalThis.__runHardwarePoll());
    const firstGeneration = await page.evaluate(() => globalThis.LinkbusRuntime.getState().connectionGeneration);
    await page.evaluate(() => globalThis.__runHardwarePoll());
    const result = await page.evaluate(() => globalThis.LinkbusRuntime.getState());
    assert.equal(firstGeneration, 7);
    assert.equal(result.connectionGeneration, 11);
    assert.equal(result.serial.port, 'COM9');
    assert.equal(result.serial.connectedAt, 2000);
    assert.deepEqual(result.frames.map(frame => frame.hex), ['07 08 09']);
  } finally { await browser.close(); }
});

test('hardware polling still rejects same-port RX earlier than the connection start', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage();
    const snapshot = serialSnapshot({ state: 'connected', connected: true, port: 'COM8', connectedAt: 2000, rx: [
      { seq: 1, ts: 1999, port: 'COM8', hex: '01 02 03' },
      { seq: 2, ts: 2000, port: 'COM8', hex: '04 05 06' },
    ] });
    await openMockedSerialHost(page, async (route, url) => {
      if (url.pathname === '/api/serial/scan') return route.fulfill({ json: serialSnapshot() });
      if (url.pathname === '/api/serial/status') return route.fulfill({ json: snapshot });
      return route.fulfill({ json: serialSnapshot() });
    });
    await page.selectOption('#protocol', 'om');
    await page.evaluate(() => globalThis.__runHardwarePoll());
    const result = await page.evaluate(() => globalThis.LinkbusRuntime.getState());

    assert.deepEqual(result.frames.map(frame => frame.hex), ['04 05 06']);
  } finally { await browser.close(); }
});

test('stale poll response cannot reassert a connection after explicit disconnect', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage();
    let releaseStale;
    let statusCalls = 0;
    await openMockedSerialHost(page, async (route, url) => {
      if (url.pathname === '/api/serial/scan') return route.fulfill({ json: serialSnapshot({ state: 'connected', connected: true, port: 'COM8', connectedAt: 1000 }) });
      if (url.pathname === '/api/serial/status') {
        statusCalls += 1;
        if (statusCalls === 1) return route.fulfill({ json: serialSnapshot({ state: 'connected', connected: true, port: 'COM8', connectedAt: 1000 }) });
        await new Promise(resolve => { releaseStale = resolve; });
        return route.fulfill({ json: serialSnapshot({ state: 'connected', connected: true, port: 'COM8', connectedAt: 1000, rx: [{ seq: 9, ts: 1100, port: 'COM8', hex: '01 02 03' }] }) });
      }
      if (url.pathname === '/api/serial/disconnect') return route.fulfill({ json: serialSnapshot() });
      return route.fulfill({ json: serialSnapshot() });
    });
    await page.selectOption('#protocol', 'om');
    await page.evaluate(() => globalThis.__runHardwarePoll());
    const pending = page.evaluate(() => globalThis.__runHardwarePoll());
    while (!releaseStale) await new Promise(resolve => setTimeout(resolve, 5));
    const coalesced = page.evaluate(() => globalThis.__runHardwarePoll());
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(statusCalls, 2);
    await page.getByRole('button', { name: '断开设备' }).click();
    releaseStale();
    await Promise.all([pending, coalesced]);
    const result = await page.evaluate(() => globalThis.LinkbusRuntime.getState());
    assert.equal(result.connected, false);
    assert.deepEqual(result.frames, []);
  } finally { await browser.close(); }
});

test('serial removal clears rendered live frames, parsed rows, and metric values immediately', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage();
    const statuses = [
      serialSnapshot({
        state: 'connected', connected: true, busState: 'active', port: 'COM8', connectedAt: 1000, connectionGeneration: 7,
        rx: [{ seq: 1, ts: 1100, port: 'COM8', hex: '01 02 03' }],
      }),
      serialSnapshot({ state: 'offline', connected: false, requestedPort: 'COM8', connectionGeneration: 8 }),
    ];
    await openMockedSerialHost(page, async (route, url) => {
      if (url.pathname === '/api/serial/scan') return route.fulfill({ json: serialSnapshot() });
      if (url.pathname === '/api/serial/status') return route.fulfill({ json: statuses.shift() || serialSnapshot() });
      return route.fulfill({ json: serialSnapshot() });
    });
    await page.selectOption('#protocol', 'om');
    await page.evaluate(() => globalThis.__runHardwarePoll());
    assert.equal(await page.locator('#frameList .frame').count(), 1);

    await page.evaluate(() => globalThis.__runHardwarePoll());

    const result = await page.evaluate(() => globalThis.LinkbusRuntime.getState());
    assert.equal(result.connected, false);
    assert.deepEqual(result.frames, []);
    assert.equal(result.deviceState, null);
    assert.equal(await page.locator('#frameList .frame').count(), 0);
    assert.match(await page.locator('#frameList').innerText(), /设备未连接，请连接设备/);
    assert.doesNotMatch(await page.locator('#parseRows').innerText(), /01 02 03/);
    assert.equal(await page.locator('#metrics b').evaluateAll(items => items.every(item => item.textContent === '—')), true);
  } finally { await browser.close(); }
});

test('profile changes keep only triggering-frame state on the production capture path', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage();
    const xaFrame = payload => {
      const body = [0x10, 0x11, payload.length, ...payload];
      const checksum = body.reduce((sum, value) => (sum + value) & 0xFF, 0);
      return [0xAA, 0x55, ...body, checksum].map(value => value.toString(16).padStart(2, '0')).join(' ');
    };
    const snapshot = serialSnapshot({ state: 'connected', connected: true, port: 'COM8', connectedAt: 1000, rx: [
      { seq: 1, ts: 1100, port: 'COM8', hex: xaFrame([1]) },
      { seq: 2, ts: 1200, port: 'COM8', hex: xaFrame([2]) },
    ] });
    await openMockedSerialHost(page, async (route, url) => {
      if (url.pathname === '/api/serial/scan') return route.fulfill({ json: serialSnapshot() });
      if (url.pathname === '/api/serial/status') return route.fulfill({ json: snapshot });
      return route.fulfill({ json: serialSnapshot() });
    });
    await page.evaluate(() => {
      let call = 0;
      globalThis.LinkbusFrameParser.parseXiaoanFrame = () => {
        call += 1;
        return call === 1
          ? { checksum: 'valid', protocol: 'xa', detectedProfile: 'XA-U', rows: [{ register: 'old', semantic: 'manufacturer', value: 'OLD' }] }
          : { checksum: 'valid', protocol: 'xa', detectedProfile: 'XA-L', rows: [{ register: 'new', semantic: 'model', value: 'NEW' }] };
      };
    });
    await page.evaluate(() => globalThis.__runHardwarePoll());
    const result = await page.evaluate(() => globalThis.LinkbusRuntime.getState());
    assert.equal(result.detectedProfile, 'XA-L');
    assert.equal(result.deviceState.values.manufacturer, undefined);
    assert.equal(result.deviceState.values.model.value, 'NEW');
    assert.deepEqual(Object.keys(result.deviceState.registers), ['new']);
  } finally { await browser.close(); }
});

test('connect completion for the same identity cannot erase a frame accepted by polling', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage();
    let releaseConnect;
    const connected = serialSnapshot({ state: 'connected', connected: true, port: 'COM8', connectedAt: 1000, rx: [{ seq: 1, ts: 1100, port: 'COM8', hex: '01 02 03' }] });
    await openMockedSerialHost(page, async (route, url) => {
      if (url.pathname === '/api/serial/scan') return route.fulfill({ json: serialSnapshot() });
      if (url.pathname === '/api/serial/connect') {
        await new Promise(resolve => { releaseConnect = resolve; });
        return route.fulfill({ json: connected });
      }
      if (url.pathname === '/api/serial/status') return route.fulfill({ json: connected });
      return route.fulfill({ json: serialSnapshot() });
    });
    await page.selectOption('#protocol', 'om');
    await page.selectOption('#serialPort', 'COM8');
    const connecting = page.evaluate(() => document.querySelector('[data-command="connect"]').click());
    await page.waitForTimeout(20);
    await page.evaluate(() => globalThis.__runHardwarePoll());
    assert.equal(await page.evaluate(() => globalThis.LinkbusRuntime.getState().frames.length), 1);
    releaseConnect();
    await connecting;
    await page.waitForTimeout(20);
    assert.equal(await page.evaluate(() => globalThis.LinkbusRuntime.getState().frames.length), 1);
  } finally { await browser.close(); }
});

test('selecting TaiBit enforces the hardware-verified 9600 8N1 serial format', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage();
    let connectConfig;
    await openMockedSerialHost(page, async (route, url) => {
      if (url.pathname === '/api/serial/scan' || url.pathname === '/api/serial/status') {
        return route.fulfill({ json: serialSnapshot({ enabled: false }) });
      }
      if (url.pathname === '/api/serial/connect') {
        connectConfig = route.request().postDataJSON();
        return route.fulfill({ json: serialSnapshot({ state: 'connected', connected: true, enabled: true, port: 'COM8', connectedAt: 100 }) });
      }
      return route.fulfill({ json: serialSnapshot({ enabled: false }) });
    });

    await page.selectOption('#parity', '偶');
    await page.selectOption('#protocol', 'tb');
    assert.equal(await page.locator('#baud').inputValue(), '9600');
    assert.equal(await page.locator('#dataBits').inputValue(), '8');
    assert.equal(await page.locator('#parity').inputValue(), '无');
    assert.equal(await page.locator('#stopBits').inputValue(), '1');

    await page.selectOption('#serialPort', 'COM8');
    await page.evaluate(() => document.querySelector('[data-command="connect"]').click());
    await page.waitForFunction(() => document.querySelector('#sessionText')?.textContent.includes('COM8'));
    assert.deepEqual(connectConfig, { port: 'COM8', baud: 9600, dataBits: 8, stopBits: '1', parity: '无', flow: '无' });
  } finally {
    await browser.close();
  }
});

test('connected TaiBit automatically sends hardware-verified read-only polling requests', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage();
    const writes = [];
    const connected = serialSnapshot({ state: 'connected', connected: true, busState: 'silent', enabled: true, port: 'COM8', requestedPort: 'COM8', connectedAt: 1000, connectionGeneration: 7 });
    await openMockedSerialHost(page, async (route, url) => {
      if (url.pathname === '/api/serial/status') return route.fulfill({ json: connected });
      if (url.pathname === '/api/serial/scan') return route.fulfill({ json: connected });
      if (url.pathname === '/api/serial/write') {
        writes.push(route.request().postDataJSON());
        return route.fulfill({ json: { written: 8, port: 'COM8' } });
      }
      return route.fulfill({ json: connected });
    });

    await page.selectOption('#protocol', 'tb');
    assert.equal(await page.locator('#pollMode option[value="active"]').isEnabled(), true);
    assert.equal(await page.locator('#pollMode').inputValue(), 'active');
    await page.evaluate(() => globalThis.__runHardwarePoll());
    await page.waitForFunction(() => globalThis.LinkbusRuntime.getState().frames.some(frame => frame.dir === 'TX'));

    assert.equal(writes.length, 1);
    assert.deepEqual(writes[0].data, [0x04, 0x03, 0xA1, 0x00, 0x00, 0x01, 0xA7, 0xA3]);
    assert.equal(writes[0].port, 'COM8');
    assert.equal(writes[0].connectedAt, 1000);
    assert.equal(writes[0].connectionGeneration, 7);
  } finally {
    await browser.close();
  }
});

test('hardware capture always streams Modbus bytes even before a profile is selected', async () => {
  const source = await readFile(new URL('../hardware-integration.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /protocolProfile'\)\.value\s*\?\s*stream\.push/);
  assert.match(source, /LinkbusRuntime\.publish/);
  assert.match(source, /result\.kind\s*===\s*['"]residual['"]/);
});

test('TaiBit capture drops incomplete AA 55 residual bytes but keeps the following complete Modbus frame', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage();
    const snapshot = serialSnapshot({
      state: 'connected', connected: true, busState: 'active', port: 'COM8', connectedAt: 1000, connectionGeneration: 9,
      rx: [{ seq: 1, ts: 1100, port: 'COM8', hex: 'AA 55 06 16 00 04 03 02 00 0A F4 43' }],
    });
    await openMockedSerialHost(page, async (route, url) => {
      if (url.pathname === '/api/serial/status') return route.fulfill({ json: snapshot });
      if (url.pathname === '/api/serial/scan') return route.fulfill({ json: serialSnapshot() });
      return route.fulfill({ json: serialSnapshot() });
    });
    await page.selectOption('#protocol', 'tb');
    await page.evaluate(() => globalThis.__runHardwarePoll());

    const frames = await page.evaluate(() => globalThis.LinkbusRuntime.getState().frames.filter(frame => frame.dir === 'RX').map(frame => ({ hex: frame.hex, checksum: frame.checksum })));
    assert.deepEqual(frames, [{ hex: '04 03 02 00 0A F4 43', checksum: 'CRC 通过' }]);
    assert.doesNotMatch(await page.locator('#frameList').innerText(), /AA 55 06 16 00/);
    assert.doesNotMatch(await page.locator('#parseRows').innerText(), /AA 55 06 16 00/);
  } finally { await browser.close(); }
});
test('capture pause consumes serial cursor without recording RX or retaining partial frames', async () => {
  const source = await readFile(new URL('../hardware-integration.js', import.meta.url), 'utf8');
  assert.match(source, /if\s*\(paused\)[\s\S]{0,220}continue/);
  assert.match(source, /stream\s*=\s*createProtocolStream/);
  assert.match(source, /pauseCaptureButton/);
});
test('frame stream hides description column and renders direction groups', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const source = await readFile(new URL('../hardware-integration.js', import.meta.url), 'utf8');
  assert.doesNotMatch(html.match(/<div class="frame-head">[\s\S]*?<\/div>/)?.[0] || '', /说明/);
  assert.match(source, /frame-group/);
  assert.match(source, /parse-group/);
  assert.doesNotMatch(source, /latestFault\.scrollIntoView/);
  assert.match(source, /list\.scrollTop\s*=\s*list\.scrollHeight/);
});

test('one serial poll batches many received blocks into one live DOM render', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage();
    await page.addInitScript(() => {
      const descriptor = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
      globalThis.__liveRenderWrites = { frameList: 0, parseRowsContent: 0, debugFrames: 0, serviceValues: 0, serviceFrameDock: 0, libraryFrameDock: 0, reportFrameDock: 0 };
      Object.defineProperty(Element.prototype, 'innerHTML', {
        configurable: descriptor.configurable,
        enumerable: descriptor.enumerable,
        get: descriptor.get,
        set(value) {
          if (Object.hasOwn(globalThis.__liveRenderWrites, this.id)) globalThis.__liveRenderWrites[this.id] += 1;
          return descriptor.set.call(this, value);
        },
      });
    });
    const rx = Array.from({ length: 20 }, (_, index) => ({ seq: index + 1, ts: 1100 + index, port: 'COM8', hex: '01 02 03' }));
    await openMockedSerialHost(page, async (route, url) => {
      if (url.pathname === '/api/serial/scan') return route.fulfill({ json: serialSnapshot() });
      if (url.pathname === '/api/serial/status') return route.fulfill({ json: serialSnapshot({ state: 'connected', connected: true, port: 'COM8', connectedAt: 1000, rx }) });
      return route.fulfill({ json: serialSnapshot() });
    });
    await page.selectOption('#protocol', 'om');
    await page.evaluate(() => { globalThis.__liveRenderWrites = { frameList: 0, parseRowsContent: 0, debugFrames: 0, serviceValues: 0, serviceFrameDock: 0, libraryFrameDock: 0, reportFrameDock: 0 }; });
    await page.evaluate(() => globalThis.__runHardwarePoll());
    assert.deepEqual(await page.evaluate(() => globalThis.__liveRenderWrites), { frameList: 1, parseRowsContent: 1, debugFrames: 0, serviceValues: 0, serviceFrameDock: 0, libraryFrameDock: 0, reportFrameDock: 0 });
    assert.equal(await page.evaluate(() => globalThis.LinkbusRuntime.getState().frames.length), 20);
  } finally { await browser.close(); }
});

test('one serial poll coalesces visible service workspace renders', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage();
    await page.addInitScript(() => {
      const descriptor = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
      globalThis.__serviceRenderWrites = { serviceSummary: 0, serviceFrameDock: 0 };
      Object.defineProperty(Element.prototype, 'innerHTML', {
        configurable: descriptor.configurable,
        enumerable: descriptor.enumerable,
        get: descriptor.get,
        set(value) {
          if (Object.hasOwn(globalThis.__serviceRenderWrites, this.id)) globalThis.__serviceRenderWrites[this.id] += 1;
          return descriptor.set.call(this, value);
        },
      });
    });
    const rx = Array.from({ length: 20 }, (_, index) => ({
      seq: index + 1,
      ts: 1100 + index,
      port: 'COM8',
      hex: `01 02 ${index.toString(16).padStart(2, '0')}`,
    }));
    await openMockedSerialHost(page, async (route, url) => {
      if (url.pathname === '/api/serial/scan') return route.fulfill({ json: serialSnapshot() });
      if (url.pathname === '/api/serial/status') return route.fulfill({ json: serialSnapshot({ state: 'connected', connected: true, port: 'COM8', connectedAt: 1000, rx }) });
      return route.fulfill({ json: serialSnapshot() });
    });
    await page.selectOption('#protocol', 'om');
    await page.locator('[data-view="service"]').click();
    await page.evaluate(() => {
      globalThis.__serviceRenderWrites = { serviceSummary: 0, serviceFrameDock: 0 };
      globalThis.__runtimeNotificationCount = 0;
      globalThis.__stopRuntimeNotificationCount = globalThis.LinkbusRuntime.subscribe(() => { globalThis.__runtimeNotificationCount += 1; });
    });
    await page.evaluate(() => globalThis.__runHardwarePoll());
    await page.waitForTimeout(50);
    assert.deepEqual(await page.evaluate(() => globalThis.__serviceRenderWrites), { serviceSummary: 1, serviceFrameDock: 1 });
    assert.equal(await page.evaluate(() => globalThis.__runtimeNotificationCount), 3);
    assert.match(await page.locator('#serviceFrameDock [data-column="raw"]').innerText(), /01 02 13/);
    assert.equal(await page.evaluate(() => globalThis.LinkbusRuntime.getState().frames.length), 20);
  } finally { await browser.close(); }
});

test('large sessions retain all frames but window the live DOM', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(appUrl);
    await page.selectOption('#protocol', 'tb');
    const frames = Array.from({ length: 260 }, (_, index) => ({
      ts: 1000 + index,
      time: `12:00:${String(index % 60).padStart(2, '0')}`,
      dir: index % 2 ? 'RX' : 'TX',
      hex: `04 03 02 ${String(index % 256).padStart(2, '0')} 00 00 00`,
      source: 'import', protocol: 'tb', checksum: 'CRC 通过',
      rows: [{ register: `0xA${String(index).padStart(3, '0')}`, bytes: `A${String(index).padStart(3, '0')}`, type: 'Uint16', unit: '~', field: `字段${index}`, value: String(index), status: '正常', note: '性能回归数据' }],
    }));
    await page.locator('#sessionFileInput').setInputFiles({
      name: 'large-session.json', mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ format: 'LINKBUS-SESSION-1', frames })),
    });
    await page.waitForFunction(() => globalThis.LinkbusRuntime.getState().frames.length === 260);
    assert.equal(await page.locator('#frameList .frame').count(), 240);
    assert.equal(await page.locator('#parseRows .parse-group').count(), 30);
    await page.locator('[data-view="service"]').click();
    assert.equal(await page.locator('#serviceFrameDock .page-frame-row').count(), 120);
    assert.equal(await page.locator('#serviceFrameDock .page-parse-group').count(), 120);
    assert.equal(await page.evaluate(() => globalThis.LinkbusRuntime.getState().frames.length), 260);
  } finally { await browser.close(); }
});

test('live parser has no duplicate accumulated identity summary', async () => {
  const source = await readFile(new URL('../hardware-integration.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /identity-summary|当前设备信息汇总|累计解析|buildIdentitySummaryRows/);
});

test('connected live view fits 1440x900 without the removed identity strip', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const snapshot = serialSnapshot({
      state: 'connected', connected: true, port: 'COM8', connectedAt: 100,
      rx: [
        { seq: 1, ts: 110, port: 'COM8', hex: '04 03 A0 00 00 16 E6 51' },
        { seq: 2, ts: 120, port: 'COM8', hex: '04 03 2C 00 00 00 04 01 00 09 00 01 00 73 69 6E 65 2D 70 6F 77 65 72 2D 32 30 62 30 33 32 30 32 31 2D 32 31 2D 30 39 2D 30 30 30 31 30 0D 1B E5 4D' },
      ],
    });
    await openMockedSerialHost(page, async (route, url) => {
      if (url.pathname === '/api/serial/scan') return route.fulfill({ json: serialSnapshot() });
      if (url.pathname === '/api/serial/status') return route.fulfill({ json: snapshot });
      return route.fulfill({ json: snapshot });
    });
    await page.locator('#protocol').selectOption('tb');
    await page.evaluate(() => globalThis.__runHardwarePoll());
    assert.equal(await page.locator('#deviceIdentity').count(), 0);
    const layout = await page.evaluate(() => {
      const live = document.querySelector('#liveView').getBoundingClientRect();
      const workspace = document.querySelector('#liveView .workspace').getBoundingClientRect();
      const style = id => getComputedStyle(document.querySelector(id)).overflowY;
      return {
        pageHeight: document.documentElement.scrollHeight,
        viewportHeight: innerHeight,
        liveBottom: live.bottom,
        workspaceHeight: workspace.height,
        frameOverflow: style('#frameList'),
        parseOverflow: style('#parseRows'),
      };
    });
    assert.equal(layout.pageHeight <= layout.viewportHeight, true, JSON.stringify(layout));
    assert.equal(layout.liveBottom <= layout.viewportHeight, true, JSON.stringify(layout));
    assert.equal(layout.workspaceHeight >= 220, true, JSON.stringify(layout));
    assert.match(layout.frameOverflow, /auto|scroll/);
    assert.match(layout.parseOverflow, /auto|scroll/);
  } finally { await browser.close(); }
});

test('Taibite service values use protocol conversions and capsule cards', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(appUrl);
    await page.locator('#protocol').selectOption('tb');
    await page.evaluate(() => {
      globalThis.LinkbusRuntime.transition({ type: 'serial-connected', port: 'COM8', connectedAt: 100 });
      globalThis.LinkbusRuntime.publish({
        deviceState: { protocol: 'tb', values: {
          manufacturer: { semantic: 'manufacturer', field: '制造厂信息', value: 'sine-power-20b03', register: '0xA005..0xA00C', type: 'ASCII · 16 bytes' },
          model: { semantic: 'model', field: '型号', value: '0x0D1B', register: '0xA015', type: 'Uint16 · BE' },
          hardwareModel: { semantic: 'hardwareModel', field: '硬件型号', value: '0x0D', register: '0xA015.hi', type: 'Uint8' },
          customerModel: { semantic: 'customerModel', field: '客户型号', value: '0x1B', register: '0xA015.lo', type: 'Uint8' },
          softwareVersion: { semantic: 'softwareVersion', field: '软件版本', value: 'V1.0.4.0', register: '0xA002..0xA003', type: 'Uint32' },
        }, rows: [] },
        device: { manufacturer: 'sine-power-20b03', model: '0x0D1B', hardwareModel: '0x0D', customerModel: '0x1B', softwareVersion: 'V1.0.4.0' },
      });
    });
    await page.locator('[data-view="service"]').click();
    const cards = page.locator('#serviceValues .service-value-capsule');
    assert.equal(await cards.count(), 4);
    assert.match(await cards.nth(0).innerText(), /厂商[\s\S]*赛盈/);
    assert.doesNotMatch(await cards.nth(0).innerText(), /sine-power-20b03/);
    assert.match(await cards.nth(1).innerText(), /型号[\s\S]*硬件型号代码 13（0x0D）[\s\S]*客户型号代码 27（0x1B）/);
    assert.doesNotMatch(await cards.nth(1).innerText(), /原始值 0x0D1B/);
    assert.match(await cards.nth(2).innerText(), /软件版本[\s\S]*V1\.0\.4\.0/);
    assert.match(await cards.nth(3).innerText(), /协议版本[\s\S]*V1\.1\.10/);
    assert.equal(await cards.evaluateAll(items => items.every(item => item.draggable)), true);
    assert.equal(await page.locator('#serviceValues .service-value-capsule > small').count(), 0);
    assert.equal(await page.locator('#serviceCombinedGrid').evaluate(element => getComputedStyle(element).gridTemplateColumns.split(' ').length), 8);
    assert.equal(await page.locator('#serviceFindings .fault-capsule > small').count(), 0);
    assert.equal(await page.locator('#serviceFindings .fault-capsule').count(), 0);
    const firstKey = await cards.first().getAttribute('data-service-card');
    await cards.first().dragTo(cards.last());
    assert.equal(await page.locator('#serviceValues .service-value-capsule').last().getAttribute('data-service-card'), firstKey);
    await page.locator('[data-view="live"]').click();
    await page.locator('[data-view="service"]').click();
    assert.equal(await page.locator('#serviceValues .service-value-capsule').last().getAttribute('data-service-card'), firstKey);
    assert.doesNotMatch(await page.locator('#serviceValues').innerText(), /0x4400/);
    assert.equal(await page.locator('#serviceEvidence').count(), 0);
  } finally { await browser.close(); }
});

test('OBD status shows deduplicated received values in eight wide-screen columns', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 900 } });
    await page.goto(appUrl);
    await page.locator('#protocol').selectOption('tb');
    await page.evaluate(() => {
      const rows = [
        { register: '0xA005', type: 'ASCII', field: '制造厂信息', value: 'sine-power-20b03', semantic: 'manufacturer', timestamp: 200000 },
        { register: '0xA301', type: 'Uint16', field: '剩余里程', value: '38 km', semantic: 'remainingRange', timestamp: 100000 },
        { register: '0xA303.hi', type: 'Uint8', field: 'BMS SOC', value: '61%', semantic: 'soc', timestamp: 180000 },
        { register: '0xB207.hi', type: 'Uint8', field: 'BMS SOC', value: '79%', semantic: 'soc', timestamp: 200000 },
        { register: '0xA310', type: 'Enum', field: '启动模式', value: '助力启动', semantic: 'startupMode', timestamp: 190000 },
        { register: '0xB210', type: 'Enum', field: '启动模式', value: '零启动', semantic: 'startupMode', timestamp: 199000 },
        { register: '0xA103', type: '计算值', field: '实时速度', value: '18.6 km/h', semantic: 'speed', timestamp: 198000 },
        { register: '0xA399', type: 'Uint16', field: '未支持状态', value: '不支持', semantic: 'unsupportedState', timestamp: 199000 },
        { register: '0xA397', type: 'Uint16', field: '车辆业务状态', value: '不支持显示', timestamp: 199000 },
        { register: '功能码', type: 'Uint8', field: '功能码', value: '0x10', timestamp: 200000 },
        { register: '寄存器数量', type: 'Uint16', field: '寄存器数量', value: '2', timestamp: 200000 },
        { register: '从机地址', type: 'Uint8', field: '从机地址', value: '04', timestamp: 200000 },
        { register: '0xA398', type: 'Uint16', field: '空状态', value: '', semantic: 'emptyState', timestamp: 199000 },
      ];
      globalThis.LinkbusRuntime.publish({
        deviceState: {
          protocol: 'tb',
          values: { manufacturer: rows[0], soc: rows[3], startupMode: rows[5], speed: rows[6] },
          registers: Object.fromEntries(rows.map(row => [row.register, row])),
          rows,
          updatedAt: 200000,
        },
        device: { manufacturer: 'sine-power-20b03' },
      });
    });
    await page.locator('[data-view="service"]').click();

    assert.equal(await page.locator('#serviceView h2').first().innerText(), 'OBD状态');
    assert.equal(await page.locator('#serviceCombinedGrid').evaluate(element => getComputedStyle(element).gridTemplateColumns.split(' ').length), 8);
    assert.match(await page.locator('#serviceValues').innerText(), /厂商[\s\S]*赛盈/);
    assert.equal(await page.locator('#serviceValues .service-value-capsule').filter({ hasText: 'BMS SOC' }).count(), 1);
    assert.match(await page.locator('#serviceValues .service-value-capsule').filter({ hasText: 'BMS SOC' }).innerText(), /79%/);
    assert.equal(await page.locator('#serviceValues .service-value-capsule').filter({ hasText: '启动模式' }).count(), 1);
    assert.match(await page.locator('#serviceValues .service-value-capsule').filter({ hasText: '启动模式' }).innerText(), /零启动/);
    assert.match(await page.locator('#serviceValues').innerText(), /实时速度[\s\S]*18\.6 km\/h/);
    assert.match(await page.locator('#serviceValues').innerText(), /剩余里程[\s\S]*38 km/);
    assert.doesNotMatch(await page.locator('#serviceValues').innerText(), /61%|助力启动|未支持状态|不支持显示|空状态|功能码|寄存器数量|从机地址/);
    assert.equal(await page.locator('#serviceValues .service-value-capsule').evaluateAll(cards => cards.every(card => [...card.classList].some(name => name.startsWith('service-tone-')))), true);
    assert.equal(await page.locator('#serviceValues .service-value-capsule').evaluateAll(cards => cards.every(card => getComputedStyle(card).backgroundColor !== 'rgb(255, 255, 255)')), true);
  } finally { await browser.close(); }
});

test('OBD cards retain nodes and positions while polling updates different registers', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(appUrl);
    await page.locator('#protocol').selectOption('tb');
    await page.evaluate(() => {
      const rows = [
        { register: '0xA390', type: 'Enum', field: '启动模式', value: '零启动', timestamp: 100000 },
        { register: '0xA391', type: 'Enum', field: 'Beta 状态', value: '正常', timestamp: 100000 },
      ];
      globalThis.LinkbusRuntime.publish({ deviceState: { protocol: 'tb', values: {}, registers: {}, rows, updatedAt: 100000 } });
    });
    await page.locator('[data-view="service"]').click();
    const initialKeys = await page.locator('#serviceValues .service-value-capsule').evaluateAll(cards => cards.map(card => card.dataset.serviceCard));
    await page.evaluate(() => {
      const cards = [...document.querySelectorAll('#serviceValues .service-value-capsule')];
      globalThis.__stableCards = cards;
      globalThis.__stableRects = cards.map(card => ({ left: card.getBoundingClientRect().left, top: card.getBoundingClientRect().top }));
      const rows = [
        { register: '0xB391', type: 'Enum', field: 'Beta 状态', value: '警告', timestamp: 200001 },
        { register: '0xB390', type: 'Enum', field: '启动模式', value: '非零启动', timestamp: 200001 },
        { register: '0xA301', type: 'Uint16', field: '剩余里程', value: '38 km', semantic: 'remainingRange', timestamp: 100000 },
      ];
      globalThis.LinkbusRuntime.publish({ deviceState: { protocol: 'tb', values: {}, registers: {}, rows, updatedAt: 200001 } });
    });
    const result = await page.evaluate(() => ({
      sameNodes: globalThis.__stableCards.every((card, index) => card === document.querySelectorAll('#serviceValues .service-value-capsule')[index]),
      samePositions: globalThis.__stableCards.every((card, index) => {
        const rect = card.getBoundingClientRect();
        return rect.left === globalThis.__stableRects[index].left && rect.top === globalThis.__stableRects[index].top;
      }),
      keys: [...document.querySelectorAll('#serviceValues .service-value-capsule')].map(card => card.dataset.serviceCard),
      text: document.querySelector('#serviceValues').textContent,
    }));
    assert.equal(result.sameNodes, true);
    assert.equal(result.samePositions, true);
    assert.deepEqual(result.keys.slice(0, initialKeys.length), initialKeys);
    assert.equal(result.keys.length, initialKeys.length + 1);
    assert.match(result.text, /剩余里程[\s\S]*38 km/);
    assert.match(result.text, /Beta 状态[\s\S]*警告/);
    assert.match(result.text, /启动模式[\s\S]*非零启动/);
  } finally { await browser.close(); }
});

test('OBD removes a stale card after its current value becomes empty', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(appUrl);
    await page.locator('#protocol').selectOption('tb');
    await page.evaluate(() => {
      globalThis.LinkbusRuntime.publish({ deviceState: { protocol: 'tb', values: {}, registers: {}, rows: [
        { register: '0xA390', type: 'Enum', field: '临时状态', value: '有效', timestamp: 100000 },
      ], updatedAt: 100000 } });
    });
    await page.locator('[data-view="service"]').click();
    assert.equal(await page.locator('#serviceValues .service-value-capsule').filter({ hasText: '临时状态' }).count(), 1);

    await page.evaluate(() => {
      globalThis.LinkbusRuntime.publish({ deviceState: { protocol: 'tb', values: {}, registers: {}, rows: [
        { register: '0xA390', type: 'Enum', field: '临时状态', value: '', timestamp: 200000 },
      ], updatedAt: 200000 } });
    });
    assert.equal(await page.locator('#serviceValues .service-value-capsule').filter({ hasText: '临时状态' }).count(), 0);
  } finally { await browser.close(); }
});

test('four live metric cards keep every text line centered', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(appUrl);
    const alignment = await page.locator('#metrics .metric-pill').evaluateAll(cards => cards.map(card => ({
      textAlign: getComputedStyle(card).textAlign,
      justifyItems: getComputedStyle(card).justifyItems,
      children: [...card.children].map(child => getComputedStyle(child).textAlign),
    })));
    assert.equal(alignment.length, 4);
    assert.equal(alignment.every(card => card.textAlign === 'center' && card.justifyItems === 'center' && card.children.every(value => value === 'center')), true, JSON.stringify(alignment));
  } finally { await browser.close(); }
});

test('debug and service use parsed-left raw-right frame workspaces with direct direction buttons', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(appUrl);
    await page.evaluate(() => {
      globalThis.LinkbusRuntime.transition({ type: 'protocol-selected', protocol: 'tb' });
      const connectionGeneration = globalThis.LinkbusRuntime.getState().connectionGeneration;
      globalThis.LinkbusRuntime.publish({
        protocol: 'tb',
        connectionGeneration,
        frames: [
          { ts: 100, time: '10:00:00', dir: 'TX', hex: '04 03 A3 18 00 01 26 1C', source: 'device', protocol: 'tb', connectionGeneration, checksum: 'CRC16 通过', rows: [{ register: '0xA318', type: 'Uint16', value: '请求', note: '读取请求' }] },
          { ts: 110, time: '10:00:01', dir: 'RX', hex: '04 03 02 A3 00 0C B4', source: 'device', protocol: 'tb', connectionGeneration, checksum: 'CRC16 通过', rows: [{ register: '0xA318', type: 'Bitfield', value: '0xA300', note: '车辆状态' }] },
        ],
      });
    });

    for (const view of ['debug', 'service']) {
      await page.locator(`[data-view="${view}"]`).click();
      const dock = page.locator(`#${view}FrameDock`);
      assert.equal(await dock.locator('select[data-dock-direction]').count(), 0);
      assert.deepEqual(await dock.locator('[data-dock-direction]').allTextContents(), ['全部', 'TX', 'RX']);
      assert.equal(await dock.locator('.page-frame-grid > :first-child').getAttribute('data-column'), 'parsed');
      assert.equal(await dock.locator('.page-frame-grid > :nth-child(2)').getAttribute('data-column'), 'raw');
      assert.match(await dock.locator('[data-column="parsed"]').innerText(), /0xA318/);
      assert.match(await dock.locator('[data-column="raw"]').innerText(), /04 03 02 A3 00 0C B4/);
      await dock.locator('[data-dock-direction="TX"]').click();
      assert.match(await dock.locator('[data-column="raw"]').innerText(), /04 03 A3 18 00 01 26 1C/);
      assert.doesNotMatch(await dock.locator('[data-column="raw"]').innerText(), /04 03 02 A3 00 0C B4/);
      assert.doesNotMatch(await dock.locator('[data-column="parsed"]').innerText(), /车辆状态/);
    }
  } finally { await browser.close(); }
});

test('parser keeps multiple recent frame groups instead of replacing the previous result', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(appUrl);
    await page.selectOption('#protocol', 'tb');
    await page.evaluate(() => document.querySelector('[data-command="import-frame"]').click());
    await page.fill('#importHexInput', '04 03 02 00 00 74 44');
    await page.click('#parseImportedButton');
    await page.fill('#importHexInput', '04 03 02 44 00 47 44');
    await page.click('#parseImportedButton');
    assert.equal(await page.locator('#parseRows .parse-group').count(), 2);
    assert.match(await page.locator('#parseRows').innerText(), /接收 RX/);
    assert.deepEqual(await page.locator('.parse-group .parse-column-head').first().locator('span').allTextContents(), ['字节指令', '数据类型', '单位', '字段/位段', '解析值', '功能/状态', '描述']);
  } finally { await browser.close(); }
});

test('imported real TB request and response renders seven columns with expanded bit states', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
    await page.goto(appUrl);
    await page.selectOption('#protocol', 'tb');
    await page.evaluate(() => document.querySelector('[data-command="import-frame"]').click());
    await page.fill('#importHexInput', 'TX: 04 03 A3 18 00 01 26 1C\nRX: 04 03 02 A3 00 0C B4');
    await page.click('#parseImportedButton');
    const parser = page.locator('#parseRows');
    assert.match(await parser.innerText(), /Bit15/);
    assert.match(await parser.innerText(), /电机模式/);
    assert.match(await parser.innerText(), /开启/);
    assert.equal((await parser.locator('.parse-bit-row').filter({ hasText: '电机模式' }).locator('b').first().textContent()).trim(), '开启');
    assert.equal(await parser.locator('.parse-row').first().locator(':scope > *').count(), 7);
    assert.equal(await parser.locator('.tone-enabled').count() > 0, true);
    assert.match(await parser.locator('.parse-wire-line').nth(1).innerText(), /04 03 02 A3 00 0C B4/);
    assert.equal(await parser.locator('.parse-group.direction-rx').count(), 1);
    assert.equal(await parser.locator('.parse-register-row').count() > 0, true);
    assert.equal(await parser.locator('.parse-bit-row').count() > 0, true);
    assert.equal(await parser.locator('.parse-summary-row').count(), 1);
  } finally { await browser.close(); }
});

test('paired request and response use standalone raw lines and a repeated seven-column header', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
    await page.goto(appUrl);
    await page.selectOption('#protocol', 'tb');
    await page.evaluate(() => document.querySelector('[data-command="import-frame"]').click());
    await page.fill('#importHexInput', 'TX: 04 03 A3 18 00 01 26 1C\nRX: 04 03 02 A3 00 0C B4');
    await page.click('#parseImportedButton');
    const parser = page.locator('#parseRows');
    assert.deepEqual(await parser.locator('.parse-wire-line').evaluateAll(lines => lines.map(line => line.getAttribute('data-direction'))), ['TX', 'RX']);
    assert.match(await parser.locator('.parse-wire-line').nth(0).innerText(), /04 03 A3 18 00 01 26 1C/);
    assert.match(await parser.locator('.parse-wire-line').nth(1).innerText(), /04 03 02 A3 00 0C B4/);
    assert.deepEqual(await parser.locator('.parse-group .parse-column-head span').allTextContents(), ['字节指令', '数据类型', '单位', '字段/位段', '解析值', '功能/状态', '描述']);
    assert.equal(await parser.locator('.parse-group .parse-wire-line').count(), 0);
    assert.equal(await page.locator('.parser > .parse-head').count(), 0);
    const [wireBox, groupBox] = await Promise.all([parser.locator('.parse-wire-line').first().boundingBox(), parser.locator('.parse-group').boundingBox()]);
    assert.ok(Math.abs(wireBox.x - groupBox.x) <= 2, `raw line and parse card must align: ${wireBox.x} vs ${groupBox.x}`);
  } finally { await browser.close(); }
});

test('CRC-invalid frames render as one compact error line without a misleading field table', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1004 } });
    await page.goto(appUrl);
    await page.selectOption('#protocol', 'tb');
    await page.evaluate(() => document.querySelector('[data-command="import-frame"]').click());
    await page.fill('#importHexInput', '55 06 16 00 1C 04 10 A1');
    await page.click('#parseImportedButton');

    const parser = page.locator('#parseRows');
    assert.equal(await parser.locator('.parse-error-line').count(), 1);
    assert.equal(await parser.locator('.parse-group').count(), 0);
    assert.match(await parser.locator('.parse-error-line').innerText(), /CRC校验失败/);
    assert.match(await parser.locator('.parse-error-line').innerText(), /55 06 16 00 1C 04 10 A1/);
    const surface = await parser.evaluate(element => ({
      background: getComputedStyle(element).backgroundColor,
      color: getComputedStyle(element).color,
    }));
    const rawSurface = await page.locator('#frameList').evaluate(element => ({
      background: getComputedStyle(element).backgroundColor,
      color: getComputedStyle(element).color,
    }));
    assert.equal(surface.background, rawSurface.background);
  } finally { await browser.close(); }
});

test('parser expanded mode removes the extra toolbar and keeps a full-size scrolling surface', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1004 } });
    await page.goto(appUrl);
    const parser = page.locator('#parseRows');
    assert.equal(await parser.locator('.parse-expanded-toolbar').count(), 0);
    await parser.evaluate(element => element.classList.add('expanded'));
    assert.equal(await parser.locator('button').count(), 0);
    const expandedLayout = await parser.evaluate(element => {
      const box = element.getBoundingClientRect();
      return { position: getComputedStyle(element).position, width: box.width, height: box.height };
    });
    assert.equal(expandedLayout.position, 'fixed');
    assert.equal(expandedLayout.width > 1700, true);
    assert.equal(expandedLayout.height > 850, true);
    assert.equal(await parser.locator('#parseRowsContent').isVisible(), true);
    assert.equal(await parser.locator('#parseRowsContent').evaluate(element => getComputedStyle(element).display), 'block');
    const sequenceLayout = await parser.locator('#parseRowsContent').evaluate(element => {
      element.innerHTML = '<div class="parse-sequence" style="height:80px">first</div><div class="parse-sequence" style="height:80px">second</div>';
      const sequences = [...element.querySelectorAll('.parse-sequence')];
      return sequences.map(sequence => {
        const box = sequence.getBoundingClientRect();
        return { display: getComputedStyle(sequence).display, x: box.x, y: box.y, height: box.height };
      });
    });
    assert.deepEqual(sequenceLayout.map(item => item.display), ['block', 'block']);
    assert.equal(Math.abs(sequenceLayout[0].x - sequenceLayout[1].x) < 1, true);
    assert.equal(sequenceLayout[1].y >= sequenceLayout[0].y + sequenceLayout[0].height, true);
  } finally { await browser.close(); }
});

test("AIO firmware upgrade target is explicit and other protocols keep the original workflow", async () => {
 const browser = await chromium.launch({ executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", headless: true });
 try {
  const page = await browser.newPage();
  await page.goto(appUrl);
  await page.locator("[data-view=debug]").click();
  await page.locator("#debugProtocol").selectOption("aio");
  await page.getByRole("tab", { name: "升级程序" }).click();
  assert.equal(await page.locator("#upgradeTarget").isVisible(), true);
  assert.deepEqual(await page.locator("#upgradeTarget option").evaluateAll(options => options.map(option => option.value)), ["", "vehicle-control", "electronic-control"]);
  assert.equal(await page.locator("#firmwareStartButton").isDisabled(), true);
  assert.equal(await page.locator("#upgradeBaud").isVisible(), true);
  assert.deepEqual(await page.locator("#upgradeBaud option").evaluateAll(options => options.map(option => option.value)), ["9600", "115200"]);
  await page.locator("#upgradeTarget").selectOption("vehicle-control");
  assert.equal(await page.locator("#upgradeBaud").inputValue(), "9600");
  assert.match(await page.locator("#upgradeTargetNotice").innerText(), /9600/);
  assert.match(await page.locator("#firmwareExecutionGate").innerText(), /\u4e13\u7528\u534f\u8bae\u5b9a\u4e49/);
  await page.locator("#upgradeTarget").selectOption("vehicle-control");
  await page.locator("#firmwareFile").setInputFiles({ name: "vehicle.bin", mimeType: "application/octet-stream", buffer: Buffer.from([1, 2]) });
  await page.waitForFunction(() => document.querySelector("#firmwareFileSummary").textContent.includes("vehicle.bin"));
  await page.locator("#upgradeTarget").selectOption("electronic-control");
  assert.equal(await page.locator("#upgradeBaud").inputValue(), "115200");
  assert.match(await page.locator("#upgradeTargetNotice").innerText(), /115200/);
  assert.match(await page.locator("#firmwareFileSummary").innerText(), /\u5c1a\u672a\u9009\u62e9\u56fa\u4ef6/);
  for (const protocol of ["xa", "tb", "om"]) {
    await page.locator("#debugProtocol").selectOption(protocol);
    assert.equal(await page.locator("#upgradeTarget").isVisible(), false);
  }
  await page.locator("#debugProtocol").selectOption("om");
  assert.equal(await page.locator("#firmwareStartButton").isDisabled(), true);
  assert.match(await page.locator("#firmwareExecutionGate").innerText(), /欧米升级暂不实施/);
 } finally { await browser.close(); }
});
test('client-edited protocol library metadata cannot enable parameter writes', async () => {
  const browser = await chromium.launch({
    executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    headless: true,
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.addInitScript(() => {
      globalThis.__bridgeCalls = [];
      globalThis.__spoken = [];
      globalThis.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
      Object.defineProperty(globalThis, 'speechSynthesis', { value: { cancel() {}, speak(utterance) { globalThis.__spoken.push(utterance.text); } } });
      globalThis.__testHardware = {
        getState: () => ({ connected: true, identityMatched: true, powerStable: true, upgradeAllowed: true, device: { manufacturer: 'TEST', manufacturerCode: '0x31', model: globalThis.__deviceNext ? 'CTRL-02' : 'CTRL-01', serialNumber: globalThis.__deviceNext ? 'SN-2' : 'SN-1', hardware: 'HW-A', firmware: '1.0.0', protocolVersion: 'P1.2', softwareVersion: '1.0.0' } }),
        writeParameters: async request => {
          globalThis.__bridgeCalls.push({ type: 'write', request });
          return { verified: true, message: 'readback ok' };
        },
        upgradeFirmware: async request => {
          globalThis.__bridgeCalls.push({ type: 'upgrade', protocol: request.protocol, profile: request.profile, file: request.file.name, deviceBefore: request.deviceBefore });
          request.onProgress({ percent: 55, message: 'transfer' });
          return { verified: true, message: 'version ok', deviceAfter: { manufacturer: 'TEST', manufacturerCode: '0x31', model: 'CTRL-01', hardware: 'HW-A', firmware: '1.2.3', protocolVersion: 'P1.2', softwareVersion: '1.2.3' } };
        },
      };
      globalThis.confirm = () => true;
    });
    await page.goto(appUrl);
    await page.locator('[data-view="debug"]').click();
    await page.locator('#debugProtocol').selectOption('xa');
    await page.evaluate(() => {
      const row = globalThis.LinkbusProtocolLibraryEntries.find(item => item.id === 'XL17');
      Object.assign(row, { productionEnabled: 'true', hardware: '实机已验证', status: 'source-confirmed', difference: '已完成实机验证' });
      const device = globalThis.__testHardware.getState().device;
      if (!globalThis.LinkbusRuntime.getState().connected) globalThis.LinkbusRuntime.transition({ type: 'serial-connected', port: 'COM8', connectedAt: 100 });
      globalThis.LinkbusRuntime.transition({ type: 'profile-detected', profile: 'XL' });
      globalThis.LinkbusRuntime.publish({ hostAvailable: true, hardware: globalThis.__testHardware, device, powerStable: true, upgradeAllowed: true });
    });
    await page.getByRole('tab', { name: '参数修改' }).click();
    const parameterInput = page.locator('[data-parameter-id="XL17"]');
    assert.equal(await parameterInput.isEnabled(), false);
    assert.equal(await page.locator('[data-write-parameter="XL17"]').isEnabled(), false);
    assert.match(await page.locator('[data-write-status="XL17"]').innerText(), /不可执行/);
    assert.equal(await page.evaluate(() => globalThis.__bridgeCalls.length), 0);
    assert.equal(await page.locator('#parameterApplyButton').isEnabled(), false);

    await page.locator('#debugProtocol').selectOption('om');
    await page.evaluate(() => {
      const device = globalThis.__testHardware.getState().device;
      globalThis.LinkbusRuntime.transition({ type: 'protocol-selected', protocol: 'om' });
      globalThis.LinkbusRuntime.transition({ type: 'profile-detected', profile: 'OMI' });
      globalThis.LinkbusRuntime.publish({ hostAvailable: true, hardware: globalThis.__testHardware, device, powerStable: true, upgradeAllowed: true });
    });
    await page.getByRole('tab', { name: '升级程序' }).click();
    assert.equal(await page.locator('#firmwarePreflightRows li').count() >= 6, true);
    assert.equal(await page.locator('#batchMode').isChecked(), false);
    await page.locator('#firmwareFile').setInputFiles({ name: 'verified.bin', mimeType: 'application/octet-stream', buffer: Buffer.from([1, 2, 3]) });
    await page.waitForFunction(() => document.querySelector('#firmwareFileSummary').textContent.includes('verified.bin'));
    assert.equal(await page.locator('#firmwareStartButton').isDisabled(), true);
    assert.match(await page.locator('#firmwareExecutionGate').innerText(), /欧米升级暂不实施/);
    assert.equal(await page.evaluate(() => globalThis.__bridgeCalls.filter(call => call.type === 'upgrade').length), 0);
    assert.match(await page.locator('#upgradeDeviceBefore').innerText(), /TEST/);
    assert.match(await page.locator('#upgradeDeviceBefore').innerText(), /CTRL-01/);
    assert.match(await page.locator('#upgradeDeviceAfter').innerText(), /未读取/);
    assert.equal(await page.evaluate(() => {
      const cards = [...document.querySelectorAll('#firmwareDeviceComparison > section')].map(card => card.getBoundingClientRect());
      return Math.abs(cards[0].width - cards[1].width) < 2;
    }), true);
    assert.equal(await page.locator('#batchQueue').innerText(), '尚未开始批量烧录。');
    assert.deepEqual(await page.evaluate(() => globalThis.__spoken), []);

    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    assert.equal(await page.evaluate(() => {
      const cards = [...document.querySelectorAll('#firmwareDeviceComparison > section')].map(card => card.getBoundingClientRect());
      return cards[0].bottom <= cards[1].top;
    }), true);
  } finally {
    await browser.close();
  }
});

test('TB-110 parameter editor uses host capability, live current value, and verified execution', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const calls = [];
    let failWrites = false;
    await page.addInitScript(() => {
      globalThis.__parameterConfirmCalls = 0;
      globalThis.confirm = () => { globalThis.__parameterConfirmCalls += 1; return true; };
    });
    await openMockedSerialHost(page, async (route, url) => {
      const request = route.request();
      if (url.pathname === '/api/serial/status') {
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(serialSnapshot({
          state: 'connected', connected: true, busState: 'active', port: 'COM7', requestedPort: 'COM7', connectedAt: 100, connectionGeneration: 3,
        })) });
      }
      if (url.pathname === '/api/serial/scan') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(serialSnapshot()) });
      if (url.pathname === '/api/parameters/capabilities') {
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
          protocol: 'tb', profile: 'TB-110', executeAvailable: true, mode: 'hardware-validation',
          connection: { port: 'COM7', connectedAt: 100, connectionGeneration: 3 },
          capabilities: [{ id: 'T11003', field: '控制器限速', category: '车辆运行', executable: true, readAvailable: true, writeAvailable: true, minimum: 0, maximum: 60, unit: 'km/h', blockers: ['当前为实机验证模式'] }],
        }) });
      }
      if (url.pathname === '/api/parameters/read') {
        calls.push({ path: url.pathname, body: request.postDataJSON() });
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ definitionId: 'T11003', value: 25, unit: 'km/h', registerValue: '0xC019' }) });
      }
      if (url.pathname === '/api/parameters/execute') {
        calls.push({ path: url.pathname, body: request.postDataJSON() });
        if (failWrites) return route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: '设备回读与目标值不一致', restored: true, originalRegisterValue: '0xC01E', appliedRegisterValue: '0xC01F', value: 30, observationReadbacks: 2 }) });
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ definitionId: 'T11003', verified: true, restored: false, value: 30, originalRegisterValue: '0xC019', appliedRegisterValue: '0xC01E', stability: 'written-and-stable', observationReadbacks: 3, persistence: 'pending-power-cycle-verification', message: '写入应答有效，连续 3 次回读一致' }) });
      }
      if (url.pathname === '/api/parameters/verify-persistence') {
        calls.push({ path: url.pathname, body: request.postDataJSON() });
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ definitionId: 'T11003', state: 'persisted-after-power-cycle', targetValue: 30, actualValue: 30 }) });
      }
      return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
    });

    await page.evaluate(() => {
      globalThis.LinkbusRuntime.transition({ type: 'protocol-selected', protocol: 'tb' });
      globalThis.LinkbusRuntime.transition({ type: 'serial-connected', port: 'COM7', connectedAt: 100, connectionGeneration: 3 });
      globalThis.LinkbusRuntime.transition({ type: 'profile-detected', profile: 'TB-110' });
      globalThis.LinkbusRuntime.publish({ hostAvailable: true, role: '04' });
    });
    await page.locator('[data-view="debug"]').click();
    await page.getByRole('tab', { name: '参数修改' }).click();
    const input = page.locator('[data-parameter-id="T11003"]');
    await page.waitForFunction(() => document.querySelector('[data-parameter-id="T11003"]')?.disabled === false);
    assert.equal(await input.isEnabled(), true);
    assert.equal(await input.getAttribute('type'), 'text');
    assert.equal(await input.getAttribute('inputmode'), 'decimal');
    assert.match(await page.locator('#parameterEditorRows').innerText(), /车辆运行/);
    assert.equal(await page.locator('#parameterEditorRows .parameter-category-row').count(), 1);
    assert.match(await page.locator('[data-parameter-id="T11003"]').locator('xpath=ancestor::tr').innerText(), /25[\s\S]*km\/h/);
    assert.match(await page.locator('#parameterEditorSummary').innerText(), /1\s*可修改/);
    assert.equal(await page.locator('#debugWriteButton').isEnabled(), true);
    assert.match(await page.locator('#debugWriteButton').innerText(), /参数写入可用/);
    assert.equal(calls.some(call => call.path === '/api/parameters/read' && call.body.port === 'COM7' && call.body.connectedAt === 100), true);

    await input.click();
    await input.fill('');
    await input.pressSequentially('3');
    await page.evaluate(() => globalThis.LinkbusRuntime.publish({ busState: 'active' }));
    await input.pressSequentially('.');
    assert.equal(await input.inputValue(), '3.');
    assert.equal(await page.locator('[data-write-parameter="T11003"]').isEnabled(), false);
    await input.pressSequentially('5');
    assert.equal(await page.locator('[data-write-parameter="T11003"]').isEnabled(), true);
    await page.evaluate(() => { globalThis.__activeParameterEditor = document.querySelector('[data-parameter-id="T11003"]'); });
    assert.equal(await page.evaluate(() => document.activeElement?.dataset?.parameterId), 'T11003');
    assert.equal(await input.inputValue(), '3.5');
    await page.evaluate(() => globalThis.LinkbusRuntime.publish({ busState: 'active' }));
    assert.equal(await page.evaluate(() => document.activeElement?.dataset?.parameterId), 'T11003');
    assert.equal(await input.inputValue(), '3.5');
    assert.equal(await page.evaluate(() => globalThis.__activeParameterEditor === document.querySelector('[data-parameter-id="T11003"]')), true);

    await input.fill('0');
    await page.evaluate(() => globalThis.LinkbusRuntime.publish({ busState: 'active', latestFrame: { source: 'device', hex: '04 03 02 00 00 F4 44' } }));
    assert.equal(await input.inputValue(), '0');
    assert.equal(await page.locator('[data-write-parameter="T11003"]').isEnabled(), true);

    await input.fill('30');
    await page.locator('[data-write-parameter="T11003"]').click();
    assert.equal(await page.evaluate(() => globalThis.__parameterConfirmCalls), 0);
    assert.match(await page.locator('#parameterExecutionGate').innerText(), /确认写入[\s\S]*控制器限速[\s\S]*30/);
    assert.equal(calls.some(call => call.path === '/api/parameters/execute'), false);
    await page.locator('[data-confirm-parameter-action]').click();
    await page.waitForFunction(() => document.querySelector('[data-write-status="T11003"]')?.textContent.includes('本次连接内稳定'));
    assert.match(await page.locator('[data-write-status="T11003"]').innerText(), /待断电验证/);
    assert.match(await page.locator('#parameterExecutionGate').innerText(), /写入成功/);
    assert.match(await page.locator('#parameterExecutionGate').innerText(), /目标值\s*30/);
    assert.match(await page.locator('#parameterExecutionGate').innerText(), /写入前寄存器\s*0xC019/);
    assert.match(await page.locator('#parameterExecutionGate').innerText(), /写入后寄存器\s*0xC01E/);
    assert.match(await page.locator('#parameterExecutionGate').innerText(), /设备实际值\s*30/);
    assert.match(await page.locator('#parameterExecutionGate').innerText(), /回读次数\s*3/);
    assert.match(await page.locator('#parameterExecutionGate').innerText(), /失败恢复\s*未触发/);
    await page.evaluate(() => globalThis.LinkbusRuntime.transition({ type: 'serial-connected', port: 'COM7', connectedAt: 200, connectionGeneration: 4 }));
    await page.evaluate(() => globalThis.LinkbusRuntime.transition({ type: 'profile-detected', profile: 'TB-110' }));
    await page.locator('[data-verify-persistence="T11003"]').click();
    await page.waitForFunction(() => document.querySelector('[data-write-status="T11003"]')?.textContent.includes('断电重连后保持'));
    assert.equal(calls.some(call => call.path === '/api/parameters/read' && call.body.definitionId === 'T11003'), true);
    assert.equal(calls.some(call => call.path === '/api/parameters/execute' && call.body.value === 30 && call.body.slave === 4), true);
    assert.equal(calls.some(call => call.path === '/api/parameters/verify-persistence' && call.body.connectionGeneration === 4), true);

    failWrites = true;
    const retryInput = page.locator('[data-parameter-id="T11003"]');
    await retryInput.fill('31');
    await page.locator('[data-write-parameter="T11003"]').click();
    await page.locator('[data-confirm-parameter-action]').click();
    await page.waitForFunction(() => document.querySelector('#parameterExecutionGate')?.textContent.includes('设备回读与目标值不一致'));
    assert.match(await page.locator('#parameterExecutionGate').innerText(), /写入失败/);
    assert.match(await page.locator('#parameterExecutionGate').innerText(), /失败恢复\s*已恢复原值/);
    assert.match(await page.locator('#parameterExecutionGate').innerText(), /写入前寄存器\s*0xC01E/);
    assert.match(await page.locator('[data-write-status="T11003"]').innerText(), /写入失败/);
  } finally {
    await browser.close();
  }
});

test('TB validation controls unlock before slow current-value reads finish', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  let releaseRead;
  const pendingRead = new Promise(resolve => { releaseRead = resolve; });
  try {
    const page = await browser.newPage();
    await openMockedSerialHost(page, async (route, url) => {
      if (url.pathname === '/api/serial/status') return route.fulfill({ json: serialSnapshot({ state: 'connected', connected: true, port: 'COM7', connectedAt: 100, connectionGeneration: 3 }) });
      if (url.pathname === '/api/serial/scan') return route.fulfill({ json: serialSnapshot() });
      if (url.pathname === '/api/parameters/capabilities') return route.fulfill({ json: {
        protocol: 'tb', profile: 'TB-110', executeAvailable: true, mode: 'hardware-validation',
        capabilities: [{ id: 'TB-A100-WORK-MODE', field: '控制器工作模式', category: '车辆运行', executable: true, readAvailable: true, writeAvailable: true, minimum: 1, maximum: 3, step: 1, choices: [{ value: 1, label: '纯助力' }], blockers: ['泰比特实物验证模式'] }],
      } });
      if (url.pathname === '/api/parameters/read') {
        await pendingRead;
        return route.fulfill({ json: { definitionId: 'TB-A100-WORK-MODE', value: 3, registerValue: '0xC019' } });
      }
      return route.fulfill({ status: 404, json: {} });
    });
    await page.evaluate(() => {
      globalThis.LinkbusRuntime.transition({ type: 'protocol-selected', protocol: 'tb' });
      globalThis.LinkbusRuntime.transition({ type: 'serial-connected', port: 'COM7', connectedAt: 100, connectionGeneration: 3 });
      globalThis.LinkbusRuntime.transition({ type: 'profile-detected', profile: 'TB-110' });
      globalThis.LinkbusRuntime.publish({ hostAvailable: true, role: '04' });
    });
    await page.locator('[data-view="debug"]').click();
    await page.getByRole('tab', { name: '参数修改' }).click();
    await page.waitForFunction(() => document.querySelector('[data-parameter-id="TB-A100-WORK-MODE"]')?.disabled === false, { timeout: 2000 });
    assert.equal(await page.locator('[data-parameter-id="TB-A100-WORK-MODE"]').isEnabled(), true);
  } finally {
    releaseRead?.();
    await browser.close();
  }
});

test('欧米升级保持阻断且不调用升级桥', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage();
    await page.addInitScript(() => {
      globalThis.__omiUpgradeCalls = 0;
      globalThis.LinkbusSerialBridge = {
        getState: () => ({ connected: true, identityMatched: true, powerStable: true, upgradeAllowed: true, device: { manufacturer: 'TEST', model: 'OMI' } }),
        upgradeFirmware: async () => { globalThis.__omiUpgradeCalls += 1; return { verified: true }; },
      };
      globalThis.confirm = () => true;
    });
    await page.goto(appUrl);
    await page.locator('[data-view="debug"]').click();
    await page.locator('#debugProtocol').selectOption('om');
    await page.getByRole('tab', { name: '升级程序' }).click();
    await page.locator('#firmwareFile').setInputFiles({ name: 'omi.bin', mimeType: 'application/octet-stream', buffer: Buffer.from([1, 2]) });
    await page.waitForFunction(() => document.querySelector('#firmwareFileSummary').textContent.includes('omi.bin'));
    assert.equal(await page.locator('#firmwareStartButton').isDisabled(), true);
    assert.match(await page.locator('#firmwareExecutionGate').innerText(), /欧米升级暂不实施/);
    assert.equal(await page.evaluate(() => globalThis.__omiUpgradeCalls), 0);
  } finally { await browser.close(); }
});

test('桌面桥明确报告固件升级尚未放行', async () => {
  const source = await readFile(new URL('../../src/desktop/Bridge/PageBridge.cs', import.meta.url), 'utf8');
  assert.match(source, /\/api\/upgrade\/capabilities/);
  assert.match(source, /\/api\/upgrade\/execute/);
  assert.match(source, /UPGRADE_NOT_RELEASED/);
  assert.match(source, /productionEnabled.*false/s);
});


test('one blocked parameter read does not disable a released TB-110 parameter', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await openMockedSerialHost(page, async (route, url) => {
      const request = route.request();
      if (url.pathname === '/api/serial/status') {
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(serialSnapshot({ state: 'connected', connected: true, busState: 'active', port: 'COM7', requestedPort: 'COM7', connectedAt: 100, connectionGeneration: 3 })) });
      }
      if (url.pathname === '/api/serial/scan') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(serialSnapshot()) });
      if (url.pathname === '/api/parameters/capabilities') {
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
          protocol: 'tb', profile: 'TB-110', executeAvailable: true,
          capabilities: [
            { id: 'TB-A316-START-MODE', field: 'Start mode', executable: true, readAvailable: true, writeAvailable: true, choices: [{ value: 0, label: 'Off' }, { value: 1, label: 'On' }], blockers: [] },
            { id: 'TB-A300-RIDE', field: 'Ride permission', executable: false, readAvailable: true, writeAvailable: false, choices: [{ value: 0, label: 'Off' }, { value: 1, label: 'On' }], blockers: ['hardware verification pending'] },
          ],
        }) });
      }
      if (url.pathname === '/api/parameters/read') {
        const body = request.postDataJSON();
        if (body.definitionId === 'TB-A300-RIDE') return route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: 'PARAMETER_NOT_RELEASED' }) });
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ definitionId: body.definitionId, value: 0, registerValue: '0x0000' }) });
      }
      return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
    });

    await page.evaluate(() => {
      globalThis.LinkbusRuntime.transition({ type: 'protocol-selected', protocol: 'tb' });
      globalThis.LinkbusRuntime.transition({ type: 'serial-connected', port: 'COM7', connectedAt: 100, connectionGeneration: 3 });
      globalThis.LinkbusRuntime.transition({ type: 'profile-detected', profile: 'TB-110' });
      globalThis.LinkbusRuntime.publish({ hostAvailable: true, role: '04' });
    });
    await page.locator('[data-view="debug"]').click();
    await page.getByRole('tab', { name: '参数修改' }).click();
    await page.waitForFunction(() => document.querySelector('[data-parameter-id="TB-A316-START-MODE"]')?.disabled === false);

    assert.equal(await page.locator('[data-parameter-id="TB-A316-START-MODE"]').isEnabled(), true);
    assert.equal(await page.locator('[data-parameter-id="TB-A300-RIDE"]').isDisabled(), true);
    assert.equal(await page.locator('#debugWriteButton').isEnabled(), true);
    assert.match(await page.locator('#debugWriteButton').innerText(), /参数写入可用/);
    assert.match(await page.locator('[data-parameter-id="TB-A300-RIDE"]').locator('xpath=ancestor::tr').innerText(), /读取失败/);
    assert.doesNotMatch(await page.locator('#parameterExecutionGate').innerText(), /参数读取失败/);
  } finally {
    await browser.close();
  }
});
test('desktop host exposes trusted parameter read and verified execution routes', async () => {
  const [bridge, service] = await Promise.all([
    readFile(new URL('../../src/desktop/Bridge/PageBridge.cs', import.meta.url), 'utf8'),
    readFile(new URL('../../src/desktop/Parameters/ParameterTransactionService.cs', import.meta.url), 'utf8'),
  ]);
  assert.match(bridge, /\/api\/parameters\/capabilities/);
  assert.match(bridge, /\/api\/parameters\/read/);
  assert.match(bridge, /\/api\/parameters\/execute/);
  assert.match(bridge, /ReadConnectionToken/);
  assert.match(service, /ParameterExecutionCatalog/);
  assert.match(service, /ModbusScalarParameterTransaction/);
  assert.match(service, /ParameterCommandCodec/);
  assert.match(bridge, /UPGRADE_PROTOCOL_INCOMPLETE/);
});
