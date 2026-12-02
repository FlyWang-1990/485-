import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { readFile } from 'node:fs/promises';
import { chromium } from 'file:///C:/Program Files/WindowsApps/OpenAI.CodexPrimaryRuntime.v26-1123-915-0_26.1123.915.0_x64__3k8sg7r9htsxt/dependencies/node/node_modules/playwright/index.mjs';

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
    await page.goto(pathToFileURL('D:/ChatGPT/485上位机/界面方案D/index.html').href);
    await page.waitForTimeout(500);

    assert.equal(await page.locator('#metrics > div').count(), 4);
    assert.equal(await page.locator('#frameList .frame').count(), 2);
    assert.match(await page.locator('#sessionText').innerText(), /演示模式/);
    assert.match(await page.locator('#metrics em').first().innerText(), /非实测/);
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
    assert.equal(await page.locator('#libraryRows tr').count(), 89);
    assert.equal((await page.locator('#libraryRows').innerText()).includes('V1.0.9'), false);
    assert.equal(await page.locator('#libraryProfile option').count() >= 3, true);
    assert.equal(await page.locator('#libraryProtocol option').count(), 4);

    await page.locator('#libraryProtocol').selectOption('tb');
    assert.equal(await page.locator('#libraryRows tr').count(), 51);
    assert.equal(await page.locator('#protocol').inputValue(), 'tb');
    await page.reload();
    assert.equal(await page.locator('#protocol').inputValue(), 'tb');
    await page.getByRole('button', { name: '协议库' }).click();
    assert.equal(await page.locator('#libraryProtocol').inputValue(), 'tb');
    assert.equal(await page.locator('#libraryRows tr').count(), 51);

    await page.locator('#librarySearch').fill('A101');
    assert.equal(await page.locator('#libraryRows tr').count(), 1);
    assert.match(await page.locator('#libraryRows tr').innerText(), /A101/);

    await page.locator('#librarySearch').fill('');
    await page.locator('#libraryProtocol').selectOption('aio');
    assert.equal(await page.locator('#libraryRows tr').count() >= 1, true);
    assert.match(await page.locator('#libraryRows').innerText(), /0100/);
    await page.locator('#libraryProfile').selectOption('IG-H');
    assert.match(await page.locator('#libraryRows tr').first().innerText(), /IG-H/);

    await page.getByRole('button', { name: '研发调试' }).click();
    assert.equal(await page.locator('#debugView').isVisible(), true);
    assert.equal(await page.locator('#debugFrames .frame').count(), 2);
    assert.equal(await page.locator('#debugWriteButton').isDisabled(), true);
    assert.equal(await page.getByRole('tab', { name: '参数修改' }).count(), 1);
    assert.equal(await page.getByRole('tab', { name: '升级程序' }).count(), 1);
    await page.locator('#debugProtocol').selectOption('xa');
    await page.getByRole('tab', { name: '参数修改' }).click();
    assert.equal(await page.locator('#parameterEditorPanel').isVisible(), true);
    assert.equal(await page.locator('#parameterEditorRows .parameter-editor-row').count() > 0, true);
    const voltageEditorRow = page.locator('#parameterEditorRows .parameter-editor-row').filter({ hasText: '实时电压' }).first();
    assert.match(await voltageEditorRow.innerText(), /48\.6 V/);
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
    await page.getByRole('tab', { name: '参数审计' }).click();
    await page.locator('#debugProtocol').selectOption('om');
    assert.equal(await page.locator('#protocol').inputValue(), 'om');
    assert.equal(await page.locator('#debugFrames .frame').count(), 2);
    assert.equal(await page.locator('#libraryProtocol').inputValue(), 'om');
    assert.equal(await page.locator('#serviceProtocol').inputValue(), 'om');
    assert.equal(await page.locator('#auditParameterCount').innerText() !== '0', true);
    assert.equal(await page.locator('#parameterAuditRows .audit-row').count() > 0, true);
    assert.match(await page.locator('#parameterAuditRows').innerText(), /阻断|待验证/);
    await page.getByRole('tab', { name: '升级审计' }).click();
    assert.equal(await page.locator('#upgradeAuditPanel').isVisible(), true);
    assert.equal(await page.locator('#upgradeAuditRows .audit-row').count() > 0, true);
    assert.match(await page.locator('#upgradeAuditSummary').innerText(), /禁止执行|阻断/);
    assert.equal(await page.locator('#auditExecuteButton').isDisabled(), true);
    await page.getByRole('tab', { name: '参数审计' }).click();
    assert.equal(await page.locator('#parameterAuditPanel').isVisible(), true);
    await page.locator('#debugReadButton').click();
    assert.match(await page.locator('#debugFrames').innerText(), /模拟只读请求/);
    await page.reload();
    assert.equal(await page.locator('#protocol').inputValue(), 'om');
    assert.equal(await page.locator('#libraryProtocol').inputValue(), 'om');

    await page.getByRole('button', { name: '售后诊断' }).click();
    assert.equal(await page.locator('#serviceView').isVisible(), true);
    assert.match(await page.locator('#serviceSummary').innerText(), /模拟诊断/);
    assert.equal(await page.locator('#serviceWriteButton').isDisabled(), true);
    assert.equal(await page.locator('#serviceValues .service-identity').count(), 4);
    assert.match(await page.locator('#serviceValues').innerText(), /协议版本/);
    assert.match(await page.locator('#serviceValues').innerText(), /厂商/);
    assert.match(await page.locator('#serviceValues').innerText(), /型号/);
    assert.match(await page.locator('#serviceValues').innerText(), /软件版本/);
    assert.equal(await page.locator('#serviceFindings .fault-card').count() > 0, true);
    assert.equal((await page.locator('#serviceFindings').innerText()).includes('预留'), false);
    assert.equal((await page.locator('#serviceFindings').innerText()).includes('Bit '), false);
    await page.evaluate(() => {
      const frames = globalThis.LinkbusProtocolView.protocols.om.frames;
      frames[frames.length - 1].rows.push(['0x20', 'Uint8', '控制器故障', '故障码']);
    });
    await page.locator('#serviceRefreshButton').click();
    assert.equal(await page.locator('#serviceFindings .fault-card.active-fault').count() > 0, true);
    assert.match(await page.locator('#serviceFindings .fault-card.active-fault').first().innerText(), /故障帧/);
    assert.match(await page.locator('#serviceFindings .fault-card.active-fault code').first().innerText(), /5A 10 0A/);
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
  assert.match(html, /id="parseBadge"[^>]*>等待报文</);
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
    await page.goto(pathToFileURL('D:/ChatGPT/485上位机/界面方案D/index.html').href);
    await page.selectOption('#protocol', 'tb');
    await page.selectOption('#deviceConfig', 'TB-110|04');
    const result = await page.evaluate(() => {
      const stream = new globalThis.LinkbusModbusStream();
      const frames = [...stream.push([0x11, 0x03, 0x02], 1000), ...stream.push([0x00, 0x0A, 0xF9, 0x80], 1010)];
      return { profile: document.querySelector('#protocolProfile').value, parsed: globalThis.LinkbusFrameParser.parseLiveResponse('tb', 'TB-110', frames[0].bytes, null), order: [...document.querySelectorAll('.workspace > .panel')].map(panel => panel.classList.contains('frames') ? 'frames' : 'parser') };
    });
    assert.equal(result.profile, 'TB-110');
    assert.equal(result.parsed.checksum, 'valid');
    assert.match(result.parsed.notice, /被动监听.*请求寄存器地址/);
    assert.deepEqual(result.order, ['frames', 'parser']);
  } finally { await browser.close(); }
});

