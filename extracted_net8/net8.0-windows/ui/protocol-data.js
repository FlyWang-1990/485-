(function (root) {
  const common = {
    xa: { name: '小安控制器', detail: 'UART-485 · V1.32', baud: 9600, metrics: { voltage: '48.6 V', current: '0.0 A', speed: '0 km/h', passenger: '正常' } },
    tb: { name: '泰比特', detail: 'MODBUS RTU · V1.1.10', baud: 9600, serial: { dataBits: 8, parity: '无', stopBits: '1' }, metrics: { voltage: '48.4 V', current: '1.8 A', speed: '12 km/h', passenger: '已载人' } },
    om: { name: '欧米 IoT', detail: 'RS-485 · V1.0.2', baud: 9600, metrics: { voltage: '38.1 V', current: '0.6 A', speed: '25 km/h', passenger: '协议不支持' } },
    aio: { name: '一体机', detail: 'MODBUS RTU · 2026-04-15', baud: 115200, metrics: { voltage: '52.7 V', current: '3.2 A', motorTemp: '46 ℃', controllerTemp: '39 ℃' } },
  };
  const labels = { voltage: ['实时电压', 'V'], current: ['实时电流', 'A'], speed: ['实时速度', 'km/h'], passenger: ['防载人', ''], motorTemp: ['电机温度', '℃'], controllerTemp: ['电控温度', '℃'] };
  const libraryEntries = [
    { protocol: 'xa', profile: '小安控制器', version: 'UART-485 · V1.32', address: '0x11', field: 'voltage · 数据[4:5]', type: 'Uint16 · BE', scale: '0.1', unit: 'V', access: 'R', test: '实时电压', source: 'S1 p.5–8', status: 'source-confirmed', hardware: '待验证', difference: 'payload V5/V6/V7 长度不同' },
    { protocol: 'xa', profile: '小安控制器', version: 'UART-485 · V1.32', address: '0x15', field: 'softStart', type: 'Uint8', scale: '1', unit: '枚举', access: 'R/W', test: '缓启动参数', source: 'S1 p.9', status: 'source-confirmed', hardware: '待验证', difference: '写入后需读取确认' },
    { protocol: 'tb', profile: '泰比特', version: 'MODBUS · V1.1.10', address: 'A101', field: 'faultStatus · bit0–15', type: 'Uint16 · BE', scale: '1', unit: '位状态', access: 'R', test: '故障信息', source: 'S5 p.5–7', status: 'source-confirmed', hardware: '待验证', difference: '仅采用 V1.1.10 当前位定义' },
    { protocol: 'tb', profile: '泰比特', version: 'MODBUS · V1.1.10', address: 'A10A', field: 'tailLamp / flashes', type: 'Uint8×2', scale: '1', unit: '开关 / 次', access: 'R/W', test: '尾灯测试', source: 'S5 p.8', status: 'needs-hardware', hardware: '待验证', difference: '高低字节分别定义' },
    { protocol: 'om', profile: '欧米 IoT', version: 'RS-485 · V1.0.2', address: '0x20', field: 'faultCode', type: 'Uint8', scale: '1', unit: '枚举', access: 'R', test: '故障信息', source: 'S2 p.4', status: 'source-confirmed', hardware: '待验证', difference: '无从站地址字段' },
    { protocol: 'om', profile: '欧米 IoT', version: 'RS-485 · V1.0.2', address: '0x21', field: 'softwareVersion', type: 'Uint16 · LE', scale: 'BCD/拆分', unit: '版本', access: 'R', test: '设备信息', source: 'S2 p.4', status: 'source-confirmed', hardware: '待验证', difference: '多字节字段为小端' },
    { protocol: 'aio', profile: '一体机', version: 'MODBUS · 2026-04-15', address: '0x0100', field: 'busVoltage', type: 'Uint16 · BE', scale: '0.01', unit: 'V', access: 'R', test: '实时电压', source: 'S8 p.6', status: 'source-confirmed', hardware: '待验证', difference: '通用 / 台铃 / 华慧共用基础区' },
    { protocol: 'aio', profile: '一体机', version: 'MODBUS · 2026-04-15', address: '0x0103', field: 'controllerTemp / motorTemp', type: 'Uint8×2', scale: 'raw−50', unit: '℃', access: 'R', test: '温度检测', source: 'S8 p.6', status: 'needs-hardware', hardware: '待验证', difference: '高低字节含义需按型号确认' },
    { protocol: 'aio', profile: '一体机', version: 'MODBUS · 2026-04-15', address: '0x001A', field: 'communicationTest', type: 'Uint16 · BE', scale: '1', unit: '原始值', access: 'R/W', test: '通信测试', source: 'S8 p.5', status: 'source-confirmed', hardware: '待验证', difference: '写入任意值后读取对比' },
  ];
  const metricsFor = id => Object.keys(common[id].metrics).map(key => ({ key, label: labels[key][0], value: common[id].metrics[key] }));
  const parseFrame = (id, frame) => ({ protocol: common[id].name, valid: !!frame.valid, rows: (frame.rows || []).map(([register, type, value, note]) => ({ register, type, value, note })) });
  root.LinkbusProtocolView = { protocols: common, libraryEntries, metricsFor, parseFrame };
})(globalThis);
