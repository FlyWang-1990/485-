import { profiles, addrText, hex, scan, readPlan, parseReply, registerRequest, isModbus, matches, makeWrite, acknowledge, encodeValue, parameterValue, xiaoan, omi, rtu } from './protocol.mjs';

const $ = id => document.getElementById(id);
const host = Boolean(window.chrome?.webview);
const make = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const timestamp = new Intl.DateTimeFormat('zh-CN', { hour:'2-digit', minute:'2-digit', second:'2-digit', fractionalSecondDigits:3, hour12:false });
const toBytes = text => text.trim().split(/\s+/).filter(Boolean).map(part => Number.parseInt(part, 16));
const mark = (text, error = false) => { $('status').textContent = text; $('status').classList.toggle('error', error); };
const result = (text, error = false) => { $('writeResult').textContent = text; $('writeResult').classList.toggle('error', error); if (text) lastWriteOutcome = error ? '写入异常' : text; updateProductSummary(); };

let profile = profiles.xa;
let demo = false;
let connected = false;
let session = null;
let busy = false;
let closing = false;
let linkState = '已断开';
let needsReconnect = false;
let passiveReads = new Map();
let decoded = {};
let words = new Map();
let pending = null;
let waiting = null;
let rxSeq = 0;
let buffer = [];
let bufferAt = 0;
let statusPromise = null;
let logs = [];
let sessionStamp = null;
let firmwareToken = 0;
let rows = new Map();
let activeSection = 'diagnostics';
let logPaused = false;
let lastWriteOutcome = '待执行';
let livePaused = false;
let parsePaused = false;
let lastLiveFrame = null;
const mockValues = new Map();

const isBench = () => $('role').value === 'bench';
const canSend = () => connected && !!session && isBench() && !closing && !needsReconnect;
const available = () => canSend() && !busy;
const parseHex = (text, limit) => {
  if (!/^(?:0x)?[0-9a-f]{1,4}$/i.test(text.trim())) throw new Error('请输入有效的十六进制地址');
  const value = Number.parseInt(text.trim(), 16);
  if (value > limit) throw new Error('地址超出范围');
  return value;
};
function address() {
  if (profile.address === null) return null;
  const value = parseHex($('address').value, isModbus(profile.id) ? 247 : 255);
  if (!value) throw new Error('请输入单播地址');
  return value;
}