test('runtime state carries real frames across live, debug, and service views', async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage();
    await page.goto(pathToFileURL('D:/ChatGPT/485上位机/界面方案D/index.html').href);
    const result = await page.evaluate(() => {
      globalThis.LinkbusRuntime.publish({ protocol: 'tb', profile: 'TB-110', role: '04', connected: true, latestFrame: { dir: 'RX', time: '12:00:00', hex: '04 03 02 00 0A F4 43', source: 'device', checksum: 'CRC 通过', rows: [{ register: '数据字节', type: 'HEX', value: '00 0A', note: '真实响应' }] }, frames: [{ dir: 'RX', time: '12:00:00', hex: '04 03 02 00 0A F4 43', source: 'device', checksum: 'CRC 通过', rows: [{ register: '数据字节', type: 'HEX', value: '00 0A', note: '真实响应' }] }] });
      document.querySelector('[data-view="service"]').click();
      return { protocol: document.querySelector('#protocol').value, service: document.querySelector('#serviceSummary').textContent, values: document.querySelector('#serviceValues').textContent };
    });
    assert.equal(result.protocol, 'tb');
    assert.match(result.service, /真实设备响应/);
    assert.doesNotMatch(result.service, /模拟诊断|演示数据/);
    assert.match(result.values, /00 0A/);
  } finally { await browser.close(); }
});

