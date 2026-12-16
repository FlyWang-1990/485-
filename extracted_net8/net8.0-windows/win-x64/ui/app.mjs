import {protocols,metricsFor,parseFrame} from './protocol-view.mjs';
const $=id=>document.getElementById(id);let current='xa',selected=1;
function renderMetrics(){ $('metrics').innerHTML=metricsFor(current).map((m,i)=>`<div><span>${m.label}</span><b>${m.value.replace(/ (V|A|km\/h|℃)$/,'')}</b><small>${m.value.match(/ (V|A|km\/h|℃)$/)?.[1]||''}</small><em>${i===3&&m.value.includes('协议')?'当前协议无此字段':'实时数据'}</em></div>`).join('');}
function renderFrames(){const p=protocols[current];$('frameList').innerHTML=p.frames.map((f,i)=>`<button class="frame ${i===selected?'selected':''}" data-i="${i}"><time>${f.time}</time><b class="${f.dir.toLowerCase()}">${f.dir}</b><code>${f.hex}</code><span>${f.label}</span></button>`).join('');document.querySelectorAll('.frame').forEach(b=>b.onclick=()=>{selected=Number(b.dataset.i);renderFrames();renderParse();});}
function renderParse(){const p=protocols[current],f=p.frames[selected],result=parseFrame(current,f);$('parseBadge').textContent=current==='xa'?'SUM-CHECK':current==='om'?'FRAME CHECK':'MODBUS · CRC16';$('parseState').textContent=f.valid?'RX · 校验通过':'TX · 请求报文';$('parseState').className=f.valid?'valid':'';$('rawHex').textContent=f.hex;$('parseRows').innerHTML=result.rows.length?result.rows.map(r=>`<div><code>${r.register}</code><span>${r.type}</span><b>${r.value}</b><small>${r.note}</small></div>`).join(''):'<p class="empty">选择响应报文后显示协议字段和寄存器解析。</p>';$('parseBasis').textContent=p.detail+' 寄存器/字段定义';}
function render(){const p=protocols[current];baud.value=p.baud;selected=1;renderMetrics();renderFrames();renderParse();}
protocol.onchange=e=>{current=e.target.value;render();};render();