function fact(label, value, unit) {
  const item = make('div');
  const dd = make('dd', value === undefined ? '—' : String(value));
  if (unit && value !== undefined) dd.append(make('small', ' ' + unit));
  item.append(make('dt', label), dd);
  return item;
}
const parseFields = {
  protocol:['5','Uint8','—','协议版本号','决定状态字段结构'], firmware:['5','Text','—','软件版本号','设备固件标识'], maker:['6','Uint8','—','厂商代码','协议定义厂商编码'], model:['7','Uint8','—','型号','设备型号编码'], voltage:['9~10','Uint16','V','实时电压','协议比例换算'], current:['11~12','Uint16','A','实时电流','协议比例换算'], speed:['15','Uint16','km/h','实时速度','当前设备速度'], fault:['16~17','Text','—','故障状态','协议故障映射'], faultWord:['16~17','Uint16','—','故障信息','原始故障字'], functions:['18~19','Uint16','—','功能 / 状态字','按位解析'], soft:['20','Bit','—','缓启动','功能位状态'], running:['0xA10D','Bit','—','运行状态','Modbus 状态位'], pulse:['0xA10A','Uint16','—','霍尔脉冲','控制器脉冲参数'], temperature:['0x0209','Int16','℃','控制器温度','有符号温度值'], ratio:['0x0206','Uint16','—','助力比编码','协议原始编码']
};
function semanticRows() {
  const rows = Object.entries(decoded).filter(([key,value]) => value !== undefined && parseFields[key]).map(([key,value]) => {
    const [field,type,unit,name,note] = parseFields[key];
    return [field,type,unit,name,String(value) + (unit !== '—' && !String(value).includes(unit) ? ' ' + unit : ''),note];
  });
  const faultValue = Number.parseInt(String(decoded.faultWord || '').replace(/^0x/i,''),16);
  const faultNames = profile.id === 'xa' ? ['堵转','转把','欠压','过压','刹车','霍尔','超速','升级中','控制器故障','电机超载','电机超重','薄膜超载'] : profile.id === 'tb' ? ['保留','保留','保留','保留','载人传感器','尾灯','按键','过流','过压','欠压','电机','控制器','助力','刹车','转把','霍尔'] : profile.id === 'sy' ? ['保留','保留','电流基准','15V','保留','保留','保留','系统','堵转','过温','过压','欠压','硬件电流','功率管','缺相','霍尔'] : [];
  if (Number.isFinite(faultValue)) faultNames.forEach((name,bit) => { if (name !== '保留') rows.push(['Bit'+bit,'Bit','—',name,(faultValue >> bit) & 1,(faultValue >> bit) & 1 ? '触发' : '正常']); });
  const functionValue = Number.parseInt(String(decoded.functions || '').replace(/^0x/i,''),16);
  if (Number.isFinite(functionValue)) {
    const names = profile.id === 'xa' ? ['缓启动','助力模式','电子刹车','防飞车','限速','尾灯','巡航','保留'] : profile.id === 'tb' ? ['使能','运行','刹车','助力','限速','尾灯','巡航','保留'] : ['软启动','软锁','防飞车','载人检测','巡航','控制器鉴权','电池识别','陡坡缓降'];
    names.forEach((name,bit) => rows.push(['Bit'+bit,'Bit','—',name,(functionValue >> bit) & 1,(functionValue >> bit) & 1 ? '开启' : '关闭']));
  }
  return rows;
}
function frameStructureRows(frame) {
  if (!frame) return [];
  const b=frame.bytes, request=frame.request, rows=[];
  if (profile.id === 'xa') {
    rows.push(['0~1','Uint16','—','帧头',hex(b.slice(0,2)),'固定 AA 55'],['2','Uint8','—','从站地址',addrText(b[2]),'目标控制器地址'],['3','Uint8','—','命令字',addrText(b[3]),frame.description],['4','Uint8','B','数据长度',b[4] ?? 0,'数据域字节数']);
    if (b.length) rows.push([String(b.length-1),'Uint8','—','累加校验',addrText(b.at(-1)),'帧体低 8 位累加和']);
  } else if (profile.id === 'om') {
    rows.push(['0','Uint8','—','帧头',addrText(b[0]),'固定 0x5A'],['1','Uint8','—','命令字',addrText(b[1]),frame.description],['2','Uint8','B','数据长度',b[2] ?? 0,'数据域字节数']);
    if (b.length) rows.push([String(b.length-1),'Uint8','—','累加校验',addrText(b.at(-1)),'帧体低 8 位累加和']);
  } else {
    rows.push(['0','Uint8','—','从站地址',addrText(b[0]),'Modbus 从站'],['1','Uint8','—','功能码',addrText(b[1]),b[1]===3?'读保持寄存器':b[1]===16?'写多个寄存器':(b[1]&0x80?'异常响应':'功能码')]);
    if (frame.direction === 'TX' && b[1]===3) rows.push(['2~3','Uint16','—','起始地址',addrText((b[2]<<8)|b[3],4),'读取起点'],['4~5','Uint16','个','寄存器数量',(b[4]<<8)|b[5],'连续读取数量']);
    if (frame.direction === 'RX' && b[1]===3 && b.length>5) {
      rows.push(['2','Uint8','B','数据长度',b[2],'寄存器数据字节数']);
      const start=request?.start; for(let i=0;i<b[2]/2;i++){const value=(b[3+i*2]<<8)|b[4+i*2];rows.push([start===undefined?'数据'+(i+1):addrText(start+i,4),'Uint16','—',start===undefined?'寄存器 '+(i+1):'寄存器 '+addrText(start+i,4),addrText(value,4)+' ('+value+')','高字节在前']);}
    }
    if (b.length>=2) rows.push([(b.length-2)+'~'+(b.length-1),'CRC16','—','CRC 校验',hex(b.slice(-2)),'Modbus CRC16，低字节在前']);
  }
  return rows;
}
function renderLiveParse(frame=lastLiveFrame) {
  const rows=[...frameStructureRows(frame),...semanticRows()];
  $('liveParseRows').replaceChildren(...rows.map(values => { const tr=make('tr'); values.forEach(text=>tr.append(make('td',String(text)))); return tr; }));
  $('liveParseEmpty').hidden=rows.length>0;
  if(frame){$('parseHex').textContent=hex(frame.bytes);$('parseState').textContent=frame.direction+' · '+(frame.description.includes('失败')?'校验失败':'解析通过');$('parseBadge').textContent=(isModbus(profile.id)?'MODBUS RTU · CRC16':profile.id==='xa'?'FRAME · SUM-CHECK':'FRAME · SUM-CHECK');}
  if(!parsePaused)$('liveParseScroll').scrollTop=0;
}
function appendLiveFrame(row,bytes,request) {
  lastLiveFrame={...row,bytes,request}; const tr=make('tr');tr.className='latest';
  for(const old of $('liveFrameRows').children)old.classList.remove('latest');
  tr.append(make('td',row.time,'live-time'),make('td',row.direction,'live-direction '+row.direction.toLowerCase()),make('td',row.data,'live-bytes'));
  tr.addEventListener('click',()=>{lastLiveFrame={...row,bytes,request};renderLiveParse(lastLiveFrame);for(const old of $('liveFrameRows').children)old.classList.remove('latest');tr.classList.add('latest');});
  $('liveFrameRows').append(tr);while($('liveFrameRows').children.length>1000)$('liveFrameRows').firstElementChild.remove();$('liveFrameCount').textContent=$('liveFrameRows').children.length+' 行';$('liveFrameEmpty').hidden=true;renderLiveParse(lastLiveFrame);if(!livePaused)$('liveFrameScroll').scrollTop=$('liveFrameScroll').scrollHeight;
}
function showMetrics() {
  const labels = profile.id === 'om' ?
    [['软件版本','firmware'],['故障','fault'],['故障代码','faultWord']] :
    profile.id === 'tb' ?
      [['运行状态','running'],['故障','fault'],['故障字','faultWord'],['霍尔脉冲','pulse']] :
      [['协议版本','protocol'],['实时电压','voltage','V'],['实时电流','current','A'],['实时速度','speed',decoded.speedUnit],['故障','fault']];
  $('metrics').replaceChildren(...labels.map(([name,key,unit]) => fact(name, decoded[key], unit)));
  const more = [['厂商代码','maker'],['型号','model'],['软件版本','firmware'],['霍尔脉冲','pulse'],['功能 / 状态字','functions'],['故障字','faultWord'],['控制器温度','temperature','℃'],['助力比编码','ratio']];
  $('decoded').replaceChildren(...more.filter(([,key]) => decoded[key] !== undefined).map(([name,key,unit]) => fact(name,decoded[key],unit)));
  $('fields').hidden = !$('decoded').children.length;
  renderLiveParse();
}
function valueText(parameter, value) {
  if (value === undefined) return parameter.verify ? '待读取' : '无回读';
  return parameter.choices?.find(([raw]) => Number(raw) === value)?.[1] ?? (String(value) + (parameter.unit ? ' ' + parameter.unit : ''));
}
function currentValue(parameter) {
  if (isModbus(profile.id) && words.has(parameter.location)) return parameterValue(parameter, words.get(parameter.location));
  if (profile.id === 'xa' && parameter.id === 'soft') return decoded.soft;
}
function setProtocolDrawer(open) {
  $('protocolDrawer').setAttribute('aria-hidden', String(!open));
  $('protocolTrigger').setAttribute('aria-expanded', String(open));
  $('drawerScrim').hidden = !open;
  if (open) $('protocolDrawer').querySelector('[aria-pressed=true]')?.focus({ preventScroll:true });
  else $('protocolTrigger').focus({ preventScroll:true });
}
function updateProductSummary() {
  if (!$('railProtocol')) return;
  const tx = logs.filter(item => item.direction === 'TX').length;
  const rx = logs.length - tx;
  $('railProtocol').textContent = profile.name + ' ' + profile.subtitle;
  $('currentProtocol').textContent = profile.name;
  $('currentProtocolVersion').textContent = profile.subtitle;
  $('railLink').textContent = linkState;
  if ($('healthLink')) $('healthLink').textContent = linkState;
  if ($('healthFrames')) $('healthFrames').textContent = logs.length + ' 条';
  if ($('healthParse')) $('healthParse').textContent = Object.keys(decoded).length ? '状态已解析' : (logs.length ? '已有通信记录' : '等待数据');
  $('reportProtocol').textContent = profile.name;
  $('reportSubtitle').textContent = profile.subtitle;
  $('reportConnection').textContent = linkState;
  $('reportPort').textContent = session ? session.port + ' · ' + session.baud + ' · ' + session.dataBits + session.parity.replace('校验','').replace('无','N') + session.stopBits : '尚未建立会话';
  $('reportFrameCount').textContent = logs.length + ' 条';
  $('reportDirection').textContent = 'TX ' + tx + ' / RX ' + rx;
  $('reportResult').textContent = decoded.fault ? decoded.fault : (Object.keys(decoded).length ? '状态已读取' : '等待检测');
  $('reportFault').textContent = decoded.faultWord !== undefined ? '故障字 ' + decoded.faultWord : '尚无故障字数据';
  $('checkLink').textContent = connected ? '已连接' : '待连接';
  $('checkRead').textContent = Object.keys(decoded).length ? '已完成' : '待执行';
  $('checkWrite').textContent = lastWriteOutcome;
  $('checkLog').textContent = logs.length ? '已记录 ' + logs.length + ' 条' : '暂无记录';
}
function switchSection(name) {
  activeSection = name;
  for (const button of document.querySelectorAll('[data-section]')) button.setAttribute('aria-pressed', String(button.dataset.section === name));
  for (const view of document.querySelectorAll('.product-view')) view.hidden = view.id !== name;
  updateProductSummary();
}
function updateControls() {
  $('connection').textContent = linkState;
  $('connection').classList.toggle('on', connected);
  $('modeLabel').textContent = demo ? '模拟模式' : '本地串口';
  $('modeLabel').classList.toggle('demo', demo);
  $('demo').textContent = demo ? '退出模拟' : '进入模拟';
  $('demo').disabled = busy || !!session || closing;
  $('connect').textContent = session ? '断开' : '连接';
  $('connect').disabled = busy || closing || (!session && ((!demo && !host) || !$('port').value));
  $('protocolTrigger').disabled = busy || closing;
  $('refreshPorts').disabled = busy || !!session || demo || !host;
  $('identifyPort').disabled = busy || !!session || demo || !host;
  ['port','baud','address','role','dataBits','stopBits','parity'].forEach(id => { $(id).disabled = !!session || closing || (id === 'address' && profile.address === null); });
  for (const button of $('profiles').children) button.disabled = busy || closing;
  $('read').disabled = !available();
  $('probe').disabled = !available();
  $('registerRead').disabled = !available() || !isModbus(profile.id);
  $('confirm').disabled = !available() || !pending || (pending.parameter.modelLimit && !$('modelConfirm').checked);
  $('cancel').disabled = busy;
  $('registerNote').textContent = isModbus(profile.id) ? '支持读取 1–125 个连续寄存器。' : '当前协议使用命令读取，请使用上方「读取状态」。';
  updateProductSummary();
  for (const [parameter, { current, draft, button, read }] of rows) {
    current.textContent = valueText(parameter, currentValue(parameter));
    draft.disabled = !available();
    button.disabled = !available() || !draft.value;
    if (read) read.disabled = !available();
  }
}
function showParameters() {
  rows = new Map();
  $('parameterRows').replaceChildren(...profile.params.map(parameter => {
    const tr = make('tr');
    const name = make('td', parameter.name);
    name.append(make('small', addrText(parameter.location, isModbus(profile.id) ? 4 : 2) + (parameter.note ? ' · ' + parameter.note : '')));
    const current = make('td');
    const inputCell = make('td');
    const draft = parameter.choices ? make('select') : make('input');
    draft.setAttribute('aria-label', parameter.name + '待写入值');
    if (parameter.choices) {
      draft.add(new Option('请选择', ''));
      parameter.choices.forEach(([val,text]) => draft.add(new Option(text, val)));
    } else {
      draft.type = 'number'; draft.min = parameter.min; draft.max = parameter.max; draft.step = 1 / parameter.scale;
      draft.placeholder = parameter.unit || '输入数值';
    }
    draft.addEventListener('input', () => { if (pending?.parameter === parameter) clearPending(); updateControls(); });
    inputCell.append(draft);
    const actions = make('td');
    const write = make('button','写入','accent');
    write.type = 'button';
    write.addEventListener('click', () => prepare(parameter, draft.value));
    actions.append(write);
    let read;
    if (isModbus(profile.id)) {
      actions.append(' ');
      read = make('button','读取');
      read.type = 'button';
      read.setAttribute('aria-label', '读取' + parameter.name);
      read.addEventListener('click', () => operation(async () => {
        await readWord(parameter.location);
        mark(parameter.name + '已读取');
      }));
      actions.append(read);
    }
    rows.set(parameter, { current, draft, button: write, read });
    tr.append(name, current, inputCell, actions);
    return tr;
  }));
}
function clearPending() {
  pending = null;
  $('emptyWrite').hidden = false;
  $('writeDetails').hidden = true;
  $('modelConfirm').checked = false;
  updateControls();
}
function resetDevice() {
  decoded = {};
  words = new Map();
  passiveReads = new Map();
  buffer = [];
  $('registerResult').replaceChildren();
  showMetrics();
  showParameters();
  clearPending();
  result('');
}
function clearFirmware() {
  firmwareToken++;
  $('firmwareFile').value = '';
  $('firmwareInfo').replaceChildren();
}
async function selectProfile(next) {
  if (busy || closing || next === profile) return;
  if (session && !(await disconnect())) return;
  profile = next;
  $('baud').value = profile.baud;
  $('address').value = profile.address === null ? '—' : addrText(profile.address);
  $('registerStart').value = profile.id === 'sy' ? '0x0000' : '0xA101';
  for (const button of $('profiles').children) button.setAttribute('aria-pressed', String(button.dataset.profile === profile.id));
  $('protocolNote').textContent = profile.name + ' · ' + profile.subtitle + ' · 8N1';
  resetDevice();
  clearFirmware();
  switchSection('diagnostics');
  setProtocolDrawer(false);
  mark('已切换协议');
}