test('hardware capture always streams Modbus bytes even before a profile is selected', async () => {
  const source = await readFile(new URL('../hardware-integration.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /protocolProfile'\)\.value\s*\?\s*stream\.push/);
  assert.match(source, /LinkbusRuntime\.publish/);
});
test('capture pause consumes serial cursor without recording RX or retaining partial frames', async () => {
  const source = await readFile(new URL('../hardware-integration.js', import.meta.url), 'utf8');
  assert.match(source, /if\s*\(paused\)[\s\S]{0,220}continue/);
  assert.match(source, /stream\s*=\s*new globalThis\.LinkbusModbusStream/);
  assert.match(source, /pauseCaptureButton/);
});
test('frame stream hides description column and renders direction groups', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const source = await readFile(new URL('../hardware-integration.js', import.meta.url), 'utf8');
  assert.doesNotMatch(html.match(/<div class="frame-head">[\s\S]*?<\/div>/)?.[0] || '', /说明/);
  assert.match(source, /frame-group/);
  assert.match(source, /parse-group/);
});test("AIO firmware upgrade target is explicit and other protocols keep the original workflow", async () => {
 const browser = await chromium.launch({ executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", headless: true });
 try {
  const page = await browser.newPage();
  await page.goto(pathToFileURL("D:/ChatGPT/485上位机/界面方案D/index.html").href);
  await page.locator("[data-view=debug]").click();
  await page.locator("#debugProtocol").selectOption("aio");
  await page.getByRole("tab", { name: "升级程序" }).click();
  assert.equal(await page.locator("#upgradeTarget").isVisible(), true);
  assert.deepEqual(await page.locator("#upgradeTarget option").evaluateAll(options => options.map(option => option.value)), ["", "vehicle-control", "electronic-control"]);
  assert.equal(await page.locator("#firmwareStartButton").isDisabled(), true);
  assert.match(await page.locator("#firmwareExecutionGate").innerText(), /\u4e13\u7528\u534f\u8bae\u5b9a\u4e49/);
  await page.locator("#upgradeTarget").selectOption("vehicle-control");
  await page.locator("#firmwareFile").setInputFiles({ name: "vehicle.bin", mimeType: "application/octet-stream", buffer: Buffer.from([1, 2]) });
  await page.waitForFunction(() => document.querySelector("#firmwareFileSummary").textContent.includes("vehicle.bin"));
  await page.locator("#upgradeTarget").selectOption("electronic-control");
  assert.match(await page.locator("#firmwareFileSummary").innerText(), /\u5c1a\u672a\u9009\u62e9\u56fa\u4ef6/);
  for (const protocol of ["xa", "tb", "om"]) {
    await page.locator("#debugProtocol").selectOption(protocol);
    assert.equal(await page.locator("#upgradeTarget").isVisible(), false);
  }
 } finally { await browser.close(); }
});
test('verified serial bridge can execute parameter write and firmware upgrade workflows', async () => {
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
      globalThis.LinkbusSerialBridge = {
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
    await page.goto(pathToFileURL('D:/ChatGPT/485上位机/界面方案D/index.html').href);
    await page.locator('[data-view="debug"]').click();
    await page.locator('#debugProtocol').selectOption('xa');
    await page.evaluate(() => {
      const row = globalThis.LinkbusProtocolLibraryEntries.find(item => item.id === 'XL17');
      Object.assign(row, { productionEnabled: 'true', hardware: '实机已验证', status: 'source-confirmed', difference: '已完成实机验证' });
    });
    await page.getByRole('tab', { name: '参数修改' }).click();
    const parameterInput = page.locator('[data-parameter-id="XL17"]');
    assert.equal(await parameterInput.isEnabled(), true);
    assert.equal(await page.locator('[data-write-parameter="XL17"]').isEnabled(), false);
    await parameterInput.fill('50');
    assert.equal(await page.locator('[data-write-parameter="XL17"]').isEnabled(), true);
    await page.locator('[data-write-parameter="XL17"]').click();
    await page.waitForFunction(() => globalThis.__bridgeCalls.some(call => call.type === 'write'));
    assert.match(await page.locator('[data-write-status="XL17"]').innerText(), /写入成功/);
    await parameterInput.fill('55');
    assert.equal(await page.locator('#parameterApplyButton').isEnabled(), true);
    await page.locator('#parameterApplyButton').click();
    await page.waitForFunction(() => globalThis.__bridgeCalls.filter(call => call.type === 'write').length >= 2);
    assert.match(await page.locator('#parameterExecutionGate').innerText(), /回读验证完成/);

    await page.locator('#debugProtocol').selectOption('om');
    await page.evaluate(() => {
      for (const row of globalThis.LinkbusProtocolLibraryEntries.filter(item => item.protocol === 'om' && /升级|固件|BOOT|擦除|分包|CRC/i.test(`${item.access} ${item.test} ${item.field} ${item.address}`))) {
        Object.assign(row, { productionEnabled: 'true', hardware: '实机已验证', status: 'source-confirmed', difference: '已完成实机验证', version: 'V1.0.2', scale: '1', type: 'verified', address: `verified-${row.id}`, field: `升级阶段 ${row.id}`, test: '升级程序', access: 'W/升级' });
      }
    });
    await page.getByRole('tab', { name: '升级程序' }).click();
    assert.equal(await page.locator('#firmwarePreflightRows li').count() >= 6, true);
    assert.equal(await page.locator('#batchMode').isChecked(), false);
    await page.locator('#firmwareFile').setInputFiles({ name: 'verified.bin', mimeType: 'application/octet-stream', buffer: Buffer.from([1, 2, 3]) });
    await page.waitForFunction(() => document.querySelector('#firmwareFileSummary').textContent.includes('verified.bin'));
    assert.equal(await page.locator('#firmwareStartButton').isEnabled(), true);
    await page.locator('#batchMode').check();
    await page.locator('#batchTargetCount').fill('2');
    await page.locator('#firmwareStartButton').click();
    await page.waitForFunction(() => globalThis.__bridgeCalls.some(call => call.type === 'upgrade'));
    assert.equal(await page.locator('#firmwareProgress').getAttribute('value'), '100');
    assert.match(await page.locator('#firmwareLog').innerText(), /version ok/);
    assert.match(await page.locator('#upgradeDeviceBefore').innerText(), /0x31/);
    assert.match(await page.locator('#upgradeDeviceBefore').innerText(), /1\.0\.0/);
    assert.match(await page.locator('#upgradeDeviceAfter').innerText(), /1\.2\.3/);
    assert.match(await page.locator('#upgradeDeviceAfter').innerText(), /CTRL-01/);
    assert.deepEqual(await page.evaluate(() => globalThis.__bridgeCalls.find(call => call.type === 'upgrade').deviceBefore), {
      manufacturer: 'TEST', manufacturerCode: '0x31', model: 'CTRL-01', serialNumber: 'SN-1', hardware: 'HW-A', firmware: '1.0.0', protocolVersion: 'P1.2', softwareVersion: '1.0.0'
    });
    assert.equal(await page.evaluate(() => {
      const cards = [...document.querySelectorAll('#firmwareDeviceComparison > section')].map(card => card.getBoundingClientRect());
      return Math.abs(cards[0].width - cards[1].width) < 2;
    }), true);
    assert.match(await page.locator('#batchQueue').innerText(), /1号设备/);
    assert.match(await page.locator('#batchQueue').innerText(), /等待更换下一台/);
    assert.equal(await page.locator('#batchNextButton').isEnabled(), true);
    assert.deepEqual(await page.evaluate(() => globalThis.__spoken), ['烧录成功']);

    await page.evaluate(() => {
      globalThis.__deviceNext = true;
      globalThis.LinkbusSerialBridge.upgradeFirmware = async () => {
        const error = new Error('串口等待设备应答超时');
        error.phase = '分包传输';
        error.code = 'DEVICE_TIMEOUT';
        error.recommendation = '检查控制器供电和 A/B 线后重新读取设备状态';
        throw error;
      };
    });
    await page.locator('#batchNextButton').click();
    await page.locator('#batchMode').uncheck();
    await page.locator('#firmwareStartButton').click();
    await page.waitForFunction(() => document.querySelector('#firmwareFailure').hidden === false);
    assert.match(await page.locator('#firmwareFailure').innerText(), /分包传输/);
    assert.match(await page.locator('#firmwareFailure').innerText(), /DEVICE_TIMEOUT/);
    assert.match(await page.locator('#firmwareFailure').innerText(), /检查控制器供电/);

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
