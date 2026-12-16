const verify = globalThis.LinkbusFrameParser.verifyModbusFrame;

class ModbusRtuStream {
  constructor(silenceMs = 40) { this.silenceMs = silenceMs; this.pending = []; this.lastAt = 0; }
  push(bytes, timestamp) {
    this.pending.push(...bytes);
    this.lastAt = timestamp;
    return this.extract();
  }
  flush(timestamp) {
    if (!this.pending.length || timestamp - this.lastAt < this.silenceMs) return [];
    const result = this.extract();
    if (!this.pending.length) return result;
    const bytes = this.pending; this.pending = []; this.lastAt = 0;
    result.push({ bytes, hex: this.toHex(bytes), checksum: 'incomplete' });
    return result;
  }
  extract() {
    const bytes = this.pending;
    const result = []; let cursor = 0;
    while (cursor < bytes.length) {
      const remaining = bytes.slice(cursor); const functionCode = remaining[1];
      const length = functionCode & 0x80 ? 5 : functionCode === 3 && remaining.length >= 3
        ? remaining[2] + 5 : (functionCode === 6 || functionCode === 16) ? 8 : 0;
      if (!length || length > remaining.length) break;
      const frame = remaining.slice(0, length);
      result.push({ bytes: frame, hex: frame.map(byte => byte.toString(16).padStart(2, '0').toUpperCase()).join(' '), checksum: verify(frame) });
      cursor += length;
    }
    if (cursor) this.pending = bytes.slice(cursor);
    return result;
  }
  toHex(bytes) { return bytes.map(byte => byte.toString(16).padStart(2, '0').toUpperCase()).join(' '); }
}

globalThis.LinkbusModbusStream = ModbusRtuStream;