async function api(path, data) {
  const response = await fetch('/api/serial/' + path, data === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type':'application/json' }, body:JSON.stringify(data),
  });
  if (!response.ok) throw new Error('串口服务不可用');
  return response.json();
}
function paintPorts(items) {
  const selected = $('port').value;
  $('port').replaceChildren(new Option('选择串口', ''));
  for (const port of items) $('port').add(new Option(port.label || port.description || port.device, port.device));
  if (items.some(port => port.device === selected)) $('port').value = selected;
}
async function refreshPorts() {
  try {
    const snapshot = await api('scan');
    paintPorts(snapshot.ports || []);
    mark(snapshot.ports?.length ? '请选择串口' : '未发现串口，接入 USB 转 485 后刷新');
  } catch (error) { mark(error.message, true); }
  updateControls();
}
async function identifyPort() {
  try {
    const snapshot=await api('scan'); const ports=snapshot.ports||[]; paintPorts(ports);
    if(!ports.length) throw new Error('未发现 USB 串口设备');
    const usb=ports.filter(item=>item.usb); const selected=(usb.length?usb:ports)[0]; $('port').value=selected.device;
    mark('已识别 '+(selected.label||selected.description||selected.device)+'，请核对协议后连接'); updateControls();
  } catch(error){mark(error.message,true);}
}
async function connect() {
  if (session) { await disconnect(); return; }
  try {
    const addr = address();
    const baud = Number($('baud').value);
    if (!Number.isInteger(baud) || baud < 1200 || baud > 1000000) throw new Error('波特率应为 1200–1000000 的整数');
    const port = $('port').value;
    if (!port) throw new Error('请选择串口');
    session = { profile, addr, port, baud, dataBits:Number($('dataBits').value), stopBits:$('stopBits').value, parity:$('parity').value };
    needsReconnect = false;
    resetDevice();
    if (demo) {
      connected = true;
      linkState = '模拟已连接';
      mark('模拟设备已连接');
      updateControls();
      return;
    }
    closing = true;
    linkState = '连接中';
    updateControls();
    const snapshot = await api('connect', { port, baud, dataBits:session.dataBits, stopBits:session.stopBits, parity:session.parity, flow:'无' });
    rxSeq = Math.max(rxSeq, ...(snapshot.rx || []).map(item => item.seq));
    sessionStamp = null;
  } catch (error) {
    session = null;
    connected = false;
    linkState = '已断开';
    mark(error.message, true);
  } finally {
    closing = false;
    updateControls();
  }
}
async function disconnect() {
  if (!session || closing || busy) return !session;
  closing = true;
  updateControls();
  try {
    if (!demo) {
      await statusPromise;
      await api('disconnect', {});
      for (let attempt = 0; attempt < 15; attempt++) {
        const info = await api('status?sinceRx=' + rxSeq);
        if (!info.connected) break;
        if (attempt === 14) throw new Error('串口尚未释放，请重试断开');
        await delay(70);
      }
    }
    session = null;
    connected = false;
    sessionStamp = null;
    linkState = '已断开';
    resetDevice();
    mark('已断开');
    return true;
  } catch (error) {
    mark(error.message, true);
    return false;
  } finally {
    closing = false;
    updateControls();
  }
}

