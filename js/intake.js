(function () {
  "use strict";

  var list = document.querySelector("#intake-list");
  var note = document.querySelector("#intake-note");
  if (!list) return;

  Promise.all([
    fetchJson("/data/intake.json"),
    fetchJson("/data/devices.json")
  ])
    .then(function (pair) {
      var intake = pair[0];
      var devices = pair[1];
      var total = (devices.devices || []).length;
      if (note) note.textContent = (intake.note || "") + " " + (intake.updated || "") + "。已收录 " + total + " 款。";
      var byId = {};
      (devices.devices || []).forEach(function (device) { byId[device.id] = device; });
      var items = (intake.items || []).map(function (id) { return byId[id]; }).filter(Boolean);
      if (!items.length) {
        list.textContent = "还没有入库记录。";
        return;
      }
      items.forEach(function (device) { list.appendChild(row(device)); });
    })
    .catch(function () {
      list.textContent = "入库记录没有加载出来，请刷新后再试。";
    });

  function fetchJson(url) {
    return fetch(url).then(function (response) {
      if (!response.ok) throw new Error("status " + response.status);
      return response.json();
    });
  }

  function statusClass(status) {
    if (status === "在售") return "yes";
    if (status === "预约" || status === "部分地区在售") return "wait";
    if (status === "旧款") return "old";
    return "no";
  }

  function row(device) {
    var item = document.createElement("li");
    var pill = document.createElement("span");
    pill.className = "pill " + statusClass(device.status);
    pill.textContent = device.status || "入库";
    var body = document.createElement("div");
    var link = document.createElement("a");
    link.href = "/hardware/#device-" + device.id;
    link.textContent = device.name;
    var meta = document.createElement("small");
    meta.textContent = device.maker + " · " + device.summary;
    body.appendChild(link);
    body.appendChild(meta);
    item.appendChild(pill);
    item.appendChild(body);
    return item;
  }
})();
