(function () {
  const $ = id => document.getElementById(id);
  const protocols = globalThis.LinkbusProtocolView.protocols;
  const frames = [];
  let state = { connected: false, state: 'offline', error: '桌面串口宿主未连接；当前为浏览器演示模式。', ports: [] };
  let rxCursor = 0;
  let eventCursor = 0;
  let paused = false;
  let sessionStarted = new Date().toISOString();
  let selectedFrame = null;
  let demoCleared = false;
  let followLatestFrame = true;
  let pollTimer = null;
  let stream = new globalThis.LinkbusModbusStream(40);
  let pendingModbusRequest = null;
  let latestHardwareFrame = null;
  let latestRawHex = '';
  let zoom = Number(localStorage.getItem('linkbus.zoom') || '1');
  let dark = localStorage.getItem('linkbus.theme') === 'dark';

  const hostAvailable = () => location.protocol === 'https:' && location.hostname === 'app.local';
  const currentProtocol = () => $('protocol').value;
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
    $('sessionText').textContent = connected ? `实物串口已打开${port}` : hostAvailable() ? `${state.state === 'scanning' ? '等待串口' : '未连接设备'}${port}` : '演示模式 · 未连接';
    $('sessionState').classList.toggle('disconnected', !connected);
    $('communicationState').textContent = connected ? state.busState === 'active' ? '已连接 · 总线有数据' : '已连接 · 总线静默监听' : '串口未连接';
    $('disconnectButton').textContent = connected || state.enabled ? '断开设备' : '连接实物';
    $('serialError').textContent = state.error || (!connected && hostAvailable() ? '未连接；请选择电脑实际枚举到的 COM 口后连接。' : '');
    renderMetrics();
    if (state.port && [...$('serialPort').options].some(option => option.value === state.port)) $('serialPort').value = state.port;
  }

  function renderFrames() {
    const simulated = !hostAvailable() && !demoCleared && frames.length === 0
      ? protocols[currentProtocol()].frames.map(frame => ({ ...frame, label: `演示帧 · ${frame.label}`, source: 'demo', protocol: currentProtocol(), notice: '演示样例，仅用于界面预览，非设备实测数据。' }))
      : [];
    const visible = [...frames.filter(frame => !frame.hidden), ...simulated];
    const groups = [['TX', visible.filter(frame => frame.dir === 'TX')], ['RX', visible.filter(frame => frame.dir === 'RX')]];
    $('frameList').innerHTML = groups.filter(([, rows]) => rows.length).map(([direction, rows]) => `<section class="frame-group"><h3>${direction === 'RX' ? '接收 RX' : '发送 TX'}<small>${rows.length} 条</small></h3>${rows.map(frame => `<button class="frame ${selectedFrame === frame ? 'selected' : ''}" data-frame-key="${visible.indexOf(frame)}"><time>${escapeHtml(frame.time)}</time><b class="${frame.dir.toLowerCase()}">${frame.dir}</b><code>${escapeHtml(frame.hex)}</code>${frame.source === 'import' ? `<small class="frame-source">文件导入报文</small>` : ''}</button>`).join('')}</section>`).join('') || '<p class="empty">当前会话没有真实或导入报文。连接设备后选择被动监听，或使用“工具 → 插入 / 导入报文并解析”。</p>';
    $('frameList').querySelectorAll('[data-frame-key]').forEach(button => button.addEventListener('click', () => {
      selectedFrame = visible[Number(button.dataset.frameKey)];
      renderFrames();
      renderSelectedFrame();
    }));
    $('frameList').querySelectorAll('.frame').forEach(button => button.addEventListener('dblclick', () => {
      button.classList.toggle('expanded');
    }));
    const tx = frames.filter(frame => frame.source === 'device' && frame.dir === 'TX').length;
    const rx = frames.filter(frame => frame.source === 'device' && frame.dir === 'RX').length;
    $('frameList').closest('.panel').querySelector('footer').innerHTML = `<span><b class="${state.connected ? 'green-dot' : 'session-offline-dot'}"></b><span id="communicationState">${state.connected ? state.busState === 'active' ? '已连接 · 总线有数据' : '已连接 · 总线静默监听' : '串口未连接'}</span></span><span>设备 TX ${tx}</span><span>设备 RX ${rx}</span><span>导入 ${frames.filter(frame => frame.source === 'import').length}</span>`;
    if (followLatestFrame) requestAnimationFrame(() => { $('frameList').scrollTop = $('frameList').scrollHeight; });
  }
    function renderSelectedFrame() {
    if (!selectedFrame) {
      $('rawHex').textContent = '—';
      $('parseState').textContent = '选择或导入报文';
      $('parseRows').innerHTML = '<p class="empty">原始报文显示在左侧；解析结果显示在此处。</p>';
      $('parseBasis').textContent = `${protocols[currentProtocol()].detail} · 当前协议库`;
      return;
    }
    $('rawHex').textContent = selectedFrame.hex;
    if (selectedFrame.source === 'demo') {
      const parsedDemo = globalThis.LinkbusProtocolView.parseFrame(selectedFrame.protocol, selectedFrame);
      $('parseState').textContent = `${selectedFrame.dir} · 演示帧 · 非实测`;
      $('parseRows').innerHTML = parsedDemo.rows.map(row => `<div><code>${escapeHtml(row.register)}</code><span>${escapeHtml(row.type)}</span><b>${escapeHtml(row.value)}</b><small>${escapeHtml(row.note)}</small></div>`).join('') || '<p class="empty">演示报文无字段定义。</p>';
      $('parseBasis').textContent = `${protocols[selectedFrame.protocol].detail} · 演示数据`;
      return;
    }
    $('parseState').textContent = `${selectedFrame.dir} · ${selectedFrame.source === 'import' ? '文件导入' : selectedFrame.frameType === 'raw' ? '原始串口块' : '实时组帧'} · ${selectedFrame.checksum || '校验待协议解析'}`;
    $('parseState').className = selectedFrame.checksum?.includes('通过') ? 'valid' : '';
    $('parseBadge').textContent = selectedFrame.checksum || '待确认';
    const rows = selectedFrame.rows || [];
    $('parseRows').innerHTML = rows.length ? `<section class="parse-group"><h3>${selectedFrame.dir === 'TX' ? '发送 TX' : '接收 RX'}<small>${rows.length} 项</small></h3>${rows.map(row => `<div><code>${escapeHtml(row.register)}</code><span>${escapeHtml(row.type)}</span><b>${escapeHtml(row.value)}</b><small>${escapeHtml(row.note)}</small></div>`).join('')}</section>` : `<section class="parse-group"><h3>${selectedFrame.dir === 'TX' ? '发送 TX' : '接收 RX'}<small>0 项</small></h3><p class="empty">${escapeHtml(selectedFrame.notice || (selectedFrame.source === 'device' ? '已记录真实字节流；当前协议/Profile 未提供可确认的帧边界及字段映射，暂不推测解析值。' : '当前协议库不能确认此报文的字段映射。'))}</p></section>`;
    $('parseBasis').textContent = selectedFrame.source === 'import' ? `${protocols[selectedFrame.protocol].detail} · 导入校验` : `${protocols[currentProtocol()].detail} · ${$('protocolProfile').value || 'Profile 未选择'}`;
    $("parseRows").ondblclick = () => $("parseRows").classList.toggle("expanded");
    if (followLatestFrame) requestAnimationFrame(() => { $("parseRows").scrollTop = $("parseRows").scrollHeight; });
  }

  function renderMetrics() {
    const names = ['实时电压', '实时电流', '实时速度', '载人状态'];
    const definitions = globalThis.LinkbusProtocolLibraryEntries || [];
    const rows = definitions.filter(row => row.protocol === currentProtocol() && row.profileId === $('protocolProfile').value);
    const metrics = $('metrics');
    if (!metrics.children.length) metrics.innerHTML = names.map(name => `<div class="metric-pill"><span>${name}</span><b>—</b><small></small><em>等待实测数据</em></div>`).join('');
    const parsedRows = latestHardwareFrame?.rows || [];
    const valueFor = name => parsedRows.find(item => item.register === name || item.note?.includes(name) || item.field === name)?.value || '';
    const mapping = [valueFor('实时电压'), valueFor('实时电流'), valueFor('实时速度'), valueFor('载人状态')];
    [...metrics.children].forEach((metric, index) => {
      const value = mapping[index];
      const definition = rows.find(row => row.test === names[index] || row.field === names[index]);
      const overload = index === 3 && /超重|超载/.test(value);
      metric.classList.toggle('metric-live', Boolean(latestHardwareFrame && value));
      metric.classList.toggle('metric-passenger', index === 3);
      metric.classList.toggle('metric-overweight', overload);
      metric.querySelector('b').textContent = value || '—';
      metric.querySelector('small').textContent = index === 3 ? (definition?.threshold ? `载人阈值 ${definition.threshold}` : '载人阈值待协议确认') : latestHardwareFrame ? `RX ${latestRawHex.split(/\s+/).filter(Boolean).length}B` : '';
      metric.querySelector('em').textContent = index === 3 ? `${overload ? '⚠ 超重' : /开启|载人|有人|ON|1/i.test(value) ? '已开启' : value ? '未触发' : '等待实测'}` : value ? '实时解析' : !state.connected ? '非实测 · 无设备数据' : definition?.status === 'unsupported' ? '当前 Profile 未定义' : '等待有效解析';
    });
  }
  function refreshProfiles() {
    const select = $('protocolProfile');
    const previous = select.value;
    const definitions = globalThis.LinkbusProtocolLibraryEntries || [];
    const profiles = [...new Map(definitions.filter(row => row.protocol === currentProtocol() && row.profileId).map(row => [row.profileId, row.profile || row.profileId]))];
    select.innerHTML = '<option value="">请选择设备 Profile…</option>' + profiles.map(([id, label]) => `<option value="${escapeHtml(id)}">${escapeHtml(label)}</option>`).join('');
    if (profiles.some(([id]) => id === previous)) select.value = previous;
    else if (profiles.length === 1) select.value = profiles[0][0];
const roles = [['04', '控制器 / MC'], ['03', 'BMS'], ['05', 'ECU']];
    const config = $('deviceConfig');
    const uniqueDevices = [...new Map(profiles.map(([id, label]) => [id, [id, label]])).values()];
    config.innerHTML = '<option value="">请选择设备与角色…</option>' + uniqueDevices.flatMap(([id, label]) => roles.map(([address, role]) => `<option value="${escapeHtml(id)}|${address}">${escapeHtml(label)} · ${role}（${address}）</option>`)).join('');
    const selected = `${select.value}|${$('modbusSlave').value}`;
    if ([...config.options].some(option => option.value === selected)) config.value = selected;
  }

  function handleCompleteFrame(result, timestamp, port) {
    const parsed = globalThis.LinkbusFrameParser.parseLiveResponse(currentProtocol(), $('protocolProfile').value, result.bytes, pendingModbusRequest);
    const checksum = result.checksum === 'valid' ? 'CRC 通过' : result.checksum === 'invalid' ? 'CRC 错误' : '长度/功能码待确认';
    const frame = { ts: timestamp, time: new Date(timestamp).toLocaleTimeString('zh-CN', { hour12: false }), dir: 'RX', hex: result.hex, label: `实时完整帧 · ${port}`, source: 'device', frameType: 'parsed', checksum, protocol: currentProtocol(), profile: $('protocolProfile').value, rows: parsed.rows, notice: parsed.notice };
    frames.push(frame);
    latestRawHex = result.hex;
    globalThis.LinkbusRuntime.publish({ protocol: currentProtocol(), profile: $("protocolProfile").value, role: $("modbusSlave").value, connected: state.connected, latestFrame: frame, frames });
    if (parsed.checksum === 'valid') {
      latestHardwareFrame = frame;
      if (followLatestFrame) selectedFrame = frame;
    }
    renderStatus();
    renderFrames();
    if (selectedFrame) renderSelectedFrame();
  }

  function addImported(protocol, rawHex, timestamp = Date.now()) {
    const parsed = globalThis.LinkbusFrameParser.parseImportedFrame(protocol, rawHex);
    const frame = { ts: timestamp, time: new Date(timestamp).toLocaleTimeString('zh-CN', { hour12: false }), dir: 'RX', hex: parsed.rawHex || String(rawHex), label: '文件导入报文', source: 'import', protocol, checksum: parsed.checksum === 'valid' ? 'CRC 通过' : parsed.checksum === 'invalid' ? 'CRC/结构错误' : '未核验', rows: parsed.rows, notice: parsed.notice };
    frames.push(frame);
    selectedFrame = frame;
    renderFrames();
    renderSelectedFrame();
  }

  async function api(path, method = 'GET', body) {
    if (!hostAvailable()) throw new Error('当前是浏览器演示模式。请启动 LINKBUS 桌面版以访问真实串口。');
    const response = await fetch(path, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
    return response.json();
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
    const config = { port: $('serialPort').value, baud: Number($('baud').value), dataBits: Number($('dataBits').value), stopBits: $('stopBits').value, parity: $('parity').value, flow: '无' };
    try {
      state = await api('/api/serial/connect', 'POST', config);
      state.error = state.error || (state.connected ? '' : '正在打开串口；等待宿主确认连接状态。');
      frames.splice(0, frames.length, ...frames.filter(frame => frame.source === 'import'));
      selectedFrame = null;
      renderStatus(); renderFrames(); renderSelectedFrame();
    } catch (error) {
      state = { ...state, connected: false, error: error.message };
      renderStatus();
    }
  }

  async function disconnect() {
    if (!hostAvailable()) { state = { ...state, connected: false, state: 'offline', error: '浏览器演示模式不持有串口。' }; return renderStatus(); }
    try { state = await api('/api/serial/disconnect', 'POST', {}); }
    catch (error) { state.error = error.message; }
    renderStatus();
  }

  async function pollStatus() {
    if (!hostAvailable()) return;
    try {
      const snapshot = await api(`/api/serial/status?sinceRx=${rxCursor}&sinceEvent=${eventCursor}`);
      state = snapshot;
      updatePorts(snapshot.ports);
      for (const item of snapshot.rx || []) {
        rxCursor = Math.max(rxCursor, item.seq);
        if (paused) continue;
        const bytes = item.hex.trim().split(/\s+/).map(value => Number.parseInt(value, 16)).filter(Number.isFinite);
        if (['tb', 'aio'].includes(currentProtocol())) {
          const results = stream.push(bytes, item.ts);
          for (const result of results) handleCompleteFrame(result, item.ts, item.port);
        }
        
      }
      for (const item of snapshot.events || []) eventCursor = Math.max(eventCursor, item.seq);
      renderStatus();
      if ((snapshot.rx || []).length && !paused) { renderFrames(); if (selectedFrame) renderSelectedFrame(); }
    } catch (error) {
      state = { ...state, connected: false, error: error.message };
      renderStatus();
    }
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
            frames.splice(0, frames.length, ...session.frames); selectedFrame = frames.at(-1) || null; renderFrames(); renderSelectedFrame(); return;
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
        frames.splice(0, frames.length, ...session.frames);
        selectedFrame = frames.at(-1) || null;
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
    return {
      format: 'LINKBUS-SESSION-1', startedAt: sessionStarted, exportedAt: new Date().toISOString(),
      protocol: currentProtocol(), protocolName: protocols[currentProtocol()].name,
      connection: { connected: state.connected === true, state: state.state || 'offline', port: state.port || '', requestedPort: state.requestedPort || '', baud: Number($('baud').value), dataBits: Number($('dataBits').value), parity: $('parity').value, stopBits: $('stopBits').value, error: state.error || '' },
      frames: frames.map(frame => ({ ...frame })),
      summary: { deviceTx: frames.filter(frame => frame.source === 'device' && frame.dir === 'TX').length, deviceRx: frames.filter(frame => frame.source === 'device' && frame.dir === 'RX').length, imported: frames.filter(frame => frame.source === 'import').length }
    };
  }

  function exportCsv() {
    const quote = value => `"${String(value ?? '').replaceAll('"', '""')}"`;
    const rows = [['Timestamp', 'Source', 'Direction', 'Protocol', 'Port', 'HEX', 'Checksum', 'Note'], ...frames.map(frame => [new Date(frame.ts).toISOString(), frame.source, frame.dir, frame.protocol, frame.port || state.port || '', frame.hex, frame.checksum, frame.label])];
    download(`LINKBUS-${currentProtocol()}-frames.csv`, '\ufeff' + rows.map(row => row.map(quote).join(',')).join('\r\n'), 'text/csv;charset=utf-8');
  }

  function exportJsonl() { download(`LINKBUS-${currentProtocol()}-frames.jsonl`, frames.map(frame => JSON.stringify(frame)).join('\n') + (frames.length ? '\n' : ''), 'application/x-ndjson;charset=utf-8'); }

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
    const rows = frames.filter(frame => frame.source !== 'demo').map(frame => `<tr><td>${escapeHtml(frame.time)}</td><td>${escapeHtml(frame.dir)}</td><td><code>${escapeHtml(frame.hex)}</code></td><td>${escapeHtml(frame.checksum || '')}</td><td>${escapeHtml(frame.label || '')}</td></tr>`).join('');
    return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>LINKBUS 检测报告</title><style>body{font:14px "Microsoft YaHei",sans-serif;margin:32px;color:#173856}h1{font-size:24px}dl{display:grid;grid-template-columns:110px 1fr;gap:8px}dt{color:#617589}dd{margin:0}table{width:100%;border-collapse:collapse;margin-top:24px}th,td{border:1px solid #d9e2eb;padding:8px;text-align:left;vertical-align:top}th{background:#f4f7fa}code{white-space:pre-wrap;word-break:break-all}</style><h1>LINKBUS 实测检测报告</h1><p>使用 Edge、Chrome 或其他浏览器直接打开本 HTML 文件，无需安装专用软件。报告只包含本次真实采集或导入记录，不包含演示帧。</p><dl><dt>开始时间</dt><dd>${escapeHtml(session.startedAt)}</dd><dt>导出时间</dt><dd>${escapeHtml(session.exportedAt)}</dd><dt>协议</dt><dd>${escapeHtml(session.protocolName)} · ${escapeHtml(protocols[session.protocol].detail)}</dd><dt>设备配置</dt><dd>${escapeHtml($('deviceConfig').selectedOptions[0]?.textContent || '未选择')}</dd><dt>串口状态</dt><dd>${escapeHtml(session.connection.state)} ${escapeHtml(session.connection.port)}</dd><dt>真实 RX</dt><dd>${session.summary.deviceRx}</dd><dt>真实 TX</dt><dd>${session.summary.deviceTx}</dd><dt>导入报文</dt><dd>${session.summary.imported}</dd><dt>连接错误</dt><dd>${escapeHtml(session.connection.error)}</dd></dl><table><thead><tr><th>时间</th><th>方向</th><th>HEX 报文</th><th>校验</th><th>说明</th></tr></thead><tbody>${rows || '<tr><td colspan="5">本次会话没有报文。</td></tr>'}</tbody></table></html>`;
  }

  function exportReportHtml() {
    download(`LINKBUS-report-${new Date().toISOString().replace(/[:.]/g, '-')}.html`, buildReportHtml(), 'text/html;charset=utf-8');
  }
  function exportSession() {
    const session = sessionData();
    const report = `<!doctype html><meta charset="utf-8"><title>LINKBUS 会话报告</title><h1>LINKBUS 实测会话报告</h1><p>报告仅汇总本次会话记录，不包含演示帧。</p><dl><dt>开始时间</dt><dd>${escapeHtml(session.startedAt)}</dd><dt>协议</dt><dd>${escapeHtml(session.protocolName)} · ${escapeHtml(protocols[session.protocol].detail)}</dd><dt>串口状态</dt><dd>${escapeHtml(session.connection.state)} ${escapeHtml(session.connection.port)}</dd><dt>真实 RX</dt><dd>${session.summary.deviceRx}</dd><dt>真实 TX</dt><dd>${session.summary.deviceTx}</dd><dt>导入报文</dt><dd>${session.summary.imported}</dd><dt>连接错误</dt><dd>${escapeHtml(session.connection.error)}</dd></dl><p>无实物数据时，RX/TX 为 0；报告不会使用静态演示帧代填。</p>`;
    const jsonl = frames.map(frame => JSON.stringify(frame)).join('\n') + (frames.length ? '\n' : '');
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
    if (name === 'read-state') return showMessage('当前轮询状态', $('pollMode').value === 'passive' ? '当前为被动监听，不会向控制器发送请求。串口连接后只有设备主动发出的字节才会出现在真实 RX。' : '当前协议没有已放行的主动只读轮询命令，发送被门禁阻止。');
    if (name === 'export-frames') return exportCsv();
    if (name === 'export-jsonl') return exportJsonl();
    if (name === 'generate-report') return exportReportHtml();
    if (name === 'session-save') return exportSession();
    if (name === 'session-new') { if (frames.length && !confirm('新建会话将清空当前内存会话记录，请先导出保存。继续？')) return; frames.length = 0; selectedFrame = null; sessionStarted = new Date().toISOString(); rxCursor = 0; eventCursor = 0; renderFrames(); renderSelectedFrame(); return; }
    if (name === 'session-open') return $('sessionFileInput').click();
    if (name === 'import-frame') return importDialog();
    if (name === 'clear-frames') { frames.forEach(frame => frame.hidden = true); demoCleared = true; selectedFrame = null; renderFrames(); renderSelectedFrame(); return; }
    if (name === 'pause-capture') { paused = !paused; stream = new globalThis.LinkbusModbusStream(40); $('pauseCaptureButton').textContent = paused ? '继续' : '暂停'; $('pauseCaptureButton').setAttribute('aria-pressed', String(paused)); showMessage(paused ? '采集已暂停' : '采集已恢复', paused ? '串口游标继续前进，暂停期间的数据不会写入或在恢复后补入。' : '已恢复接收并记录新数据。'); return; }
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
  $('protocol').addEventListener('change', () => {
    demoCleared = false;
    $('pollMode').value = 'passive';
    $('baud').value = String(protocols[currentProtocol()].baud);
    stream = new globalThis.LinkbusModbusStream(40);
    pendingModbusRequest = null;
    latestHardwareFrame = null;
    latestRawHex = '';
    selectedFrame = null;
    refreshProfiles();
    renderStatus();
    renderFrames();
    renderSelectedFrame();
    if (state.connected) { disconnect().then(connect); }
  }, true);
    $('deviceConfig').addEventListener('change', () => {
    const [profile = '', role = '04'] = $('deviceConfig').value.split('|');
    $('protocolProfile').value = profile;
    $('modbusSlave').value = role;
    $('protocolProfile').dispatchEvent(new Event('change'));
  });
  $('protocolProfile').addEventListener('change', () => {
    stream = new globalThis.LinkbusModbusStream(40);
    pendingModbusRequest = null;
    latestHardwareFrame = null;
    latestRawHex = '';
    selectedFrame = null;
    renderMetrics();
    renderFrames();
    renderSelectedFrame();
  });
  $('followLatestFrame').addEventListener('change', () => {
    followLatestFrame = $('followLatestFrame').checked;
    if (followLatestFrame && latestHardwareFrame) { selectedFrame = latestHardwareFrame; renderFrames(); renderSelectedFrame(); }
  });
  $('pollMode').addEventListener('change', () => {
    if ($('pollMode').value === 'active') { $('pollMode').value = 'passive'; showMessage('主动轮询不可用', '当前协议的只读请求尚未完成目标设备匹配和实机验证，主动发送保持禁用。已停止旧轮询并切回被动监听。'); }
  });
  $('clearFramesButton').addEventListener('click', event => { event.stopImmediatePropagation(); command('clear-frames'); }, true);
  $('exportFramesButton').addEventListener('click', event => { event.stopImmediatePropagation(); exportCsv(); }, true);
  $('pauseCaptureButton').addEventListener('click', event => { event.stopImmediatePropagation(); command('pause-capture'); });
  $('dialogClose').addEventListener('click', () => { $('dialogBackdrop').hidden = true; });
  refreshProfiles();
  applyZoom(); applyTheme();
  renderStatus(); renderFrames(); renderSelectedFrame();
  scanPorts();
  pollTimer = setInterval(pollStatus, 400);
  window.addEventListener('beforeunload', () => { if (pollTimer) clearInterval(pollTimer); });
})();