function addLog(direction, bytes, description, at = Date.now(), request = null) {
  if (demo) description = '模拟 · ' + description;
  const row = { time:timestamp.format(at), protocol:profile.name, direction, data:hex(bytes), description };
  logs.push(row);
  appendLiveFrame(row, bytes, request);
  const tr = make('tr');
  [row.time,row.protocol,direction,row.data,description].forEach((value, index) => tr.append(make('td', value, index === 2 ? direction.toLowerCase() : (index === 0 || index === 3 ? 'mono' : undefined))));
  const container = $('logRows').parentElement.parentElement;
  const follow = container.scrollHeight - container.scrollTop - container.clientHeight < 32;
  $('logRows').append(tr);
  if (logs.length > 1000) { logs.shift(); $('logRows').firstElementChild.remove(); }
  if (follow && !logPaused) container.scrollTop = container.scrollHeight;
  $('frameCount').textContent = logs.length + ' 条';
  $('logEmpty').hidden = true;
  updateProductSummary();
}
function receive(chunk, time, flush = false) {
  buffer.push(...chunk);
  const parsed = scan(profile.id, buffer, flush);
  buffer = parsed.rest;
  if (chunk.length) bufferAt = Date.now();
  for (const frame of parsed.frames) {
    let description = frame.valid ? '校验通过' : (frame.noise ? '未识别字节 / 校验失败' : '校验失败');
    const transaction = waiting;
    if (frame.valid && transaction && time >= transaction.sentAt && matches(transaction.request, frame.bytes)) {
      description = transaction.request.label || '参数写入回执';
      waiting = null;
      transaction.resolve(frame.bytes);
    } else if (frame.valid && session && !isBench()) {
      description = passiveDescription(frame.bytes, time);
    }
    addLog('RX', frame.bytes, description, time, transaction?.request || null);
  }
}
function passiveDescription(bytes, time) {
  const requests = readPlan(profile, session.addr);
  if (!isModbus(profile.id)) {
    const request = requests.find(item => matches(item,bytes));
    if (!request) return '监听 · 校验通过';
    try {
      Object.assign(decoded,parseReply(request,bytes));
      showMetrics();
      return '监听 · ' + request.label;
    } catch (error) { return '监听 · ' + error.message; }
  }
  if (bytes[0] !== session.addr) return '监听 · 其他从站';
  if (bytes[1] === 3 && bytes.length === 8) {
    const start = (bytes[2] << 8) | bytes[3];
    const count = (bytes[4] << 8) | bytes[5];
    passiveReads.set(bytes[0],{start,count,time});
    return '监听 · 主机请求 ' + addrText(start,4) + ' × ' + count;
  }
  if (bytes[1] === 0x83) {
    passiveReads.delete(bytes[0]);
    return '监听 · Modbus 异常 ' + addrText(bytes[2]);
  }
  if (bytes[1] !== 3) return '监听 · 校验通过';
  const previous = passiveReads.get(bytes[0]);
  passiveReads.delete(bytes[0]);
  if (!previous || previous.count * 2 !== bytes[2] || time - previous.time > 1500) return '监听 · 读响应，起始地址未知';
  const request = requests.find(item => item.start === previous.start && item.count === previous.count);
  if (request) {
    Object.assign(decoded,parseReply(request,bytes));
    showMetrics();
  }
  return '监听 · 读响应 ' + addrText(previous.start,4) + ' × ' + previous.count;
}
async function poll() {
  if (!host || demo || !session || closing || statusPromise) return;
  statusPromise = api('status?sinceRx=' + rxSeq);
  try {
    const snapshot = await statusPromise;
    if (closing || !session) return;
    const currentStamp = snapshot.connectedAt;
    const linkIsReady = snapshot.connected && snapshot.port === session.port;
    if (sessionStamp && (!linkIsReady || currentStamp !== sessionStamp)) {
      waiting?.reject(new Error('串口连接中断'));
      waiting = null;
      resetDevice();
      mark('连接已变化，请重新读取设备状态');
    }
    sessionStamp = linkIsReady ? currentStamp : null;
    connected = linkIsReady;
    linkState = connected ? '已连接' : '等待串口';
    if (snapshot.error && !connected) mark(snapshot.error, true);
    for (const item of snapshot.rx || []) {
      rxSeq = Math.max(rxSeq,item.seq);
      if (connected && item.port === session.port && item.ts >= currentStamp) receive(toBytes(item.hex), item.ts);
    }
    if (buffer.length && Date.now() - bufferAt > 180) receive([], Date.now(), true);
  } catch (error) {
    if (connected) {
      connected = false;
      linkState = '串口服务不可用';
      waiting?.reject(error);
      waiting = null;
      resetDevice();
    }
    mark(error.message, true);
  } finally {
    statusPromise = null;
    updateControls();
  }
}

