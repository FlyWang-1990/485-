(function (root, build) {
  const api = build(root);
  root.LinkbusRuntime = api.createRuntimeStore();
  if (typeof module === 'object' && module.exports) module.exports = { createRuntimeStore: api.createRuntimeStore };
})(typeof globalThis === 'object' ? globalThis : this, function (root) {
  const PROTOCOLS = new Set(['xa', 'tb', 'aio', 'om']);
  const CONTEXT_BOUND_FIELDS = new Set([
    'frames', 'latestFrame',
    'deviceState', 'device', 'identity', 'deviceIdentity', 'parsedState', 'metrics', 'faults',
    'parameterDraft', 'parameterDrafts', 'parameterTransaction', 'parameterTransactions',
    'upgradeDraft', 'upgradeDrafts', 'upgradeTransaction', 'upgradeTransactions',
    'evidence',
  ]);
  let sessionSequence = 0;

  const owns = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
  const cloneArray = value => Array.isArray(value) ? value.slice() : [];
  const cloneObject = value => value && typeof value === 'object' && !Array.isArray(value) ? { ...value } : value ?? null;
  const validGeneration = value => Number.isInteger(value) && value >= 0;
  const validProtocol = value => PROTOCOLS.has(value);

  function withoutContextBoundFields(patch) {
    return Object.fromEntries(Object.entries(patch).filter(([key]) => !CONTEXT_BOUND_FIELDS.has(key)));
  }

  function withoutMismatchedDerivedState(patch, protocol) {
    if (!patch || typeof patch !== 'object') return patch;
    if (patch.deviceState && patch.deviceState.protocol && patch.deviceState.protocol !== protocol) {
      const { deviceState, ...rest } = patch;
      return rest;
    }
    return patch;
  }

  function newSessionId() {
    sessionSequence += 1;
    return `session-${Date.now()}-${sessionSequence}`;
  }

  function emptySession() {
    return {
      sessionId: newSessionId(),
      startedAt: new Date().toISOString(),
      protocol: 'xa',
      profile: '',
      detectedProfile: '',
      role: '10',
      connected: false,
      connectionGeneration: 0,
      serial: null,
      frames: [],
      latestFrame: null,
      deviceState: null,
      device: null,
      identity: null,
      deviceIdentity: null,
      parsedState: null,
      metrics: [],
      faults: [],
      parameterDraft: null,
      parameterDrafts: [],
      parameterTransaction: null,
      parameterTransactions: [],
      upgradeDraft: null,
      upgradeDrafts: [],
      upgradeTransaction: null,
      upgradeTransactions: [],
      evidence: null,
    };
  }

  function frameMatches(state, frame, context = {}) {
    if (!frame || typeof frame !== 'object') return false;

    const protocols = [];
    if (owns(context, 'protocol')) protocols.push(context.protocol);
    if (owns(frame, 'protocol')) protocols.push(frame.protocol);
    if (!protocols.length || protocols.some(protocol => protocol !== state.protocol)) return false;

    const generations = [];
    if (owns(context, 'connectionGeneration')) generations.push(context.connectionGeneration);
    if (owns(frame, 'connectionGeneration')) generations.push(frame.connectionGeneration);
    if (!generations.length) return false;
    return generations.every(generation => validGeneration(generation) && generation === state.connectionGeneration);
  }

  function normalizeFrame(state, frame, context = {}) {
    if (!frameMatches(state, frame, context)) return null;
    return {
      ...frame,
      protocol: frame.protocol ?? context.protocol ?? state.protocol,
      connectionGeneration: frame.connectionGeneration ?? context.connectionGeneration ?? state.connectionGeneration,
    };
  }

  function normalizeSession(candidate = {}, previous = null) {
    const defaults = emptySession();
    const fallback = previous || defaults;
    const protocol = validProtocol(candidate.protocol) ? candidate.protocol : fallback.protocol;
    const connectionGeneration = validGeneration(candidate.connectionGeneration)
      ? candidate.connectionGeneration
      : fallback.connectionGeneration;
    const state = {
      ...defaults,
      ...candidate,
      sessionId: candidate.sessionId || fallback.sessionId,
      startedAt: candidate.startedAt || fallback.startedAt,
      protocol,
      profile: typeof candidate.profile === 'string' ? candidate.profile : fallback.profile,
      detectedProfile: typeof candidate.detectedProfile === 'string' ? candidate.detectedProfile : fallback.detectedProfile,
      role: String(candidate.role ?? fallback.role),
      connected: Boolean(candidate.connected),
      connectionGeneration,
      serial: cloneObject(candidate.serial),
      deviceState: cloneObject(candidate.deviceState),
      device: cloneObject(candidate.device),
      identity: cloneObject(candidate.identity),
      deviceIdentity: cloneObject(candidate.deviceIdentity),
      parsedState: cloneObject(candidate.parsedState),
      metrics: cloneArray(candidate.metrics),
      faults: cloneArray(candidate.faults),
      parameterDraft: cloneObject(candidate.parameterDraft),
      parameterDrafts: cloneArray(candidate.parameterDrafts),
      parameterTransaction: cloneObject(candidate.parameterTransaction),
      parameterTransactions: cloneArray(candidate.parameterTransactions),
      upgradeDraft: cloneObject(candidate.upgradeDraft),
      upgradeDrafts: cloneArray(candidate.upgradeDrafts),
      upgradeTransaction: cloneObject(candidate.upgradeTransaction),
      upgradeTransactions: cloneArray(candidate.upgradeTransactions),
      evidence: cloneObject(candidate.evidence),
      frames: [],
      latestFrame: null,
    };
    state.frames = cloneArray(candidate.frames).map(frame => normalizeFrame(state, frame)).filter(Boolean);
    state.latestFrame = normalizeFrame(state, candidate.latestFrame);
    return state;
  }

  function clearContext(state, clearProfile) {
    return {
      ...state,
      ...(clearProfile ? { profile: '', detectedProfile: '' } : {}),
      frames: [],
      latestFrame: null,
      deviceState: null,
      device: null,
      identity: null,
      deviceIdentity: null,
      parsedState: null,
      metrics: [],
      faults: [],
      parameterDraft: null,
      parameterDrafts: [],
      parameterTransaction: null,
      parameterTransactions: [],
      upgradeDraft: null,
      upgradeDrafts: [],
      upgradeTransaction: null,
      upgradeTransactions: [],
      evidence: null,
    };
  }

  function clearFrameDerived(state) {
    return {
      ...state,
      frames: [],
      latestFrame: null,
      deviceState: null,
      device: null,
      identity: null,
      deviceIdentity: null,
      parsedState: null,
      metrics: [],
      faults: [],
      evidence: null,
    };
  }

  function nextGeneration(state, requested) {
    return validGeneration(requested) && requested > state.connectionGeneration
      ? requested
      : state.connectionGeneration + 1;
  }

  function reduceSession(state, event = {}) {
    switch (event.type) {
      case 'protocol-selected': {
        if (!validProtocol(event.protocol) || event.protocol === state.protocol) return state;
        return { ...clearContext(state, true), protocol: event.protocol };
      }
      case 'serial-connected': {
        const connectionGeneration = nextGeneration(state, event.connectionGeneration);
        const serial = {
          ...(state.serial || {}),
          ...(event.serial || {}),
          ...(owns(event, 'port') ? { port: event.port } : {}),
          ...(owns(event, 'connectedAt') ? { connectedAt: event.connectedAt } : {}),
          state: 'connected',
        };
        return { ...clearContext(state, true), connected: true, connectionGeneration, serial };
      }
      case 'serial-disconnected': {
        const connectionGeneration = nextGeneration(state, event.connectionGeneration);
        const serial = state.serial ? { ...state.serial, state: 'disconnected' } : null;
        return { ...clearContext(state, true), connected: false, connectionGeneration, serial };
      }
      case 'profile-detected': {
        const profile = typeof event.profile === 'string' ? event.profile : event.detectedProfile;
        if (typeof profile !== 'string') return state;
        if (profile === state.profile && profile === state.detectedProfile) return state;
        const next = clearContext(state, false);
        if (!state.profile) {
          next.parameterDraft = state.parameterDraft;
          next.parameterDrafts = state.parameterDrafts;
        }
        return { ...next, profile, detectedProfile: profile };
      }
      case 'frame-recorded': {
        const frame = normalizeFrame(state, event.frame, event);
        if (!frame) return state;
        return { ...state, frames: [...state.frames, frame], latestFrame: frame };
      }
      case 'frames-recorded': {
        const recorded = cloneArray(event.frames).map(frame => normalizeFrame(state, frame, event)).filter(Boolean);
        if (!recorded.length) return state;
        return { ...state, frames: [...state.frames, ...recorded], latestFrame: recorded.at(-1) };
      }
      case 'frames-cleared':
        return clearFrameDerived(state);
      default:
        return state;
    }
  }

  function applyPatch(state, patch = {}) {
    if (!patch || typeof patch !== 'object') return normalizeSession(state, state);

    const protocol = validProtocol(patch.protocol) ? patch.protocol : state.protocol;
    const connectionGeneration = validGeneration(patch.connectionGeneration)
      && patch.connectionGeneration >= state.connectionGeneration
      ? patch.connectionGeneration
      : state.connectionGeneration;
    const profileProvided = owns(patch, 'profile') || owns(patch, 'detectedProfile');
    const profile = profileProvided
      ? String(owns(patch, 'detectedProfile') ? patch.detectedProfile : patch.profile)
      : state.profile;
    const protocolChanged = protocol !== state.protocol;
    const generationChanged = connectionGeneration !== state.connectionGeneration;
    const profileChanged = profileProvided && (profile !== state.profile || profile !== state.detectedProfile);
    const contextChanged = protocolChanged || generationChanged || profileChanged;

    let base = state;
    if (protocolChanged || generationChanged) base = clearContext(base, true);
    else if (profileChanged) base = clearContext(base, false);
    const compatiblePatch = contextChanged
      ? withoutContextBoundFields(patch)
      : withoutMismatchedDerivedState(patch, protocol);

    const candidate = {
      ...base,
      ...compatiblePatch,
      sessionId: state.sessionId,
      startedAt: state.startedAt,
      protocol,
      connectionGeneration,
    };
    if (protocolChanged || generationChanged) {
      candidate.profile = profileProvided ? profile : '';
      candidate.detectedProfile = profileProvided ? profile : '';
    } else if (profileProvided) {
      candidate.profile = profile;
      candidate.detectedProfile = profile;
    }
    return normalizeSession(candidate, state);
  }

  function syncCompatibilityControls(state, patch) {
    const role = root && root.document && root.document.getElementById
      ? root.document.getElementById('modbusSlave')
      : null;
    if (role && owns(patch, 'role')) role.value = state.role;
  }

  function createRuntimeStore(initial = {}) {
    let state = normalizeSession(initial);
    const listeners = new Set();

    function replaceState(next, patch = {}) {
      if (next === state) return state;
      state = next;
      syncCompatibilityControls(state, patch);
      listeners.forEach(listener => listener(state));
      return state;
    }

    return {
      getState() { return state; },
      publish(patch = {}) { return replaceState(applyPatch(state, patch), patch); },
      transition(event = {}) { return replaceState(reduceSession(state, event), event); },
      subscribe(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
  }

  return { createRuntimeStore };
});
