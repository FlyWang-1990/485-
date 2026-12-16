(function (root) {
  const semanticKeys = {
    '实时电压': 'voltage',
    'BMS实时电压': 'voltage',
    '实时电流': 'current',
    'BMS实时电流': 'current',
    '实时速度': 'speed',
    '载人状态': 'passenger',
    '超重状态': 'overweight',
    '防飞车状态': 'antiRunaway',
    'BMS SOC': 'soc',
    'BMS SOH': 'soh',
    '剩余里程': 'remainingRange',
    '电池容量': 'batteryCapacity',
    '电池循环次数': 'batteryCycles',
    '电池温度': 'batteryTemperature',
    '协议版本': 'protocolVersion',
    '厂商代码': 'manufacturerCode',
    '型号': 'model',
    '软件版本': 'softwareVersion',
    '硬件版本': 'hardwareVersion',
    '制造厂信息': 'manufacturer',
    '设备序列号': 'serialNumber',
    '设备类型': 'deviceType',
    '硬件型号': 'hardwareModel',
    '客户型号': 'customerModel',
    '轮径': 'wheelDiameter',
    '霍尔脉冲': 'hallPulses',
    '极对数': 'polePairs',
    '防载人功能': 'passengerProtection',
    '超重阈值': 'overweightThreshold',
    '超载阈值': 'overloadThreshold',
    '电机温度': 'motorTemperature',
    '控制器温度': 'controllerTemperature',
    '电控温度': 'controllerTemperature',
  };

  function createDeviceState(protocol = 'xa') {
    return { protocol, detectedProfile: '', values: {}, registers: {}, rows: [], updatedAt: 0 };
  }

  function mergeParsedFrame(previous, parsed, timestamp = Date.now()) {
    if (previous?.protocol && parsed?.protocol && previous.protocol !== parsed.protocol) return previous;
    const state = { ...previous };
    state.protocol = parsed.protocol || state.protocol;
    state.detectedProfile = parsed.detectedProfile || state.detectedProfile;
    state.values = { ...(state.values || {}) };
    state.registers = { ...(state.registers || {}) };
    for (const row of parsed.rows || []) {
      const next = { ...row, value: row.semanticValue ?? row.value, timestamp };
      state.registers[row.register] = next;
      const key = row.semantic || semanticKeys[row.field];
      if (key) state.values[key] = next;
    }
    const diameter = Number(state.values.wheelDiameter?.rawValue);
    const pulses = Number(state.values.hallPulses?.rawValue);
    const polePairs = Number(state.values.polePairs?.rawValue);
    if (Number.isFinite(diameter) && Number.isFinite(pulses) && polePairs > 0) {
      const circumferenceMeters = diameter * 0.0254 * Math.PI;
      const speed = (pulses / 0.5 / 6 / polePairs) * circumferenceMeters * 3.6;
      const row = { register: '0xA103+0xA108+0xA109', type: '计算值', value: `${speed.toFixed(1)} km/h`, rawValue: String(speed), field: '实时速度', semantic: 'speed', note: `霍尔 ${pulses}/0.5s · 轮径 ${diameter}in · 极对数 ${polePairs}`, timestamp };
      state.values.speed = row;
      state.registers[row.register] = row;
    }
    state.rows = Object.values(state.registers).sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
    state.updatedAt = timestamp;
    return state;
  }

  root.LinkbusLiveDeviceState = { createDeviceState, mergeParsedFrame };
})(globalThis);