async function transact(request) {
  if (!canSend() || waiting) throw new Error('台架连接当前不可发送');
  let timer;
  let entry;
  const response = new Promise((resolve,reject) => {
    entry = { request, resolve, reject, sentAt: Date.now() };
    waiting = entry;
    timer = setTimeout(() => reject(new Error('设备应答超时')), 1500);
  });
  try {
    const send = demo ? Promise.resolve().then(() => {
      addLog('TX', request.bytes, request.label || '参数写入', Date.now(), request);
      receive(mockReply(request), Date.now());
    }) : api('write', { data:request.bytes, port:session.port, connectedAt:sessionStamp }).then(() => addLog('TX', request.bytes, request.label || '参数写入', Date.now(), request));
    const [reply] = await Promise.all([response,send]);
    return reply;
  } catch (error) {
    needsReconnect = true;
    mark('通信中断，请断开并重新连接后再发送。',true);
    throw new Error(error.message + '，请重新连接');
  } finally {
    clearTimeout(timer);
    if (waiting === entry) waiting = null;
  }
}
async function operation(action) {
  if (!available()) return false;
  busy = true;
  updateControls();
  try { await action(); return true; }
  catch (error) { mark(error.message, true); return false; }
  finally { busy = false; updateControls(); }
}
async function readState() {
  let received = 0;
  let error;
  for (const request of readPlan(profile, session.addr)) {
    try {
      Object.assign(decoded, parseReply(request, await transact(request)));
      received++;
      showMetrics();
    } catch (failure) { error = failure; if (needsReconnect) break; }
  }
  if (!received) throw error;
  mark(error ? '部分状态已读取 · ' + error.message : '控制器状态已更新', Boolean(error));
}
async function readWord(location) {
  const request = registerRequest(profile, session.addr, location, 1, '读 ' + addrText(location,4));
  const [word] = parseReply(request, await transact(request)).registers;
  words.set(location,word);
  updateControls();
  return word;
}
async function prepare(parameter, value) {
  if (!available()) return;
  try {
    encodeValue(parameter,value);
    if (isModbus(profile.id)) {
      if (!(await operation(() => readWord(parameter.location)))) return;
    } else if (profile.id === 'xa' && parameter.verify && decoded.soft === undefined) {
      if (!(await operation(readState))) return;
    }
    const baseline = currentValue(parameter);
    if (!available() || (parameter.verify && baseline === undefined)) return;
    pending = { parameter, value, session, baseline };
    $('emptyWrite').hidden = true;
    $('writeDetails').hidden = false;
    $('writeName').textContent = parameter.name;
    $('oldValue').textContent = valueText(parameter,baseline);
    $('newValue').textContent = valueText(parameter,Number(value));
    $('writeNote').textContent = parameter.verify ? '写入后自动回读，核对目标值。' : '此参数没有独立回读，结果以设备应答为准。';
    $('limitLabel').hidden = !parameter.modelLimit;
    $('modelConfirm').checked = false;
    result('');
    updateControls();
  } catch (error) { mark(error.message,true); }
}
async function commitWrite() {
  if (!pending || pending.session !== session || (pending.parameter.modelLimit && !$('modelConfirm').checked)) return;
  const { parameter, value, baseline } = pending;
  const modbus = isModbus(profile.id);
  let previous;
  if (modbus) {
    previous = await readWord(parameter.location);
  } else if (profile.id === 'xa' && parameter.verify) {
    await readState();
  }
  if (parameter.verify && currentValue(parameter) !== baseline) {
    pending.baseline = currentValue(parameter);
    $('oldValue').textContent = valueText(parameter,pending.baseline);
    $('modelConfirm').checked = false;
    result('设备当前值已变化，请重新核对后确认。',true);
    return;
  }
  const request = makeWrite(profile, session.addr, parameter,value,previous);
  let reply;
  try { reply = await transact(request); }
  catch (error) {
    result('写入结果未知 · ' + error.message + '。请先核对设备状态。',true);
    clearPending();
    return;
  }
  try {
    acknowledge(request,reply);
    if (!parameter.verify) result('设备已应答 · 此参数无独立回读');
    else {
      let verified;
      try {
        if (modbus) verified = parameterValue(parameter,await readWord(parameter.location));
        else {
          const check = readPlan(profile,session.addr)[0];
          decoded = parseReply(check,await transact(check));
          showMetrics();
          verified = decoded.soft;
        }
        result(verified === Number(value) ? '写入完成 · 回读一致' : '回读不一致 · 实际值 ' + valueText(parameter,verified),verified !== Number(value));
      } catch (error) { result('设备已应答 · 回读未完成：' + error.message,true); }
    }
  } catch (error) { result(error.message,true); }
  if (rows.get(parameter)) rows.get(parameter).draft.value = '';
  clearPending();
}

