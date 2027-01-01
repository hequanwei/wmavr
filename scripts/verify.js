"use strict";

/*
 * 生成结果校验：标题、描述、canonical、JSON-LD、站内链接和 sitemap。
 * 运行：node scripts/verify.js
 */

var fs = require("fs");
var path = require("path");

var ROOT = path.resolve(__dirname, "..");
var SITE = "https://wmavr.com";
var errors = [];
var stats = { pages: 0, links: 0, jsonLd: 0 };

function walk(dir, out) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach(function (entry) {
    if (entry.name === ".git" || entry.name === ".workbuddy" || entry.name === "node_modules") return;
    var full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.slice(-5) === ".html") out.push(full);
  });
  return out;
}

function urlForFile(rel) {
  if (rel === "index.html") return "/";
  if (rel.slice(-11) === "/index.html") return "/" + rel.slice(0, -10);
  return "/" + rel;
}

function decodeEntities(value) {
  return value.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
}

/* 与 build.js 的 esc() 保持同一套转义，用于匹配生成页里的属性值 */
function escAttr(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function resolveTarget(fromFile, raw) {
  var value = decodeEntities(raw).trim();
  if (!value) return null;
  if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(value)) return null;
  if (value.charAt(0) === "#") return null;
  value = value.split("#")[0].split("?")[0];
  if (!value) return null;
  var base = value.charAt(0) === "/" ? path.join(ROOT, value.slice(1)) : path.resolve(path.dirname(fromFile), value);
  return base;
}

function targetExists(base, trailingSlash) {
  if (trailingSlash || (fs.existsSync(base) && fs.statSync(base).isDirectory())) {
    return fs.existsSync(path.join(base, "index.html"));
  }
  if (fs.existsSync(base)) return true;
  if (!path.extname(base) && fs.existsSync(path.join(base, "index.html"))) return true;
  return false;
}

var files = walk(ROOT, []);
var titles = {};
var descriptions = {};
var pageUrls = {};
var pageDates = {};
var pageHtml = {};

files.forEach(function (file) {
  stats.pages += 1;
  var rel = path.relative(ROOT, file).replace(/\\/g, "/");
  var html = fs.readFileSync(file, "utf8");
  var pageUrl = urlForFile(rel);
  pageUrls[pageUrl] = true;
  pageHtml[pageUrl] = html;

  var title = html.match(/<title>([\s\S]*?)<\/title>/);
  if (!title || !title[1].trim()) errors.push(rel + "：缺少 title");
  else {
    var titleText = decodeEntities(title[1].trim());
    if (titles[titleText]) errors.push(rel + "：title 与 " + titles[titleText] + " 重复");
    titles[titleText] = rel;
  }

  var description = html.match(/<meta name="description" content="([^"]*)">/);
  if (!description || !description[1].trim()) errors.push(rel + "：缺少 description");
  else {
    var descText = decodeEntities(description[1]);
    if (descriptions[descText]) errors.push(rel + "：description 与 " + descriptions[descText] + " 重复");
    descriptions[descText] = rel;
  }

  var canonical = html.match(/<link rel="canonical" href="([^"]*)">/);
  if (!canonical) errors.push(rel + "：缺少 canonical");
  else if (decodeEntities(canonical[1]) !== SITE + pageUrl) {
    errors.push(rel + "：canonical 是 " + decodeEntities(canonical[1]) + "，应为 " + SITE + pageUrl);
  }

  var h1Count = (html.match(/<h1[\s>]/g) || []).length;
  if (h1Count !== 1) errors.push(rel + "：h1 数量是 " + h1Count);

  var jsonBlocks = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g) || [];
  jsonBlocks.forEach(function (block) {
    var inner = block.replace(/^<script[^>]*>/, "").replace(/<\/script>$/, "");
    try {
      var parsed = JSON.parse(inner);
      stats.jsonLd += 1;
      if (parsed && parsed["@type"] === "WebPage" && parsed.dateModified) {
        pageDates[pageUrl] = parsed.dateModified;
      }
    } catch (error) {
      errors.push(rel + "：JSON-LD 解析失败 " + error.message);
    }
  });

  var links = html.match(/(?:href|src)="([^"]+)"/g) || [];
  links.forEach(function (attr) {
    var raw = attr.replace(/^[a-z]+="/i, "").replace(/"$/, "");
    var trailingSlash = decodeEntities(raw).split("#")[0].split("?")[0].slice(-1) === "/";
    var target = resolveTarget(file, raw);
    if (!target) return;
    stats.links += 1;
    if (!targetExists(target, trailingSlash)) {
      errors.push(rel + "：链接目标不存在 " + raw);
    }
  });
});

