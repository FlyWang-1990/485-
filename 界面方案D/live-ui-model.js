(function (root, factory) {
  const api = factory();
  root.LinkbusLiveUiModel = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(globalThis, function () {
  function createModbusRequestTracker(options = {}) {
    const ttl = options.ttl || 10000;
    const max = options.max || 64;
    let requests = [];

    const prune = timestamp => {
      requests = requests.filter(item => timestamp - item.timestamp < ttl);
    };

    return {
      remember(request, timestamp) {
        if (!request) return;
        prune(timestamp);
        requests.push({ ...request, timestamp });
        if (requests.length > max) requests.splice(0, requests.length - max);
      },
      match(bytes, timestamp) {
        prune(timestamp);
        const address = bytes[0];
        const functionCode = bytes[1] & 0x7f;
        const start = functionCode === 0x10 && bytes.length >= 6 ? (bytes[2] << 8) | bytes[3] : null;
        const count = functionCode === 3 && bytes.length >= 5 ? bytes[2] / 2 : functionCode === 0x10 && bytes.length >= 6 ? (bytes[4] << 8) | bytes[5] : 0;
        for (let index = requests.length - 1; index >= 0; index--) {
          const request = requests[index];
          if (request.address === address && request.functionCode === functionCode && (!count || request.count === count) && (start === null || request.start === start)) {
            requests.splice(index, 1);
            return request;
          }
        }
        return null;
      },
      clear() { requests = []; },
      size() { return requests.length; },
    };
  }

  function recentParsedFrames(frames, protocol, direction = 'all', limit = 80) {
    return frames.filter(frame => !frame.hidden && frame.protocol === protocol && (direction === 'all' || frame.dir === direction)).slice(-limit);
  }

  function runtimeDeviceModel(deviceState = {}, protocol = {}) {
    const values = deviceState.values || {};
    const rows = deviceState.rows || [];
    const semantic = key => values[key]?.value || '';
    const find = pattern => rows.find(row => pattern.test([row.register, row.field, row.note].filter(Boolean).join(' ')))?.value || '';
    return {
      protocolVersion: semantic('protocolVersion') || find(/协议版本/),
      deviceType: semantic('deviceType') || find(/设备类型/),
      manufacturer: semantic('manufacturer') || find(/制造厂信息|厂商名称/),
      manufacturerCode: semantic('manufacturerCode') || find(/厂商代码|厂商编号/),
      model: semantic('model') || semantic('deviceType') || find(/型号|设备类型/) || deviceState.detectedProfile || '',
      hardwareModel: semantic('hardwareModel') || find(/硬件型号/),
      customerModel: semantic('customerModel') || find(/客户型号/),
      hardwareVersion: semantic('hardwareVersion') || find(/硬件版本/),
      softwareVersion: semantic('softwareVersion') || find(/软件版本|固件版本/),
      serialNumber: semantic('serialNumber') || find(/序列号|设备编号|SN/i),
    };
  }

  function buildDeviceIdentityItems(device = {}) {
    return [
      ['协议版本', device.protocolVersion],
      ['设备类型', device.deviceType],
      ['厂商', device.manufacturer],
      ['厂商代码', device.manufacturerCode],
      ['型号', device.model],
      ['硬件型号', device.hardwareModel],
      ['客户型号', device.customerModel],
      ['硬件版本', device.hardwareVersion],
      ['软件版本', device.softwareVersion],
      ['设备序列号', device.serialNumber],
    ].map(([label, value]) => ({ label, value: value || '—' }));
  }

  function protocolVersionFromDetail(detail = '') {
    return String(detail).match(/(?:^|\s|·)(V[\d.]+)/i)?.[1] || '';
  }

  function buildIdentitySummaryRows(device = {}, protocol = {}) {
    const protocolVersion = device.protocolVersion || protocolVersionFromDetail(protocol.detail);
    const definitions = [
      ['协议版本', protocolVersion, device.protocolVersion ? '设备响应' : '当前协议库版本'],
      ['厂商代码', device.manufacturerCode, device.manufacturerCode ? '设备响应' : '当前协议未提供独立厂商代码'],
      ['型号', device.model, '设备响应'],
      ['软件版本', device.softwareVersion, '设备响应'],
      ['硬件版本', device.hardwareVersion, '设备响应'],
      ['SN', device.serialNumber, '设备响应'],
    ];
    return definitions.map(([field, value, description]) => ({
      register: '设备信息汇总', bytes: '累计解析', type: field === '协议版本' && !device.protocolVersion ? '协议库' : '设备响应', unit: '~',
      field, value: value || '—', status: value ? '已读取' : '未提供', description,
      tone: value ? 'normal' : 'disabled', source: field === '协议版本' && !device.protocolVersion ? 'protocol' : value ? 'device' : 'unavailable',
    }));
  }

  function buildMetricModels(deviceState = {}, connectionState = {}, protocol = deviceState.protocol) {
    const values = deviceState.values || {};
    const updated = deviceState.updatedAt ? new Date(deviceState.updatedAt).toLocaleTimeString('zh-CN', { hour12: false }) : '';
    const ordinary = (label, key) => {
      const row = values[key];
      const value = row?.value || '';
      const source = row?.register ? row.register.replaceAll('0x', '') : '';
      const raw = key === 'voltage' && row?.rawValue ? ` · ${row.rawValue} mV` : '';
      return { label, value: value || '—', detail: value ? `${source}${raw} · 更新 ${updated}` : '', status: value ? '真实解析' : connectionState.connected ? '等待当前协议有效字段' : '非实测 · 无设备数据', tone: value ? 'live' : 'idle' };
    };
    const protection = values.passengerProtection || values.passenger;
    const protectionValue = protection?.value || '';
    const threshold = values.overweightThreshold?.value || values.overloadThreshold?.value || '';
    const overweight = values.overweight?.value === '开启';
    if (protocol === 'aio') return [
      ordinary('实时电压', 'voltage'),
      ordinary('实时电流', 'current'),
      ordinary('电机温度', 'motorTemperature'),
      ordinary('电控温度', 'controllerTemperature'),
    ];
    return [
      ordinary('实时电压', 'voltage'),
      ordinary('实时电流', 'current'),
      ordinary('实时速度', 'speed'),
      {
        label: '防载人', value: protectionValue || '—',
        detail: threshold ? '载人阈值 ' + threshold : '载人阈值待协议确认',
        status: overweight ? '超重触发' : protectionValue ? (protection?.note || (protectionValue === '开启' ? '已开启' : '已关闭')) : '等待实测',
        tone: overweight ? 'warning' : protectionValue === '开启' ? 'enabled' : protectionValue ? 'disabled' : 'idle',
      },
    ];
  }

  return { buildDeviceIdentityItems, buildIdentitySummaryRows, buildMetricModels, createModbusRequestTracker, recentParsedFrames, runtimeDeviceModel };
});
