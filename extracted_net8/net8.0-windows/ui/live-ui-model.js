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
    const field = (...names) => rows.find(row => names.includes(row.field))?.value || '';
    return {
      protocolVersion: semantic('protocolVersion') || field('协议版本'),
      deviceType: semantic('deviceType') || field('设备类型'),
      manufacturer: semantic('manufacturer') || field('制造厂信息', '厂商名称'),
      manufacturerCode: semantic('manufacturerCode') || field('厂商代码', '厂商编号'),
      model: semantic('model') || field('型号', '设备型号'),
      hardwareModel: semantic('hardwareModel') || field('硬件型号'),
      customerModel: semantic('customerModel') || field('客户型号'),
      hardwareVersion: semantic('hardwareVersion') || field('硬件版本'),
      softwareVersion: semantic('softwareVersion') || field('软件版本', '固件版本'),
      serialNumber: semantic('serialNumber') || field('设备序列号', '序列号', '设备编号', 'SN'),
    };
  }

  function buildDeviceIdentityItems(device = {}, protocol = '') {
    const schemas = {
      tb: [
        ['设备类型', 'deviceType'], ['厂商', 'manufacturer'], ['软件版本', 'softwareVersion'],
        ['硬件版本', 'hardwareVersion'], ['设备序列号', 'serialNumber'], ['硬件型号', 'hardwareModel'], ['客户型号', 'customerModel'],
      ],
      xa: [
        ['协议版本', 'protocolVersion'], ['厂商', 'manufacturer'], ['厂商代码', 'manufacturerCode'],
        ['型号', 'model'], ['软件版本', 'softwareVersion'],
      ],
      aio: [
        ['协议版本', 'protocolVersion'], ['设备类型', 'deviceType'], ['厂商', 'manufacturer'], ['厂商代码', 'manufacturerCode'],
        ['型号', 'model'], ['硬件型号', 'hardwareModel'], ['客户型号', 'customerModel'],
        ['硬件版本', 'hardwareVersion'], ['软件版本', 'softwareVersion'], ['设备序列号', 'serialNumber'],
      ],
      om: [
        ['协议版本', 'protocolVersion'], ['设备类型', 'deviceType'], ['厂商', 'manufacturer'], ['厂商代码', 'manufacturerCode'],
        ['型号', 'model'], ['硬件版本', 'hardwareVersion'], ['软件版本', 'softwareVersion'], ['设备序列号', 'serialNumber'],
      ],
    };
    return (schemas[protocol] || []).flatMap(([label, key]) => {
      const value = device[key];
      return value === undefined || value === null || String(value).trim() === '' ? [] : [{ label, value: String(value) }];
    });
  }

  function buildMetricModels(deviceState = {}, connectionState = {}, protocol = deviceState.protocol) {
    const values = deviceState.values || {};
    const ordinary = (label, key) => {
      const row = values[key];
      const value = row?.value || '';
      return { label, value: value || '—', detail: '', status: '', tone: value ? 'live' : 'idle' };
    };
    const protection = values.passengerProtection;
    const protectionValue = protection?.value || '';
    const passengerKnown = Boolean(values.passenger);
    const passenger = values.passenger?.value === '开启';
    const threshold = values.overweightThreshold?.value || values.overloadThreshold?.value || '';
    const protectionDetail = protocol === 'xa' && values.overweightThreshold && values.overloadThreshold
      ? `超重阈值 ${values.overweightThreshold.value} · 超载阈值 ${values.overloadThreshold.value}`
      : threshold ? '载人阈值 ' + threshold : '载人阈值待协议确认';
    const overweight = values.overweight?.value === '开启';
    const passengerTrigger = values.passengerTriggered;
    const passengerTriggered = passengerTrigger?.rawValue === '1' || passengerTrigger?.value === '已超载';
    const protectionCard = passengerTriggered ? {
      value: '已超载', status: passengerTrigger?.alarm || '防载人触发报警', tone: 'warning',
    } : overweight ? {
      value: '超重', status: '超重触发', tone: 'warning',
    } : passenger ? {
      value: '已超载', status: '载人触发', tone: 'warning',
    } : protectionValue ? {
      value: protectionValue,
      status: protection?.note || (protectionValue === '开启' ? '已开启' : '已关闭'),
      tone: protectionValue === '开启' ? 'enabled' : 'disabled',
    } : passengerKnown ? {
      value: '未载人', status: '载人状态正常', tone: 'live',
    } : {
      value: '—', status: '等待实测', tone: 'idle',
    };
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
        label: '防载人', value: protectionCard.value,
        detail: protectionDetail,
        status: protocol === 'xa' && protectionCard.tone !== 'warning' ? '' : protectionCard.status,
        tone: protectionCard.tone,
      },
    ];
  }

  return { buildDeviceIdentityItems, buildMetricModels, createModbusRequestTracker, recentParsedFrames, runtimeDeviceModel };
});
