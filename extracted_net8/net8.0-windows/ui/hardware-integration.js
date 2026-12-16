(function () {
  const $ = id => document.getElementById(id);
  const protocols = globalThis.LinkbusProtocolView.protocols;
  const frames = [];
  const pendingDeviceFrames = [];
  let runtimePresentationDirty = false;
  let state = { connected: false, state: 'offline', error: '桌面串口宿主未连接。', ports: [] };
  let rxCursor = 0;
  let eventCursor = 0;
  let paused = false;
  let sessionStarted = new Date().toISOString();
  let selectedFrame = null;
  let followLatestFrame = true;
  let pollTimer = null;
  let pollInFlight = null;
  let activePollInFlight = null;
  let activePollIndex = 0;
  let activePollAt = 0;
  let serialOperationEpoch = 0;
  let activeConnection = null;
  let frameDirection = 'all';
  const FRAME_RENDER_LIMIT = 240;
  const PARSER_RENDER_LIMIT = 30;
  const protocolAddresses = protocol => ({ tb: [0x03, 0x04, 0x05], aio: [0x01, 0x02, 0x03] }[protocol] || null);
  const taiBitReadPlan = [
    [0xA100, 1], [0xA101, 1], [0xA102, 1], [0xA103, 1],
    [0xA108, 1], [0xA109, 1], [0xA300, 1], [0xA303, 1],
    [0xA304, 2], [0xA315, 1], [0xA316, 1], [0xA317, 1],
    [0xA318, 1], [0xA319, 1],
  ];
  const createProtocolStream = protocol => protocol === 'xa' ? new globalThis.LinkbusXiaoanStream() : new globalThis.LinkbusModbusStream(40, protocolAddresses(protocol));
  let stream = createProtocolStream('xa');
  const modbusRequests = globalThis.LinkbusLiveUiModel.createModbusRequestTracker();
  let latestHardwareFrame = null;
  let deviceState = globalThis.LinkbusLiveDeviceState.createDeviceState('xa');
  let latestRawHex = '';
  let zoom = Number(localStorage.getItem('linkbus.zoom') || '1');
  let dark = localStorage.getItem('linkbus.theme') === 'dark';

  const hostAvailable = () => location.protocol === 'https:' && location.hostname === 'app.local';
  const currentProtocol = () => $('protocol').value;
  const runtimeSession = () => globalThis.LinkbusRuntime.getState();
  const runtimeFrames = () => {
    const runtime = runtimeSession();
    return runtime.protocol === currentProtocol() && Array.isArray(runtime.frames) ? runtime.frames : [];
  };
  const download = (name, content, type) => {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const escapeHtml = value => String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

  function renderStatus() {
    const port = state.port ? ` · ${state.port}` : '';
    const connected = state.connected === true;
    $('sessionText').textContent = connected ? `实物串口已打开${port}` : `${state.state === 'scanning' ? '等待串口' : '未连接设备'}${port}`;
    $('sessionState').classList.toggle('disconnected', !connected);
    $('communicationState').textContent = connected ? state.busState === 'active' ? '已连接 · 总线有数据' : '已连接 · 总线静默监听' : '串口未连接';
    $('disconnectButton').textContent = connected || state.enabled ? '断开设备' : '连接实物';
    $('serialError').textContent = state.error || (!connected && hostAvailable() ? '未连接；请选择电脑实际枚举到的 COM 口后连接。' : '');
    renderMetrics();
    if (state.port && [...$('serialPort').options].some(option => option.value === state.port)) $('serialPort').value = state.port;
  }

  function renderFrames() {
    const runtime = runtimeSession();
    const sessionFrames = runtimeFrames();
    const list = $('frameList');
    const previousScrollTop = list.scrollTop;
    const visible = sessionFrames
      .map((frame, index) => ({ frame, index }))
      .filter(({ frame }) => !frame.hidden && (frame.source === 'device' || frame.source === 'import') && (frameDirection === 'all' || frame.dir === frameDirection))
      .slice(-FRAME_RENDER_LIMIT);
    const faultState = globalThis.LinkbusFaultUiModel.buildFaultState({ entries: globalThis.LinkbusProtocolLibraryEntries || [], protocol: currentProtocol(), profile: runtime.detectedProfile || '', frames: sessionFrames });
    const activeFaults = faultState.items.filter(item => item.active);
    const frameHasCurrentFault = frame => (frame.rows || []).some(row => globalThis.LinkbusFaultUiModel.rowIsActive(row) && activeFaults.some(item => globalThis.LinkbusFaultUiModel.rowMatchesFault(row, item)));
    const groups = [['TX', visible.filter(({ frame }) => frame.dir === 'TX')], ['RX', visible.filter(({ frame }) => frame.dir === 'RX')]];
    list.innerHTML = groups.filter(([, rows]) => rows.length).map(([direction, rows]) => `<section class="frame-group direction-${direction.toLowerCase()}"><h3>${direction === 'RX' ? '接收 RX' : '发送 TX'}<small>显示最近 ${rows.length} 条</small></h3>${rows.map(({ frame, index }) => { const fault = frameHasCurrentFault(frame); return `<button class="frame ${selectedFrame === frame ? 'selected' : ''} ${fault ? 'fault-frame-active' : ''}" data-frame-index="${index}" ${fault ? 'data-fault-frame="true"' : ''}><time>${escapeHtml(frame.time)}</time><b class="${frame.dir.toLowerCase()}">${frame.dir}</b><code>${escapeHtml(frame.hex)}</code>${frame.source === 'import' ? `<small class="frame-source">文件导入报文</small>` : ''}</button>`; }).join('')}</section>`).join('') || '<p class="empty">设备未连接，请连接设备</p>';
    const counts = sessionFrames.reduce((result, frame) => {
      if (frame.source === 'device' && frame.dir === 'TX') result.tx += 1;
      else if (frame.source === 'device' && frame.dir === 'RX') result.rx += 1;
      else if (frame.source === 'import') result.imported += 1;
      return result;
    }, { tx: 0, rx: 0, imported: 0 });
    list.closest('.panel').querySelector('footer').innerHTML = `<span><b class="${runtime.connected ? 'green-dot' : 'session-offline-dot'}"></b><span id="communicationState">${runtime.connected ? state.busState === 'active' ? '已连接 · 总线有数据' : '已连接 · 总线静默监听' : '串口未连接'}</span></span><span>设备 TX ${counts.tx}</span><span>设备 RX ${counts.rx}</span><span>导入 ${counts.imported}</span>`;
    if (followLatestFrame) requestAnimationFrame(() => {
      list.scrollTop = list.scrollHeight;
    });
    else list.scrollTop = previousScrollTop;
  }
  function renderSelectedFrame() {
    const parseRoot = $('parseRowsContent') || $('parseRows');
    const parserDirection = $('parserDirection').value;
    const sessionFrames = runtimeFrames();
    const visible = globalThis.LinkbusLiveUiModel.recentParsedFrames(sessionFrames, currentProtocol(), parserDirection, PARSER_RENDER_LIMIT);
    const runtime = runtimeSession();
    const faultState = globalThis.LinkbusFaultUiModel.buildFaultState({ entries: globalThis.LinkbusProtocolLibraryEntries || [], protocol: currentProtocol(), profile: runtime.detectedProfile || '', frames: sessionFrames });
    const activeFaults = faultState.items.filter(item => item.active);
    const rowHasCurrentFault = row => globalThis.LinkbusFaultUiModel.rowIsActive(row) && activeFaults.some(item => globalThis.LinkbusFaultUiModel.rowMatchesFault(row, item));
    const frameHasCurrentFault = frame => (frame.rows || []).some(rowHasCurrentFault);
    if (!visible.length) {
      parseRoot.innerHTML = '<p class="empty">当前筛选条件下没有可解析报文。</p>';
      $('parseBasis').textContent = `${protocols[currentProtocol()].detail} · 当前协议库`;
      return;
    }
    if (!visible.includes(selectedFrame)) selectedFrame = visible.at(-1);
    const columnHead = '<div class="parse-column-head"><span>字节指令</span><span>数据类型</span><span>单位</span><span>字段/位段</span><span>解析值</span><span>功能/状态</span><span>描述</span></div>';
    const wireLines = frame => {
      const paired = String(frame.hex || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => {
        const match = line.match(/^(TX|RX)\s*:\s*(.+)$/i);
        return match ? { direction: match[1].toUpperCase(), hex: match[2] } : null;
      }).filter(Boolean);
      return paired.length ? paired : [{ direction: frame.dir, hex: frame.hex }];
    };
    parseRoot.innerHTML = visible.map(frame => {
      const rows = frame.rows || [];
      const frameFault = frameHasCurrentFault(frame);
      const title = frame.dir === 'TX' ? '发送 TX' : '接收 RX';
      const summary = [frame.time, frame.checksum, `${rows.length} 项`].filter(Boolean).join(' · ');
      const meta = frame.meta || {};
      const groupTitle = [title, meta.deviceAddress && `设备${meta.deviceAddress}`, meta.functionCode && `功能码${meta.functionCode}`, meta.startAddress && meta.startAddress !== '0x0000' && `起始${meta.startAddress}`, meta.registerValue && `写入${meta.registerValue}`, meta.registerCount ? `${meta.registerCount}项` : ''].filter(Boolean).join(' · ');
      const checksumInvalid = /错误|无效|invalid/i.test(frame.checksum || '');
      if (checksumInvalid) {
        const direction = String(frame.dir || 'RX').toUpperCase();
        return `<div class="parse-sequence"><div class="parse-error-line direction-${direction.toLowerCase()}" data-direction="${escapeHtml(direction)}"><time>[${escapeHtml(frame.time)}]</time><b>CRC校验失败</b><span>${escapeHtml(frame.notice || '字节段可能从报文中间开始，已停止字段解析')}</span><code>${escapeHtml(frame.hex)}</code></div></div>`;
      }
      const body = rows.length ? rows.map(row => {
        const parsedValue = row.value;
        const rowKind = row.type === 'Bit' ? 'parse-bit-row' : row.type === '综合状态' ? 'parse-summary-row' : 'parse-register-row';
        return `<div class="parse-row ${rowKind} tone-${escapeHtml(row.tone || 'normal')} ${rowHasCurrentFault(row) ? 'fault-byte-active' : ''}"><code>${escapeHtml(row.bytes || row.register || '—')}</code><span>${escapeHtml(row.type || '—')}</span><span>${escapeHtml(row.unit || '~')}</span><span>${escapeHtml(row.field || row.register || '—')}</span><b>${escapeHtml(parsedValue ?? '—')}</b><strong>${escapeHtml(row.status || '—')}</strong><small>${escapeHtml(row.description || row.note || '—')}</small></div>`;
      }).join('') : `<p class="empty">${escapeHtml(frame.notice || (frame.source === 'device' ? '已记录真实字节流；当前协议库暂不能确认字段映射。' : '当前协议库不能确认此报文的字段映射。'))}</p>`;
      const direction = frame.dir.toLowerCase();
      const checksumTone = /通过|valid/i.test(frame.checksum || '') ? 'checksum-valid' : 'checksum-unknown';
      const raw = wireLines(frame).map(line => {
        const lineDirection = line.direction.toUpperCase();
        const lineTone = lineDirection.toLowerCase();
        const operation = lineDirection === 'TX' ? '请求' : '响应';
        const protocolLabel = currentProtocol() === 'xa' ? '小安协议' : 'MODBUS';
        const detail = [meta.deviceAddress && `从机${meta.deviceAddress}`, meta.functionCode && `功能码${meta.functionCode}`].filter(Boolean).join(' · ');
        return `<div class="parse-wire-line direction-${lineTone} ${frameFault ? 'fault-frame-active' : ''}" data-direction="${lineDirection}"><time>[${escapeHtml(frame.time)}]</time><b class="${lineTone}">${lineDirection}</b><span>${protocolLabel}${operation}${detail ? ` · ${escapeHtml(detail)}` : ''}</span><code>${escapeHtml(line.hex)}</code></div>`;
      }).join('');
      const readRequestOnly = frame.dir === 'TX' && meta.functionCode === '0x03';
      const group = readRequestOnly ? '' : `<section class="parse-group direction-${direction} ${checksumTone} ${frameFault ? 'fault-frame-active' : ''} ${frame === selectedFrame ? 'selected latest' : ''}"><h3><span>${escapeHtml(groupTitle)}</span><small>${escapeHtml(summary)}</small></h3>${columnHead}${body}</section>`;
      return `<div class="parse-sequence">${raw}${group}</div>`;
    }).join('');
    const latest = visible.at(-1);
    $('parseBasis').textContent = latest.source === 'import' ? `${protocols[latest.protocol].detail} · 导入校验` : `${protocols[currentProtocol()].detail} · ${runtimeSession().detectedProfile || '自动识别中'}`;
    $("parseRows").ondblclick = event => { if (!event.target.closest('button')) $("parseRows").classList.toggle("expanded"); };
    if (followLatestFrame) requestAnimationFrame(() => {
      parseRoot.scrollTop = parseRoot.scrollHeight;
      const parserSurface = $('parseRows');
      if (parserSurface && parserSurface !== parseRoot) parserSurface.scrollTop = parserSurface.scrollHeight;
    });
  }

  function rememberModbusRequest(request, timestamp) {
    modbusRequests.remember(request, timestamp);
  }

  function matchModbusRequest(bytes, timestamp) {
    return modbusRequests.match(bytes, timestamp);
  }

  function publishRuntimePresentation(extra = {}) {
    globalThis.LinkbusRuntime.publish({
      role: $('modbusSlave').value,
      hostAvailable: hostAvailable(),
      baud: Number($('baud').value),
      deviceState,
      device: globalThis.LinkbusLiveUiModel.runtimeDeviceModel(deviceState, protocols[currentProtocol()]),
      ...extra,
    });
  }

  function clearLocalDeviceFrames() {
    frames.splice(0, frames.length, ...frames.filter(frame => frame.source === 'import'));
    pendingDeviceFrames.length = 0;
    runtimePresentationDirty = false;
    latestHardwareFrame = null;
    latestRawHex = '';
    selectedFrame = null;
  }

  function resetRealSession() {
    clearLocalDeviceFrames();
    stream = createProtocolStream(currentProtocol());
    modbusRequests.clear();
    deviceState = globalThis.LinkbusLiveDeviceState.createDeviceState(currentProtocol());
  }

  function normalizePort(value) {
    return String(value || '').trim().toUpperCase();
  }

  function connectionIdentity(snapshot) {
    if (snapshot?.connected !== true) return null;
    const port = normalizePort(snapshot.port || snapshot.requestedPort);
    const connectedAt = Number(snapshot.connectedAt);
    const connectionGeneration = Number(snapshot.connectionGeneration);
    if (!port || !Number.isFinite(connectedAt) || connectedAt <= 0) return null;
    return Number.isInteger(connectionGeneration) && connectionGeneration > 0
      ? { port, connectedAt, connectionGeneration }
      : { port, connectedAt };
  }

  function sameConnection(left, right) {
    return left === right || Boolean(left && right
      && left.port === right.port
      && left.connectedAt === right.connectedAt
      && (left.connectionGeneration || 0) === (right.connectionGeneration || 0));
  }

  function invalidateSerialOperations() {
    serialOperationEpoch += 1;
    return serialOperationEpoch;
  }

  function transitionSerialState(snapshot) {
    const runtime = globalThis.LinkbusRuntime.getState();
    const nextConnection = connectionIdentity(snapshot);
    if (sameConnection(activeConnection, nextConnection)) return false;
    resetRealSession();
    if (activeConnection || runtime.connected) globalThis.LinkbusRuntime.transition({ type: 'serial-disconnected' });
    activeConnection = null;
    if (nextConnection) {
      const generation = nextConnection.connectionGeneration > 0
        ? { connectionGeneration: nextConnection.connectionGeneration }
        : {};
      globalThis.LinkbusRuntime.transition({
        type: 'serial-connected',
        port: nextConnection.port,
        connectedAt: nextConnection.connectedAt,
        ...generation,
        serial: {
          ...generation,
          baud: Number($('baud').value),
          dataBits: Number($('dataBits').value),
          stopBits: $('stopBits').value,
          parity: $('parity').value,
        },
      });
      activeConnection = nextConnection;
    }
    return true;
  }

  function transitionDetectedProfile(profile) {
    if (!profile || profile === globalThis.LinkbusRuntime.getState().detectedProfile) return;
    clearLocalDeviceFrames();
    deviceState = globalThis.LinkbusLiveDeviceState.createDeviceState(currentProtocol());
    globalThis.LinkbusRuntime.transition({ type: 'profile-detected', profile });
  }

  function itemMatchesActiveConnection(item) {
    if (!activeConnection || state.connected !== true) return false;
    const itemPort = normalizePort(item?.port);
    const timestamp = Number(item?.ts);
    return (!itemPort || itemPort === activeConnection.port)
      && Number.isFinite(timestamp)
      && timestamp >= activeConnection.connectedAt;
  }

  function recordDeviceFrame(frame) {
    const runtime = globalThis.LinkbusRuntime.getState();
    if (state.connected !== true || runtime.connected !== true || runtime.protocol !== currentProtocol()) return null;
    const connectionGeneration = runtime.connectionGeneration;
    const scopedFrame = { ...frame, protocol: currentProtocol(), connectionGeneration };
    frames.push(scopedFrame);
    pendingDeviceFrames.push(scopedFrame);
    runtimePresentationDirty = true;
    return scopedFrame;
  }

  function flushDeviceRuntimeBatch() {
    if (!pendingDeviceFrames.length) return;
    const batch = pendingDeviceFrames.splice(0, pendingDeviceFrames.length);
    globalThis.LinkbusRuntime.transition({
      type: 'frames-recorded',
      protocol: batch[0].protocol,
      connectionGeneration: batch[0].connectionGeneration,
      frames: batch,
    });
    if (!runtimePresentationDirty) return;
    runtimePresentationDirty = false;
    publishRuntimePresentation();
  }

  function replaceWithImportedFrames(importedFrames) {
    globalThis.LinkbusRuntime.transition({ type: 'frames-cleared' });
    const runtime = runtimeSession();
    const normalized = importedFrames.map(frame => {
      const { connectionGeneration, ...rest } = frame || {};
      return { ...rest, protocol: currentProtocol(), connectionGeneration: runtime.connectionGeneration, source: 'import' };
    });
    frames.splice(0, frames.length, ...normalized);
    for (const frame of normalized) globalThis.LinkbusRuntime.transition({ type: 'frame-recorded', protocol: currentProtocol(), connectionGeneration: runtime.connectionGeneration, frame });
    selectedFrame = frames.at(-1) || null;
  }

  function renderMetrics() {
    const runtime = runtimeSession();
    const models = globalThis.LinkbusLiveUiModel.buildMetricModels(runtime.deviceState || globalThis.LinkbusLiveDeviceState.createDeviceState(currentProtocol()), { ...state, connected: runtime.connected }, currentProtocol());
    const metrics = $('metrics');
    if (!metrics.children.length) metrics.innerHTML = models.map(model => `<div class="metric-pill"><span>${model.label}</span><b>—</b><small></small><em>等待实测数据</em></div>`).join('');
    [...metrics.children].forEach((metric, index) => {
      const model = models[index];
      metric.querySelector('span').textContent = model.label;
      metric.classList.toggle('metric-live', model.tone === 'live' || model.tone === 'enabled' || model.tone === 'warning');
      metric.classList.toggle('metric-passenger', index === 3);
      metric.classList.toggle('metric-overweight', model.tone === 'warning');
      metric.classList.toggle('metric-disabled', model.tone === 'disabled');
      metric.querySelector('b').textContent = model.value;
      metric.querySelector('small').textContent = model.detail;
      metric.querySelector('em').textContent = model.status;
    });
  }
  function refreshProfiles() {
    const select = $('protocolProfile');
    const definitions = globalThis.LinkbusProtocolLibraryEntries || [];
    const profiles = [...new Map(definitions.filter(row => row.protocol === currentProtocol() && row.profileId).map(row => [row.profileId, row.profile || row.profileId]))];
    const profileSignature = `${currentProtocol()}|${profiles.map(([id, label]) => `${id}:${label}`).join('|')}`;
    if (select.dataset.optionSignature !== profileSignature) {
      select.innerHTML = '<option value="">自动识别中</option>' + profiles.map(([id, label]) => `<option value="${escapeHtml(id)}">${escapeHtml(label)}</option>`).join('');
      select.dataset.optionSignature = profileSignature;
    }
    select.value = deviceState.detectedProfile && profiles.some(([id]) => id === deviceState.detectedProfile) ? deviceState.detectedProfile : '';
    const rolesByProtocol = {
      xa: [['10', '控制器']],
      tb: [['04', '控制器 / MC'], ['03', 'BMS'], ['05', 'ECU']],
      om: [['10', '控制器']],
      aio: [['01', '控制器'], ['02', '电控'], ['03', 'BMS']],
    };
    const roles = rolesByProtocol[currentProtocol()] || [['01', '控制器']];
    const config = $('deviceConfig');
    const previousRole = $('modbusSlave').value;
    const roleSignature = `${currentProtocol()}|${roles.map(([address, role]) => `${address}:${role}`).join('|')}`;
    if (config.dataset.optionSignature !== roleSignature) {
      config.innerHTML = roles.map(([address, role]) => `<option value="${address}">自动识别 · ${role}（${address}）</option>`).join('');
      config.dataset.optionSignature = roleSignature;
      if (roles.some(([address]) => address === previousRole)) config.value = previousRole;
    }
    $('modbusSlave').value = config.value;
  }

  function handleCompleteFrame(result, timestamp, port) {
    if (runtimeSession().protocol !== currentProtocol()) return;
    const isRequest = result.kind === 'request';
    const request = isRequest && [3, 16].includes(result.bytes[1]) ? { address: result.bytes[0], functionCode: result.bytes[1], start: (result.bytes[2] << 8) | result.bytes[3], count: (result.bytes[4] << 8) | result.bytes[5] } : null;
    const matchedRequest = isRequest ? null : matchModbusRequest(result.bytes, timestamp);
    const parsed = isRequest ? globalThis.LinkbusFrameParser.parseLiveRequest(currentProtocol(), deviceState.detectedProfile, result.bytes) : globalThis.LinkbusFrameParser.parseLiveResponse(currentProtocol(), deviceState.detectedProfile, result.bytes, matchedRequest);
    if (request) rememberModbusRequest(request, timestamp);
    if (parsed.detectedProfile) {
      transitionDetectedProfile(parsed.detectedProfile);
      refreshProfiles();
    }
    if (parsed.checksum === 'valid' && parsed.rows?.some(row => row.semantic)) deviceState = globalThis.LinkbusLiveDeviceState.mergeParsedFrame(deviceState, parsed, timestamp);
    const role = result.bytes[0]?.toString(16).padStart(2, '0').toUpperCase();
    if (role && [...$('deviceConfig').options].some(option => option.value === role)) { $('deviceConfig').value = role; $('modbusSlave').value = role; }
    const checksum = result.checksum === 'valid' ? 'CRC 通过' : result.checksum === 'invalid' ? 'CRC 错误' : '长度/功能码待确认';
    const frame = recordDeviceFrame({ ts: timestamp, time: new Date(timestamp).toLocaleTimeString('zh-CN', { hour12: false }), dir: isRequest ? 'TX' : 'RX', hex: result.hex, label: `实时完整帧 · ${port}`, source: 'device', frameType: 'parsed', checksum, profile: deviceState.detectedProfile, rows: parsed.rows, meta: parsed.meta, notice: parsed.notice });
    if (!frame) return;
    latestRawHex = result.hex;
    if (!isRequest && parsed.checksum === 'valid') {
      latestHardwareFrame = frame;
    }
    if (parsed.checksum === 'valid' && followLatestFrame) selectedFrame = frame;
  }

  function handleXiaoanFrame(result, timestamp, port) {
    if (runtimeSession().protocol !== 'xa' || currentProtocol() !== 'xa') return;
    const parsed = globalThis.LinkbusFrameParser.parseXiaoanFrame(Uint8Array.from(result.bytes));
    transitionDetectedProfile(parsed.detectedProfile);
    if (parsed.checksum === 'valid') deviceState = globalThis.LinkbusLiveDeviceState.mergeParsedFrame(deviceState, parsed, timestamp);
    refreshProfiles();
    const frame = recordDeviceFrame({ ts: timestamp, time: new Date(timestamp).toLocaleTimeString('zh-CN', { hour12: false }), dir: 'RX', hex: result.hex, label: `小安实时完整帧 · ${port}`, source: 'device', frameType: 'parsed', checksum: parsed.checksum === 'valid' ? 'SUM 通过' : 'SUM 错误', profile: deviceState.detectedProfile, rows: parsed.rows, notice: parsed.notice });
    if (!frame) return;
    latestHardwareFrame = frame; latestRawHex = result.hex;
    if (followLatestFrame) selectedFrame = frame;
  }

  function handleUnverifiedBlock(bytes, timestamp, port) {
    if (runtimeSession().protocol !== currentProtocol()) return;
    const hex = bytes.map(value => value.toString(16).padStart(2, '0').toUpperCase()).join(' ');
    const frame = recordDeviceFrame({ ts: timestamp, time: new Date(timestamp).toLocaleTimeString('zh-CN', { hour12: false }), dir: 'RX', hex, label: `真实串口数据块 · ${port}`, source: 'device', frameType: 'raw', checksum: '协议帧边界待确认', profile: '', rows: [], notice: `${protocols[currentProtocol()].name} 当前未识别到已核验完整帧；保留真实字节，不套用其他协议解析。` });
    if (!frame) return;
    latestHardwareFrame = frame; latestRawHex = hex;
    if (followLatestFrame) selectedFrame = frame;
  }

  function addImported(protocol, rawHex, timestamp = Date.now()) {
    const parsed = globalThis.LinkbusFrameParser.parseImportedFrame(protocol, rawHex);
    const connectionGeneration = runtimeSession().connectionGeneration;
    const frame = { ts: timestamp, time: new Date(timestamp).toLocaleTimeString('zh-CN', { hour12: false }), dir: 'RX', hex: parsed.rawHex || String(rawHex), label: '文件导入报文', source: 'import', protocol, connectionGeneration, checksum: parsed.checksum === 'valid' ? 'CRC 通过' : parsed.checksum === 'invalid' ? 'CRC/结构错误' : '未核验', rows: parsed.rows, meta: parsed.meta, notice: parsed.notice };
    frames.push(frame);
    globalThis.LinkbusRuntime.transition({ type: 'frame-recorded', protocol, connectionGeneration, frame });
    selectedFrame = frame;
    renderFrames();
    renderSelectedFrame();
  }

  async function api(path, method = 'GET', body) {
    if (!hostAvailable()) throw new Error('请启动 LINKBUS 桌面版以访问真实串口。');
    const response = await fetch(path, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
    return response.json();
  }

  function modbusCrc(bytes) {
    let crc = 0xFFFF;
    for (const value of bytes) {
      crc ^= value;
      for (let bit = 0; bit < 8; bit += 1) crc = (crc & 1) ? ((crc >> 1) ^ 0xA001) : (crc >> 1);
    }
    return crc & 0xFFFF;
  }

  function buildModbusRead(slave, start, count) {
    const request = [slave, 0x03, (start >> 8) & 0xFF, start & 0xFF, (count >> 8) & 0xFF, count & 0xFF];
    const crc = modbusCrc(request);
    return [...request, crc & 0xFF, (crc >> 8) & 0xFF];
  }

  function applyProtocolPollingMode() {
    const activeOption = $('pollMode').querySelector('option[value="active"]');
    const enabled = currentProtocol() === 'tb';
    activeOption.disabled = !enabled;
    activeOption.textContent = enabled ? '主动轮询（泰比特只读）' : '主动轮询（当前协议未放行）';
    $('pollMode').value = enabled ? 'active' : 'passive';
    activePollIndex = 0;
    activePollAt = 0;
  }

  async function runActivePoll(force = false) {
    if (activePollInFlight) return activePollInFlight;
    const runtime = runtimeSession();
    if (paused || currentProtocol() !== 'tb' || $('pollMode').value !== 'active' || state.connected !== true || runtime.connected !== true) return null;
    const now = Date.now();
    if (!force && now - activePollAt < 350) return null;
    const [start, count] = taiBitReadPlan[activePollIndex % taiBitReadPlan.length];
    activePollIndex = (activePollIndex + 1) % taiBitReadPlan.length;
    activePollAt = now;
    const slave = Number.parseInt($('modbusSlave').value || '04', 16);
    const data = buildModbusRead(slave, start, count);
    const request = (async () => {
      const result = await api('/api/serial/write', 'POST', {
        data,
        port: state.port,
        connectedAt: state.connectedAt,
        connectionGeneration: state.connectionGeneration,
        avoid: true,
        idleMs: 20,
        maxWaitMs: 300,
      });
      if (result?.error) throw new Error(result.error);
      const timestamp = Date.now();
      handleCompleteFrame({
        kind: 'request',
        bytes: data,
        hex: data.map(value => value.toString(16).padStart(2, '0').toUpperCase()).join(' '),
        checksum: 'valid',
      }, timestamp, state.port);
      flushDeviceRuntimeBatch();
      renderFrames();
      renderSelectedFrame();
      return result;
    })();
    activePollInFlight = request;
    try { return await request; }
    catch (error) {
      state = { ...state, error: `主动只读轮询失败：${error.message}` };
      renderStatus();
      return null;
    }
    finally { if (activePollInFlight === request) activePollInFlight = null; }
  }

  function updatePorts(ports) {
    const select = $('serialPort');
    const previous = select.value;
    select.innerHTML = '<option value="">选择实际串口…</option>' + (ports || []).map(port => `<option value="${escapeHtml(port.device)}">${escapeHtml(port.device)}${port.description ? ` · ${escapeHtml(port.description)}` : ''}</option>`).join('');
    if ([...select.options].some(option => option.value === previous)) select.value = previous;
  }

  async function scanPorts() {
    const button = $('scanPortsButton');
    const label = button.querySelector('.refresh-label');
    button.disabled = true;
    button.classList.add('is-refreshing');
    label.textContent = '正在扫描…';
    try {
      const snapshot = await api('/api/serial/scan');
      state = snapshot;
      updatePorts(snapshot.ports);
      renderStatus();
    } catch (error) {
      state = { ...state, connected: false, state: 'offline', error: error.message };
      renderStatus();
    } finally {
      button.disabled = false;
      button.classList.remove('is-refreshing');
      label.textContent = '刷新串口';
    }
  }

  async function connect() {
    if (!hostAvailable()) return showMessage('不能连接实物', '浏览器直接打开仅用于查看界面。请运行桌面版 LINKBUS，再刷新串口列表连接真实设备。');
    if (!$('serialPort').value) {
      await scanPorts();
      return showMessage('请选择串口', '先点“刷新”，选择 Windows 当前实际枚举到的 COM 端口。若列表为空，请检查 USB-RS485 转换器、驱动和设备管理器。');
    }
    applyProtocolSerialDefaults();
    const config = { port: $('serialPort').value, baud: Number($('baud').value), dataBits: Number($('dataBits').value), stopBits: $('stopBits').value, parity: $('parity').value, flow: '无' };
    const operationEpoch = invalidateSerialOperations();
    try {
      const snapshot = await api('/api/serial/connect', 'POST', config);
      if (operationEpoch !== serialOperationEpoch) return;
      state = snapshot;
      state.error = state.error || (state.connected ? '' : '正在打开串口；等待宿主确认连接状态。');
      transitionSerialState(state);
      renderStatus(); renderFrames(); renderSelectedFrame();
    } catch (error) {
      if (operationEpoch !== serialOperationEpoch) return;
      state = { ...state, connected: false, error: error.message };
      transitionSerialState(state);
      renderStatus();
    }
  }

  async function disconnect() {
    if (!hostAvailable()) { state = { ...state, connected: false, state: 'offline', error: '浏览器页面不持有串口，请使用桌面版。' }; return renderStatus(); }
    const operationEpoch = invalidateSerialOperations();
    try {
      const snapshot = await api('/api/serial/disconnect', 'POST', {});
      if (operationEpoch !== serialOperationEpoch) return;
      state = snapshot;
    }
    catch (error) {
      if (operationEpoch !== serialOperationEpoch) return;
      state = { ...state, connected: false, error: error.message };
    }
    state = { ...state, connected: false };
    transitionSerialState(state);
    renderStatus();
    renderFrames();
    renderSelectedFrame();
  }

  async function pollStatus() {
    if (!hostAvailable()) return;
    if (pollInFlight) return pollInFlight;
    const operationEpoch = serialOperationEpoch;
    const request = (async () => {
      try {
        const snapshot = await api(`/api/serial/status?sinceRx=${rxCursor}&sinceEvent=${eventCursor}`);
        if (operationEpoch !== serialOperationEpoch) return;
        state = snapshot;
        const connectionChanged = transitionSerialState(snapshot);
        updatePorts(snapshot.ports);
        for (const item of snapshot.rx || []) {
          const sequence = Number(item.seq);
          if (!Number.isFinite(sequence) || sequence <= rxCursor) continue;
          rxCursor = sequence;
          if (paused) continue;
          if (!itemMatchesActiveConnection(item)) continue;
          const bytes = item.hex.trim().split(/\s+/).map(value => Number.parseInt(value, 16)).filter(Number.isFinite);
          if (currentProtocol() === 'xa') {
            const results = stream.push(bytes, item.ts);
            for (const result of results) handleXiaoanFrame(result, item.ts, item.port);
          } else if (['tb', 'aio'].includes(currentProtocol())) {
            const results = stream.push(bytes, item.ts);
            for (const result of results) {
              if (result.kind === 'residual') continue;
              handleCompleteFrame(result, item.ts, item.port);
            }
          } else handleUnverifiedBlock(bytes, item.ts, item.port);
        }
        flushDeviceRuntimeBatch();
        for (const item of snapshot.events || []) eventCursor = Math.max(eventCursor, item.seq);
        renderStatus();
        if (connectionChanged || ((snapshot.rx || []).length && !paused)) { renderFrames(); renderSelectedFrame(); }
        await runActivePoll();
      } catch (error) {
        if (operationEpoch !== serialOperationEpoch) return;
        state = { ...state, connected: false, error: error.message };
        const connectionChanged = transitionSerialState(state);
        renderStatus();
        if (connectionChanged) { renderFrames(); renderSelectedFrame(); }
      }
    })();
    pollInFlight = request;
    try { return await request; }
    finally { if (pollInFlight === request) pollInFlight = null; }
  }

  function showMessage(title, text) {
    $('dialogTitle').textContent = title;
    $('dialogContent').textContent = text;
    $('dialogBackdrop').hidden = false;
  }

  function importDialog() {
    $('dialogTitle').textContent = '插入 / 导入报文';
    $('dialogContent').innerHTML = `<p>选择当前协议后，粘贴 HEX 报文，或从 TXT、CSV、JSONL 导入。导入数据会标记为“文件导入”，不计入设备 RX。</p><label>报文内容<textarea id="importHexInput" rows="5" placeholder="01 03 02 00 0A 38 43"></textarea></label><div class="import-actions"><button id="parseImportedButton" class="primary">解析并显示</button><button id="chooseFrameFileButton" class="secondary">选择文件</button></div><p id="importStatus" role="status"></p>`;
    $('dialogBackdrop').hidden = false;
    $('parseImportedButton').addEventListener('click', () => {
      const raw = $('importHexInput').value.trim();
      if (!raw) return $('importStatus').textContent = '请输入 HEX 报文。';
      addImported(currentProtocol(), raw);
      $('importStatus').textContent = selectedFrame.notice;
    });
    $('chooseFrameFileButton').addEventListener('click', () => $('frameFileInput').click());
  }

  async function readTextFile(file, asSession = false) {
    if (!file) return;
    const text = await file.text();
    if (asSession && file.name.toLowerCase().endsWith('.zip')) {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const view = new DataView(bytes.buffer);
        let offset = 0;
        while (offset + 30 <= bytes.length && view.getUint32(offset, true) === 0x04034b50) {
          const nameLength = view.getUint16(offset + 26, true);
          const extraLength = view.getUint16(offset + 28, true);
          const size = view.getUint32(offset + 22, true);
          const name = new TextDecoder().decode(bytes.slice(offset + 30, offset + 30 + nameLength));
          const start = offset + 30 + nameLength + extraLength;
          if (name === 'session.json') {
            const session = JSON.parse(new TextDecoder().decode(bytes.slice(start, start + size)));
            if (session.format !== 'LINKBUS-SESSION-1' || !Array.isArray(session.frames)) throw new Error('会话包格式不受支持。');
            replaceWithImportedFrames(session.frames); renderFrames(); renderSelectedFrame(); return;
          }
          offset = start + size;
        }
        throw new Error('ZIP 中没有 session.json，或压缩方式不受支持。');
      } catch (error) { return showMessage('打开会话失败', error.message); }
    }
    if (asSession && file.name.toLowerCase().endsWith('.json')) {
      try {
        const session = JSON.parse(text);
        if (session.format !== 'LINKBUS-SESSION-1' || !Array.isArray(session.frames)) throw new Error('会话文件格式不受支持。');
        replaceWithImportedFrames(session.frames);
        renderFrames(); renderSelectedFrame();
        return;
      } catch (error) { return showMessage('打开会话失败', error.message); }
    }
    if (/^\s*TX\s*:/im.test(text) && /^\s*RX\s*:/im.test(text)) {
      addImported(currentProtocol(), text.trim());
      showMessage('请求 / 响应已导入', selectedFrame.notice);
      return;
    }
    const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    let added = 0;
    for (const line of lines) {
      const candidate = line.match(/(?:[0-9A-Fa-f]{2}[\s,:;_-]*){3,}/)?.[0]?.trim();
      if (candidate) { addImported(currentProtocol(), candidate); added++; }
    }
    showMessage('文件已读取', added ? `已导入 ${added} 条原始记录。每条显示在报文列表中；当前只对规则已核验的格式校验，不猜测寄存器值。` : '未识别到 HEX 报文；支持空格分隔 HEX 文本或包含 HEX 字段的 JSONL/CSV。');
  }

  function sessionData() {
    const runtime = runtimeSession();
    const sessionFrames = runtimeFrames();
    return {
      format: 'LINKBUS-SESSION-1', startedAt: sessionStarted, exportedAt: new Date().toISOString(),
      protocol: runtime.protocol, protocolName: protocols[runtime.protocol].name,
      connection: { connected: runtime.connected === true, state: runtime.connected ? 'connected' : 'offline', port: runtime.serial?.port || '', requestedPort: state.requestedPort || '', baud: Number($('baud').value), dataBits: Number($('dataBits').value), parity: $('parity').value, stopBits: $('stopBits').value, error: state.error || '' },
      frames: sessionFrames.map(frame => ({ ...frame })),
      summary: {
        realRx: sessionFrames.filter(frame => frame.source === 'device' && frame.dir === 'RX').length,
        realTx: sessionFrames.filter(frame => frame.source === 'device' && frame.dir === 'TX').length,
        imported: sessionFrames.filter(frame => frame.source === 'import').length,
      }
    };
  }

  function exportCsv() {
    const quote = value => `"${String(value ?? '').replaceAll('"', '""')}"`;
    const rows = [['Timestamp', 'Source', 'Direction', 'Protocol', 'Port', 'HEX', 'Checksum', 'Note'], ...runtimeFrames().map(frame => [new Date(frame.ts).toISOString(), frame.source, frame.dir, frame.protocol, frame.port || runtimeSession().serial?.port || '', frame.hex, frame.checksum, frame.label])];
    download(`LINKBUS-${currentProtocol()}-frames.csv`, '\ufeff' + rows.map(row => row.map(quote).join(',')).join('\r\n'), 'text/csv;charset=utf-8');
  }

  function exportParsedMetadata() {
    const rows = runtimeFrames().flatMap(frame => (frame.rows || []).map(row => ({
      timestamp: frame.ts,
      time: frame.time,
      direction: frame.dir,
      protocol: frame.protocol,
      checksum: frame.checksum,
      hex: frame.hex,
      bytes: row.bytes || row.register || '—',
      type: row.type || '—',
      unit: row.unit || '~',
      field: row.field || row.register || '—',
      value: row.value ?? '—',
      status: row.status || '—',
      description: row.description || row.note || '—',
    })));
    download(`LINKBUS-${currentProtocol()}-parsed-metadata.json`, JSON.stringify(rows, null, 2), 'application/json;charset=utf-8');
  }

  function exportJsonl() { const sessionFrames = runtimeFrames(); download(`LINKBUS-${currentProtocol()}-frames.jsonl`, sessionFrames.map(frame => JSON.stringify(frame)).join('\n') + (sessionFrames.length ? '\n' : ''), 'application/x-ndjson;charset=utf-8'); }

  function crc32(bytes) {
    let crc = 0xFFFFFFFF;
    for (const byte of bytes) { crc ^= byte; for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xEDB88320 : 0); }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function makeZip(files) {
    const encoder = new TextEncoder();
    const local = []; const central = []; let offset = 0;
    for (const [name, content] of files) {
      const n = encoder.encode(name); const data = encoder.encode(content); const crc = crc32(data);
      const header = new Uint8Array(30 + n.length); const hv = new DataView(header.buffer);
      hv.setUint32(0, 0x04034b50, true); hv.setUint16(4, 20, true); hv.setUint32(14, crc, true); hv.setUint32(18, data.length, true); hv.setUint32(22, data.length, true); hv.setUint16(26, n.length, true); header.set(n, 30);
      local.push(header, data);
      const entry = new Uint8Array(46 + n.length); const ev = new DataView(entry.buffer);
      ev.setUint32(0, 0x02014b50, true); ev.setUint16(4, 20, true); ev.setUint16(6, 20, true); ev.setUint32(16, crc, true); ev.setUint32(20, data.length, true); ev.setUint32(24, data.length, true); ev.setUint16(28, n.length, true); ev.setUint32(42, offset, true); entry.set(n, 46);
      central.push(entry); offset += header.length + data.length;
    }
    const centralSize = central.reduce((sum, part) => sum + part.length, 0);
    const end = new Uint8Array(22); const ev = new DataView(end.buffer); ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true); ev.setUint32(12, centralSize, true); ev.setUint32(16, offset, true);
    const all = [...local, ...central, end]; const blob = new Blob(all, { type: 'application/zip' });
    const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = `LINKBUS-session-${new Date().toISOString().replace(/[:.]/g, '-')}.zip`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function buildReportHtml() {
    const session = sessionData();
    const rows = session.frames.map(frame => `<tr><td>${frame.source === 'import' ? '导入' : '设备'}</td><td>${escapeHtml(frame.time)}</td><td>${escapeHtml(frame.dir)}</td><td><code>${escapeHtml(frame.hex)}</code></td><td>${escapeHtml(frame.checksum || '')}</td><td>${escapeHtml(frame.label || '')}</td></tr>`).join('');
    return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>LINKBUS 检测报告</title><style>body{font:14px "Microsoft YaHei",sans-serif;margin:32px;color:#173856}h1{font-size:24px}dl{display:grid;grid-template-columns:110px 1fr;gap:8px}dt{color:#617589}dd{margin:0}table{width:100%;border-collapse:collapse;margin-top:24px}th,td{border:1px solid #d9e2eb;padding:8px;text-align:left;vertical-align:top}th{background:#f4f7fa}code{white-space:pre-wrap;word-break:break-all}</style><h1>LINKBUS 实测检测报告</h1><p>使用 Edge、Chrome 或其他浏览器直接打开本 HTML 文件，无需安装专用软件。报告只包含本次真实采集或导入记录，不包含演示帧。</p><dl><dt>开始时间</dt><dd>${escapeHtml(session.startedAt)}</dd><dt>导出时间</dt><dd>${escapeHtml(session.exportedAt)}</dd><dt>协议</dt><dd>${escapeHtml(session.protocolName)} · ${escapeHtml(protocols[session.protocol].detail)}</dd><dt>设备配置</dt><dd>${escapeHtml($('deviceConfig').selectedOptions[0]?.textContent || '未选择')}</dd><dt>串口状态</dt><dd>${escapeHtml(session.connection.state)} ${escapeHtml(session.connection.port)}</dd><dt>真实 RX</dt><dd>${session.summary.realRx}</dd><dt>真实 TX</dt><dd>${session.summary.realTx}</dd><dt>导入报文</dt><dd>${session.summary.imported}</dd><dt>连接错误</dt><dd>${escapeHtml(session.connection.error)}</dd></dl><table><thead><tr><th>来源</th><th>时间</th><th>方向</th><th>HEX 报文</th><th>校验</th><th>说明</th></tr></thead><tbody>${rows || '<tr><td colspan="6">本次会话没有报文。</td></tr>'}</tbody></table></html>`;
  }

  function exportReportHtml() {
    download(`LINKBUS-report-${new Date().toISOString().replace(/[:.]/g, '-')}.html`, buildReportHtml(), 'text/html;charset=utf-8');
  }
  function exportSession() {
    const session = sessionData();
    const rows = session.frames.map(frame => `<tr><td>${frame.source === 'import' ? '导入' : '设备'}</td><td>${escapeHtml(frame.time)}</td><td>${escapeHtml(frame.dir)}</td><td><code>${escapeHtml(frame.hex)}</code></td></tr>`).join('');
    const report = `<!doctype html><meta charset="utf-8"><title>LINKBUS 会话报告</title><h1>LINKBUS 实测会话报告</h1><p>报告仅汇总本次会话记录，不包含演示帧。</p><dl><dt>开始时间</dt><dd>${escapeHtml(session.startedAt)}</dd><dt>协议</dt><dd>${escapeHtml(session.protocolName)} · ${escapeHtml(protocols[session.protocol].detail)}</dd><dt>串口状态</dt><dd>${escapeHtml(session.connection.state)} ${escapeHtml(session.connection.port)}</dd><dt>真实 RX</dt><dd>${session.summary.realRx}</dd><dt>真实 TX</dt><dd>${session.summary.realTx}</dd><dt>导入报文</dt><dd>${session.summary.imported}</dd><dt>连接错误</dt><dd>${escapeHtml(session.connection.error)}</dd></dl><table><thead><tr><th>来源</th><th>时间</th><th>方向</th><th>HEX 报文</th></tr></thead><tbody>${rows || '<tr><td colspan="4">本次会话没有报文。</td></tr>'}</tbody></table><p>无实物数据时，RX/TX 为 0；报告不会使用静态演示帧代填。</p>`;
    const jsonl = session.frames.map(frame => JSON.stringify(frame)).join('\n') + (session.frames.length ? '\n' : '');
    makeZip([['session.json', JSON.stringify(session, null, 2)], ['frames.jsonl', jsonl], ['report.html', report]]);
  }

  function applyZoom() { zoom = Math.max(0.85, Math.min(1.2, Math.round(zoom * 100) / 100)); document.documentElement.style.setProperty('--ui-zoom', String(zoom)); localStorage.setItem('linkbus.zoom', String(zoom)); }
  function applyTheme() { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; localStorage.setItem('linkbus.theme', dark ? 'dark' : 'light'); }

  async function command(name) {
    if (name.startsWith('view-')) return document.querySelector(`[data-view="${name.slice(5)}"]`)?.click();
    if (name === 'open-library-filter') { document.querySelector('[data-view="library"]')?.click(); $('librarySearch').focus(); return; }
    if (name === 'protocol-status') return showMessage('协议来源与验证状态', '文档确认仅表示存在可追溯资料，不等于实机验证。当前协议硬件验证台账未放行的字段仅保留原始报文或待确认状态；写入、控制、升级保持禁用。');
    if (name === 'about') return showMessage('关于 LINKBUS', 'LINKBUS 485 控制器综合检测平台 · 界面方案 D。当前桌面版用于实物串口连接、被动采集和协议联调。');
    if (name === 'scan-ports') return scanPorts();
    if (name === 'connect') return connect();
    if (name === 'disconnect') return disconnect();
    if (name === 'read-state') return runActivePoll(true);
    if (name === 'export-frames') return exportCsv();
    if (name === 'export-jsonl') return exportJsonl();
    if (name === 'generate-report') return exportReportHtml();
    if (name === 'session-save') return exportSession();
    if (name === 'session-new') { if (frames.length && !confirm('新建会话将清空当前内存会话记录，请先导出保存。继续？')) return; frames.length = 0; selectedFrame = null; sessionStarted = new Date().toISOString(); globalThis.LinkbusRuntime.transition({ type: 'frames-cleared' }); renderFrames(); renderSelectedFrame(); return; }
    if (name === 'session-open') return $('sessionFileInput').click();
    if (name === 'import-frame') return importDialog();
    if (name === 'clear-frames') { frames.forEach(frame => frame.hidden = true); selectedFrame = null; globalThis.LinkbusRuntime.transition({ type: 'frames-cleared' }); renderFrames(); renderSelectedFrame(); return; }
    if (name === 'pause-capture') {
      paused = !paused;
      stream = createProtocolStream(currentProtocol());
      for (const id of ['pauseCaptureButton', 'pauseParserButton']) {
        $(id).textContent = paused ? '继续' : '暂停';
        $(id).setAttribute('aria-pressed', String(paused));
      }
      return;
    }
    if (name === 'theme-light' || name === 'theme-dark') { dark = name === 'theme-dark'; applyTheme(); return; }
    if (name === 'zoom-in') { zoom += 0.05; applyZoom(); return; }
    if (name === 'zoom-out') { zoom -= 0.05; applyZoom(); return; }
    if (name === 'zoom-reset') { zoom = 1; applyZoom(); return; }
    if (name === 'fullscreen') { return document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.(); }
    if (name === 'settings') return showMessage('串口参数设置', '串口号、波特率、数据位、校验位和停止位在实时检测顶部选择。修改参数后断开并重新连接生效。轮询默认被动监听，不主动占用总线。');
    if (name === 'usage') return showMessage('连接与接线说明', '使用 USB-RS485 转换器连接设备 A/B，并确认设备供电与共地要求。连接前核对协议及串口参数；先使用被动监听。被动模式只记录设备主动发送的数据，不会向总线写入请求。');
    if (name === 'troubleshooting') return showMessage('连接故障排查', state.error || '先刷新端口列表。端口为空时检查转换器、驱动与 Windows 设备管理器；端口被占用时关闭其他串口工具；已连接但无 RX 时检查设备供电、A/B 极性、共地和协议波特率。总线静默不等同于串口断开。');
  }

  document.addEventListener('click', event => {
    const item = event.target.closest('[data-command]');
    if (item) {
      event.preventDefault(); event.stopImmediatePropagation();
      document.querySelectorAll('[data-menu-panel]').forEach(panel => panel.hidden = true);
      document.querySelectorAll('[data-menu]').forEach(button => button.setAttribute('aria-expanded', 'false'));
      command(item.dataset.command); return;
    }
    if (event.target.closest('#disconnectButton')) { event.preventDefault(); event.stopImmediatePropagation(); state.connected || state.enabled ? disconnect() : connect(); return; }
    if (event.target.closest('#readStateButton')) { event.preventDefault(); event.stopImmediatePropagation(); command('read-state'); return; }
    if (event.target.closest('#scanPortsButton')) { event.preventDefault(); event.stopImmediatePropagation(); scanPorts(); }
    if (event.target.closest('#reportButton')) { event.preventDefault(); event.stopImmediatePropagation(); exportReportHtml(); }
  }, true);
  $('sessionFileInput').accept = '.zip,.json,.jsonl,.csv,.txt';
  $('sessionFileInput').addEventListener('change', event => readTextFile(event.target.files[0], true));
  $('frameFileInput').addEventListener('change', event => readTextFile(event.target.files[0]));
  function applyProtocolSerialDefaults() {
    const profile = protocols[currentProtocol()];
    $('baud').value = String(profile.baud);
    if (!profile.serial) return;
    $('dataBits').value = String(profile.serial.dataBits);
    $('parity').value = profile.serial.parity;
    $('stopBits').value = profile.serial.stopBits;
  }
  $('protocol').addEventListener('change', () => {
    globalThis.LinkbusRuntime.transition({ type: 'protocol-selected', protocol: currentProtocol() });
    applyProtocolPollingMode();
    applyProtocolSerialDefaults();
    resetRealSession();
    refreshProfiles();
    renderStatus();
    renderFrames();
    renderSelectedFrame();
    if (state.connected) { disconnect().then(connect); }
  }, true);
    $('deviceConfig').addEventListener('change', () => {
    $('modbusSlave').value = $('deviceConfig').value;
    publishRuntimePresentation();
  });
  $('protocolProfile').addEventListener('change', () => {
    renderMetrics();
    renderSelectedFrame();
  });
  $('followLatestFrame').addEventListener('change', () => {
    followLatestFrame = $('followLatestFrame').checked;
    if (followLatestFrame && latestHardwareFrame) { selectedFrame = latestHardwareFrame; renderFrames(); renderSelectedFrame(); }
  });
  $('pollMode').addEventListener('change', () => {
    if ($('pollMode').value === 'active' && currentProtocol() !== 'tb') $('pollMode').value = 'passive';
    activePollAt = 0;
  });
  $('clearFramesButton').addEventListener('click', event => { event.stopImmediatePropagation(); command('clear-frames'); }, true);
  $('exportFramesButton').addEventListener('click', event => { event.stopImmediatePropagation(); exportCsv(); }, true);
  $('pauseCaptureButton').addEventListener('click', event => { event.stopImmediatePropagation(); command('pause-capture'); });
  $('parserDirection').addEventListener('change', renderSelectedFrame);
  $('pauseParserButton').addEventListener('click', event => { event.stopImmediatePropagation(); command('pause-capture'); });
  $('exportParserButton').addEventListener('click', event => { event.stopImmediatePropagation(); exportCsv(); });
  $('clearParserButton').addEventListener('click', event => { event.stopImmediatePropagation(); command('clear-frames'); });
  $('frameList').addEventListener('click', event => {
    const button = event.target.closest('[data-frame-index]');
    if (!button) return;
    selectedFrame = runtimeFrames()[Number(button.dataset.frameIndex)] || selectedFrame;
    renderFrames();
    renderSelectedFrame();
  });
  $('frameList').addEventListener('dblclick', event => event.target.closest('.frame')?.classList.toggle('expanded'));
  $('reportExportButton').addEventListener('click', exportReportHtml);
  $('reportSessionButton').addEventListener('click', exportSession);
  document.querySelectorAll('.frames .filters > button').forEach(button => button.addEventListener('click', () => {
    frameDirection = button.textContent.trim() === '全部' ? 'all' : button.textContent.trim();
    document.querySelectorAll('.frames .filters > button').forEach(item => item.classList.toggle('selected', item === button));
    renderFrames();
  }));
  $('dialogClose').addEventListener('click', () => { $('dialogBackdrop').hidden = true; });
  stream = createProtocolStream(currentProtocol());
  deviceState = globalThis.LinkbusLiveDeviceState.createDeviceState(currentProtocol());
  refreshProfiles();
  applyProtocolPollingMode();
  applyZoom(); applyTheme();
  renderStatus(); renderFrames(); renderSelectedFrame();
  scanPorts();
  pollTimer = setInterval(pollStatus, 400);
  window.addEventListener('beforeunload', () => { if (pollTimer) clearInterval(pollTimer); });
})();