/* sitemap 与页面集合一致 */
var sitemapPath = path.join(ROOT, "sitemap.xml");
if (!fs.existsSync(sitemapPath)) {
  errors.push("缺少 sitemap.xml");
} else {
  var sitemap = fs.readFileSync(sitemapPath, "utf8");
  var blocks = sitemap.match(/<url>[\s\S]*?<\/url>/g) || [];
  var seen = {};
  var lastmodCounts = {};
  var lastmodByUrl = {};
  blocks.forEach(function (block) {
    var locTag = block.match(/<loc>([^<]+)<\/loc>/);
    var lastTag = block.match(/<lastmod>([^<]+)<\/lastmod>/);
    if (!locTag) {
      errors.push("sitemap 有缺少 loc 的条目");
      return;
    }
    var loc = locTag[1];
    if (seen[loc]) errors.push("sitemap 重复：" + loc);
    seen[loc] = true;
    if (loc.indexOf(SITE + "/") !== 0) {
      errors.push("sitemap 地址不在本站：" + loc);
      return;
    }
    var urlPath = loc.slice(SITE.length);
    if (!pageUrls[urlPath]) errors.push("sitemap 地址没有对应页面：" + loc);
    if (!lastTag || !/^\d{4}-\d{2}-\d{2}$/.test(lastTag[1])) {
      errors.push("sitemap lastmod 缺失或格式不对：" + loc);
    } else {
      lastmodCounts[lastTag[1]] = (lastmodCounts[lastTag[1]] || 0) + 1;
      lastmodByUrl[urlPath] = lastTag[1];
      if (pageDates[urlPath] && pageDates[urlPath] !== lastTag[1]) {
        errors.push("lastmod 与页面 dateModified 不一致：" + loc +
          "（sitemap " + lastTag[1] + "，页面 " + pageDates[urlPath] + "）");
      }
    }
  });
  Object.keys(pageUrls).forEach(function (pageUrl) {
    if (!seen[SITE + pageUrl]) errors.push("页面未进 sitemap：" + pageUrl);
  });
  console.log("lastmod 分布：" + Object.keys(lastmodCounts).sort().map(function (date) {
    return date + " × " + lastmodCounts[date];
  }).join("，"));
}

/* 生成页列出的出处 updated 必须计入该页 lastmod */
(function checkSourceDates() {
  var rig;
  try { rig = readJson("data/rig.json"); } catch (error) { return; }
  var generated = /^\/(?:gpu|headset|combo|compare|codec|network)\//;
  Object.keys(pageHtml).forEach(function (pageUrl) {
    if (!generated.test(pageUrl) || !lastmodByUrl[pageUrl]) return;
    (rig.sources || []).forEach(function (source) {
      if (!source.updated) return;
      var href = 'href="' + escAttr(source.url) + '"';
      if (pageHtml[pageUrl].indexOf(href) === -1) return;
      if (source.updated > lastmodByUrl[pageUrl]) {
        errors.push("页面列出了出处 " + source.id + "（更新于 " + source.updated + "），但 lastmod 仍是 " +
          lastmodByUrl[pageUrl] + "：" + pageUrl);
      }
    });
  });
})();

if (!fs.existsSync(path.join(ROOT, "robots.txt"))) errors.push("缺少 robots.txt");

/* 数据内部引用与生成目录一致性 */
function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, rel), "utf8"));
}

function compareDirs(parent, expected) {
  var dir = path.join(ROOT, parent);
  if (!fs.existsSync(dir)) {
    errors.push("缺少目录：" + parent + "/");
    return;
  }
  var actual = fs.readdirSync(dir, { withFileTypes: true })
    .filter(function (entry) { return entry.isDirectory(); })
    .map(function (entry) { return entry.name; });
  expected.forEach(function (name) {
    if (actual.indexOf(name) === -1) {
      errors.push(parent + "/ 缺少生成目录：" + name);
    } else if (!fs.existsSync(path.join(dir, name, "index.html"))) {
      errors.push(parent + "/" + name + "/ 缺少 index.html");
    }
  });
  actual.forEach(function (name) {
    if (expected.indexOf(name) === -1) errors.push(parent + "/ 有多余目录：" + name);
  });
}

