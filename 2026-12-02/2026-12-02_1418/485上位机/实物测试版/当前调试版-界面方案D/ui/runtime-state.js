(function (root) {
  const listeners = new Set();
  let state = { protocol: 'xa', profile: '', role: '04', connected: false, frames: [], latestFrame: null };
  root.LinkbusRuntime = {
    getState() { return state; },
    publish(next = {}) {
      state = { ...state, ...next, frames: Array.isArray(next.frames) ? next.frames.slice() : state.frames };
      const protocol = document?.getElementById?.("protocol"); if (protocol && next.protocol && protocol.value !== next.protocol) { protocol.value = next.protocol; protocol.dispatchEvent(new Event("change", { bubbles: true })); }
      const profile = document?.getElementById?.("protocolProfile"); if (profile && next.profile && profile.value !== next.profile) { profile.value = next.profile; profile.dispatchEvent(new Event("change", { bubbles: true })); }
      const role = document?.getElementById?.("modbusSlave"); if (role && next.role) role.value = next.role;
      listeners.forEach(listener => listener(state));
      return state;
    },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); }
  };
})(globalThis);