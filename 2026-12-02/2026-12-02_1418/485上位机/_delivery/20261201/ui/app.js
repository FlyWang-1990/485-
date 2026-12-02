(function () {
  const libraryEntries = globalThis.LinkbusProtocolLibraryEntries || [];
  const $ = id => document.getElementById(id);
  const families = ['xa', 'tb', 'om', 'aio'];
  const read = (key, fallback) => { try { return localStorage.getItem(key) || fallback; } catch { return fallback; } };
  const write = (key, value) => { try { localStorage.setItem(key, value); } catch {} };
  let zoom = Number(read('linkbus.zoom', '1'));
  let dark = read('linkbus.theme', 'light') === 'dark';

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
    const selected = $('libraryProfile').value;
    $('libraryProfile').innerHTML = '<option value="all">全部 Profile</option>' + profiles.map(([value, label]) => `<option value="${value}">${label}</option>`).join('');
    $('libraryProfile').value = profiles.some(([value]) => value === selected) ? selected : 'all';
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

  function applyZoom() {
    zoom = Math.max(0.85, Math.min(1.2, Math.round(zoom * 100) / 100));
    document.documentElement.style.setProperty('--ui-zoom', String(zoom));
    write('linkbus.zoom', String(zoom));
  }

  function applyTheme() {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    write('linkbus.theme', dark ? 'dark' : 'light');
  }

  function openDialog(title, html) {
    $('dialogTitle').textContent = title;
    $('dialogContent').innerHTML = html;
    $('dialogBackdrop').hidden = false;
  }

  function closeDialog() { $('dialogBackdrop').hidden = true; }

  function runUtilityCommand(command) {
    const view = command.startsWith('view-') ? command.slice(5) : null;
    if (view) { document.querySelector(`[data-view="${view}"]`)?.click(); return true; }
    if (command === 'theme-light' || command === 'theme-dark') { dark = command === 'theme-dark'; applyTheme(); return true; }
    if (command === 'zoom-in') { zoom += 0.05; applyZoom(); return true; }
    if (command === 'zoom-out') { zoom -= 0.05; applyZoom(); return true; }
    if (command === 'zoom-reset') { zoom = 1; applyZoom(); return true; }
    if (command === 'fullscreen') { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.(); return true; }
    if (command === 'open-library-filter') { document.querySelector('[data-view="library"]')?.click(); $('librarySearch').focus(); return true; }
    if (command === 'settings') { openDialog('设置', '<p>串口参数随当前协议自动载入。修改参数后断开并重新连接生效。</p>'); return true; }
    if (command === 'usage') { openDialog('使用说明', '<ol><li>选择协议、设备配置和串口。</li><li>连接设备后读取真实状态。</li><li>在报文列表选择帧查看解析。</li><li>使用协议库核对字段来源和验证状态。</li></ol>'); return true; }
    if (command === 'troubleshooting') { openDialog('连接故障排查', '<p>先刷新串口列表，再检查设备供电、A/B 极性、共地、波特率和端口占用状态。</p>'); return true; }
    if (command === 'protocol-status') { openDialog('协议状态说明', '<p><b>文档确认</b>表示字段可追溯到协议资料；<b>待实机确认</b>表示仍需真实设备抓包验证。两者都不等同于产线放行。</p>'); return true; }
    if (command === 'about') { openDialog('关于 LINKBUS', '<p>LINKBUS 485 控制器综合检测平台 · 方案 D</p><p>当前为协议与界面联调版本。</p>'); return true; }
    return false;
  }

  document.querySelectorAll('[data-menu]').forEach(button => button.addEventListener('click', event => { event.stopPropagation(); toggleMenu(button.dataset.menu); }));
  document.querySelectorAll('[data-command]').forEach(button => button.addEventListener('click', () => {
    if (runUtilityCommand(button.dataset.command)) closeMenus();
  }));
  $('protocol').addEventListener('change', event => {
    if (!families.includes(event.target.value)) return;
    $('libraryProtocol').value = event.target.value;
    refreshProfiles();
    renderLibrary();
  });
  $('libraryProtocol').addEventListener('change', () => { refreshProfiles(); renderLibrary(); });
  $('libraryProfile').addEventListener('change', renderLibrary);
  $('libraryStatus').addEventListener('change', renderLibrary);
  $('librarySearch').addEventListener('input', renderLibrary);
  $('dialogClose').addEventListener('click', closeDialog);
  $('dialogBackdrop').addEventListener('click', event => { if (event.target === $('dialogBackdrop')) closeDialog(); });
  document.addEventListener('click', event => { if (!event.target.closest('.menu-root')) closeMenus(); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') { closeMenus(); closeDialog(); } });

  applyTheme();
  applyZoom();
  $('libraryProtocol').value = families.includes($('protocol').value) ? $('protocol').value : 'xa';
  refreshProfiles();
  renderLibrary();
})();