function mockReply(request) {
  const { addr, cmd, bytes, start, count } = request;
  const id = request.profile.id;
  if (id === 'xa') {
    if (cmd === 0x11) return xiaoan(addr,cmd,[7,1,1,16,1,230,0,0,0,0,0,0,0,0,mockValues.get('xa15') || 0,10]);
    mockValues.set('xa' + cmd.toString(16),bytes[5]);
    return xiaoan(addr,cmd,[0]);
  }
  if (id === 'om') return omi(cmd,cmd === 0x21 ? [1,2] : (cmd === 0x20 ? [0] : []));
  if (cmd === 16) {
    mockValues.set(id + start,(bytes[7] << 8) | bytes[8]);
    return rtu([addr,16,bytes[2],bytes[3],0,1]);
  }
  const seed = id === 'sy' ? { 0:0x0104, 2:0x0101, 256:4860, 259:0x5048, 518:0x30aa, 521:420 } : { 41226:5, 41229:0x3012 };
  const data = Array.from({ length:count }, (_,i) => mockValues.get(id + (start+i)) ?? seed[start+i] ?? 0);
  return rtu([addr,3,count*2,...data.flatMap(word => [word >> 8,word & 255])]);
}
async function readRegisters(event) {
  event.preventDefault();
  await operation(async () => {
    if (!isModbus(profile.id)) return;
    const start = parseHex($('registerStart').value,65535);
    const count = Number($('registerCount').value);
    if (!Number.isInteger(count) || count < 1 || count > 125 || start + count > 65536) throw new Error('寄存器范围无效');
    const req = registerRequest(profile,session.addr,start,count,'读取寄存器');
    const { registers } = parseReply(req,await transact(req));
    const table = make('table');
    const body = make('tbody');
    const header = make('tr');
    ['地址','HEX','十进制'].forEach(label => header.append(make('th',label)));
    table.append(header,body);
    registers.forEach((word,i) => {
      const row = make('tr');
      [addrText(start+i,4),addrText(word,4),String(word)].forEach(value => row.append(make('td',value,'mono')));
      body.append(row);
      words.set(start+i,word);
    });
    $('registerResult').replaceChildren(table);
    mark('已读取 ' + count + ' 个寄存器');
  });
}
async function inspectFirmware() {
  const file = $('firmwareFile').files[0];
  const token = ++firmwareToken;
  $('firmwareInfo').replaceChildren();
  if (!file) return;
  try {
    if (!file.size || file.size > 64 * 1024 * 1024) throw new Error('请选择 1 字节至 64 MB 的固件文件');
    const digest = await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
    if (token !== firmwareToken) return;
    $('firmwareInfo').append(fact('文件名',file.name),fact('大小',file.size.toLocaleString('zh-CN'),'字节'),fact('SHA-256',hex(new Uint8Array(digest)).replaceAll(' ','')));
  } catch (error) { if (token === firmwareToken) mark(error.message,true); }
}
function downloadCsv(filename, lines) {
  const href = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\r\n')], { type:'text/csv;charset=utf-8' }));
  const a = make('a'); a.href = href; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}
