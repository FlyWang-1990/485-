(function () {
  if (!window.chrome || !window.chrome.webview) return;
  if (window.__serialHostShimInstalled) return;
  window.__serialHostShimInstalled = true;

  var nativeFetch = window.fetch ? window.fetch.bind(window) : null;
  var pending = Object.create(null);
  var counter = 0;

  function hostPath(pathname) {
    return pathname.indexOf("/api/serial/") === 0 ||
      pathname.indexOf("/api/parameters/") === 0 ||
      pathname.indexOf("/api/upgrade/") === 0 ||
      pathname === "/api/system/info";
  }

  function settle(id, payload) {
    var entry = pending[id];
    if (!entry) return;
    delete pending[id];
    if (entry.timer) { clearTimeout(entry.timer); entry.timer = null; }
    if (entry.signal && entry.onAbort) {
      try { entry.signal.removeEventListener("abort", entry.onAbort); } catch (e) {}
    }
    if (payload && payload.ok) {
      var body = payload.body == null ? null : JSON.stringify(payload.body);
      entry.resolve(new Response(body, {
        status: payload.status || 200,
        headers: { "Content-Type": "application/json; charset=utf-8" }
      }));
      return;
    }
    var message = (payload && payload.body && payload.body.error) ||
      ("串口服务 HTTP " + ((payload && payload.status) || 500));
    entry.reject(new Error(message));
  }

  window.__serialHostResolve = settle;

  window.chrome.webview.addEventListener("message", function (event) {
    var data = event.data;
    if (!data || data.channel !== "serial-host-response") return;
    settle(data.id, data);
  });

  window.fetch = function (input, init) {
    var url;
    try {
      var raw = typeof input === "string" ? input : (input && input.url) || String(input);
      url = new URL(raw, window.location.href);
    } catch (e) {
      return nativeFetch ? nativeFetch(input, init) : Promise.reject(e);
    }
    if (!hostPath(url.pathname)) {
      return nativeFetch ? nativeFetch(input, init) : Promise.reject(new Error("fetch 不可用"));
    }

    init = init || {};
    var method = (init.method || (input && input.method) || "GET").toUpperCase();
    var body = null;
    if (typeof init.body === "string" && init.body.length) {
      try { body = JSON.parse(init.body); } catch (e) { body = null; }
    }
    var id = "s" + (++counter) + "-" + Date.now();

    return new Promise(function (resolve, reject) {
      var entry = { resolve: resolve, reject: reject, timer: null, signal: init.signal || null, onAbort: null };
      pending[id] = entry;
      var timeoutMs = url.pathname.indexOf("/api/parameters/") === 0 ? 12000 : 5000;
      entry.timer = setTimeout(function () {
        if (!pending[id]) return;
        delete pending[id];
        reject(new Error("串口服务响应超时"));
      }, timeoutMs);

      var signal = init.signal;
      if (signal) {
        if (signal.aborted) {
          delete pending[id];
          clearTimeout(entry.timer);
          reject(new DOMException("The operation was aborted.", "AbortError"));
          return;
        }
        entry.onAbort = function () {
          if (!pending[id]) return;
          delete pending[id];
          clearTimeout(entry.timer);
          reject(new DOMException("The operation was aborted.", "AbortError"));
        };
        signal.addEventListener("abort", entry.onAbort, { once: true });
      }

      try {
        window.chrome.webview.postMessage({
          channel: "serial-host",
          id: id,
          method: method,
          path: url.pathname,
          query: url.search.replace(/^\?/, ""),
          body: body
        });
      } catch (e) {
        settle(id, { ok: false, status: 500, body: { error: String(e && e.message || e) } });
      }
    });
  };
})();
