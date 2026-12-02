(function (root) {
  function checksum(bytes) {
    return bytes.reduce((sum, value) => (sum + value) & 0xFF, 0);
  }

  class XiaoanStream {
    constructor() { this.pending = []; }
    push(bytes) {
      this.pending.push(...bytes);
      const frames = [];
      while (this.pending.length >= 6) {
        const start = this.pending.findIndex((value, index) => value === 0xAA && this.pending[index + 1] === 0x55);
        if (start < 0) { this.pending = this.pending.at(-1) === 0xAA ? [0xAA] : []; break; }
        if (start) this.pending.splice(0, start);
        if (this.pending.length < 6) break;
        const length = this.pending[4];
        const total = length + 6;
        if (this.pending.length < total) break;
        const frame = this.pending.splice(0, total);
        const expected = checksum(frame.slice(2, -1));
        const valid = expected === frame.at(-1);
        if (!valid) { this.pending.unshift(...frame.slice(1)); continue; }
        frames.push({ bytes: frame, hex: frame.map(value => value.toString(16).padStart(2, '0').toUpperCase()).join(' '), checksum: 'valid', kind: 'response' });
      }
      return frames;
    }
    flush() { return []; }
  }

  root.LinkbusXiaoanChecksum = checksum;
  root.LinkbusXiaoanStream = XiaoanStream;
})(globalThis);
