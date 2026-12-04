const verify = globalThis.LinkbusFrameParser.verifyModbusFrame;

class ModbusRtuStream {
  constructor(silenceMs = 40, allowedAddresses = null) {
    this.silenceMs = silenceMs;
    this.allowedAddresses = Array.isArray(allowedAddresses) && allowedAddresses.length ? new Set(allowedAddresses) : null;
    this.pending = [];
    this.lastAt = 0;
  }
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
    const result = []; const residual = []; let cursor = 0;
    const emitResidual = () => {
      if (!residual.length) return;
      const unknown = residual.splice(0, residual.length);
      result.push({ bytes: unknown, hex: this.toHex(unknown), checksum: 'unknown', kind: 'residual' });
    };
    while (cursor < bytes.length) {
      const remaining = bytes.slice(cursor);
      if (remaining.length < 2) break;
      if (this.allowedAddresses && !this.allowedAddresses.has(remaining[0])) {
        residual.push(bytes[cursor]);
        cursor += 1;
        continue;
      }
      const functionCode = remaining[1];
      const candidates = [];
      if (functionCode & 0x80) candidates.push({ length: 5, kind: 'response' });
      else if (functionCode === 3) {
        candidates.push({ length: 8, kind: 'request' });
        if (remaining.length >= 3 && remaining[2] % 2 === 0) candidates.push({ length: remaining[2] + 5, kind: 'response' });
      } else if (functionCode === 6) candidates.push({ length: 8, kind: 'request' });
      else if (functionCode === 16) {
        candidates.push({ length: 8, kind: 'response' });
        if (remaining.length >= 7) candidates.push({ length: remaining[6] + 9, kind: 'request' });
      }
      const complete = candidates.filter(candidate => candidate.length >= 5 && candidate.length <= remaining.length);
      const valid = complete.find(candidate => verify(remaining.slice(0, candidate.length)) === 'valid');
      if (valid) {
        emitResidual();
        const frame = remaining.slice(0, valid.length);
        result.push({ bytes: frame, hex: this.toHex(frame), checksum: 'valid', kind: valid.kind });
        cursor += valid.length;
        continue;
      }
      const expectedLonger = candidates.some(candidate => candidate.length > remaining.length);
      const declaredResponse = functionCode === 3 ? complete.find(candidate => candidate.kind === 'response') : null;
      if (cursor === 0 && (declaredResponse || (complete.length && !expectedLonger)) && [3, 6, 16].includes(functionCode)) {
        emitResidual();
        const candidate = declaredResponse || complete[0];
        const frame = remaining.slice(0, candidate.length);
        result.push({ bytes: frame, hex: this.toHex(frame), checksum: verify(frame), kind: candidate.kind });
        cursor += candidate.length;
        continue;
      }
      if (candidates.length && expectedLonger) break;
      residual.push(bytes[cursor]);
      cursor += 1;
    }
    emitResidual();
    if (cursor) this.pending = bytes.slice(cursor);
    return result;
  }
  toHex(bytes) { return bytes.map(byte => byte.toString(16).padStart(2, '0').toUpperCase()).join(' '); }
}

globalThis.LinkbusModbusStream = ModbusRtuStream;
