(function () {
  const { protocols, parseFrame } = globalThis.LinkbusProtocolView;
  const entries = globalThis.LinkbusProtocolLibraryEntries || [];
  const $ = id => document.getElementById(id);
  const families = ['xa', 'tb', 'om', 'aio'];
  const names = { xa: '小安控制器', tb: '泰比特', om: '欧米 IoT', aio: '一体机' };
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
  const parameterWriteDetails = new Map();
  const parameterCapabilities = new Map();
  const parameterCurrentValues = new Map();
  const parameterPersistencePending = new Map();
  let pendingParameterAction = null;
  let parameterOperationNotice = null;
  let parameterOperationBusy = false;
  let parameterCapabilityContext = '';
  let parameterCapabilityRequest = 0;
  let parameterCapabilityLoading = false;
  let parameterPreviewRequest = 0;
  const batchRecords = [];
  let batchWaitingForNext = false;
  let lastBatchDeviceKey = '';
  const integratedTargetBaud = { 'vehicle-control': '9600', 'electronic-control': '115200' };
  const PAGE_DOCK_RENDER_LIMIT = 120;
  const dockStates = new Map(['debug', 'service', 'library', 'report'].map(name => [name, { direction: 'all', paused: false, frozen: [], cutoff: 0 }]));
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  let runtimeContextKey = '';
  let stableProfileProtocol = '';
  let stableProfileGeneration = -1;
  let stableWorkspaceProfile = '';
  let pendingWorkspaceRuntime = null;
  let workspaceRenderScheduled = false;

  function runtimeSession() {
    return globalThis.LinkbusRuntime?.getState?.() || {};
  }

  function sessionProtocol(runtime = runtimeSession()) {
    return families.includes(runtime.protocol) ? runtime.protocol : 'xa';
  }

  function workspaceProfile(runtime = runtimeSession()) {
    const family = sessionProtocol(runtime);
    const generation = Number(runtime.connectionGeneration) || 0;
    if (stableProfileProtocol !== family || stableProfileGeneration !== generation) {
      stableProfileProtocol = family;
      stableProfileGeneration = generation;
      stableWorkspaceProfile = '';
    }
    const reported = runtime.detectedProfile || runtime.profile || '';
    if (reported) stableWorkspaceProfile = reported;
    return reported || (family === 'xa' && stableWorkspaceProfile === 'XA-L' ? stableWorkspaceProfile : '');
  }

  function resetWorkspaceContext({ preserveParameterDrafts = false, preservePendingParameterAction = false } = {}) {
    const retainedParameterAction = preservePendingParameterAction ? pendingParameterAction : null;
    firmwareFileRequest++;
    selected = 0;
    if (!preserveParameterDrafts) parameterDrafts.clear();
    parameterWriteStatus.clear();
    parameterWriteDetails.clear();
    parameterCapabilities.clear();
    parameterCurrentValues.clear();
    pendingParameterAction = retainedParameterAction;
    parameterOperationNotice = null;
    parameterOperationBusy = false;
    parameterCapabilityContext = '';
    parameterCapabilityRequest++;
    parameterCapabilityLoading = false;
    parameterPreviewRequest++;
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
    }
  }

  function syncProtocolSelectors(family) {
    const libraryChanged = $('libraryProtocol').value !== family;
    for (const id of ['protocol', 'libraryProtocol', 'debugProtocol']) {
      if ($(id).value !== family) $(id).value = family;
    }
    if (libraryChanged) $('libraryProtocol').dispatchEvent(new Event('change', { bubbles: true }));
  }

  function reconcileRuntime(runtime) {
    const family = sessionProtocol(runtime);
    const resolvedProfile = workspaceProfile(runtime);
    const contextKey = `${family}|${resolvedProfile}|${runtime.connectionGeneration ?? 0}`;
    if (runtimeContextKey && runtimeContextKey !== contextKey) {
      const [previousProtocol, previousProfile, previousGeneration] = runtimeContextKey.split('|');
      const sameConnection = previousProtocol === family
        && previousGeneration === String(runtime.connectionGeneration ?? 0);
      const currentProfile = resolvedProfile;
      const xiaoAnProfileRefresh = sameConnection
        && family === 'xa'
        && [previousProfile, currentProfile].every(profile => !profile || profile === 'XA-L');
      resetWorkspaceContext({
        preserveParameterDrafts: sameConnection,
        preservePendingParameterAction: xiaoAnProfileRefresh,
      });
    }
    runtimeContextKey = contextKey;
    syncProtocolSelectors(family);
    scheduleVisibleWorkspace(runtime);
  }

  function scheduleVisibleWorkspace(runtime = runtimeSession()) {
    pendingWorkspaceRuntime = runtime;
    if (workspaceRenderScheduled) return;
    workspaceRenderScheduled = true;
    queueMicrotask(() => {
      workspaceRenderScheduled = false;
      const latest = pendingWorkspaceRuntime;
      pendingWorkspaceRuntime = null;
      if (latest) renderVisibleWorkspace(latest);
    });
  }

  function renderVisibleWorkspaceImmediately(runtime = runtimeSession()) {
    pendingWorkspaceRuntime = null;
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
    renderVisibleWorkspaceImmediately();
  }

  function refreshProfiles(runtime = runtimeSession()) {
    const family = sessionProtocol(runtime);
    const profiles = [...new Map(entries.filter(row => row.protocol === family).map(row => [row.profileId, row.profile])).entries()];
    const select = $('debugProfile');
    const signature = `${family}|${profiles.map(([id, label]) => `${id}:${label}`).join('|')}`;
    if (select.dataset.optionSignature !== signature) {
      select.innerHTML = '<option value="">自动识别中</option>' + profiles.map(([id, label]) => `<option value="${id}">${id} · ${label}</option>`).join('');
      select.dataset.optionSignature = signature;
    }
    const detected = runtime.protocol === family ? workspaceProfile(runtime) : '';
    select.value = profiles.some(([id]) => id === detected) ? detected : '';
    $('debugDetectedProfile').textContent = detected || '等待真实帧';
  }

  function renderDebug(runtime = runtimeSession()) {
    const detected = runtime.detectedProfile || runtime.profile || '';
    $('debugDetectedProfile').textContent = detected || '等待真实帧';
    renderPageFrameDock('debug', runtime);
  }

  function protocolVersionFromDetail(detail = '') {
    return String(detail).match(/(?:^|\s|·)(V[\d.]+)/i)?.[1] || '';
  }

  function tbModelCode(value) {
    const match = String(value || '').match(/^0x([0-9a-f]{2})$/i);
    return match ? `${Number.parseInt(match[1], 16)}（0x${match[1].toUpperCase()}）` : String(value || '未读取');
  }

  function identityItems(runtime, family) {
    const values = runtime.deviceState?.values || {};
    const device = runtime.device || runtime.identity || runtime.deviceIdentity || {};
    const value = key => {
      const raw = values[key]?.value || device[key] || '';
      if (family === 'tb' && key === 'manufacturer' && /^sine-power(?:-|$)/i.test(String(raw))) return '赛盈';
      return raw;
    };
    const protocolVersion = family === 'tb' ? protocolVersionFromDetail(protocols[family].detail) : value('protocolVersion');
    const model = family === 'tb' && (value('hardwareModel') || value('customerModel'))
      ? `硬件型号代码 ${tbModelCode(value('hardwareModel'))} · 客户型号代码 ${tbModelCode(value('customerModel'))}`
      : value('model');
    const items = [
      { key: 'deviceType', label: '设备类型', value: value('deviceType'), meta: values.deviceType ? `${values.deviceType.register} · ${values.deviceType.type}` : '当前设备身份' },
      { key: 'manufacturer', label: '厂商', value: value('manufacturer'), meta: values.manufacturer ? `${values.manufacturer.register} · ${values.manufacturer.type}` : '当前设备身份' },
      { key: 'model', label: '型号', value: model, meta: family === 'tb' ? `0xA015 · 原始值 ${value('model') || '未读取'}` : values.model ? `${values.model.register} · ${values.model.type}` : '当前设备身份' },
      { key: 'softwareVersion', label: '软件版本', value: value('softwareVersion') || device.firmwareVersion || device.firmware || '', meta: values.softwareVersion ? `${values.softwareVersion.register} · ${values.softwareVersion.type}` : '当前设备响应' },
      { key: 'hardwareVersion', label: '硬件版本', value: value('hardwareVersion'), meta: values.hardwareVersion ? `${values.hardwareVersion.register} · ${values.hardwareVersion.type}` : '当前设备响应' },
      { key: 'serialNumber', label: '设备序列号', value: value('serialNumber'), meta: values.serialNumber ? `${values.serialNumber.register} · ${values.serialNumber.type}` : '当前设备身份' },
      { key: 'protocolVersion', label: '协议版本', value: protocolVersion, meta: family === 'tb' ? `当前协议库 · ${protocols[family].detail}` : values.protocolVersion ? `${values.protocolVersion.register} · ${values.protocolVersion.type}` : '当前设备响应' },
    ];
    return items.filter(item => item.value);
  }

  const serviceFieldOrder = ['通信', '剩余里程', '防载人', '骑行电流', '启动方式', 'SOC', '骑行模式', 'MOS 温度', '限速值', '轮径'];

  function serviceFieldRank(item) {
    const text = `${item.label} ${item.semantic || ''}`;
    const tests = [
      /通信/,
      /剩余里程/,
      /防载人|passengerProtection/,
      /骑行电流|current/,
      /启动方式|启动模式/,
      /SOC|soc/,
      /骑行模式|车辆工作模式/,
      /MOS\s*温度/,
      /限速值|车辆最大速度/,
      /轮径|wheelDiameter/,
    ];
    const index = tests.findIndex(test => test.test(text));
    return index < 0 ? serviceFieldOrder.length : index;
  }

  function orderedServiceCards(items, family, contextKey) {
    let saved = [];
    try { saved = JSON.parse(read(`linkbus.serviceCardOrder.${family}`, '[]')); } catch {}
    const ranked = items.map((item, index) => ({ ...item, sourceIndex: index })).sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'identity' ? -1 : 1;
      if (a.kind === 'value') {
        const rank = serviceFieldRank(a) - serviceFieldRank(b);
        if (rank) return rank;
        const keyOrder = String(a.key).localeCompare(String(b.key), 'zh-CN');
        if (keyOrder) return keyOrder;
      }
      return a.sourceIndex - b.sourceIndex;
    });
    const itemByKey = new Map(ranked.map(item => [item.key, item]));
    const existing = $('serviceValues').dataset.serviceContext === contextKey
      ? [...$('serviceValues').children].map(card => card.dataset.serviceCard)
      : [];
    const preferred = Array.isArray(saved) && saved.some(key => itemByKey.has(key)) ? saved : existing;
    const ordered = [];
    preferred.forEach(key => {
      const item = itemByKey.get(key);
      if (!item) return;
      ordered.push(item);
      itemByKey.delete(key);
    });
    ranked.forEach(item => {
      if (!itemByKey.has(item.key)) return;
      ordered.push(item);
      itemByKey.delete(item.key);
    });
    return ordered;
  }

  function serviceCardLocks(family) {
    try {
      const saved = JSON.parse(read(`linkbus.serviceCardLocks.${family}`, '[]'));
      return new Set(Array.isArray(saved) ? saved : []);
    } catch {
      return new Set();
    }
  }

  function bindServiceCardOrdering(family) {
    const cards = [...$('serviceValues').querySelectorAll('[data-service-card]')];
    cards.forEach(card => {
      if (card.dataset.orderingBound === 'true') return;
      card.dataset.orderingBound = 'true';
      const handle = card.querySelector('.service-card-drag-handle');
      handle.addEventListener('dragstart', event => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', card.dataset.serviceCard);
        card.classList.add('dragging');
      });
      handle.addEventListener('dragend', () => card.classList.remove('dragging'));
      card.addEventListener('dragover', event => { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; });
      card.addEventListener('drop', event => {
        event.preventDefault();
        const sourceKey = event.dataTransfer.getData('text/plain');
        const targetKey = card.dataset.serviceCard;
        if (!sourceKey || sourceKey === targetKey) return;
        const currentCards = [...$('serviceValues').querySelectorAll('[data-service-card]')];
        const order = currentCards.map(item => item.dataset.serviceCard);
        const sourceIndex = order.indexOf(sourceKey);
        const targetIndex = order.indexOf(targetKey);
        if (sourceIndex < 0 || targetIndex < 0) return;
        const locked = serviceCardLocks(family);
        if (locked.has(targetKey)) return;
        [order[sourceIndex], order[targetIndex]] = [order[targetIndex], order[sourceIndex]];
        locked.add(sourceKey);
        write(`linkbus.serviceCardOrder.${family}`, JSON.stringify(order));
        write(`linkbus.serviceCardLocks.${family}`, JSON.stringify([...locked]));
        renderService();
      });
    });
  }

  function recentServiceRows(rows, identitySemantics) {
    const transportFields = new Set(['从机地址', '功能码', '起始寄存器', '寄存器数量', '数据长度', '数据字节', 'CRC16', '写入确认', '控制器地址', '命令字']);
    const decodedBitmapSummaries = new Set(['0x25.instruflag', '0x26.sw', '0x27.sw']);
    const candidates = rows.filter(row => {
      if (identitySemantics.has(row.semantic)) return false;
      if (decodedBitmapSummaries.has(String(row.register || '').toLowerCase())) return false;
      if (transportFields.has(String(row.field || row.register || '').trim())) return false;
      if (/故障|fault/i.test(`${row.field} ${row.register} ${row.note}`)) return false;
      const value = String(row.value ?? '').trim();
      if (!value) return false;
      return !/^(?:—|-|未读取|等待|暂无|不支持(?:显示)?|未定义|未知)(?:$|[\s.。…:：/（(])/.test(value);
    });
    const latestByMeaning = new Map();
    candidates.forEach((row, index) => {
      const semantic = String(row.semantic || '').trim().toLowerCase();
      const fallback = String(row.field || row.note || row.register || index).trim().toLowerCase().replace(/\s+/g, ' ');
      const key = semantic ? `semantic:${semantic}` : `field:${fallback}`;
      const previous = latestByMeaning.get(key);
      const timestamp = Number(row.timestamp) || 0;
      if (!previous || timestamp >= previous.timestamp) latestByMeaning.set(key, { row, index, timestamp });
    });
    return [...latestByMeaning.values()].sort((a, b) => a.index - b.index).map(item => item.row);
  }

  function renderServiceValueCards(cards, contextKey, family) {
    const container = $('serviceValues');
    if (container.dataset.serviceContext !== contextKey) {
      container.replaceChildren();
      container.dataset.serviceContext = contextKey;
    }
    const existing = new Map([...container.children].map(card => [card.dataset.serviceCard, card]));
    const locked = serviceCardLocks(family);
    cards.forEach((item, index) => {
      let card = existing.get(item.key);
      if (!card) {
        card = document.createElement('article');
        const handle = document.createElement('button');
        handle.type = 'button';
        handle.className = 'service-card-drag-handle';
        handle.draggable = true;
        handle.title = '拖动卡片';
        handle.setAttribute('aria-label', '拖动卡片');
        handle.textContent = '⋮⋮';
        const label = document.createElement('span');
        label.className = 'service-card-label';
        const value = document.createElement('b');
        value.className = 'service-card-value';
        card.append(handle, label, value);
      }
      const toneText = `${item.label} ${item.value}`;
      const palette = ['blue', 'green', 'amber', 'rose', 'cyan'];
      const hash = [...String(item.key)].reduce((sum, char) => sum + char.charCodeAt(0), 0);
      const tone = /故障|错误|失败|超重|已超载|告警|警告/.test(toneText) ? 'danger'
        : /开启|允许|成功|正常|已连接|有效/.test(toneText) ? 'green'
        : /关闭|禁用|未连接|未启用/.test(toneText) ? 'muted'
        : palette[hash % palette.length];
      const positionLocked = locked.has(item.key);
      card.className = `service-value-capsule service-tone-${tone} ${item.kind === 'identity' ? 'identity-value' : ''} ${positionLocked ? 'position-locked' : ''}`.trim();
      card.dataset.serviceCard = item.key;
      card.dataset.positionLocked = String(positionLocked);
      card.draggable = false;
      card.querySelector('.service-card-drag-handle').title = positionLocked ? '位置已固定，可再次拖动' : '拖动卡片';
      card.querySelector('.service-card-label').textContent = item.label;
      card.querySelector('.service-card-value').textContent = item.value;
      const current = container.children[index];
      if (current !== card) container.insertBefore(card, current || null);
      existing.delete(item.key);
    });
    existing.forEach(card => card.remove());
  }

  function serviceValueKey(row, index) {
    const semantic = String(row.semantic || '').trim().toLowerCase();
    if (semantic) return `value:semantic:${semantic}`;
    const field = String(row.field || row.note || '').trim().toLowerCase().replace(/\s+/g, ' ');
    return field ? `value:field:${field}` : `value:register:${row.register || index}`;
  }

  function renderService(runtime = runtimeSession()) {
    const family = sessionProtocol(runtime);
    const frame = runtime.latestFrame?.source === 'device' ? runtime.latestFrame : null;
    const rows = Array.isArray(runtime.deviceState?.rows) ? runtime.deviceState.rows : [];
    const profile = runtime.detectedProfile || runtime.profile || '';
    const runtimeFrames = runtime.protocol === family && Array.isArray(runtime.frames)
      ? runtime.frames.filter(item => item.source === 'device')
      : [];
    const faultState = globalThis.LinkbusFaultUiModel.buildFaultState({ entries, protocol: family, profile, frames: runtimeFrames });
    const activeFaults = faultState.items.filter(item => item.active);
    const identities = identityItems(runtime, family);
    const identitySemantics = new Set(['deviceType', 'protocolVersion', 'manufacturer', 'manufacturerCode', 'model', 'hardwareModel', 'customerModel', 'softwareVersion', 'hardwareVersion', 'serialNumber']);
    const valueRows = recentServiceRows(rows, identitySemantics);
    const communication = runtime.connected === true && runtimeFrames.length
      ? [{ key: 'runtime:communication', label: '通信', value: '通信正常', meta: `${runtimeFrames[runtimeFrames.length - 1]?.time || ''} · 真实设备报文`, semantic: 'communication', kind: 'value' }]
      : [];
    const serviceContext = `${family}|${runtime.connectionGeneration ?? 0}|${runtime.connected === true ? 'connected' : 'offline'}`;
    const cards = orderedServiceCards([
      ...identities.map(item => ({ ...item, key: `identity:${item.key}`, kind: 'identity' })),
      ...communication,
      ...valueRows.map((row, index) => ({ key: serviceValueKey(row, index), label: row.field || row.note, value: row.value, meta: `${row.register} · ${row.type}`, semantic: row.semantic || '', kind: 'value' })),
    ], family, serviceContext);
    renderServiceValueCards(cards, serviceContext, family);
    bindServiceCardOrdering(family);
    $('serviceFindings').innerHTML = activeFaults.map(item => `<article class="fault-capsule active-fault" data-fault-key="${escapeHtml(item.key)}"><header><span class="fault-lamp"></span><b>${escapeHtml(item.name)}</b><strong>${escapeHtml(item.value)}</strong></header><div class="fault-frame"><span>故障帧</span><code>${escapeHtml(item.frameHex || '—')}</code></div></article>`).join('');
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
    const capability = parameterCapabilities.get(row.id);
    if (capability?.executable === true && capability?.writeAvailable !== false) {
      return { key: 'editable', label: '可修改', reasons: capability.blockers?.length ? capability.blockers : ['宿主支持写入、应答校验和回读验证'] };
    }
    return { key: 'blocked', label: '暂不可修改', reasons: capability?.blockers?.length ? capability.blockers : ['当前宿主未提供该参数的实机事务能力'] };
  }

  function currentParameterValue(row) {
    const runtime = runtimeSession();
    const parsed = runtime.deviceState?.protocol === sessionProtocol(runtime) && Array.isArray(runtime.deviceState?.rows)
      ? runtime.deviceState.rows
      : [];
    const displayValue = item => {
      const value = item?.value ?? item?.status ?? item?.rawValue;
      return value === undefined || value === null || String(value).trim() === '' ? '' : String(value).trim();
    };
    const xiaoAnParsedRegisters = {
      'XL29-MOTOR-MODE': ['0x27.sw.bit0', '0x26.sw.bit0'],
      'XL29-OVERWEIGHT': ['0x27.sw.bit2', '0x26.sw.bit2'],
      'XL29-STATIC': ['0x27.sw.bit3', '0x26.sw.bit3'],
      'XL29-RUNNING': ['0x27.sw.bit4', '0x26.sw.bit4'],
      'XL29-OVERLOAD-ENABLE': ['0x27.sw.bit5', '0x26.sw.bit5'],
      'XL29-OVERWEIGHT-ENABLE': ['0x27.sw.bit6', '0x26.sw.bit6'],
      'XL29-OVERWEIGHT-THRESHOLD': ['0x27.overweightths', '0x26.overweightths'],
      'XL29-OVERLOAD-THRESHOLD': ['0x27.overloadths', '0x26.overloadths'],
    };
    const parsedAliases = xiaoAnParsedRegisters[row.id];
    if (parsedAliases) {
      const parsedMatch = [...parsed].reverse().find(item => parsedAliases.includes(String(item.register || '').toLowerCase()));
      if (displayValue(parsedMatch)) return displayValue(parsedMatch);
    }
    const addressToken = String(row.address || '').match(/0x[0-9a-f]+/i)?.[0]?.toLowerCase() || '';
    const addressMatch = addressToken
      ? parsed.find(item => {
          const register = String(item.register || '').toLowerCase();
          return register === addressToken || register.startsWith(`${addressToken}.`) || register.startsWith(`${addressToken} `);
        })
      : null;
    if (displayValue(addressMatch)) return displayValue(addressMatch);

    const definitionText = `${row.field || ''} ${row.test || ''} ${row.address || ''}`;
    const semanticPatterns = [
      [/缓启动/, /slowStart|startupMode|缓启动/i],
      [/最高转速|限速|速度|转速/, /speed|速度|转速|限速/i],
      [/助力/, /assist|助力/i],
      [/欠压/, /under.?voltage|欠压/i],
      [/限流|电流/, /current|限流|电流/i],
      [/大灯|灯光/, /headlight|lamp|大灯|灯光/i],
      [/断动力/, /power.?cut|断动力/i],
      [/协议版本/, /protocolVersion|协议版本/i],
      [/软件版本|固件版本/, /softwareVersion|firmware|软件版本|固件版本/i],
      [/电压/, /voltage|电压/i],
      [/温度/, /temperature|温度/i],
      [/故障/, /fault|故障/i],
      [/载人|载重/, /overload|passenger|载人|载重|超载/i],
      [/电量|SOC/i, /soc|电量/i],
      [/型号|设备类型/, /model|deviceType|型号|设备类型/i],
      [/厂商/, /manufacturer|厂商/i],
    ];
    const semanticPattern = semanticPatterns.find(([definitionPattern]) => definitionPattern.test(definitionText))?.[1];
    if (semanticPattern) {
      const semanticMatch = parsed.find(item => semanticPattern.test(`${item.semantic || ''} ${item.field || ''} ${item.note || ''} ${item.register || ''}`));
      if (displayValue(semanticMatch)) return displayValue(semanticMatch);
    }

    const hostValue = parameterCurrentValues.get(row.id);
    if (hostValue && !hostValue.readError) return `${hostValue.value} ${hostValue.unit || ''}`.trim();
    const capability = parameterCapabilities.get(row.id);
    if (capability && capability.readAvailable !== true) return '仅支持写入，暂无回读定义';
    if (hostValue?.readError) return `读取失败 · ${hostValue.readError}`;
    return '等待对应报文';
  }

  function parameterConnection(runtime = runtimeSession()) {
    const serial = runtime.serial && typeof runtime.serial === 'object' ? runtime.serial : {};
    return {
      port: serial.port || runtime.port || '',
      connectedAt: Number(serial.connectedAt ?? runtime.connectedAt) || 0,
      connectionGeneration: Number(runtime.connectionGeneration) || 0,
    };
  }

  function parameterSlave(runtime = runtimeSession()) {
    const text = String($('modbusSlave')?.value || runtime.role || runtime.deviceAddress || (sessionProtocol(runtime) === 'aio' ? '01' : sessionProtocol(runtime) === 'tb' ? '04' : '10')).replace(/^0x/i, '');
    const parsed = Number.parseInt(text, 16);
    return Number.isInteger(parsed) && parsed >= 1 && parsed <= 247 ? parsed : (sessionProtocol(runtime) === 'aio' ? 1 : sessionProtocol(runtime) === 'tb' ? 4 : 16);
  }

  function parameterPersistenceKey(id, runtime = runtimeSession()) {
    const connection = parameterConnection(runtime);
    const profile = $('debugProfile').value || runtime.detectedProfile || runtime.profile || '';
    return `${sessionProtocol(runtime)}|${profile}|${id}|${connection.port.toUpperCase()}`;
  }

  function ensureParameterCapabilities() {
    const runtime = runtimeSession();
    const family = sessionProtocol(runtime);
    const profile = $('debugProfile').value || runtime.detectedProfile || runtime.profile || '';
    const connection = parameterConnection(runtime);
    const context = `${family}|${profile}|${connection.port}|${connection.connectedAt}|${connection.connectionGeneration}|${runtime.connected === true}`;
    if (context === parameterCapabilityContext) return;
    parameterCapabilityContext = context;
    parameterCapabilities.clear();
    parameterCurrentValues.clear();
    parameterWriteStatus.delete('__capability__');
    const request = ++parameterCapabilityRequest;
    if (runtime.hostAvailable !== true || runtime.connected !== true || !profile || !connection.port || !connection.connectedAt) {
      parameterCapabilityLoading = false;
      return;
    }

    parameterCapabilityLoading = true;
    fetch(`/api/parameters/capabilities?protocol=${encodeURIComponent(family)}&profile=${encodeURIComponent(profile)}`)
      .then(response => response.ok ? response.json() : Promise.reject(new Error(`能力查询失败 HTTP ${response.status}`)))
      .then(async payload => {
        if (request !== parameterCapabilityRequest || context !== parameterCapabilityContext) return;
        for (const capability of payload.capabilities || []) parameterCapabilities.set(capability.id, capability);
        parameterCapabilityLoading = false;
        renderParameterEditor();
        const readable = family === 'xa'
          ? []
          : (payload.capabilities || []).filter(capability => capability.readAvailable === true);
        for (const capability of readable) {
          try {
            const response = await fetch('/api/parameters/read', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                protocol: family,
                profile,
                definitionId: capability.id,
                slave: parameterSlave(runtime),
                ...connection,
              }),
            });
            if (!response.ok) {
              const detail = await response.json().catch(() => ({}));
              throw new Error(detail.reason || detail.error || `HTTP ${response.status}`);
            }
            const value = await response.json();
            if (request === parameterCapabilityRequest && context === parameterCapabilityContext) {
              parameterCurrentValues.set(capability.id, value);
              renderParameterEditor();
            }
          } catch (error) {
            if (request === parameterCapabilityRequest && context === parameterCapabilityContext) {
              parameterCurrentValues.set(capability.id, { readError: error.message || '设备未返回当前值' });
              renderParameterEditor();
            }
          }
        }
      })
      .catch(error => {
        if (request !== parameterCapabilityRequest || context !== parameterCapabilityContext) return;
        parameterWriteStatus.set('__capability__', { state: 'error', text: error.message });
      })
      .finally(() => {
        if (request !== parameterCapabilityRequest || context !== parameterCapabilityContext) return;
        parameterCapabilityLoading = false;
        renderParameterEditor();
      });
  }

  function parameterRowsForCurrentContext() {
    const family = sessionProtocol();
    const profile = $('debugProfile').value;
    if (parameterCapabilities.size) {
      return [...parameterCapabilities.values()].map(capability => ({
        id: capability.id,
        protocol: capability.protocol || family,
        profileId: capability.profileId || profile,
        field: capability.field || capability.id,
        category: capability.category || '其他配置',
        address: capability.address || '—',
        access: capability.access || (capability.readAvailable ? 'RW' : 'W'),
        unit: capability.unit || '',
        scale: capability.step ? `步进 ${capability.step}` : '',
        source: capability.source || '桌面宿主可信参数目录',
        test: capability.verificationMode === 'device-acknowledgement' ? '设备应答确认' : '写入后回读验证',
        capability,
      }));
    }
    return entries.filter(row => row.protocol === family && (!profile || row.profileId === profile) && !/升级|固件|BOOT|擦除|分包/i.test(`${row.access} ${row.test} ${row.field}`));
  }

  function parameterWriteVerified(result) {
    return result?.verified === true && ['written-and-stable', 'acknowledged-by-device'].includes(result.stability);
  }

  function parameterHasValue(value) {
    return value !== undefined && value !== null && String(value) !== '';
  }

  function parameterDraftIsValid(id, value) {
    if (!parameterHasValue(value)) return false;
    const normalizedValue = String(value).trim();
    if (!/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(normalizedValue)) return false;
    const numericValue = Number(normalizedValue);
    if (!Number.isFinite(numericValue)) return false;
    const capability = parameterCapabilities.get(id);
    if (!capability) return true;
    const minimum = Number(capability.minimum);
    const maximum = Number(capability.maximum);
    const step = Number(capability.step);
    if (Number.isFinite(minimum) && numericValue < minimum) return false;
    if (Number.isFinite(maximum) && numericValue > maximum) return false;
    if (Number.isFinite(step) && step > 0) {
      const base = Number.isFinite(minimum) ? minimum : 0;
      const steps = (numericValue - base) / step;
      if (Math.abs(steps - Math.round(steps)) > 1e-7) return false;
    }
    return true;
  }

  function parameterResultDetails(item = {}, targetValue = '') {
    const restored = item.restored === true ? '已恢复原值' : item.restored === false ? '未触发' : '未返回';
    const protocolHex = item.requestHex || item.writeHex || item.acknowledgementHex || item.acknowledgement;
    const observed = Array.isArray(item.observedRxHex) && item.observedRxHex.length
      ? `<div><dt>超时期间收到的 RX</dt><dd>${escapeHtml(item.observedRxHex.join(' | '))}</dd></div>`
      : '';
    const transport = protocolHex
      ? `<div><dt>发送 HEX</dt><dd>${escapeHtml(item.requestHex ?? item.writeHex ?? '未返回')}</dd></div><div><dt>设备应答 HEX</dt><dd>${escapeHtml(item.acknowledgementHex ?? item.acknowledgement ?? '未返回')}</dd></div>${observed}`
      : `<div><dt>写入前寄存器</dt><dd>${escapeHtml(item.originalRegisterValue ?? '未返回')}</dd></div><div><dt>写入后寄存器</dt><dd>${escapeHtml(item.appliedRegisterValue ?? '未返回')}</dd></div><div><dt>实际回读寄存器</dt><dd>${escapeHtml(item.actualRegisterValue ?? item.appliedRegisterValue ?? '未返回')}</dd></div>`;
    return `<dl class="parameter-result-details"><div><dt>目标值</dt><dd>${escapeHtml(targetValue)}</dd></div>${transport}<div><dt>设备实际值</dt><dd>${escapeHtml(item.actualValue ?? item.value ?? '未返回')}</dd></div><div><dt>回读次数</dt><dd>${escapeHtml(item.observationReadbacks ?? 0)}</dd></div><div><dt>失败恢复</dt><dd>${escapeHtml(restored)}</dd></div></dl>`;
  }

  function parameterRowWriteDetails(row) {
    const pendingChange = pendingParameterAction?.changes?.find(change => change.definition.id === row.id);
    if (pendingChange) {
      const preview = pendingChange.preview || {};
      const previewDetails = `<dl class="parameter-result-details parameter-preview-details"><div><dt>目标值</dt><dd>${escapeHtml(pendingChange.value)}</dd></div><div><dt>发送 HEX</dt><dd>${escapeHtml(preview.writeHex || '确认后由宿主生成')}</dd></div><div><dt>验证方式</dt><dd>${escapeHtml(preview.verification || '设备应答、回读与失败恢复')}</dd></div></dl>`;
      return {
        state: 'confirm',
        html: `<div class="parameter-row-result-heading"><b>确认写入</b><span>${escapeHtml(pendingParameterAction.title)}</span></div>${previewDetails}<div class="parameter-row-result-actions"><button class="primary" data-confirm-parameter-action>确认下发</button><button class="secondary" data-cancel-parameter-action>取消</button></div>`,
      };
    }
    const detail = parameterWriteDetails.get(row.id);
    if (!detail) return { state: '', html: '' };
    return {
      state: detail.state || '',
      html: `<div class="parameter-row-result-heading"><b>${escapeHtml(detail.title || '')}</b><span>${escapeHtml(detail.message || '')}</span></div>${detail.details || ''}`,
    };
  }

  function cancelPendingParameterAction() {
    pendingParameterAction = null;
    parameterOperationNotice = null;
    renderParameterEditor();
  }

  function bindParameterRowActions() {
    $('parameterEditorRows').querySelectorAll('[data-confirm-parameter-action]').forEach(button => {
      button.onclick = confirmPendingParameterAction;
    });
    $('parameterEditorRows').querySelectorAll('[data-cancel-parameter-action]').forEach(button => {
      button.onclick = cancelPendingParameterAction;
    });
  }

  function renderParameterExecutionGate(gateReasons, gate) {
    const root = $('parameterExecutionGate');
    root.className = 'execution-gate';
    if (parameterOperationNotice) {
      const notice = parameterOperationNotice;
      root.hidden = false;
      root.classList.add(`gate-${notice.state}`);
      root.innerHTML = `<div class="parameter-gate-heading"><b>${escapeHtml(notice.title)}</b><span>${escapeHtml(notice.message || '')}</span></div>`;
      return;
    }
    if (!gateReasons.length) {
      root.hidden = true;
      root.replaceChildren();
      return;
    }
    root.hidden = false;
    root.innerHTML = `<b>${gateReasons.length ? '执行门禁未通过' : '实机验证条件已满足'}</b><span>${gateReasons.join('；') || `已连接 ${gate.device?.model || 'TB-110 设备'}，写入将执行应答校验、回读验证和失败恢复。`}</span>`;
    root.classList.toggle('gate-ready', gateReasons.length === 0);
  }

  function renderParameterEditor() {
    const activeEditor = document.activeElement?.matches?.('[data-parameter-id]')
      ? {
          id: document.activeElement.dataset.parameterId,
          start: document.activeElement.selectionStart,
          end: document.activeElement.selectionEnd,
        }
      : null;
    ensureParameterCapabilities();
    const family = sessionProtocol();
    const profile = $('debugProfile').value;
    const rows = parameterRowsForCurrentContext();
    const classified = rows.map(row => ({ row, classification: parameterClassification(row) }));
    const counts = key => classified.filter(item => item.classification.key === key).length;
    const gate = serialGate();
    const gateReasons = [];
    if (!gate.available) gateReasons.push('当前未运行桌面串口宿主');
    if (!gate.connected) gateReasons.push('真实设备尚未连接');
    if (!gate.identityMatched) gateReasons.push('设备身份与当前协议/Profile 尚未匹配');
    if (parameterCapabilityLoading) gateReasons.push('正在读取宿主参数能力和设备当前值');
    if (!parameterCapabilityLoading && !counts('editable')) gateReasons.push('当前协议/Profile 没有可执行的受控参数事务');
    const capabilityError = parameterWriteStatus.get('__capability__');
    if (capabilityError) gateReasons.push(capabilityError.text);
    const writeAvailable = !parameterCapabilityLoading && counts('editable') > 0 && gateReasons.length === 0;
    $('debugWriteButton').disabled = !writeAvailable;
    $('debugWriteButton').textContent = writeAvailable ? '参数写入可用' : parameterCapabilityLoading ? '正在读取参数能力' : '写入已禁用';
    $('debugWriteButton').title = writeAvailable ? '已连接真实设备，受控参数可写入并回读验证' : gateReasons.join('；') || '当前没有可执行的受控参数事务';
    renderParameterExecutionGate(gateReasons, gate);
    const categoryOrder = ['车辆运行', '车辆控制', '防载人与载重', '电气保护', '功能开关', '启动与缓降', '灯光配置', '其他配置'];
    const statusPatterns = {
      '车辆运行': /工作模式|启动|速度|锁|骑行|动力/,
      '车辆控制': /车辆|骑行|锁|速度/,
      '防载人与载重': /载人|载重|超载|超重|防飞车|鞍座|重量/,
      '电气保护': /电压|电流|欠压|限流|保护/,
      '功能开关': /巡航|鉴权|电池识别|TCS|EABS|单踏板/,
      '启动与缓降': /启动阈值|缓降/,
      '灯光配置': /灯|闪烁/,
    };
    const categoryStatus = category => {
      const pattern = statusPatterns[category];
      if (!pattern) return '';
      const matches = (runtimeSession().deviceState?.rows || []).filter(item => pattern.test(`${item.field || ''} ${item.note || ''} ${item.register || ''}`)).slice(-4);
      return matches.map(item => `${item.field || item.note || item.register}：${item.status || item.value}`).join(' · ');
    };
    const renderParameterRow = ({ row, classification }) => {
      const enabled = classification.key === 'editable' && gateReasons.length === 0;
      const draft = parameterDrafts.get(row.id) ?? '';
      const writeState = parameterWriteStatus.get(row.id) || { state: 'idle', text: enabled ? '等待修改值' : '不可执行' };
      const capability = parameterCapabilities.get(row.id);
      const limits = capability && Number.isFinite(Number(capability.minimum)) && Number.isFinite(Number(capability.maximum)) ? ` min="${capability.minimum}" max="${capability.maximum}" step="${capability.step || 1}"` : '';
      const choices = Array.isArray(capability?.choices) ? capability.choices : [];
      const editor = choices.length
        ? `<select data-parameter-id="${row.id}" ${enabled ? '' : 'disabled'} aria-label="${row.field}目标值"><option value="">请选择</option>${choices.map(choice => `<option value="${choice.value}" ${String(draft) === String(choice.value) ? 'selected' : ''}>${escapeHtml(choice.label)}</option>`).join('')}</select>`
        : `<input type="text" inputmode="decimal" autocomplete="off" spellcheck="false" data-parameter-id="${row.id}" value="${escapeHtml(draft)}"${limits} ${enabled ? '' : 'disabled'} aria-label="${row.field}目标值">`;
      const persistencePending = capability?.readAvailable === true && parameterPersistencePending.has(parameterPersistenceKey(row.id));
      const persistenceButton = persistencePending
        ? `<button class="secondary parameter-persistence-button" data-verify-persistence="${row.id}" ${enabled ? '' : 'disabled'}>断电重连后验证</button>`
        : '';
      const verificationText = capability?.verificationMode === 'device-acknowledgement' ? '设备应答确认' : '完整寄存器回读、失败恢复';
      const rowDetails = parameterRowWriteDetails(row);
      return `<tr class="parameter-editor-row ${classification.key}" data-parameter-row="${row.id}"><td><b>${row.field}</b><code>${row.address}</code></td><td><span class="classification ${classification.key}">${classification.label}</span></td><td data-current-parameter="${row.id}">${currentParameterValue(row)}</td><td>${editor}</td><td>${row.unit || ''}<small>${capability ? `${capability.minimum}–${capability.maximum} · 步进 ${capability.step || 1}` : row.scale}</small></td><td><div class="parameter-write-cell"><div class="parameter-write-actions"><button class="secondary parameter-write-button" data-write-parameter="${row.id}" ${enabled && parameterDraftIsValid(row.id, draft) ? '' : 'disabled'}>写入</button>${persistenceButton}</div><small class="write-status ${writeState.state}" data-write-status="${row.id}">${writeState.text}</small><div class="parameter-row-result ${rowDetails.state}" data-write-details="${row.id}" ${rowDetails.html ? '' : 'hidden'}>${rowDetails.html}</div></div></td><td>${row.source}<small>${verificationText}；${classification.reasons.join('；')}</small></td></tr>`;
    };
    const grouped = new Map();
    for (const item of classified) {
      const category = item.row.category || item.row.capability?.category || '其他配置';
      if (!grouped.has(category)) grouped.set(category, []);
      grouped.get(category).push(item);
    }
    const expectedIds = classified.map(item => item.row.id).sort().join('|');
    const existingIds = [...$('parameterEditorRows').querySelectorAll('[data-parameter-row]')].map(row => row.dataset.parameterRow).sort().join('|');
    const structureUnchanged = expectedIds.length > 0 && expectedIds === existingIds;
    if (!structureUnchanged) {
      $('parameterEditorRows').innerHTML = [...grouped.entries()]
        .sort(([left], [right]) => (categoryOrder.indexOf(left) < 0 ? 99 : categoryOrder.indexOf(left)) - (categoryOrder.indexOf(right) < 0 ? 99 : categoryOrder.indexOf(right)))
        .map(([category, items]) => `<tr class="parameter-category-row" data-parameter-category="${escapeHtml(category)}"><th colspan="7"><b>${escapeHtml(category)}</b><span>${escapeHtml(categoryStatus(category) || '等待关联状态数据')}</span></th></tr>${items.map(renderParameterRow).join('')}`)
        .join('');
      $('parameterEditorRows').querySelectorAll('[data-parameter-id]').forEach(input => input.addEventListener(input.tagName === 'SELECT' ? 'change' : 'input', () => {
        const draftValue = input.value.trim();
        parameterDrafts.set(input.dataset.parameterId, draftValue);
        parameterWriteStatus.set(input.dataset.parameterId, { state: 'idle', text: parameterHasValue(draftValue) ? '待写入' : '等待修改值' });
        parameterWriteDetails.delete(input.dataset.parameterId);
        if (pendingParameterAction?.changes?.some(change => change.definition.id === input.dataset.parameterId)) pendingParameterAction = null;
        const drafts = [...parameterDrafts].filter(([, value]) => parameterHasValue(value)).map(([definitionId, value]) => ({ definitionId, value }));
        globalThis.LinkbusRuntime?.publish?.({ parameterDraft: drafts.at(-1) || null, parameterDrafts: drafts });
        const tableRow = input.closest('tr');
        const button = tableRow?.querySelector('[data-write-parameter]');
        const status = tableRow?.querySelector('[data-write-status]');
        if (button) button.disabled = !parameterDraftIsValid(input.dataset.parameterId, draftValue);
        if (status) {
          status.className = 'write-status idle';
          status.textContent = parameterHasValue(draftValue) ? '待写入' : '等待修改值';
        }
        updateParameterApplyState();
        const capability = parameterCapabilities.get(input.dataset.parameterId);
        if (input.tagName === 'SELECT' && sessionProtocol() === 'xa' && capability?.requiresExplicitWrite !== true && parameterDraftIsValid(input.dataset.parameterId, draftValue)) {
          void writeSingleParameter(input.dataset.parameterId);
        }
      }));
      $('parameterEditorRows').querySelectorAll('[data-write-parameter]').forEach(button => button.addEventListener('click', () => writeSingleParameter(button.dataset.writeParameter)));
      $('parameterEditorRows').querySelectorAll('[data-verify-persistence]').forEach(button => button.addEventListener('click', () => verifyParameterPersistence(button.dataset.verifyPersistence)));
    } else {
      for (const { row, classification } of classified) {
        const enabled = classification.key === 'editable' && gateReasons.length === 0 && !parameterOperationBusy;
        const editor = $('parameterEditorRows').querySelector(`[data-parameter-id="${CSS.escape(row.id)}"]`);
        const current = $('parameterEditorRows').querySelector(`[data-current-parameter="${CSS.escape(row.id)}"]`);
        const button = $('parameterEditorRows').querySelector(`[data-write-parameter="${CSS.escape(row.id)}"]`);
        const status = $('parameterEditorRows').querySelector(`[data-write-status="${CSS.escape(row.id)}"]`);
        const details = $('parameterEditorRows').querySelector(`[data-write-details="${CSS.escape(row.id)}"]`);
        const writeState = parameterWriteStatus.get(row.id) || { state: 'idle', text: enabled ? '等待修改值' : '不可执行' };
        if (editor) editor.disabled = !enabled;
        if (current) current.innerHTML = currentParameterValue(row);
        if (button) button.disabled = !enabled || !parameterDraftIsValid(row.id, parameterDrafts.get(row.id));
        if (status) {
          status.className = `write-status ${writeState.state}`;
          status.textContent = writeState.text;
        }
        if (details) {
          const rowDetails = parameterRowWriteDetails(row);
          details.className = `parameter-row-result ${rowDetails.state}`.trim();
          details.hidden = !rowDetails.html;
          details.innerHTML = rowDetails.html;
        }
      }
      for (const [category] of grouped) {
        const categoryRow = [...$('parameterEditorRows').querySelectorAll('[data-parameter-category]')].find(item => item.dataset.parameterCategory === category);
        if (categoryRow) categoryRow.querySelector('span').textContent = categoryStatus(category) || '等待关联状态数据';
      }
    }
    bindParameterRowActions();
    if (activeEditor && !structureUnchanged) {
      const editor = $('parameterEditorRows').querySelector(`[data-parameter-id="${CSS.escape(activeEditor.id)}"]`);
      if (editor) {
        editor.focus({ preventScroll: true });
        if (editor.setSelectionRange && activeEditor.start !== null && activeEditor.end !== null) {
          editor.setSelectionRange(activeEditor.start, activeEditor.end);
        }
      }
    }
    updateParameterApplyState();
  }

  function updateParameterApplyState() {
    const gate = serialGate();
    const currentIds = new Set(parameterRowsForCurrentContext().map(row => row.id));
    const hasDraft = [...parameterDrafts].some(([id, value]) => currentIds.has(id) && parameterDraftIsValid(id, value));
    const applyButton = $('parameterApplyButton');
    if (applyButton) applyButton.disabled = parameterOperationBusy || !gate.available || !gate.connected || !gate.identityMatched || !hasDraft;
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
    const runtime = runtimeSession();
    const connection = parameterConnection(runtime);
    const protocol = sessionProtocol(runtime);
    const profile = $('debugProfile').value || runtime.detectedProfile || runtime.profile || '';
    const results = [];
    for (const change of changes) {
      const numericValue = Number(change.value);
      if (!Number.isFinite(numericValue)) throw new Error(`${change.definition.field}目标值不是有效数字`);
      const response = await fetch('/api/parameters/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          protocol,
          profile,
          definitionId: change.definition.id,
          value: numericValue,
          slave: parameterSlave(runtime),
          ...connection,
        }),
      });
      const result = await response.json();
      if (!response.ok) {
        const error = new Error(result.error || result.reason || `参数写入失败 HTTP ${response.status}`);
        error.details = result;
        throw error;
      }
      if (result.verified && result.stability === 'written-and-stable') parameterCurrentValues.set(change.definition.id, result);
      results.push(result);
    }
    return {
      verified: results.length > 0 && results.every(result => result.verified === true),
      message: results.map(result => result.message).filter(Boolean).join('；'),
      results,
    };
  }

  async function writeSingleParameter(id) {
    const row = parameterRowsForCurrentContext().find(item => item.id === id);
    const value = parameterDrafts.get(id);
    if (!row || value === undefined || value === '' || parameterClassification(row).key !== 'editable') return;
    const capability = parameterCapabilities.get(id);
    const verificationLabel = capability?.verificationMode === 'device-acknowledgement' ? '设备应答确认' : '回读验证与失败恢复';
    parameterWriteDetails.delete(id);
    if (sessionProtocol() !== 'xa') {
      pendingParameterAction = {
        title: `“${row.field}”目标值 ${value}，写入后执行${verificationLabel}。`,
        changes: [{ definition: row, value }],
      };
      parameterOperationNotice = null;
      renderParameterEditor();
      return;
    }
    try {
      const runtime = runtimeSession();
      const request = ++parameterPreviewRequest;
      const context = `${sessionProtocol(runtime)}|${$('debugProfile').value || runtime.detectedProfile || runtime.profile || ''}|${runtime.connectionGeneration ?? 0}`;
      const response = await fetch('/api/parameters/preview', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ protocol: sessionProtocol(runtime), profile: $('debugProfile').value || runtime.detectedProfile || runtime.profile || '', definitionId: id, value: Number(value), slave: parameterSlave(runtime), ...parameterConnection(runtime) }),
      });
      const preview = await response.json();
      if (!response.ok) throw new Error(preview.error || preview.reason || `HEX 生成失败 HTTP ${response.status}`);
      const currentRuntime = runtimeSession();
      const currentContext = `${sessionProtocol(currentRuntime)}|${$('debugProfile').value || currentRuntime.detectedProfile || currentRuntime.profile || ''}|${currentRuntime.connectionGeneration ?? 0}`;
      if (request !== parameterPreviewRequest || context !== currentContext || parameterDrafts.get(id) !== value) return;
      pendingParameterAction = {
        title: `“${row.field}”目标值 ${value}，确认 HEX 后下发并执行${verificationLabel}。`,
        changes: [{ definition: row, value, preview }],
      };
      parameterOperationNotice = null;
    } catch (error) {
      if (error?.name === 'AbortError') return;
      parameterWriteDetails.set(id, { state: 'error', title: '无法生成写入 HEX', message: error.message });
      parameterWriteStatus.set(id, { state: 'error', text: `无法生成写入 HEX · ${error.message}` });
      parameterOperationNotice = null;
    }
    renderParameterEditor();
  }

  async function confirmPendingParameterAction() {
    if (!pendingParameterAction || parameterOperationBusy) return;
    const action = pendingParameterAction;
    pendingParameterAction = null;
    parameterOperationBusy = true;
    parameterOperationNotice = null;
    for (const change of action.changes) {
      parameterWriteStatus.set(change.definition.id, { state: 'writing', text: '正在写入…' });
      parameterWriteDetails.set(change.definition.id, { state: 'writing', title: '正在写入', message: `正在下发“${change.definition.field}”并等待设备验证。` });
    }
    renderParameterEditor();
    try {
      const result = await executeParameterChanges(action.changes);
      const failedIndex = result.results.findIndex(item => !parameterWriteVerified(item));
      if (!result?.verified || failedIndex >= 0) {
        const item = result.results[Math.max(0, failedIndex)] || {};
        const error = new Error(item.message || result?.message || '设备未确认参数写入');
        error.details = item;
        error.change = action.changes[Math.max(0, failedIndex)];
        throw error;
      }
      for (let index = 0; index < action.changes.length; index++) {
        const change = action.changes[index];
        const item = result.results[index];
        parameterDrafts.delete(change.definition.id);
        parameterWriteStatus.set(change.definition.id, {
          state: 'success',
          text: item?.stability === 'acknowledged-by-device' ? '设备已应答接受 · 协议不支持当前值回读' : `本次连接内稳定 · ${item?.observationReadbacks || 0} 次回读一致 · 待断电验证`,
        });
        if (item?.persistence === 'pending-power-cycle-verification') {
          parameterPersistencePending.set(parameterPersistenceKey(change.definition.id), { targetValue: item.value });
        }
        parameterWriteDetails.set(change.definition.id, {
          state: 'success',
          title: '写入成功',
          message: item?.message || result.message || '设备已确认参数写入。',
          details: parameterResultDetails(item || {}, change.value),
        });
      }
    } catch (error) {
      const failedChange = error.change || action.changes.find(change => parameterWriteStatus.get(change.definition.id)?.state === 'writing') || action.changes[0];
      for (const change of action.changes) {
        if (parameterWriteStatus.get(change.definition.id)?.state === 'writing') {
          parameterWriteStatus.set(change.definition.id, { state: 'error', text: `写入失败 · ${error.message}` });
          parameterWriteDetails.set(change.definition.id, {
            state: 'error',
            title: '写入失败',
            message: error.message,
            details: parameterResultDetails(error.details || {}, change === failedChange ? failedChange?.value ?? '' : change.value),
          });
        }
      }
    } finally {
      parameterOperationBusy = false;
    }
    renderParameterEditor();
  }

  async function verifyParameterPersistence(id) {
    const row = parameterRowsForCurrentContext().find(item => item.id === id);
    const status = parameterWriteStatus.get(id) || { state: 'idle', text: '待断电验证' };
    const pendingKey = parameterPersistenceKey(id);
    if (!row || !parameterPersistencePending.has(pendingKey)) return;
    const runtime = runtimeSession();
    const connection = parameterConnection(runtime);
    parameterWriteStatus.set(id, { ...status, state: 'writing', text: '正在读取断电重连后的设备值…' });
    renderParameterEditor();
    try {
      const response = await fetch('/api/parameters/verify-persistence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          protocol: sessionProtocol(runtime),
          profile: $('debugProfile').value || runtime.detectedProfile || runtime.profile || '',
          definitionId: id,
          slave: parameterSlave(runtime),
          ...connection,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || `参数持久化验证失败 HTTP ${response.status}`);
      if (result.state === 'persisted-after-power-cycle') {
        parameterCurrentValues.set(id, { value: result.actualValue, unit: result.unit || row.unit });
        parameterPersistencePending.delete(pendingKey);
        parameterWriteStatus.set(id, { state: 'success', text: '断电重连后保持 · 参数持久化验证通过' });
      } else {
        parameterPersistencePending.delete(pendingKey);
        parameterWriteStatus.set(id, { state: 'error', text: `断电重连后未保持 · 实际值 ${result.actualValue}` });
      }
    } catch (error) {
      parameterWriteStatus.set(id, { ...status, state: 'error', text: `持久化验证失败 · ${error.message}` });
    }
    renderParameterEditor();
  }

  async function applyParameterChanges() {
    const gate = serialGate();
    if (!gate.available || !gate.connected || !gate.identityMatched) return renderParameterEditor();
    const family = $('protocol').value;
    const profile = $('debugProfile').value;
    const changes = parameterRowsForCurrentContext().filter(row => parameterClassification(row).key === 'editable' && parameterDrafts.get(row.id) !== undefined && parameterDrafts.get(row.id) !== '').map(row => ({ definition: row, value: parameterDrafts.get(row.id) }));
    if (!changes.length) return;
    pendingParameterAction = {
      title: `向 ${names[family]} · ${profile || '当前识别型号'} 写入 ${changes.length} 项参数，系统将逐项验证。`,
      changes,
    };
    parameterOperationNotice = null;
    renderParameterEditor();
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
    const family = sessionProtocol(runtime);
    const profile = runtime.detectedProfile || runtime.profile || '';
    const faultState = globalThis.LinkbusFaultUiModel.buildFaultState({ entries, protocol: family, profile, frames: liveFrames });
    const activeFaults = faultState.items.filter(item => item.active);
    const rowHasCurrentFault = row => globalThis.LinkbusFaultUiModel.rowIsActive(row) && activeFaults.some(item => globalThis.LinkbusFaultUiModel.rowMatchesFault(row, item));
    const frameHasCurrentFault = frame => (frame.rows || []).some(rowHasCurrentFault);
    const sourceFrames = dock.paused ? dock.frozen : liveFrames;
    const filteredFrames = sourceFrames.filter(frame => dock.direction === 'all' || frame.dir === dock.direction);
    const filtered = filteredFrames.slice(-PAGE_DOCK_RENDER_LIMIT);
    const directionButtons = [['all', '全部'], ['TX', 'TX'], ['RX', 'RX']]
      .map(([value, label]) => `<button class="direction-button ${dock.direction === value ? 'selected' : ''}" data-dock-direction="${value}" aria-pressed="${dock.direction === value}">${label}</button>`).join('');
    const parsedFrames = filtered.map(frame => {
      const rows = Array.isArray(frame.rows) ? frame.rows : [];
      const frameFault = frameHasCurrentFault(frame);
      const direction = String(frame.dir || 'RX').toUpperCase();
      if (/错误|无效|invalid/i.test(frame.checksum || '')) {
        return `<div class="page-parse-error direction-${direction.toLowerCase()}"><time>[${escapeHtml(frame.time)}]</time><b>CRC校验失败</b><span>${escapeHtml(frame.notice || '字节段可能从报文中间开始，已停止字段解析')}</span><code>${escapeHtml(frame.hex)}</code></div>`;
      }
      const columnHead = '<div class="page-parse-column-head"><span>字节指令</span><span>数据类型</span><span>单位</span><span>字段/位段</span><span>解析值</span><span>功能/状态</span><span>描述</span></div>';
      const body = rows.length ? rows.map(row => {
        const parsedValue = row.value;
        const rowKind = row.type === 'Bit' ? 'parse-bit-row' : row.type === '综合状态' ? 'parse-summary-row' : 'parse-register-row';
        return `<div class="page-parse-row ${rowKind} tone-${escapeHtml(row.tone || 'normal')} ${rowHasCurrentFault(row) ? 'fault-byte-active' : ''}"><code>${escapeHtml(row.bytes || row.register || '—')}</code><span>${escapeHtml(row.type || '—')}</span><span>${escapeHtml(row.unit || '~')}</span><span>${escapeHtml(row.field || row.register || '—')}</span><b>${escapeHtml(parsedValue ?? '—')}</b><strong>${escapeHtml(row.status || '—')}</strong><small>${escapeHtml(row.description || row.note || '—')}</small></div>`;
      }).join('') : `<p class="empty">${escapeHtml(frame.notice || '该报文暂无可显示的协议字段。')}</p>`;
      return `<article class="page-parse-group direction-${direction.toLowerCase()} ${frameFault ? 'fault-frame-active' : ''}"><header><time>[${escapeHtml(frame.time)}]</time><b>${escapeHtml(direction)}</b><code>${escapeHtml(frame.hex)}</code></header>${columnHead}${body}</article>`;
    }).join('');
    const rawFrames = filtered.map((frame, index) => `<div class="page-frame-row ${frameHasCurrentFault(frame) ? 'fault-frame-active' : ''}" data-dock-frame="${index}"><time>${escapeHtml(frame.time)}</time><b class="${String(frame.dir || '').toLowerCase()}">${escapeHtml(frame.dir)}</b><code>${escapeHtml(frame.hex)}</code>${frame.source === 'import' ? '<span class="frame-source">导入</span>' : ''}</div>`).join('');
    root.innerHTML = `<header><div><span>PAGE FRAME STREAM</span><h2>报文解析与读取</h2></div><div class="page-frame-actions"><div class="direction-buttons" role="group" aria-label="报文方向">${directionButtons}</div><button data-dock-pause>${dock.paused ? '继续' : '暂停'}</button><button data-dock-export>导出</button><button data-dock-clear>清空</button></div></header><div class="page-frame-grid"><section class="page-parse-list" data-column="parsed"><div class="page-column-heading"><b>报文解析</b><span>按当前运行协议实时转换</span></div>${parsedFrames || '<p class="empty">当前协议暂无解析数据。</p>'}</section><section class="page-frame-list" data-column="raw"><div class="page-column-heading"><b>报文读取</b><span>设备原始收发数据</span></div>${rawFrames || '<p class="empty">当前协议暂无报文记录。</p>'}</section></div>`;
    root.querySelectorAll('[data-dock-direction]').forEach(button => button.addEventListener('click', () => { dock.direction = button.dataset.dockDirection; renderPageFrameDock(name); }));
    root.querySelector('[data-dock-pause]').addEventListener('click', () => { dock.paused = !dock.paused; dock.frozen = dock.paused ? liveFrames.slice() : []; renderPageFrameDock(name); });
    root.querySelector('[data-dock-export]').addEventListener('click', () => exportDockFrames(name, filteredFrames));
    root.querySelector('[data-dock-clear]').addEventListener('click', () => { dock.cutoff = Math.max(Date.now(), ...liveFrames.map(frame => Number(frame.ts) + 1)); dock.frozen = []; renderPageFrameDock(name); });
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
    renderVisibleWorkspaceImmediately();
  }

  $('protocol').addEventListener('change', event => syncProtocol(event.target.value));
  $('debugProtocol').addEventListener('change', event => syncProtocol(event.target.value));
  $('debugProfile').addEventListener('change', () => { renderDebug(); renderService(); renderOperations(); });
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
  $('parameterApplyButton')?.addEventListener('click', applyParameterChanges);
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
})();
