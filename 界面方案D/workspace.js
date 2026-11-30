(function () {
  const { protocols, parseFrame } = globalThis.LinkbusProtocolView;
  const entries = globalThis.LinkbusProtocolLibraryEntries || [];
  const $ = id => document.getElementById(id);
  const families = ['xa', 'tb', 'om', 'aio'];
  const names = { xa: '小安科技', tb: '泰比特', om: '欧米 IoT', aio: '一体机' };
  const read = (key, fallback) => { try { return localStorage.getItem(key) || fallback; } catch { return fallback; } };
  const write = (key, value) => { try { localStorage.setItem(key, value); } catch {} };
  let selected = 1;
  let paused = false;
  let operationTab = 'editor';
  let firmwareFile = null;
  let firmwareIdentityBefore = null;
  let firmwareIdentityAfter = null;
  let firmwareFailure = null;
  let firmwareFileRequest = 0;
  const parameterDrafts = new Map();
  const parameterWriteStatus = new Map();
  const batchRecords = [];
  let batchWaitingForNext = false;
  let lastBatchDeviceKey = '';
  const integratedTargetBaud = { 'vehicle-control': '9600', 'electronic-control': '115200' };
  const dockStates = new Map(['service', 'library', 'report'].map(name => [name, { direction: 'all', paused: false, frozen: [], cutoff: 0, selected: -1 }]));
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  let runtimeContextKey = '';

  function runtimeSession() {
    return globalThis.LinkbusRuntime?.getState?.() || {};
  }

  function sessionProtocol(runtime = runtimeSession()) {
    return families.includes(runtime.protocol) ? runtime.protocol : 'xa';
  }

  function resetWorkspaceContext() {
    firmwareFileRequest++;
    selected = 0;
    parameterDrafts.clear();
    parameterWriteStatus.clear();
    firmwareFile = null;
    firmwareIdentityBefore = null;
    firmwareIdentityAfter = null;
    firmwareFailure = null;
    batchRecords.length = 0;
    batchWaitingForNext = false;
    lastBatchDeviceKey = '';
    $('firmwareFile').value = '';
    $('firmwareFileSummary').textContent = '尚未选择固件文件';
    $('firmwareProgress').value = 0;
    $('firmwareProgressText').textContent = '0%';
    $('firmwareLog').textContent = '等待选择文件并连接真实设备。';
    for (const dock of dockStates.values()) {
      dock.paused = false;
      dock.frozen = [];
      dock.cutoff = 0;
      dock.selected = -1;
    }
  }

  function syncProtocolSelectors(family) {
    const libraryChanged = $('libraryProtocol').value !== family;
    for (const id of ['protocol', 'libraryProtocol', 'debugProtocol', 'serviceProtocol']) {
      if ($(id).value !== family) $(id).value = family;
    }
    if (libraryChanged) $('libraryProtocol').dispatchEvent(new Event('change', { bubbles: true }));
  }

  function reconcileRuntime(runtime) {
    const family = sessionProtocol(runtime);
    const contextKey = `${family}|${runtime.profile || runtime.detectedProfile || ''}|${runtime.connectionGeneration ?? 0}`;
    if (runtimeContextKey && runtimeContextKey !== contextKey) resetWorkspaceContext();
    runtimeContextKey = contextKey;
    syncProtocolSelectors(family);
    renderVisibleWorkspace(runtime);
  }

  function renderVisibleWorkspace(runtime = runtimeSession()) {
    if (!$('debugView').hidden) {
      refreshProfiles(runtime);
      renderDebug(runtime);
      renderOperations();
    }
    if (!$('serviceView').hidden) {
      renderService(runtime);
      renderPageFrameDock('service', runtime);
    }
    if (!$('protocolLibrary').hidden) renderPageFrameDock('library', runtime);
    if (!$('placeholderView').hidden) renderPageFrameDock('report', runtime);
  }

  function setView(view) {
    $('liveView').hidden = view !== 'live';
    $('protocolLibrary').hidden = view !== 'library';
    $('debugView').hidden = view !== 'debug';
    $('serviceView').hidden = view !== 'service';
    $('placeholderView').hidden = view !== 'report';
    document.querySelectorAll('[data-view]').forEach(button => button.classList.toggle('active', button.dataset.view === view));
    if (view === 'debug') { refreshProfiles(); renderDebug(); renderOperations(); }
    if (view === 'service') { renderService(); renderPageFrameDock('service'); }
    if (view === 'library') renderPageFrameDock('library');
    if (view === 'report') renderPageFrameDock('report');
  }

  function refreshProfiles(runtime = runtimeSession()) {
    const family = sessionProtocol(runtime);
    const profiles = [...new Map(entries.filter(row => row.protocol === family).map(row => [row.profileId, row.profile])).entries()];
    $('debugProfile').innerHTML = '<option value="">自动识别中</option>' + profiles.map(([id, label]) => `<option value="${id}">${id} · ${label}</option>`).join('');
    const detected = runtime.protocol === family ? (runtime.detectedProfile || runtime.profile || '') : '';
    $('debugProfile').value = profiles.some(([id]) => id === detected) ? detected : '';
    $('debugDetectedProfile').textContent = detected || '等待真实帧';
  }

  function renderDebug(runtime = runtimeSession()) {
    const family = sessionProtocol(runtime);
    const frames = runtime.protocol === family && Array.isArray(runtime.frames) ? runtime.frames.filter(frame => frame.source === 'device') : [];
    const direction = $('debugDirection').value;
    const shown = frames.map((frame, index) => ({ ...frame, index })).filter(frame => direction === 'all' || frame.dir === direction);
    $('debugFrames').innerHTML = shown.map(frame => `<button class="frame debug-frame ${frame.index === selected ? 'selected' : ''}" data-index="${frame.index}"><time>${frame.time}</time><b class="${frame.dir.toLowerCase()}">${frame.dir}</b><code>${frame.hex}</code><span>${frame.label}</span></button>`).join('') || '<p class="empty">当前筛选条件下没有报文。</p>';
    $('debugFrames').querySelectorAll('.debug-frame').forEach(button => button.addEventListener('click', () => { selected = Number(button.dataset.index); renderDebug(); }));
    if (selected >= frames.length) selected = Math.max(0, frames.length - 1);
    const frame = frames[selected];
    const rows = frame?.rows || [];
    const detected = runtime.detectedProfile || runtime.profile || '';
    $('debugProfileBadge').textContent = detected || '自动识别中';
    $('debugDetectedProfile').textContent = detected || '等待真实帧';
    $('debugParseState').textContent = frame ? `${frame.dir} · ${frame.checksum || '真实采集'}` : '等待真实报文';
    $('debugRawHex').textContent = frame?.hex || '—';
    $('debugParseRows').innerHTML = rows.map(row => `<button class="debug-reg-row" data-query="${row.register}"><code>${row.register}</code><span>${row.type}</span><b>${row.value}</b><small>${row.note}</small></button>`).join('') || '<p class="empty">选择一帧查看解析字段。</p>';
    const query = $('debugSearch').value.trim().toLowerCase();
    const matches = entries.filter(row => row.protocol === family && (!detected || row.profileId === detected) && (!query || Object.values(row).join(' ').toLowerCase().includes(query)));
    $('debugRegistryCount').textContent = `${matches.length} 条字段 · ${detected || '当前协议全部候选'}`;
    $('debugRegistryRows').innerHTML = matches.slice(0, 80).map(row => `<button class="debug-reg-row" data-query="${row.address}"><code>${row.address}</code><span>${row.id}</span><b>${row.field}</b><small>${row.access} · ${row.status === 'source-confirmed' ? '文档确认' : '待实机确认'} · ${row.source}</small></button>`).join('') || '<p class="empty">当前 Profile 没有匹配的字段。</p>';
    document.querySelectorAll('.debug-reg-row').forEach(button => button.addEventListener('dblclick', () => openLibrary(button.dataset.query)));
    if ($('debugAutoScroll').checked && !paused) $('debugFrames').scrollTop = $('debugFrames').scrollHeight;
  }

  function protocolVersionFromDetail(detail = '') {
    return String(detail).match(/(?:^|\s|·)(V[\d.]+)/i)?.[1] || '';
  }

  function identityItems(runtime, family) {
    const values = runtime.deviceState?.values || {};
    const device = runtime.device || runtime.identity || runtime.deviceIdentity || {};
    const value = key => values[key]?.value || device[key] || '';
    const protocolVersion = family === 'tb' ? protocolVersionFromDetail(protocols[family].detail) : value('protocolVersion');
    const model = family === 'tb' && (value('hardwareModel') || value('customerModel'))
      ? `硬件 ${value('hardwareModel') || '未读取'} · 客户 ${value('customerModel') || '未读取'}`
      : value('model');
    const items = [
      { key: 'protocolVersion', label: '协议版本', value: protocolVersion, meta: family === 'tb' ? `当前协议库 · ${protocols[family].detail}` : values.protocolVersion ? `${values.protocolVersion.register} · ${values.protocolVersion.type}` : '当前设备响应' },
      { key: 'manufacturer', label: '厂商', value: value('manufacturer'), meta: values.manufacturer ? `${values.manufacturer.register} · ${values.manufacturer.type}` : '当前设备身份' },
      { key: 'model', label: '型号', value: model, meta: family === 'tb' ? `0xA015 · 原始值 ${value('model') || '未读取'}` : values.model ? `${values.model.register} · ${values.model.type}` : '当前设备身份' },
      { key: 'softwareVersion', label: '软件版本', value: value('softwareVersion') || device.firmwareVersion || device.firmware || '', meta: values.softwareVersion ? `${values.softwareVersion.register} · ${values.softwareVersion.type}` : '当前设备响应' },
    ];
    return items.filter(item => item.value);
  }

  function renderService(runtime = runtimeSession()) {
    const family = sessionProtocol(runtime);
    const frame = runtime.latestFrame?.source === 'device' ? runtime.latestFrame : null;
    const rows = Array.isArray(runtime.deviceState?.rows) ? runtime.deviceState.rows : [];
    const profile = runtime.detectedProfile || runtime.profile || '';
    const definitions = entries.filter(row => row.protocol === family && (!profile || row.profileId === profile));
    const unknown = rows.filter(row => /不支持|未定义|未知/.test(`${row.value} ${row.note}`));
    const runtimeFrames = runtime.protocol === family && Array.isArray(runtime.frames)
      ? runtime.frames.filter(item => item.source === 'device')
      : [];
    const faultState = globalThis.LinkbusFaultUiModel.buildFaultState({ entries, protocol: family, profile, frames: runtimeFrames });
    const identities = identityItems(runtime, family);
    const identitySemantics = new Set(['protocolVersion', 'manufacturer', 'manufacturerCode', 'model', 'hardwareModel', 'customerModel', 'softwareVersion']);
    const valueRows = rows.filter(row => !identitySemantics.has(row.semantic) && !/故障|fault/i.test(`${row.field} ${row.register} ${row.note}`));
    $('serviceSummary').innerHTML = `<div class="service-status"><b class="${frame ? 'status-ok' : ''}">${frame ? '已汇总真实设备响应' : '协议库诊断视图'}</b><span>${names[family]} · ${protocols[family].detail}</span><small>${frame ? `${frame.time} · 真实设备数据` : `${definitions.length} 条当前协议定义`}</small></div><div class="service-summary-stat"><strong>${faultState.activeCount}</strong><span>当前故障项</span></div><div class="service-summary-stat"><strong>${unknown.length}</strong><span>不支持 / 未定义</span></div><div class="service-summary-stat"><strong>${faultState.items.length}</strong><span>协议故障项</span></div>`;
    $('serviceValues').innerHTML = identities.map(item => `<article class="service-value-capsule identity-value"><span>${escapeHtml(item.label)}</span><b>${escapeHtml(item.value)}</b><small>${escapeHtml(item.meta)}</small></article>`).join('') + valueRows.map(row => `<article class="service-value-capsule"><span>${escapeHtml(row.field || row.note)}</span><b>${escapeHtml(row.value)}</b><small>${escapeHtml(row.register)} · ${escapeHtml(row.type)}</small></article>`).join('');
    $('serviceFindings').innerHTML = faultState.items.map(item => `<article class="fault-capsule ${item.active ? 'active-fault' : ''}" data-fault-key="${escapeHtml(item.key)}"><header><span class="fault-lamp"></span><b>${escapeHtml(item.name)}</b><strong>${item.active ? escapeHtml(item.value) : '正常'}</strong></header>${item.active ? `<div class="fault-frame"><span>故障帧</span><code>${escapeHtml(item.frameHex || '—')}</code></div>` : `<small>${escapeHtml(item.source)}</small>`}</article>`).join('') || '<div class="fault-empty"><b>当前协议没有可追溯的故障定义</b><span>不推测协议库未定义的问题。</span></div>';
  }

  function openLibrary(query, profile) {
    setView('library');
    $('libraryProtocol').value = $('protocol').value;
    $('libraryProtocol').dispatchEvent(new Event('change', { bubbles: true }));
    if (profile) $('libraryProfile').value = profile;
    $('librarySearch').value = query;
    $('librarySearch').dispatchEvent(new Event('input', { bubbles: true }));
  }

  function executionReasons(row) {
    const reasons = [];
    if (row.productionEnabled !== 'true') reasons.push('生产执行未授权');
    if (row.status !== 'source-confirmed') reasons.push(row.status === 'unsupported' ? '协议资料未定义' : '待实机验证');
    if (row.hardware !== '实机已验证') reasons.push('未完成实机验证');
    const detail = `${row.address} ${row.type} ${row.scale} ${row.version} ${row.difference}`;
    if (/待|矛盾|未定义|未给|不能|候选|缺/.test(detail)) reasons.push('资料存在缺项或版本边界待核');
    if (/动力|升级|复位|锁|擦除|BOOT/i.test(`${row.access} ${row.field} ${row.test}`)) reasons.push('高风险控制动作');
    return [...new Set(reasons)];
  }

  function executionBlockers(row) {
    return executionReasons(row).filter(reason => reason !== '高风险控制动作');
  }

  function serialGate() {
    const state = globalThis.LinkbusRuntime?.getState?.() || {};
    const family = sessionProtocol(state);
    const profile = $('debugProfile').value || state.detectedProfile || state.profile || '';
    const protocolMatched = state.protocol === family;
    return {
      bridge: state.hardware || null,
      available: state.hostAvailable === true,
      connected: state.connected === true,
      identityMatched: state.connected === true && protocolMatched && !!profile,
      device: protocolMatched ? state.device || null : null,
      runtime: state
    };
  }

  function isWriteDefinition(row) {
    return /(^|\/)W|RW|写|修改|设置/.test(`${row.access} ${row.test} ${row.field}`);
  }

  function parameterClassification(row) {
    if (!isWriteDefinition(row)) return { key: 'not-needed', label: '无需修改', reasons: ['协议定义为只读或状态字段'] };
    const reasons = executionBlockers(row);
    if (reasons.length) return { key: 'blocked', label: '暂不可修改', reasons };
    return { key: 'editable', label: '可修改', reasons: ['协议和验证台账已放行'] };
  }

  function currentParameterValue(row) {
    const runtime = runtimeSession();
    const parsed = runtime.deviceState?.rows || [];
    if (!parsed.length) return '未读取';
    const definitionText = `${row.field} ${row.test}`;
    const semanticPatterns = [/协议版本/, /软件版本|固件版本/, /电压/, /电流/, /速度|转速/, /温度/, /故障/, /载人|载重/, /电量|SOC/, /型号|设备类型/, /厂商/];
    const semantic = semanticPatterns.find(pattern => pattern.test(definitionText));
    if (semantic) {
      const match = parsed.find(item => semantic.test(`${item.note} ${item.register}`));
      if (match) return match.value;
    }
    const address = row.address.toLowerCase();
    const addressMatch = parsed.find(item => {
      const register = item.register.toLowerCase();
      return address === register || address.startsWith(`${register} `) || address.startsWith(`${register}.`);
    });
    return addressMatch?.value || '未读取';
  }

  function renderParameterEditor() {
    const family = sessionProtocol();
    const profile = $('debugProfile').value;
    const rows = entries.filter(row => row.protocol === family && (!profile || row.profileId === profile) && !/升级|固件|BOOT|擦除|分包/i.test(`${row.access} ${row.test} ${row.field}`));
    const classified = rows.map(row => ({ row, classification: parameterClassification(row) }));
    const counts = key => classified.filter(item => item.classification.key === key).length;
    const gate = serialGate();
    const gateReasons = [];
    if (!gate.available) gateReasons.push('当前未运行桌面串口宿主');
    if (!gate.connected) gateReasons.push('真实设备尚未连接');
    if (!gate.identityMatched) gateReasons.push('设备身份与当前协议/Profile 尚未匹配');
    if (!counts('editable')) gateReasons.push('当前没有完成实机验证和生产放行的参数');
    if (typeof gate.bridge?.writeParameters !== 'function') gateReasons.push('当前桌面宿主未提供已验证的参数写入器');
    $('parameterEditorSummary').innerHTML = `<div><strong>${counts('editable')}</strong><span>可修改</span></div><div><strong>${counts('blocked')}</strong><span>暂不可修改</span></div><div><strong>${counts('not-needed')}</strong><span>无需修改</span></div>`;
    $('parameterExecutionGate').innerHTML = `<b>${gateReasons.length ? '执行门禁未通过' : '执行条件已满足'}</b><span>${gateReasons.join('；') || `已连接 ${gate.device?.model || '设备'}，写入后必须回读验证。`}</span>`;
    $('parameterExecutionGate').classList.toggle('gate-ready', gateReasons.length === 0);
    $('parameterEditorRows').innerHTML = classified.map(({ row, classification }) => {
      const enabled = classification.key === 'editable' && gateReasons.length === 0;
      const draft = parameterDrafts.get(row.id) || '';
      const writeState = parameterWriteStatus.get(row.id) || { state: 'idle', text: enabled ? '等待修改值' : '不可执行' };
      return `<tr class="parameter-editor-row ${classification.key}"><td><b>${row.field}</b><code>${row.address}</code></td><td><span class="classification ${classification.key}">${classification.label}</span></td><td>${currentParameterValue(row)}</td><td><input data-parameter-id="${row.id}" value="${draft}" ${enabled ? '' : 'disabled'} aria-label="${row.field}目标值"></td><td>${row.unit}<small>${row.scale}</small></td><td><button class="secondary parameter-write-button" data-write-parameter="${row.id}" ${enabled && draft ? '' : 'disabled'}>写入</button><small class="write-status ${writeState.state}" data-write-status="${row.id}">${writeState.text}</small></td><td>${row.source}<small>${classification.reasons.join('；')}</small></td></tr>`;
    }).join('');
    $('parameterEditorRows').querySelectorAll('input[data-parameter-id]').forEach(input => input.addEventListener('input', () => {
      parameterDrafts.set(input.dataset.parameterId, input.value.trim());
      parameterWriteStatus.set(input.dataset.parameterId, { state: 'idle', text: input.value.trim() ? '待写入' : '等待修改值' });
      const drafts = [...parameterDrafts].filter(([, value]) => value).map(([definitionId, value]) => ({ definitionId, value }));
      globalThis.LinkbusRuntime?.publish?.({ parameterDraft: drafts.at(-1) || null, parameterDrafts: drafts });
      renderParameterEditor();
    }));
    $('parameterEditorRows').querySelectorAll('[data-write-parameter]').forEach(button => button.addEventListener('click', () => writeSingleParameter(button.dataset.writeParameter)));
    updateParameterApplyState();
  }

  function updateParameterApplyState() {
    const gate = serialGate();
    const hasDraft = [...parameterDrafts.values()].some(Boolean);
    $('parameterApplyButton').disabled = !(gate.available && gate.connected && gate.identityMatched && typeof gate.bridge?.writeParameters === 'function' && hasDraft);
  }

  function upgradeDefinitions() {
    const family = sessionProtocol();
    const profile = $('debugProfile').value;
    const definitions = entries.filter(row => row.protocol === family && (!profile || row.profileId === profile) && /升级|固件|BOOT|擦除|分包|CRC/i.test([row.access, row.test, row.field, row.address].join(' ')));
    if (family !== 'aio') return definitions;
    const target = $('upgradeTarget').value;
    return target ? definitions.filter(row => row.upgradeTarget === target) : [];
  }

  function firmwarePreflight(definitions, gate) {
    const state = gate.runtime || {};
    const definitionReady = definitions.length > 0 && definitions.every(row => executionBlockers(row).length === 0);
    return [
      { label: '固件文件完整性', pass: !!firmwareFile, detail: firmwareFile ? `${firmwareFile.name} · ${firmwareFile.size} B` : '未选择文件' },
      { label: '真实串口通信', pass: gate.available && gate.connected, detail: gate.connected ? '通信已连接' : '未连接真实设备' },
      { label: '设备身份匹配', pass: gate.identityMatched, detail: gate.identityMatched ? `${state.device?.manufacturer || ''} ${state.device?.model || ''}`.trim() || '身份已匹配' : '厂商/型号/硬件/Profile 未匹配' },
      { label: '升级协议完整性', pass: definitionReady, detail: definitionReady ? `${definitions.length} 项定义已放行` : '存在缺项、未验证或未放行定义' },
      { label: '设备供电与运行状态', pass: state.powerStable === true && state.upgradeAllowed === true, detail: state.powerStable === true && state.upgradeAllowed === true ? '供电稳定且设备允许升级' : '宿主未确认供电稳定或升级许可' },
      ...($('protocol').value === 'aio' ? [{ label: '升级目标身份', pass: !!$('upgradeTarget').value && state.upgradeTarget === $('upgradeTarget').value, detail: !!$('upgradeTarget').value && state.upgradeTarget === $('upgradeTarget').value ? '宿主已确认所选升级目标' : '宿主尚未确认车控/电控目标身份' }] : []),
      { label: '升级后重连与版本回读', pass: typeof gate.bridge?.upgradeFirmware === 'function', detail: typeof gate.bridge?.upgradeFirmware === 'function' ? '桌面宿主支持升级和验证回调' : '桌面宿主未实现已验证升级接口' }
    ];
  }

  function ensureFirmwareResultPanels() {
    let comparison = $('firmwareDeviceComparison');
    if (!comparison) {
      comparison = document.createElement('section');
      comparison.id = 'firmwareDeviceComparison';
      comparison.className = 'firmware-device-comparison';
      comparison.setAttribute('aria-label', '升级前后设备信息');
      comparison.innerHTML = '<section><h3>升级前设备信息</h3><dl id="upgradeDeviceBefore"></dl></section><section><h3>升级后设备信息</h3><dl id="upgradeDeviceAfter"></dl></section>';
      $('firmwareExecutionGate').after(comparison);
    }
    let failure = $('firmwareFailure');
    if (!failure) {
      failure = document.createElement('section');
      failure.id = 'firmwareFailure';
      failure.className = 'firmware-failure';
      failure.setAttribute('role', 'alert');
      failure.hidden = true;
      failure.innerHTML = '<b>升级失败诊断</b><dl><div><dt>失败阶段</dt><dd data-failure-phase></dd></div><div><dt>错误代码</dt><dd data-failure-code></dd></div><div><dt>原因</dt><dd data-failure-reason></dd></div><div><dt>建议处理</dt><dd data-failure-action></dd></div></dl>';
      $('firmwareLog').after(failure);
    }
  }

  function renderDeviceIdentity(targetId, device, placeholder) {
    const target = $(targetId);
    const values = [
      ['协议版本', device?.protocolVersion || device?.protocol || '未读取'],
      ['厂商', device?.manufacturer || '未读取'],
      ['厂商代码', device?.manufacturerCode || device?.vendorCode || '未读取'],
      ['型号', device?.model || '未读取'],
      ['硬件版本', device?.hardware || device?.hardwareVersion || '未读取'],
      ['软件版本', device?.softwareVersion || device?.firmware || device?.firmwareVersion || '未读取'],
      ['设备序列号', device?.serialNumber || device?.sn || device?.id || '未读取']
    ];
    target.replaceChildren(...values.map(([label, value]) => {
      const row = document.createElement('div');
      const term = document.createElement('dt');
      const description = document.createElement('dd');
      term.textContent = label;
      description.textContent = value;
      row.append(term, description);
      return row;
    }));
    target.closest('section').dataset.empty = String(!device);
    target.closest('section').setAttribute('aria-label', `${targetId === 'upgradeDeviceBefore' ? '升级前' : '升级后'}设备信息${device ? '' : `，${placeholder}`}`);
  }

  function firmwareFailureDetails(error) {
    const code = error?.code || 'UNKNOWN_ERROR';
    const phase = error?.phase || '升级通信';
    const known = {
      DEVICE_TIMEOUT: '设备未在规定时间内应答。检查控制器供电、串口连接和 A/B 线后重新读取设备状态。',
      DISCONNECTED: '升级过程中通信连接中断。保持设备供电，重新连接后先读取设备身份和版本，再按协议恢复。',
      VERIFY_MISMATCH: '升级后的版本回读与目标版本不一致。不要重复擦写，先重新读取设备状态并核对固件兼容性。',
      CHECKSUM_ERROR: '固件或传输校验失败。重新核对文件完整性、协议定义和链路质量。',
      INCOMPATIBLE_FIRMWARE: '固件与当前厂商、型号、硬件版本或 Profile 不匹配。停止升级并确认固件适用范围。'
    };
    return {
      phase,
      code,
      reason: error?.message || '未返回具体错误信息。',
      recommendation: error?.recommendation || known[code] || '保留设备供电并导出日志，检查串口连接、设备身份、固件文件及协议定义后再重试。'
    };
  }

  function renderFirmwareUpgrade() {
    ensureFirmwareResultPanels();
    const definitions = upgradeDefinitions();
    const family = $('protocol').value;
    const target = $('upgradeTarget').value;
    const requiredBaud = integratedTargetBaud[target] || '';
    $('upgradeTargetWrap').hidden = family !== 'aio';
    $('upgradeBaud').hidden = family !== 'aio';
    if (requiredBaud) $('upgradeBaud').value = requiredBaud;
    $('upgradeTargetNotice').textContent = family !== 'aio' ? '' : !target ? '请选择车控或电控升级目标。' : definitions.length ? `${target === 'vehicle-control' ? '车控' : '电控'}升级固定使用 ${requiredBaud} 波特率；当前协议库提供专用定义，仍需通过全部安全门禁。` : `${target === 'vehicle-control' ? '车控' : '电控'}升级固定使用 ${requiredBaud} 波特率；协议库尚无专用升级映射，升级保持禁用。`;
    const gate = serialGate();
    if (!firmwareIdentityBefore) firmwareIdentityBefore = gate.device ? { ...gate.device } : null;
    renderDeviceIdentity('upgradeDeviceBefore', firmwareIdentityBefore, '等待读取控制器');
    renderDeviceIdentity('upgradeDeviceAfter', firmwareIdentityAfter, '升级完成并回读身份后显示');
    $('firmwareFailure').hidden = !firmwareFailure;
    if (firmwareFailure) {
      $('firmwareFailure').querySelector('[data-failure-phase]').textContent = firmwareFailure.phase;
      $('firmwareFailure').querySelector('[data-failure-code]').textContent = firmwareFailure.code;
      $('firmwareFailure').querySelector('[data-failure-reason]').textContent = firmwareFailure.reason;
      $('firmwareFailure').querySelector('[data-failure-action]').textContent = firmwareFailure.recommendation;
    }
    const definitionBlockers = [...new Set(definitions.flatMap(executionBlockers))];
    const preflight = firmwarePreflight(definitions, gate);
    const blockers = [];
    if (family === 'om') blockers.push('欧米升级暂不实施');
    if (!firmwareFile) blockers.push('尚未选择升级文件');
    if (!gate.available) blockers.push('当前未运行桌面串口宿主');
    if (!gate.connected) blockers.push('真实设备尚未连接');
    if (!gate.identityMatched) blockers.push('设备身份与当前协议/Profile 尚未匹配');
    if (!definitions.length) blockers.push(family === 'aio' ? '所选升级目标尚无专用协议定义，升级保持禁用' : '当前协议没有可追溯升级定义');
    blockers.push(...definitionBlockers.map(reason => `升级定义：${reason}`));
    if (!preflight.every(item => item.pass)) blockers.push('升级前检查未全部通过');
    $('firmwareExecutionGate').innerHTML = `<b>${blockers.length ? '升级门禁未通过' : '升级条件已满足'}</b><span>${blockers.join('；') || '文件、通信、身份与升级定义均已通过检查。'}</span>`;
    $('firmwareExecutionGate').classList.toggle('gate-ready', blockers.length === 0);
    $('firmwareDefinitionRows').innerHTML = definitions.map(row => { const blockers = executionBlockers(row); return `<tr><td><b>${row.field}</b><small>${row.id}</small></td><td><code>${row.address}</code></td><td>${row.type}<small>${row.scale}</small></td><td><span class="classification ${blockers.length ? 'blocked' : 'editable'}">${blockers.length ? '未放行' : '已放行'}</span><small>${blockers.join('；') || `${row.source} · 高风险操作需二次确认`}</small></td></tr>`; }).join('') || '<tr><td colspan="4">没有升级协议定义。</td></tr>';
    const steps = ['选择并校验固件文件', '连接设备并读取身份', '核对协议/Profile 与固件兼容性', '进入升级/BOOT 并确认应答', '擦除、分包传输、重试与进度监控', '整包校验、运行 APP、回读版本'];
    $('firmwareSteps').innerHTML = steps.map((step, index) => `<li><b>${index + 1}</b><span>${step}</span><em>${index === 0 && firmwareFile ? '已完成' : '待执行'}</em></li>`).join('');
    $('firmwarePreflightRows').innerHTML = preflight.map(item => `<li class="${item.pass ? 'pass' : 'fail'}"><span>${item.pass ? '通过' : '阻断'}</span><b>${item.label}</b><small>${item.detail}</small></li>`).join('');
    $('preflightResult').textContent = preflight.every(item => item.pass) ? '全部通过' : `${preflight.filter(item => !item.pass).length} 项未通过`;
    $('firmwareStartButton').disabled = family === 'om' || blockers.length > 0 || batchWaitingForNext;
    $('batchNextButton').disabled = !batchWaitingForNext;
    renderBatchQueue();
  }

  async function inspectFirmwareFile(file) {
    const request = ++firmwareFileRequest;
    const runtime = runtimeSession();
    const contextKey = `${sessionProtocol(runtime)}|${runtime.profile || runtime.detectedProfile || ''}|${runtime.connectionGeneration ?? 0}`;
    firmwareFile = file || null;
    if (!file) {
      globalThis.LinkbusRuntime?.publish?.({ upgradeDraft: null, upgradeDrafts: [] });
      $('firmwareFileSummary').textContent = '尚未选择固件文件';
      renderFirmwareUpgrade();
      return;
    }
    const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    const currentRuntime = runtimeSession();
    const currentContextKey = `${sessionProtocol(currentRuntime)}|${currentRuntime.profile || currentRuntime.detectedProfile || ''}|${currentRuntime.connectionGeneration ?? 0}`;
    if (request !== firmwareFileRequest || firmwareFile !== file || contextKey !== currentContextKey) return;
    const sha256 = [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, '0')).join('');
    const draft = { fileName: file.name, size: file.size, sha256 };
    globalThis.LinkbusRuntime?.publish?.({ upgradeDraft: draft, upgradeDrafts: [draft] });
    $('firmwareFileSummary').innerHTML = `<b>${file.name}</b><span>${file.size} B · SHA-256 ${sha256.slice(0, 16)}…</span>`;
    renderFirmwareUpgrade();
  }

  async function executeParameterChanges(changes) {
    const gate = serialGate();
    if (!gate.available || !gate.connected || !gate.identityMatched || typeof gate.bridge?.writeParameters !== 'function' || !changes.length) throw new Error('真实通信、设备身份或已验证写入器未就绪');
    return gate.bridge.writeParameters({ protocol: $('protocol').value, profile: $('debugProfile').value, changes, verifyReadback: true });
  }

  async function writeSingleParameter(id) {
    const row = entries.find(item => item.id === id);
    const value = parameterDrafts.get(id);
    if (!row || !value || parameterClassification(row).key !== 'editable') return;
    if (!confirm(`确认写入“${row.field}”目标值 ${value}？写入后将读取设备实际值进行验证。`)) return;
    parameterWriteStatus.set(id, { state: 'writing', text: '正在写入…' });
    renderParameterEditor();
    try {
      const result = await executeParameterChanges([{ definition: row, value }]);
      if (!result?.verified) throw new Error(result?.message || '回读值与目标值不一致');
      parameterDrafts.delete(id);
      parameterWriteStatus.set(id, { state: 'success', text: `写入成功 · ${result.message || '回读一致'}` });
    } catch (error) {
      parameterWriteStatus.set(id, { state: 'error', text: `写入失败 · ${error.message}` });
    }
    renderParameterEditor();
  }

  async function applyParameterChanges() {
    const gate = serialGate();
    if (!gate.available || !gate.connected || !gate.identityMatched) return renderParameterEditor();
    const family = $('protocol').value;
    const profile = $('debugProfile').value;
    const changes = entries.filter(row => row.protocol === family && (!profile || row.profileId === profile) && parameterClassification(row).key === 'editable' && parameterDrafts.get(row.id)).map(row => ({ definition: row, value: parameterDrafts.get(row.id) }));
    if (!changes.length) return;
    if (!confirm(`确认向 ${names[family]} · ${profile} 写入 ${changes.length} 项参数？写入后将执行回读验证。`)) return;
    $('parameterApplyButton').disabled = true;
    $('parameterExecutionGate').innerHTML = '<b>正在执行</b><span>写入参数并等待设备回读验证。</span>';
    try {
      for (const change of changes) parameterWriteStatus.set(change.definition.id, { state: 'writing', text: '正在写入…' });
      const result = await executeParameterChanges(changes);
      if (!result?.verified) throw new Error(result?.message || '设备未返回一致的回读值');
      for (const change of changes) parameterWriteStatus.set(change.definition.id, { state: 'success', text: '写入成功 · 回读一致' });
      parameterDrafts.clear();
      renderParameterEditor();
      $('parameterExecutionGate').innerHTML = `<b>写入并回读验证完成</b><span>${result.message || '设备返回值与目标值一致。'}</span>`;
      $('parameterExecutionGate').classList.add('gate-ready');
    } catch (error) {
      $('parameterExecutionGate').innerHTML = `<b>写入失败</b><span>${error.message}</span>`;
      $('parameterExecutionGate').classList.remove('gate-ready');
    }
    updateParameterApplyState();
  }

  function speakResult(text) {
    if (!$('upgradeVoice').checked) return;
    if (globalThis.speechSynthesis && globalThis.SpeechSynthesisUtterance) {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'zh-CN';
      globalThis.speechSynthesis.cancel();
      globalThis.speechSynthesis.speak(utterance);
    }
  }

  function deviceKey(device = {}) {
    return device.serialNumber || device.sn || device.id || `${device.manufacturer || ''}|${device.model || ''}|${device.hardware || ''}`;
  }

  function renderBatchQueue() {
    $('batchQueue').innerHTML = batchRecords.length ? batchRecords.map((record, index) => `<div class="batch-record ${record.status}"><b>${index + 1}号设备</b><span>${record.device}</span><strong>${record.result}</strong><small>${record.time} · ${record.detail}</small></div>`).join('') : '<p class="empty">尚未开始批量烧录。</p>';
    $('batchNextButton').disabled = !batchWaitingForNext;
  }

  function exportBatchRecords() {
    const text = ['序号,设备,结果,时间,详情', ...batchRecords.map((record, index) => [index + 1, record.device, record.result, record.time, record.detail].map(value => `"${String(value).replaceAll('"', '""')}"`).join(','))].join('\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['\ufeff' + text], { type: 'text/csv;charset=utf-8' }));
    link.download = `LINKBUS-batch-upgrade-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  async function startFirmwareUpgrade() {
    const gate = serialGate();
    const definitions = upgradeDefinitions();
    if ($('protocol').value === 'om' || !firmwareFile || !gate.available || !gate.connected || !gate.identityMatched || definitions.some(row => executionBlockers(row).length)) return renderFirmwareUpgrade();
    const targetLabel = $('protocol').value === 'aio' ? $('upgradeTarget').selectedOptions[0]?.textContent : '';
    if (!confirm(`确认升级 ${names[$('protocol').value]} · ${$('debugProfile').value}${targetLabel ? ` · ${targetLabel}` : ''}？升级期间不得断电或断开通信。`)) return;
    firmwareIdentityBefore = gate.device ? { ...gate.device } : null;
    firmwareIdentityAfter = null;
    firmwareFailure = null;
    $('firmwareFailure').hidden = true;
    renderDeviceIdentity('upgradeDeviceBefore', firmwareIdentityBefore, '等待读取控制器');
    renderDeviceIdentity('upgradeDeviceAfter', null, '升级完成并回读身份后显示');
    $('firmwareStartButton').disabled = true;
    $('firmwareProgress').value = 0;
    $('firmwareProgressText').textContent = '0%';
    $('firmwareLog').textContent = '正在读取设备身份并准备升级…';
    try {
      const result = await gate.bridge.upgradeFirmware({
        protocol: $('protocol').value,
        profile: $('debugProfile').value,
        target: $('protocol').value === 'aio' ? $('upgradeTarget').value : undefined,
        file: firmwareFile,
        deviceBefore: firmwareIdentityBefore,
        definitions,
        onProgress: update => {
          const value = Math.max(0, Math.min(100, Number(update.percent) || 0));
          $('firmwareProgress').value = value;
          $('firmwareProgressText').textContent = `${value}%`;
          $('firmwareLog').textContent = update.message || `升级进度 ${value}%`;
        }
      });
      if (!result?.verified) throw new Error(result?.message || '升级完成后版本回读验证失败');
      firmwareIdentityAfter = result.deviceAfter || gate.bridge.getState()?.device || null;
      $('firmwareProgress').value = 100;
      $('firmwareProgressText').textContent = '100%';
      $('firmwareLog').textContent = result.message || '升级完成，设备版本回读验证通过。';
      speakResult('烧录成功');
      if ($('batchMode').checked) {
        const state = gate.bridge.getState();
        lastBatchDeviceKey = deviceKey(state.device);
        batchRecords.push({ status: 'success', device: `${state.device?.manufacturer || ''} ${state.device?.model || '当前设备'}`.trim(), result: '烧录成功', time: new Date().toLocaleString(), detail: result.message || '版本回读验证通过' });
        const target = Math.max(1, Number($('batchTargetCount').value) || 1);
        batchWaitingForNext = batchRecords.length < target;
        if (batchWaitingForNext) {
          batchRecords[batchRecords.length - 1].detail += '；等待更换下一台';
          $('firmwareLog').textContent += '；等待更换下一台控制器。';
        }
      }
    } catch (error) {
      firmwareFailure = firmwareFailureDetails(error);
      $('firmwareLog').textContent = `升级失败：${error?.message || String(error)}`;
      speakResult('烧录失败，请检查设备');
      if ($('batchMode').checked) batchRecords.push({ status: 'error', device: gate.device?.model || '当前设备', result: '烧录失败', time: new Date().toLocaleString(), detail: `${firmwareFailure.phase} · ${firmwareFailure.code} · ${firmwareFailure.reason}；建议：${firmwareFailure.recommendation}` });
    }
    renderFirmwareUpgrade();
  }

  function prepareNextBatchDevice() {
    const gate = serialGate();
    const nextKey = deviceKey(gate.device);
    if (!gate.connected || !gate.identityMatched) {
      firmwareFailure = firmwareFailureDetails(Object.assign(new Error('下一台设备尚未完成通信和身份识别。'), { code: 'DEVICE_DISCONNECTED', phase: '更换设备检查', recommendation: '连接新控制器，重新读取设备身份、协议/Profile 和软件版本。' }));
      $('firmwareLog').textContent = '下一台设备尚未完成通信和身份识别。';
      return renderFirmwareUpgrade();
    }
    if (lastBatchDeviceKey && nextKey === lastBatchDeviceKey) {
      firmwareFailure = firmwareFailureDetails(Object.assign(new Error('检测到仍是上一台控制器。'), { code: 'DUPLICATE_DEVICE', phase: '批量设备检查', recommendation: '更换为新的控制器后重新检测；不要对同一设备重复计入批量任务。' }));
      $('firmwareLog').textContent = '检测到仍是上一台控制器，请更换设备后重新检测。';
      return renderFirmwareUpgrade();
    }
    batchWaitingForNext = false;
    firmwareFailure = null;
    firmwareIdentityBefore = { ...gate.device };
    firmwareIdentityAfter = null;
    $('firmwareProgress').value = 0;
    $('firmwareProgressText').textContent = '0%';
    $('firmwareLog').textContent = '请更换控制器，正在重新检测通信和设备身份。';
    renderFirmwareUpgrade();
  }

  function renderOperations() {
    $('parameterEditorPanel').hidden = operationTab !== 'editor';
    $('firmwareUpgradePanel').hidden = operationTab !== 'firmware';
    $('parameterEditorTab').classList.toggle('selected', operationTab === 'editor');
    $('firmwareUpgradeTab').classList.toggle('selected', operationTab === 'firmware');
    $('parameterEditorTab').setAttribute('aria-selected', String(operationTab === 'editor'));
    $('firmwareUpgradeTab').setAttribute('aria-selected', String(operationTab === 'firmware'));
    renderParameterEditor();
    renderFirmwareUpgrade();
  }

  function exportDockFrames(name, dockFrames) {
    const quote = value => `"${String(value ?? '').replaceAll('"', '""')}"`;
    const rows = [['Time', 'Direction', 'Protocol', 'HEX', 'Checksum'], ...dockFrames.map(frame => [frame.time, frame.dir, frame.protocol, frame.hex, frame.checksum])];
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(row => row.map(quote).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    link.download = `LINKBUS-${name}-${$('protocol').value}-frames.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  function renderPageFrameDock(name, runtime = runtimeSession()) {
    const root = $(`${name}FrameDock`);
    if (!root) return;
    const dock = dockStates.get(name);
    const liveFrames = Array.isArray(runtime.frames) ? runtime.frames.filter(frame => !frame.hidden && frame.ts >= dock.cutoff) : [];
    const sourceFrames = dock.paused ? dock.frozen : liveFrames;
    const filtered = sourceFrames.filter(frame => dock.direction === 'all' || frame.dir === dock.direction);
    if (dock.selected < 0 || dock.selected >= filtered.length) dock.selected = Math.max(0, filtered.length - 1);
    const selectedFrame = filtered[dock.selected] || null;
    root.innerHTML = `<header><div><span>PAGE FRAME STREAM</span><h2>报文读取与解析</h2></div><div class="page-frame-actions"><select data-dock-direction aria-label="报文方向"><option value="all">全部</option><option value="TX">TX</option><option value="RX">RX</option></select><button data-dock-pause>${dock.paused ? '继续' : '暂停'}</button><button data-dock-export>导出</button><button data-dock-clear>清空</button></div></header><div class="page-frame-grid"><section class="page-frame-list">${filtered.map((frame, index) => `<button class="page-frame-row ${index === dock.selected ? 'selected' : ''}" data-dock-frame="${index}"><time>${escapeHtml(frame.time)}</time><b class="${frame.dir.toLowerCase()}">${escapeHtml(frame.dir)}</b><code>${escapeHtml(frame.hex)}</code></button>`).join('') || '<p class="empty">当前协议暂无报文记录。</p>'}</section><section class="page-parse-list">${selectedFrame?.rows?.length ? selectedFrame.rows.map(row => `<div><code>${escapeHtml(row.register)}</code><span>${escapeHtml(row.type)}</span><b>${escapeHtml(row.value)}</b><small>${escapeHtml(row.note)}</small></div>`).join('') : `<p class="empty">${escapeHtml(selectedFrame?.notice || '选择报文后显示协议解析结果。')}</p>`}</section></div>`;
    filtered.forEach((frame, index) => {
      if (frame.source === 'import') root.querySelector(`[data-dock-frame="${index}"]`)?.insertAdjacentHTML('beforeend', '<span class="frame-source">导入</span>');
    });
    root.querySelector('[data-dock-direction]').value = dock.direction;
    root.querySelector('[data-dock-direction]').addEventListener('change', event => { dock.direction = event.target.value; dock.selected = -1; renderPageFrameDock(name); });
    root.querySelector('[data-dock-pause]').addEventListener('click', () => { dock.paused = !dock.paused; dock.frozen = dock.paused ? liveFrames.slice() : []; renderPageFrameDock(name); });
    root.querySelector('[data-dock-export]').addEventListener('click', () => exportDockFrames(name, filtered));
    root.querySelector('[data-dock-clear]').addEventListener('click', () => { dock.cutoff = Math.max(Date.now(), ...liveFrames.map(frame => Number(frame.ts) + 1)); dock.frozen = []; dock.selected = -1; renderPageFrameDock(name); });
    root.querySelectorAll('[data-dock-frame]').forEach(button => button.addEventListener('click', () => { dock.selected = Number(button.dataset.dockFrame); renderPageFrameDock(name); }));
    root.querySelectorAll('.page-frame-list,.page-parse-list').forEach(panel => panel.addEventListener('dblclick', () => root.classList.toggle('expanded')));
    if (!dock.paused) requestAnimationFrame(() => root.querySelectorAll('.page-frame-list,.page-parse-list').forEach(panel => { panel.scrollTop = panel.scrollHeight; }));
  }

  function syncProtocol(family) {
    if (!families.includes(family)) return;
    if ($('protocol').value !== family) {
      $('protocol').value = family;
      $('protocol').dispatchEvent(new Event('change', { bubbles: true }));
    }
    if (runtimeSession().protocol !== family) globalThis.LinkbusRuntime?.transition?.({ type: 'protocol-selected', protocol: family });
    syncProtocolSelectors(family);
    selected = 1;
    write('linkbus.protocolFamily', family);
    renderVisibleWorkspace();
  }

  function exportDiagnosis() {
    const family = $('protocol').value;
    const runtime = runtimeSession();
    const frame = runtime.connected === true && runtime.latestFrame?.source === 'device' ? runtime.latestFrame : null;
    const rows = runtime.protocol === family ? (runtime.deviceState?.rows || []) : [];
    const report = ['LINKBUS 售后诊断记录（真实采集）', `工单：${$('serviceTicket').value}`, `协议：${names[family]} · ${protocols[family].detail}`, `时间：${new Date().toLocaleString()}`, frame ? `设备报文：${frame.hex}` : '无真实设备采集数据。', ...rows.map(row => `${row.register},${row.note},${row.value},${row.type}`)].join('\n');
    globalThis.__lastDiagnosisExport = new Blob(['\ufeff' + report], { type: 'text/plain;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(globalThis.__lastDiagnosisExport);
    link.download = `LINKBUS-service-${$('serviceTicket').value || 'record'}.txt`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  $('protocol').addEventListener('change', event => syncProtocol(event.target.value));
  $('debugProtocol').addEventListener('change', event => syncProtocol(event.target.value));
  $('serviceProtocol').addEventListener('change', event => syncProtocol(event.target.value));
  $('debugProfile').addEventListener('change', () => { renderDebug(); renderService(); renderOperations(); });
  $('debugDirection').addEventListener('change', () => renderDebug());
  $('debugSearch').addEventListener('input', () => renderDebug());
  $('debugAutoScroll').addEventListener('change', () => renderDebug());
  $('debugPauseButton').addEventListener('click', event => {
    paused = !paused;
    event.currentTarget.textContent = paused ? '继续' : '暂停';
    $('debugFrames').classList.toggle('paused', paused);
  });
  $('debugReadButton').addEventListener('click', () => {
    const runtime = globalThis.LinkbusRuntime?.getState?.() || {};
    selected = Math.max(0, (runtime.frames?.length || 1) - 1);
    $('debugDirection').value = 'all';
    renderDebug();
    renderService();
  });
  $('debugExportButton').addEventListener('click', () => $('exportFramesButton').click());
  $('debugOpenLibraryButton').addEventListener('click', () => {
    const runtime = globalThis.LinkbusRuntime?.getState?.() || {};
    const frame = runtime.frames?.[selected];
    const first = frame?.rows?.[0];
    openLibrary(first?.register || '');
  });
  $('serviceRefreshButton').addEventListener('click', () => renderService());
  $('serviceExportButton').addEventListener('click', exportDiagnosis);
  $('parameterEditorTab').addEventListener('click', () => { operationTab = 'editor'; renderOperations(); });
  $('firmwareUpgradeTab').addEventListener('click', () => { operationTab = 'firmware'; renderOperations(); });
  $('firmwareFile').addEventListener('change', event => inspectFirmwareFile(event.target.files[0]));
  $('upgradeTarget').addEventListener('change', () => {
    firmwareFileRequest++;
    $('upgradeBaud').value = integratedTargetBaud[$('upgradeTarget').value] || '9600';
    firmwareFile = null;
    globalThis.LinkbusRuntime?.publish?.({ upgradeDraft: null, upgradeDrafts: [] });
    $('firmwareFile').value = '';
    $('firmwareFileSummary').textContent = '尚未选择固件文件';
    firmwareIdentityAfter = null;
    firmwareFailure = null;
    renderFirmwareUpgrade();
  });
  $('parameterApplyButton').addEventListener('click', applyParameterChanges);
  $('firmwareStartButton').addEventListener('click', startFirmwareUpgrade);
  $('batchMode').addEventListener('change', renderFirmwareUpgrade);
  $('batchTargetCount').addEventListener('input', renderFirmwareUpgrade);
  $('batchNextButton').addEventListener('click', prepareNextBatchDevice);
  $('batchExportButton').addEventListener('click', exportBatchRecords);
  document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => setView(button.dataset.view)));
  document.querySelectorAll('[data-command^="view-"]').forEach(button => button.addEventListener('click', () => setView(button.dataset.command.slice(5))));
  $('libraryProtocol').addEventListener('change', event => syncProtocol(event.target.value));

  const savedProtocol = read('linkbus.protocolFamily', 'xa');
  $('protocol').value = families.includes(savedProtocol) ? savedProtocol : 'xa';
  $('protocol').dispatchEvent(new Event('change', { bubbles: true }));
  reconcileRuntime(runtimeSession());
  globalThis.LinkbusRuntime?.subscribe?.(reconcileRuntime);
  setInterval(() => { if (!$('serviceView').hidden) renderService(); }, 1500);
})();