function dataChecks() {
  var rig, devices, intake, images;
  try {
    rig = readJson("data/rig.json");
    devices = readJson("data/devices.json");
    intake = readJson("data/intake.json");
    images = readJson("data/images.json");
  } catch (error) {
    errors.push("data/*.json 解析失败：" + error.message);
    return;
  }

  var datePattern = /^\d{4}-\d{2}-\d{2}$/;
  function checkDate(value, label) {
    if (value != null && !datePattern.test(value)) errors.push(label + " 的日期格式不对：" + value);
  }

  if (!datePattern.test(rig.dataDate || "")) errors.push("data/rig.json 的 dataDate 格式不对：" + rig.dataDate);
  checkDate(rig.rules && rig.rules.updated, "data/rig.json rules");
  Object.keys(rig.codecs || {}).forEach(function (id) { checkDate((rig.codecs[id] || {}).updated, "codecs." + id); });
  (rig.scenes || []).forEach(function (scene) { checkDate(scene.updated, "scene " + scene.id); });
  (rig.networks || []).forEach(function (net) { checkDate(net.updated, "network " + net.id); });
  (rig.sources || []).forEach(function (source) { checkDate(source.updated, "source " + source.id); });

  var codecIds = Object.keys(rig.codecs || {});
  var sourceIds = {};
  (rig.sources || []).forEach(function (source) { sourceIds[source.id] = true; });
  var gpus = {};
  var headsets = {};
  var deviceIds = {};
  (devices.devices || []).forEach(function (device) { deviceIds[device.id] = true; });

  (rig.gpus || []).forEach(function (gpu) {
    if (gpus[gpu.id]) errors.push("data/rig.json 显卡 id 重复：" + gpu.id);
    gpus[gpu.id] = gpu;
    checkDate(gpu.updated, "gpu " + gpu.id);
    (gpu.encode || []).forEach(function (codec) {
      if (codecIds.indexOf(codec) === -1) errors.push("显卡 " + gpu.id + " 引用了未知编码：" + codec);
    });
    (gpu.sourceIds || []).forEach(function (id) {
      if (!sourceIds[id]) errors.push("显卡 " + gpu.id + " 引用了不存在的出处：" + id);
    });
  });

  (rig.headsets || []).forEach(function (headset) {
    if (headsets[headset.id]) errors.push("data/rig.json 头显 id 重复：" + headset.id);
    headsets[headset.id] = headset;
    checkDate(headset.updated, "headset " + headset.id);
    (headset.decode || []).forEach(function (codec) {
      if (codecIds.indexOf(codec) === -1) errors.push("头显 " + headset.id + " 引用了未知编码：" + codec);
    });
    (headset.sourceIds || []).forEach(function (id) {
      if (!sourceIds[id]) errors.push("头显 " + headset.id + " 引用了不存在的出处：" + id);
    });
    Object.keys(headset.maxBitrateMbps || {}).forEach(function (codec) {
      var value = headset.maxBitrateMbps[codec];
      if (codecIds.indexOf(codec) === -1) errors.push("头显 " + headset.id + " 的码率字段不是已知编码：" + codec);
      if (value != null && typeof value !== "number") errors.push("头显 " + headset.id + " 的 " + codec + " 码率不是数字");
      if (value != null && (headset.decode || []).indexOf(codec) === -1) {
        errors.push("头显 " + headset.id + " 不支持 " + codec + " 却写了码率上限");
      }
    });
  });

  (rig.scenes || []).forEach(function (scene) {
    if (codecIds.indexOf(scene.ideal) === -1) errors.push("场景 " + scene.id + " 的首选编码不存在：" + scene.ideal);
  });
  (rig.networks || []).forEach(function (network) {
    if (!rig.rules || !rig.rules.networkCapsMbps || !rig.rules.networkCapsMbps[network.id]) {
      errors.push("网络 " + network.id + " 缺少参考码率");
    }
  });

  (intake.items || []).forEach(function (id) {
    if (!deviceIds[id]) errors.push("data/intake.json 引用了 devices.json 里没有的设备：" + id);
  });
  Object.keys(images || {}).forEach(function (id) {
    if (!gpus[id] && !headsets[id] && !deviceIds[id]) {
      errors.push("data/images.json 引用了不存在的实体：" + id);
    }
  });

  var gpuIds = Object.keys(gpus);
  var headsetIds = Object.keys(headsets);
  var comboIds = [];
  gpuIds.forEach(function (gpuId) {
    headsetIds.forEach(function (headsetId) { comboIds.push(gpuId + "-" + headsetId); });
  });
  var pairIds = [];
  var headsetList = rig.headsets || [];
  for (var i = 0; i < headsetList.length; i += 1) {
    for (var j = i + 1; j < headsetList.length; j += 1) {
      pairIds.push(headsetList[i].id + "-vs-" + headsetList[j].id);
    }
  }
  compareDirs("gpu", gpuIds);
  compareDirs("headset", headsetIds);
  compareDirs("combo", comboIds);
  compareDirs("compare", pairIds);
  compareDirs("codec", codecIds);
  compareDirs("network", (rig.networks || []).map(function (network) { return network.id; }));
}

dataChecks();

if (errors.length) {
  console.error("校验失败，共 " + errors.length + " 项：");
  errors.slice(0, 60).forEach(function (line) { console.error("  - " + line); });
  if (errors.length > 60) console.error("  ...其余 " + (errors.length - 60) + " 项未显示");
  process.exit(1);
}

console.log("校验通过：页面 " + stats.pages + " 个，站内链接 " + stats.links +
  " 条，JSON-LD " + stats.jsonLd + " 段，sitemap 与页面集合一致。");