function exportReport() {
  const quote = value => '"' + String(value).replaceAll('"','""') + '"';
  const tx = logs.filter(item => item.direction === 'TX').length;
  const rows = [['项目','结果'],['协议',profile.name + ' ' + profile.subtitle],['连接状态',linkState],['端口',session?.port || '—'],['波特率',session?.baud || $('baud').value],['报文',logs.length + ' 条，TX ' + tx + '，RX ' + (logs.length - tx)],['状态解析',Object.keys(decoded).length ? '已完成' : '未执行'],['故障',decoded.fault || '未读取'],['写入验证',lastWriteOutcome]];
  downloadCsv('LINKBUS-测试报告-' + new Date().toISOString().slice(0,10) + '.csv', rows.map(row => row.map(quote).join(',')));
}
function exportParsed() {
  const rows=[...$('liveParseRows').rows].map(row=>[...row.cells].map(cell=>'"'+cell.textContent.replaceAll('"','""')+'"').join(','));
  if(!rows.length){mark('没有可导出的解析数据');return;}
  downloadCsv('LINKBUS-报文解析-'+new Date().toISOString().slice(0,10)+'.csv',['字段,类型,单位,名称,解析值,说明',...rows]);
}
function exportLog() {
  if (!logs.length) { mark('没有可导出的报文'); return; }
  const quote = val => '"' + val.replaceAll('"','""') + '"';
  const lines = ['时间,协议,方向,HEX 报文,说明',...logs.map(row => Object.values(row).map(quote).join(','))];
  downloadCsv('LINKBUS-485-' + new Date().toISOString().slice(0,10) + '.csv', lines);
}
for (const item of Object.values(profiles)) {
  const button = make('button');
  button.type = 'button';
  button.dataset.profile = item.id;
  button.setAttribute('aria-pressed',String(item === profile));
  button.append(make('span',item.name),make('small',item.subtitle));
  button.addEventListener('click',() => selectProfile(item));
  $('profiles').append(button);
}
for (const button of document.querySelectorAll('[data-section]')) button.addEventListener('click', () => switchSection(button.dataset.section));
for (const button of document.querySelectorAll('[data-view]')) {
  button.addEventListener('click',() => {
    for (const tab of document.querySelectorAll('[data-view]')) {
      tab.setAttribute('aria-pressed',String(tab === button));
      $(tab.dataset.view).hidden = tab !== button;
    }
  });
}
$('demo').addEventListener('click',() => {
  demo = !demo;
  $('role').value = demo ? 'bench' : 'listen';
  paintPorts(demo ? [{ device:'SIM',label:'模拟设备' }] : []);
  if (demo) $('port').value = 'SIM';
  if (!demo && host) refreshPorts();
  mark(demo ? '模拟模式 · 不访问物理串口' : '已退出模拟');
  resetDevice();
});
$('refreshPorts').addEventListener('click',refreshPorts);
$('identifyPort').addEventListener('click',identifyPort);
$('pauseLive').addEventListener('click',() => { livePaused=!livePaused; $('pauseLive').textContent=livePaused?'继续':'暂停'; });
$('pauseParse').addEventListener('click',() => { parsePaused=!parsePaused; $('pauseParse').textContent=parsePaused?'继续':'暂停'; });
$('saveLive').addEventListener('click',exportLog);
$('saveParse').addEventListener('click',exportParsed);
$('clearLive').addEventListener('click',() => { $('liveFrameRows').replaceChildren(); $('liveFrameCount').textContent='0 行'; $('liveFrameEmpty').hidden=false; });
$('clearParse').addEventListener('click',() => { $('liveParseRows').replaceChildren(); $('liveParseEmpty').hidden=false; $('parseHex').textContent='—'; $('parseState').textContent='等待报文'; });
$('protocolTrigger').addEventListener('click',()=>setProtocolDrawer(true));
$('drawerClose').addEventListener('click',()=>setProtocolDrawer(false));
$('drawerScrim').addEventListener('click',()=>setProtocolDrawer(false));
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&$('protocolDrawer').getAttribute('aria-hidden')==='false')setProtocolDrawer(false);});
$('port').addEventListener('change',updateControls);
$('connect').addEventListener('click',connect);
$('role').addEventListener('change',() => {
  mark(isBench() ? '台架直连用于工具作为唯一总线主机时' : '监听模式仅接收总线报文');
  updateControls();
});
$('read').addEventListener('click',() => operation(readState));
$('probe').addEventListener('click',() => operation(readState));
$('registerForm').addEventListener('submit',readRegisters);
$('firmwareFile').addEventListener('change',inspectFirmware);
$('modelConfirm').addEventListener('change',updateControls);
$('cancel').addEventListener('click',clearPending);
$('confirm').addEventListener('click',() => operation(commitWrite));
$('exportLog').addEventListener('click',exportLog);
$('exportReport').addEventListener('click',exportReport);
$('pauseLog').addEventListener('click',() => { logPaused = !logPaused; $('pauseLog').textContent = logPaused ? '恢复滚动' : '暂停滚动'; });
$('clearLog').addEventListener('click',() => {
  logs = [];
  $('logRows').replaceChildren();
  $('frameCount').textContent = '0 条';
  $('logEmpty').hidden = false;
  updateProductSummary();
});
$('address').value = addrText(profile.address);
$('protocolNote').textContent = profile.name + ' · ' + profile.subtitle + ' · 8N1';
resetDevice();
switchSection('diagnostics');
if (host) { refreshPorts(); setInterval(poll,75); }
else mark('在 Windows 上位机中使用真实串口，也可在此进入模拟。');
