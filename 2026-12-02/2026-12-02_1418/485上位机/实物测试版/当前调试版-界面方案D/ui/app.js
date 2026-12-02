(function () {
  const { protocols, metricsFor, parseFrame } = globalThis.LinkbusProtocolView;
  const libraryEntries = globalThis.LinkbusProtocolLibraryEntries || [];
  const $ = id => document.getElementById(id);
  const families = ['xa', 'tb', 'om', 'aio'];
  const readSavedProtocol = () => { try { return localStorage.getItem('linkbus.protocolFamily'); } catch { return null; } };
  let current = families.includes(readSavedProtocol()) ? readSavedProtocol() : 'xa';
  let selected = 1;
  let connected = true;
  let framesCleared = false;
  const liveHost = () => location.protocol === 'https:' && location.hostname === 'app.local';
  function renderMetrics() { if (liveHost()) return; $('metrics').innerHTML = metricsFor(current).map((m, i) => `<div><span>${m.label}</span><b>${m.value.replace(/ (V|A|km\/h|℃)$/, '')}</b><small>${m.value.match(/ (V|A|km\/h|℃)$/)?.[1] || ''}</small><em>${i === 3 && m.value.includes('协议') ? '当前协议无此字段' : '实时数据'}</em></div>`).join(''); }
  function renderFrames() { if (liveHost()) return; const p = protocols[current]; const frames = framesCleared ? [] : p.frames; $('frameList').innerHTML = frames.map((f, i) => `<button class="frame ${i === selected ? 'selected' : ''}" data-i="${i}"><time>${f.time}</time><b class="${f.dir.toLowerCase()}">${f.dir}</b><code>${f.hex}</code><span>${f.label}</span></button>`).join(''); document.querySelectorAll('.frame').forEach(button => button.addEventListener('click', () => { selected = Number(button.dataset.i); renderFrames(); renderParse(); })); }
  function renderParse() { if (liveHost()) return; const p = protocols[current]; const f = p.frames[selected]; const result = parseFrame(current, f); $('parseBadge').textContent = current === 'xa' ? 'SUM-CHECK' : current === 'om' ? 'FRAME CHECK' : 'MODBUS · CRC16'; $('parseState').textContent = f.valid ? 'RX · 校验通过' : 'TX · 请求报文'; $('parseState').className = f.valid ? 'valid' : ''; $('rawHex').textContent = f.hex; $('parseRows').innerHTML = result.rows.length ? result.rows.map(r => `<div><code>${r.register}</code><span>${r.type}</span><b>${r.value}</b><small>${r.note}</small></div>`).join('') : '<p class="empty">选择响应报文后显示协议字段和寄存器解析。</p>'; $('parseBasis').textContent = p.detail + ' 寄存器/字段定义'; }
  function render() { $('baud').value = protocols[current].baud; selected = 1; framesCleared = false; renderMetrics(); renderFrames(); renderParse(); }
  function renderLibrary() {
    const protocol = $('libraryProtocol').value;
    const profile = $('libraryProfile').value;
    const status = $('libraryStatus').value;
    const query = $('librarySearch').value.trim().toLowerCase();
    const rows = libraryEntries.filter(entry => {
      const matchesProtocol = protocol === 'all' || entry.protocol === protocol;
      const matchesProfile = profile === 'all' || entry.profileId === profile;
      const matchesStatus = status === 'all' || entry.status === status;
      const haystack = Object.values(entry).join(' ').toLowerCase();
      return matchesProtocol && matchesProfile && matchesStatus && (!query || haystack.includes(query));
    });
    $('libraryCount').textContent = rows.length;
    $('libraryEmpty').hidden = rows.length > 0;
    $('libraryRows').innerHTML = rows.map(entry => `<tr><td><strong>${entry.id} · ${entry.profile}</strong><small>${entry.version}</small></td><td><code>${entry.address}</code></td><td>${entry.field}</td><td>${entry.type}<small>${entry.endian}</small></td><td>${entry.scale}</td><td>${entry.unit}</td><td><span class="access">${entry.access}</span></td><td>${entry.test}</td><td>${entry.source}</td><td><span class="status-tag ${entry.status}">${entry.status === 'source-confirmed' ? '文档确认' : entry.status === 'unsupported' ? '资料未定义' : '待实机确认'}</span></td><td><span class="hardware-tag">${entry.hardware}</span><small>production=${entry.productionEnabled}</small></td><td>${entry.difference}</td></tr>`).join('');
  }
  function refreshProfiles() {
    const protocol = $('libraryProtocol').value;
    const profiles = [...new Map(libraryEntries.filter(entry => protocol === 'all' || entry.protocol === protocol).map(entry => [entry.profileId, `${entry.profileId} · ${entry.version}`])).entries()];
    $('libraryProfile').innerHTML = '<option value="all">全部 Profile</option>' + profiles.map(([value, label]) => `<option value="${value}">${label}</option>`).join('');
  }
  function switchView(view) {
    document.querySelectorAll('[data-view]').forEach(button => button.classList.toggle('active', button.dataset.view === view));
    $('liveView').hidden = view !== 'live';
    $('protocolLibrary').hidden = view !== 'library';
    $('placeholderView').hidden = view === 'live' || view === 'library';
    if (view === 'library') renderLibrary();
    if (view !== 'live' && view !== 'library') $('placeholderTitle').textContent = { debug: '研发调试', service: '售后诊断', report: '报告' }[view] || '';
  }
  function closeMenus() {
    document.querySelectorAll('[data-menu-panel]').forEach(panel => { panel.hidden = true; });
    document.querySelectorAll('[data-menu]').forEach(button => button.setAttribute('aria-expanded', 'false'));
  }
  function toggleMenu(name) {
    const panel = document.querySelector(`[data-menu-panel="${name}"]`);
    const open = panel.hidden;
    closeMenus();
    panel.hidden = !open;
    document.querySelector(`[data-menu="${name}"]`).setAttribute('aria-expanded', String(open));
  }
  function setConnected(next) {
    connected = next;
    $('sessionText').textContent = connected ? '模拟已连接' : '未连接设备';
    $('sessionState').classList.toggle('disconnected', !connected);
    $('communicationState').textContent = connected ? '通信正常' : '通信已断开';
    $('disconnectButton').textContent = connected ? '断开' : '连接';
  }
  function clearFrames() {
    framesCleared = true;
    $('frameList').innerHTML = '';
    $('parseState').textContent = '等待报文';
    $('rawHex').textContent = '—';
    $('parseRows').innerHTML = '<p class="empty">读取状态后显示协议字段和寄存器解析。</p>';
  }
  function readState() {
    setConnected(true);
    framesCleared = false;
    selected = 1;
    renderFrames();
    renderParse();
  }
  function exportFrames() {
    const profile = protocols[current];
    const csv = ['时间,方向,HEX报文,说明', ...profile.frames.map(frame => [frame.time, frame.dir, frame.hex, frame.label].map(value => `"${value}"`).join(','))].join('\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
    link.download = `LINKBUS-${current}-frames.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  }
  function openDialog(title, html) {
    $('dialogTitle').textContent = title;
    $('dialogContent').innerHTML = html;
    $('dialogBackdrop').hidden = false;
  }
  function closeDialog() { $('dialogBackdrop').hidden = true; }
  function runCommand(command) {
    closeMenus();
    const view = command.startsWith('view-') ? command.slice(5) : null;
    if (view) return switchView(view);
    if (command === 'connect') return setConnected(true);
    if (command === 'disconnect') return setConnected(false);
    if (command === 'read-state') { switchView('live'); return readState(); }
    if (command === 'clear-frames') return clearFrames();
    if (command === 'export-frames') return exportFrames();
    if (command === 'generate-report') return openDialog('检测报告', `<dl class="dialog-facts"><div><dt>当前协议</dt><dd>${protocols[current].name}</dd></div><div><dt>连接状态</dt><dd>${connected ? '模拟已连接' : '未连接'}</dd></div><div><dt>报文数量</dt><dd>${framesCleared ? 0 : protocols[current].frames.length}</dd></div></dl>`);
    if (command === 'open-library-filter') { switchView('library'); $('librarySearch').focus(); return; }
    if (command === 'settings') return openDialog('设置', '<p>串口参数随当前协议自动载入。真实串口设置将在桌面宿主接入后开放。</p>');
    if (command === 'usage') return openDialog('使用说明', '<ol><li>选择协议和串口。</li><li>连接设备后读取状态。</li><li>在报文列表选择帧查看解析。</li><li>使用协议库核对字段来源和验证状态。</li></ol>');
    if (command === 'protocol-status') return openDialog('协议状态说明', '<p><b>文档确认</b>表示字段可追溯到协议资料；<b>待实机确认</b>表示仍需真实设备抓包验证。两者都不等同于产线放行。</p>');
    if (command === 'about') return openDialog('关于 LINKBUS', '<p>LINKBUS 485 控制器综合检测平台 · 方案 D</p><p>当前为协议与界面联调版本。</p>');
  }
  $('protocol').addEventListener('change', event => {
    if (!families.includes(event.target.value)) return;
    current = event.target.value;
    try { localStorage.setItem('linkbus.protocolFamily', current); } catch {}
    $('libraryProtocol').value = current;
    refreshProfiles();
    renderLibrary();
    if (liveHost()) return;
    render();
  });
  document.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => switchView(button.dataset.view)));
  document.querySelectorAll('[data-menu]').forEach(button => button.addEventListener('click', event => { event.stopPropagation(); toggleMenu(button.dataset.menu); }));
  document.querySelectorAll('[data-command]').forEach(button => button.addEventListener('click', () => runCommand(button.dataset.command)));
  $('libraryProtocol').addEventListener('change', event => {
    if (!families.includes(event.target.value)) return;
    $('protocol').value = event.target.value;
    $('protocol').dispatchEvent(new Event('change', { bubbles: true }));
  });
  $('libraryProfile').addEventListener('change', renderLibrary);
  $('libraryStatus').addEventListener('change', renderLibrary);
  $('librarySearch').addEventListener('input', renderLibrary);
  $('disconnectButton').addEventListener('click', () => setConnected(!connected));
  $('readStateButton').addEventListener('click', readState);
  $('clearFramesButton').addEventListener('click', clearFrames);
  $('exportFramesButton').addEventListener('click', exportFrames);
  $('reportButton').addEventListener('click', () => runCommand('generate-report'));
  $('dialogClose').addEventListener('click', closeDialog);
  $('dialogBackdrop').addEventListener('click', event => { if (event.target === $('dialogBackdrop')) closeDialog(); });
  document.addEventListener('click', event => { if (!event.target.closest('.menu-root')) closeMenus(); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') { closeMenus(); closeDialog(); } });
  $('protocol').value = current;
  $('libraryProtocol').value = current;
  render();
  refreshProfiles();
  renderLibrary();
})();
