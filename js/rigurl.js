(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.WmavrRigUrl = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var KEYS = ["gpu", "headset", "network", "scene", "backhaul"];

  function parseSearch(search) {
    var out = {};
    if (!search) return out;
    var text = String(search);
    if (text.charAt(0) === "?") text = text.slice(1);
    if (!text) return out;
    var parts = text.split("&");
    for (var i = 0; i < parts.length; i += 1) {
      if (!parts[i]) continue;
      var eq = parts[i].indexOf("=");
      var key = eq === -1 ? parts[i] : parts[i].slice(0, eq);
      var value = eq === -1 ? "" : parts[i].slice(eq + 1);
      try {
        key = decodeURIComponent(key.replace(/\+/g, " "));
        value = decodeURIComponent(value.replace(/\+/g, " "));
      } catch (error) {
        continue;
      }
      if (KEYS.indexOf(key) !== -1) out[key] = value;
    }
    return out;
  }

  function known(list, id) {
    for (var i = 0; i < list.length; i += 1) {
      if (list[i].id === id) return true;
    }
    return false;
  }

  function fromSearch(data, search) {
    var raw = parseSearch(search);
    var out = {
      gpuId: "",
      headsetId: "",
      networkId: "",
      sceneId: "",
      ethernet: null
    };
    if (raw.gpu && (raw.gpu === "unknown" || known(data.gpus, raw.gpu))) out.gpuId = raw.gpu;
    if (raw.headset && known(data.headsets, raw.headset)) out.headsetId = raw.headset;
    if (raw.network && known(data.networks, raw.network)) out.networkId = raw.network;
    if (raw.scene && known(data.scenes, raw.scene)) out.sceneId = raw.scene;
    if (raw.backhaul === "ethernet") out.ethernet = true;
    if (raw.backhaul === "wireless") out.ethernet = false;
    return out;
  }

  function hasAny(input) {
    return !!(input && (input.gpuId || input.headsetId || input.networkId || input.sceneId || input.ethernet === true || input.ethernet === false));
  }

  function toQuery(input) {
    var pairs = [];
    if (input.gpuId) pairs.push("gpu=" + encodeURIComponent(input.gpuId));
    if (input.headsetId) pairs.push("headset=" + encodeURIComponent(input.headsetId));
    if (input.networkId) pairs.push("network=" + encodeURIComponent(input.networkId));
    if (input.sceneId) pairs.push("scene=" + encodeURIComponent(input.sceneId));
    if (input.ethernet === true) pairs.push("backhaul=ethernet");
    if (input.ethernet === false) pairs.push("backhaul=wireless");
    return pairs.length ? "?" + pairs.join("&") : "";
  }

  // 只改写本站的 5 个参数，原样保留 utm 等外来参数。
  function mergeSearch(input, search) {
    var extras = [];
    var text = String(search || "");
    if (text.charAt(0) === "?") text = text.slice(1);
    if (text) {
      text.split("&").forEach(function (part) {
        if (!part) return;
        var eq = part.indexOf("=");
        var key = eq === -1 ? part : part.slice(0, eq);
        var decoded;
        try {
          decoded = decodeURIComponent(key.replace(/\+/g, " "));
        } catch (error) {
          return;
        }
        if (KEYS.indexOf(decoded) === -1) extras.push(part);
      });
    }
    var own = toQuery(input);
    if (!extras.length) return own;
    var base = own ? own.slice(1) + "&" : "";
    return "?" + base + extras.join("&");
  }

  return {
    parseSearch: parseSearch,
    fromSearch: fromSearch,
    hasAny: hasAny,
    toQuery: toQuery,
    mergeSearch: mergeSearch
  };
});
