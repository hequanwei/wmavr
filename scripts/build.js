"use strict";

/*
 * 静态页面生成器。
 *
 * 数据只来自 data/rig.json 和 data/images.json，判定一律调用 js/diagnose.js，
 * 保证静态页和串流诊断页给出同一套结论。运行：node scripts/build.js
 */

var fs = require("fs");
var path = require("path");
var diagnoseModule = require("../js/diagnose.js");

var ROOT = path.resolve(__dirname, "..");
var SITE = "https://wmavr.com";
var CODECS = ["av1", "hevc", "h264"];

var data = readJson("data/rig.json");
var images = readJson("data/images.json");
var RULES = data.rules;
var SCENES = data.scenes;
var NETWORKS = data.networks.slice().reverse();
var HEADSETS = data.headsets;
var GPUS = data.gpus;

// 头显页和对比页用这两张卡作对照。数据里删掉或改名时要在生成阶段直接报错，不能生成空表。
function requireGpu(id) {
  var gpu = find(GPUS, id);
  if (!gpu) throw new Error("data/rig.json 缺少参考显卡：" + id);
  return gpu;
}
var REF_AV1 = requireGpu("rtx-4070");
var REF_NO_AV1 = requireGpu("rtx-3070");
var WIFI6E = find(NETWORKS, "wifi6e");

var written = [];
var breakdown = { gpu: 0, headset: 0, combo: 0, compare: 0, codec: 0, network: 0, hub: 0 };

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, rel), "utf8"));
}

function find(list, id) {
  for (var i = 0; i < list.length; i += 1) {
    if (list[i].id === id) return list[i];
  }
  return null;
}

function codecLabel(id) {
  return data.codecs[id] ? data.codecs[id].label : id;
}

function esc(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function shortGpu(gpu) {
  return gpu.name.replace(/^NVIDIA\s+GeForce\s+/, "").replace(/^AMD\s+Radeon\s+/, "");
}

function shortNet(net) {
  return net.label.replace(/（.*?）/g, "").trim();
}

function run(gpuId, headsetId, networkId, sceneId, ethernet) {
  return diagnoseModule.diagnose(data, {
    gpuId: gpuId,
    headsetId: headsetId,
    networkId: networkId,
    sceneId: sceneId,
    ethernet: ethernet
  });
}

function sourcesFor(ids) {
  var seen = {};
  var list = [];
  (ids || []).forEach(function (id) {
    if (seen[id]) return;
    seen[id] = true;
    var source = find(data.sources, id);
    if (source) list.push(source);
  });
  return list;
}

function rateShort(result) {
  if (!result || result.status !== "ok") return "不确定";
  if (result.bitrate.kind === "unknown") return "没有公开数字";
  return result.bitrate.text.split("。")[0];
}

function resultCell(result, href) {
  if (!result || result.status !== "ok") return "<td>不确定</td>";
  var codec = result.codec ? result.codec.label : "不确定";
  var flag = result.bottleneck && result.bottleneck.id !== "none"
    ? '<small class="flag">' + esc(result.bottleneck.title) + "</small>"
    : "";
  var inner = '<span class="cell"><strong>' + esc(codec) + "</strong> " + esc(rateShort(result)) + flag + "</span>";
  if (href) inner = '<a href="' + esc(href) + '">' + inner + "</a>";
  return "<td>" + inner + "</td>";
}

function table(headers, rows, className) {
  var bodyRows = Array.isArray(rows) ? rows.join("") : String(rows || "");
  return '<div class="table-wrap"><table class="sheet' + (className ? " " + className : "") + '">' +
    "<thead><tr>" + headers.map(function (h) { return '<th scope="col">' + esc(h) + "</th>"; }).join("") + "</tr></thead>" +
    "<tbody>" + bodyRows + "</tbody></table></div>";
}

function section(title, intro, inner) {
  return '<section class="section">\n<h2>' + esc(title) + "</h2>\n" +
    (intro ? '<p class="fine">' + intro + "</p>\n" : "") + inner + "\n</section>";
}

function linkList(items) {
  return '<ul class="linklist">' + items.map(function (item) {
    return '<li><a href="' + esc(item.href) + '">' + esc(item.text) + "</a></li>";
  }).join("") + "</ul>";
}

function capText(headset, codec) {
  if (headset.decode.indexOf(codec) === -1) return "不支持";
  var max = headset.maxBitrateMbps[codec];
  return max == null ? "没有公开数字" : max + " Mbps";
}

function headsetCapSentence(headset) {
  var parts = [];
  CODECS.forEach(function (codec) {
    var max = headset.maxBitrateMbps[codec];
    if (headset.decode.indexOf(codec) !== -1 && max != null) {
      parts.push(codecLabel(codec) + " 上限 " + max + " Mbps");
    }
  });
  return parts.length ? parts.join("，") : "码率上限没有公开数字";
}

function figureFor(entity, alt) {
  var image = images[entity.id];
  if (!image || !image.src) return "";
  return '<figure class="hw-figure"><img src="' + esc(image.src) + '" alt="' + esc(alt) + '" loading="lazy">' +
    "<figcaption>图片：" + esc(image.author || "") + " · " + esc(image.license || "") +
    (image.page ? '（<a href="' + esc(image.page) + '" target="_blank" rel="noreferrer">来源</a>）' : "") +
    "</figcaption></figure>";
}

function sourcesBlock(ids) {
  var list = sourcesFor(ids);
  if (!list.length) return "";
  return '<section class="sources"><h2>资料来源</h2><ul>' + list.map(function (source) {
    return '<li><a href="' + esc(source.url) + '" target="_blank" rel="noreferrer">' + esc(source.title) +
      "</a> · " + esc(source.grade) + "。" + esc(source.note) + "</li>";
  }).join("") + "</ul></section>";
}

function breadcrumbs(items) {
  return '<nav class="crumbs" aria-label="面包屑">' + items.map(function (item, index) {
    var sep = index ? '<span aria-hidden="true">/</span>' : "";
    if (index === items.length - 1) {
      return sep + '<span aria-current="page">' + esc(item.name) + "</span>";
    }
    return sep + '<a href="' + esc(item.path) + '">' + esc(item.name) + "</a>";
  }).join("") + "</nav>";
}

function structuredData(opts) {
  var page = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: opts.title,
    description: opts.description,
    url: SITE + opts.url,
    inLanguage: "zh-CN",
    isPartOf: { "@type": "WebSite", name: "WMAVR", url: SITE + "/" },
    dateModified: opts.date || data.dataDate
  };
  var crumbs = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: opts.crumbs.map(function (item, index) {
      return {
        "@type": "ListItem",
        position: index + 1,
        name: item.name,
        item: SITE + item.path
      };
    })
  };
  return [page, crumbs].map(function (obj) {
    return '<script type="application/ld+json">' + JSON.stringify(obj).replace(/</g, "\\u003c") + "</script>";
  }).join("\n  ");
}

function layout(opts) {
  return "<!DOCTYPE html>\n" +
    '<html lang="zh-CN">\n<head>\n' +
    '  <meta charset="utf-8">\n' +
    '  <meta name="viewport" content="width=device-width, initial-scale=1">\n' +
    "  <title>" + esc(opts.title) + "</title>\n" +
    '  <meta name="description" content="' + esc(opts.description) + '">\n' +
    '  <meta property="og:title" content="' + esc(opts.title) + '">\n' +
    '  <meta property="og:description" content="' + esc(opts.description) + '">\n' +
    '  <meta property="og:type" content="website">\n' +
    '  <meta property="og:url" content="' + SITE + opts.url + '">\n' +
    '  <link rel="canonical" href="' + SITE + opts.url + '">\n' +
    '  <link rel="icon" href="/favicon.svg" type="image/svg+xml">\n' +
    '  <link rel="stylesheet" href="/css/app.css">\n' +
    "  " + structuredData(opts) + "\n" +
    "</head>\n<body>\n" +
    '  <div class="wrap">\n' +
    '    <header class="site-header">\n' +
    '      <div class="brand">\n' +
    '        <a class="logo-link" href="/" aria-label="wmavr"><img src="/img/wordmark.svg" alt=""></a>\n' +
    '        <nav class="nav" aria-label="栏目">\n' +
    '          <a href="/">首页</a>\n' +
    '          <a href="/rig/">串流诊断</a>\n' +
    '          <a href="/hardware/">硬件</a>\n' +
    '          <a href="/directory/">资源目录</a>\n' +
    "        </nav>\n" +
    "      </div>\n" +
    "      " + breadcrumbs(opts.crumbs) + "\n" +
    "      <h1>" + esc(opts.h1) + "</h1>\n" +
    '      <p class="lede">' + opts.lede + "</p>\n" +
    "    </header>\n" +
    "    <main>\n" + opts.body + "\n    </main>\n" +
    '    <footer class="site-footer">\n' +
    '      <p class="fine">按 90Hz 和头显默认分辨率估算。码率上限来自 Virtual Desktop 的公开说明，网络数字是经验值，不是实测。不预测某一款游戏的帧率。</p>\n' +
    '      <p class="fine">本页数据更新于 ' + esc(opts.date || data.dataDate) +
    ' · <a href="/table/">能力表与出处</a> · <a href="/rig/">串流诊断</a> · <a href="/combo/">全部组合</a></p>\n' +
    "    </footer>\n" +
    "  </div>\n</body>\n</html>\n";
}

function writePage(urlPath, html, kind, date) {
  var file = path.join(ROOT, urlPath.replace(/^\//, ""), "index.html");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html, "utf8");
  written.push({ loc: SITE + urlPath, lastmod: date || data.dataDate });
  if (kind) breakdown[kind] += 1;
}

/*
 * 页面日期：取该页实际依赖的实体 / 规则里最新的 updated。
 * 实体没写 updated 时回退到全局 dataDate，所以只改某一项数据时只给那一项加 updated 即可。
 */
var ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function dateOf(entity) {
  return (entity && entity.updated) || data.dataDate;
}

function latestDate(items) {
  var out = data.dataDate;
  (items || []).forEach(function (item) {
    if (!item) return;
    var value = dateOf(item);
    if (ISO_DATE.test(value) && value > out) out = value;
  });
  return out;
}

function pairSlug(a, b) {
  var ia = HEADSETS.indexOf(a);
  var ib = HEADSETS.indexOf(b);
  if (ia === -1 || ib === -1) {
    throw new Error("pairSlug 收到不在头显列表里的对象：" + (a && a.id) + " / " + (b && b.id));
  }
  return ia < ib ? a.id + "-vs-" + b.id : b.id + "-vs-" + a.id;
}

function netConfigs() {
  var out = [];
  NETWORKS.forEach(function (net) {
    var caps = RULES.networkCapsMbps[net.id];
    out.push({ networkId: net.id, ethernet: true, label: shortNet(net) + " · 电脑用网线", cap: caps.ethernet });
    out.push({ networkId: net.id, ethernet: false, label: shortNet(net) + " · 电脑也走 Wi-Fi", cap: caps.wireless });
  });
  return out;
}

/* ------------------------------- 显卡页 ------------------------------- */

function gpuPage(gpu) {
  var short = shortGpu(gpu);
  var url = "/gpu/" + gpu.id + "/";
  var encode = gpu.encode.map(codecLabel);
  var missing = CODECS.filter(function (c) { return gpu.encode.indexOf(c) === -1; });
  var title = short + " 串流：能编 " + encode.join("、");
  var description = gpu.name + " 支持 " + encode.join("、") + " 硬件编码" +
    (missing.length ? "，不支持 " + missing.map(codecLabel).join("、") : "") +
    "。配 Quest 3、Quest 3S、PICO 4、PICO 4 Ultra 的串流编码和码率上限。";

  var lede = esc(gpu.name) + " 属于 " + esc(gpu.group) + "。" +
    (missing.length ? "它没有 " + missing.map(codecLabel).join("、") + " 硬件编码。" : "") +
    "下面按四台有公开码率上限的头显，列出这张卡能编的格式和建议码率。";

  var body = figureFor(gpu, gpu.name);

  var ticks = CODECS.map(function (codec) {
    var ok = gpu.encode.indexOf(codec) !== -1;
    return '<li><span class="pill ' + (ok ? "yes" : "no") + '">' + (ok ? "能编码" : "不能编码") + "</span>" + codecLabel(codec) + "</li>";
  }).join("");
  body += section("硬件编码器", "只说明有没有这几种硬件编码器，不代表游戏帧率。", '<ul class="ticks">' + ticks + "</ul>");

  var headRows = HEADSETS.map(function (headset) {
    var cells = SCENES.map(function (scene) {
      return resultCell(run(gpu.id, headset.id, "wifi6e", scene.id, true));
    }).join("");
    return '<tr><th scope="row"><a href="/headset/' + headset.id + '/">' + esc(headset.name) + "</a></th>" + cells +
      '<td><a href="/combo/' + gpu.id + "-" + headset.id + '/">看组合</a></td></tr>';
  });
  body += section(
    "配四台头显的编码和码率",
    "按 Wi-Fi 6E、电脑用网线估算。格子里是建议编码和码率上限，小字是卡点。点「看组合」看换网络后的变化。",
    table(["头显", "节奏 / 竞速", "暗场景", "模拟器", "完整组合"], headRows)
  );

  body += '<p class="fine">要按自己的 Wi-Fi 和接法算，用 <a href="/rig/?gpu=' + esc(gpu.id) + '">串流诊断</a>。码率上限来自 Virtual Desktop，不要直接填到 Air Link 或 Steam Link。</p>';

  var siblings = GPUS.filter(function (other) {
    return other.group === gpu.group && other.id !== gpu.id;
  });
  if (siblings.length) {
    body += section("同系列的其他显卡", esc(gpu.group) + "。", linkList(siblings.map(function (other) {
      return { href: "/gpu/" + other.id + "/", text: shortGpu(other) };
    })));
  }

  body += '<p class="fine"><a href="/gpu/">全部显卡</a> · <a href="/combo/">显卡与头显组合</a> · <a href="/table/">能力表与出处</a></p>';
  body += sourcesBlock(gpu.sourceIds);

  var pageDate = latestDate([gpu, WIFI6E, RULES].concat(HEADSETS, SCENES, sourcesFor(gpu.sourceIds)));
  writePage(url, layout({
    url: url,
    title: title,
    description: description,
    h1: short + " 串流：能编 " + encode.join("、"),
    lede: lede,
    crumbs: [
      { name: "首页", path: "/" },
      { name: "显卡", path: "/gpu/" },
      { name: short, path: url }
    ],
    body: body,
    date: pageDate
  }), "gpu", pageDate);
}

/* ------------------------------- 头显页 ------------------------------- */

function headsetPage(headset) {
  var url = "/headset/" + headset.id + "/";
  var supported = CODECS.filter(function (c) { return headset.decode.indexOf(c) !== -1; });
  var missing = CODECS.filter(function (c) { return headset.decode.indexOf(c) === -1; });
  var title = headset.name + " 串流：解码和码率上限";
  var description = headset.name + " 支持 " + supported.map(codecLabel).join("、") + " 解码；" +
    headsetCapSentence(headset) + "。配不同显卡和 Wi-Fi 时的建议编码。";

  var body = figureFor(headset, headset.name);

  var rows = CODECS.map(function (codec) {
    var ok = headset.decode.indexOf(codec) !== -1;
    return '<tr><th scope="row">' + esc(codecLabel(codec)) + "</th>" +
      '<td class="' + (ok ? "yes" : "no") + '">' + (ok ? "支持" : "不支持") + "</td>" +
      "<td>" + esc(capText(headset, codec)) + "</td></tr>";
  });
  body += section(
    "解码和码率上限",
    "码率上限来自 Virtual Desktop 的公开说明。没有公开数字就写没有公开数字。",
    table(["编码", "能不能解", "码率上限"], rows) + '<p class="fine">' + esc(headset.note) + "</p>"
  );

  var refA = REF_AV1;
  var refB = REF_NO_AV1;
  var refLabelA = shortGpu(refA) + "（能编 AV1）";
  var refLabelB = shortGpu(refB) + "（不能编 AV1）";
  var refRows = SCENES.map(function (scene) {
    return '<tr><th scope="row">' + esc(scene.label) + "</th>" +
      resultCell(run(refA.id, headset.id, "wifi6e", scene.id, true)) +
      resultCell(run(refB.id, headset.id, "wifi6e", scene.id, true)) + "</tr>";
  });
  body += section(
    "同一台头显，换显卡的结果",
    "按 Wi-Fi 6E、电脑用网线估算。拿能编 AV1 的 " + esc(shortGpu(refA)) + " 和不能编 AV1 的 " + esc(shortGpu(refB)) + " 作对照。",
    table(["场景", refLabelA, refLabelB], refRows)
  );

  var buckets = { none: [], gpu: [], headset: [], network: [] };
  GPUS.forEach(function (gpu) {
    var result = run(gpu.id, headset.id, "wifi6e", "dark", true);
    if (result && result.status === "ok") buckets[result.bottleneck.id].push(gpu);
  });
  var bucketTitles = { none: "没有明显卡点", gpu: "卡在显卡", headset: "卡在头显", network: "卡在网络" };
  var bucketRows = ["none", "gpu", "headset", "network"].filter(function (key) {
    return buckets[key].length;
  }).map(function (key) {
    return '<tr><th scope="row">' + esc(bucketTitles[key]) + "</th><td>" + buckets[key].map(function (gpu) {
      return '<a href="/combo/' + gpu.id + "-" + headset.id + '/">' + esc(shortGpu(gpu)) + "</a>";
    }).join("、") + "</td></tr>";
  });
  body += section(
    "配 " + GPUS.length + " 张显卡，暗场景卡在哪",
    "按 Wi-Fi 6E、电脑用网线、暗场景估算。点型号看该组合的完整结论。",
    table(["结果", "显卡"], bucketRows)
  );

  var compareLinks = HEADSETS.filter(function (other) {
    return other.id !== headset.id;
  }).map(function (other) {
    return {
      href: "/compare/" + pairSlug(headset, other) + "/",
      text: headset.name + " 对比 " + other.name
    };
  });
  body += section("和其他头显对比", "", linkList(compareLinks));

  body += '<p class="fine"><a href="/rig/?headset=' + esc(headset.id) + '">用串流诊断改条件</a> · <a href="/headsets/">头显对照</a> · <a href="/hardware/">更多头显和设备</a></p>';
  body += sourcesBlock(headset.sourceIds);

  var pageDate = latestDate([headset, REF_AV1, REF_NO_AV1, WIFI6E, RULES].concat(GPUS, SCENES, sourcesFor(headset.sourceIds)));
  writePage(url, layout({
    url: url,
    title: title,
    description: description,
    h1: headset.name + " 串流：解码和码率上限",
    lede: esc(headset.summary),
    crumbs: [
      { name: "首页", path: "/" },
      { name: "头显", path: "/headsets/" },
      { name: headset.name, path: url }
    ],
    body: body,
    date: pageDate
  }), "headset", pageDate);
}

/* ------------------------------- 组合页 ------------------------------- */

function comboBrief(gpu, headset) {
  return SCENES.map(function (scene) {
    var result = run(gpu.id, headset.id, "wifi6e", scene.id, true);
    if (!result || result.status !== "ok") return scene.label + "不确定";
    var flag = result.bottleneck.id === "none" ? "" : "（" + result.bottleneck.title + "）";
    return scene.label + "用 " + (result.codec ? result.codec.label : "不确定") + flag;
  }).join("，");
}

function comboPage(gpu, headset) {
  var short = shortGpu(gpu);
  var url = "/combo/" + gpu.id + "-" + headset.id + "/";
  var title = short + " + " + headset.name + " 串流：编码和码率";
  var description = short + " 配 " + headset.name + "：" + comboBrief(gpu, headset) + "。按 Wi-Fi 6E、电脑用网线估算。";

  var lede = esc(short) + " 加 " + esc(headset.name) + "：下面按 Wi-Fi 6E、电脑用网线估算，再列出换网络和换接法后的变化。";

  var body = figureFor(gpu, gpu.name);

  var verdictRows = SCENES.map(function (scene) {
    var result = run(gpu.id, headset.id, "wifi6e", scene.id, true);
    return "<tr><th scope=\"row\">" + esc(scene.label) + "</th>" +
      "<td><strong>" + esc(result.codec ? result.codec.label : "不确定") + "</strong></td>" +
      "<td>" + esc(rateShort(result)) + "</td>" +
      '<td class="' + (result.bottleneck.id === "none" ? "yes" : "no") + '">' + esc(result.bottleneck.title) + "</td>" +
      '<td class="note">' + esc(result.codecReason) + "</td></tr>";
  });
  body += section(
    "结论",
    "按 Wi-Fi 6E、电脑用网线估算。左起是场景、建议编码、码率、卡点和原因。",
    table(["场景", "建议编码", "码率", "卡点", "为什么"], verdictRows)
  );

  var configRows = netConfigs().map(function (config) {
    var cells = SCENES.map(function (scene) {
      return resultCell(run(gpu.id, headset.id, config.networkId, scene.id, config.ethernet));
    }).join("");
    return '<tr><th scope="row">' + esc(config.label) + "</th>" + cells + "</tr>";
  });
  body += section(
    "换网络和接法",
    "同一个组合，换 Wi-Fi 档位和电脑接法后的建议编码与码率。小字是卡点。网络数字是经验值，不是实测。",
    table(["网络与接法", "节奏 / 竞速", "暗场景", "模拟器"], configRows)
  );

  var compatRows = CODECS.map(function (codec) {
    var gpuOk = gpu.encode.indexOf(codec) !== -1;
    var headsetOk = headset.decode.indexOf(codec) !== -1;
    return '<tr><th scope="row">' + esc(codecLabel(codec)) + "</th>" +
      '<td class="' + (gpuOk ? "yes" : "no") + '">' + (gpuOk ? "能" : "不能") + "</td>" +
      '<td class="' + (headsetOk ? "yes" : "no") + '">' + (headsetOk ? "支持" : "不支持") + "</td>" +
      "<td>" + esc(capText(headset, codec)) + "</td></tr>";
  });
  body += section(
    "编码能力对照",
    "显卡能编、头显能解，两者都有才用得上这个编码。",
    table(["编码", "显卡能编", "头显能解", "头显码率上限"], compatRows)
  );

  var shareUrl = "/rig/?gpu=" + encodeURIComponent(gpu.id) + "&headset=" + encodeURIComponent(headset.id) +
    "&network=wifi6e&scene=dark&backhaul=ethernet";
  body += '<p class="fine">要按自己的网络重算，打开 <a href="' + esc(shareUrl) + '">串流诊断里的这一组</a>。码率上限来自 Virtual Desktop，不要直接填到 Air Link 或 Steam Link。</p>';

  var sameGpu = HEADSETS.filter(function (other) { return other.id !== headset.id; }).map(function (other) {
    return { href: "/combo/" + gpu.id + "-" + other.id + "/", text: short + " + " + other.name };
  });
  var siblings = GPUS.filter(function (other) {
    return other.group === gpu.group && other.id !== gpu.id;
  }).map(function (other) {
    return { href: "/combo/" + other.id + "-" + headset.id + "/", text: shortGpu(other) + " + " + headset.name };
  });
  var related = "";
  related += section("同一张显卡，换头显", "", linkList(sameGpu));
  if (siblings.length) related += section("同一台头显，换同系列显卡", "", linkList(siblings));
  related += '<p class="fine"><a href="/gpu/' + esc(gpu.id) + '/">' + esc(short) + " 显卡页</a> · " +
    '<a href="/headset/' + esc(headset.id) + '/">' + esc(headset.name) + " 头显页</a> · " +
    '<a href="/combo/">全部 ' + (GPUS.length * HEADSETS.length) + " 组组合</a></p>";
  body += related;

  body += sourcesBlock(gpu.sourceIds.concat(headset.sourceIds));

  var pageDate = latestDate([gpu, headset, RULES].concat(SCENES, NETWORKS, sourcesFor(gpu.sourceIds.concat(headset.sourceIds))));
  writePage(url, layout({
    url: url,
    title: title,
    description: description,
    h1: short + " 配 " + headset.name + "：串流用哪种编码、码率多少",
    lede: lede,
    crumbs: [
      { name: "首页", path: "/" },
      { name: "组合", path: "/combo/" },
      { name: short + " + " + headset.name, path: url }
    ],
    body: body,
    date: pageDate
  }), "combo", pageDate);
}

/* ------------------------------- 对比页 ------------------------------- */

function compareBrief(a, b) {
  var facts = [];
  var onlyA = CODECS.filter(function (c) { return a.decode.indexOf(c) !== -1 && b.decode.indexOf(c) === -1; });
  var onlyB = CODECS.filter(function (c) { return b.decode.indexOf(c) !== -1 && a.decode.indexOf(c) === -1; });
  var shared = CODECS.filter(function (c) { return a.decode.indexOf(c) !== -1 && b.decode.indexOf(c) !== -1; });
  if (!onlyA.length && !onlyB.length) {
    facts.push("两台支持的编码相同（" + shared.map(codecLabel).join("、") + "）");
  }
  if (onlyA.length) facts.push(a.name + " 还支持 " + onlyA.map(codecLabel).join("、"));
  if (onlyB.length) facts.push(b.name + " 还支持 " + onlyB.map(codecLabel).join("、"));
  var diffs = [];
  CODECS.forEach(function (codec) {
    var va = capText(a, codec);
    var vb = capText(b, codec);
    if (va !== vb) {
      diffs.push(codecLabel(codec) + "：" + a.name + " " + va + "，" + b.name + " " + vb);
    }
  });
  if (!diffs.length) facts.push("三档码率上限也一样");
  else facts.push.apply(facts, diffs);
  return facts.join("；") + "。";
}

function comparePage(a, b, index) {
  var url = "/compare/" + pairSlug(a, b) + "/";
  var title = a.name + " 对比 " + b.name + "：解码和码率上限";
  var description = a.name + " 与 " + b.name + " 的串流对比：解码支持、码率上限，以及同一张显卡下的结果。";
  var lede = esc(compareBrief(a, b));

  var specRows = [
    ["解码支持", a.decode.map(codecLabel).join("、"), b.decode.map(codecLabel).join("、")],
    ["AV1 上限", capText(a, "av1"), capText(b, "av1")],
    ["HEVC 上限", capText(a, "hevc"), capText(b, "hevc")],
    ["H.264 上限", capText(a, "h264"), capText(b, "h264")]
  ].map(function (row) {
    return '<tr><th scope="row">' + esc(row[0]) + "</th><td>" + esc(row[1]) + "</td><td>" + esc(row[2]) + "</td></tr>";
  });
  var body = section(
    "解码和码率上限",
    "码率上限来自 Virtual Desktop 的公开说明。没有公开数字就写没有公开数字。",
    table(["项目", a.name, b.name], specRows) +
    '<p class="fine">' + esc(a.name) + "：" + esc(a.note) + "</p>" +
    '<p class="fine">' + esc(b.name) + "：" + esc(b.note) + "</p>"
  );

  [REF_AV1, REF_NO_AV1].forEach(function (ref) {
    var refTitle = shortGpu(ref) + (ref.encode.indexOf("av1") !== -1 ? "（能编 AV1）" : "（不能编 AV1）");
    var rows = SCENES.map(function (scene) {
      return '<tr><th scope="row">' + esc(scene.label) + "</th>" +
        resultCell(run(ref.id, a.id, "wifi6e", scene.id, true)) +
        resultCell(run(ref.id, b.id, "wifi6e", scene.id, true)) + "</tr>";
    });
    body += section(
      "配 " + refTitle + " 时",
      "按 Wi-Fi 6E、电脑用网线估算。格子里是建议编码和码率上限，小字是卡点。",
      table(["场景", a.name, b.name], rows)
    );
  });

  body += section("分别看两台头显", "", linkList([
    { href: "/headset/" + a.id + "/", text: a.name + " 的解码和码率上限" },
    { href: "/headset/" + b.id + "/", text: b.name + " 的解码和码率上限" }
  ]));

  body += '<p class="fine"><a href="/compare/">全部头显对比</a> · <a href="/combo/">显卡与头显组合</a> · <a href="/rig/">自己去串流诊断选</a></p>';
  body += sourcesBlock(a.sourceIds.concat(b.sourceIds));

  var pageDate = latestDate([a, b, REF_AV1, REF_NO_AV1, WIFI6E, RULES].concat(SCENES, sourcesFor(a.sourceIds.concat(b.sourceIds))));
  writePage(url, layout({
    url: url,
    title: title,
    description: description,
    h1: a.name + " 对比 " + b.name,
    lede: lede,
    crumbs: [
      { name: "首页", path: "/" },
      { name: "头显对比", path: "/compare/" },
      { name: a.name + " 对比 " + b.name, path: url }
    ],
    body: body,
    date: pageDate
  }), "compare", pageDate);
}

/* ------------------------------- 编码页 ------------------------------- */

function codecPage(codec) {
  var label = codecLabel(codec);
  var url = "/codec/" + codec + "/";
  var enc = GPUS.filter(function (gpu) { return gpu.encode.indexOf(codec) !== -1; });
  var dec = HEADSETS.filter(function (headset) { return headset.decode.indexOf(codec) !== -1; });
  var idealScenes = SCENES.filter(function (scene) { return scene.ideal === codec; });
  var otherScenes = SCENES.filter(function (scene) { return scene.ideal !== codec; });
  var title = label + " 串流：哪些显卡能编、哪些头显能解";
  var description = label + " 硬件编码：" + enc.length + " 张桌面显卡能编，" + dec.length +
    " 台头显能解。看码率上限、适用场景和网络门槛。";

  var lede = label + " 是 PCVR 串流用到的编码格式。" +
    (idealScenes.length
      ? "这站诊断里，" + idealScenes.map(function (s) { return "「" + s.label + "」"; }).join("、") + "优先用它。"
      : "这站诊断里，它作为备选编码。") +
    "下面是公开资料里的编码和解码支持。";

  var headRows = HEADSETS.map(function (headset) {
    var ok = headset.decode.indexOf(codec) !== -1;
    return '<tr><th scope="row"><a href="/headset/' + headset.id + '/">' + esc(headset.name) + "</a></th>" +
      '<td class="' + (ok ? "yes" : "no") + '">' + (ok ? "支持" : "不支持") + "</td>" +
      "<td>" + esc(capText(headset, codec)) + "</td></tr>";
  });
  var body = section(
    "头显解码",
    "支持这个编码的头显才能用它。码率上限还是来自 Virtual Desktop。",
    table(["头显", "能不能解", "码率上限"], headRows)
  );

  var gpuInner = "<p>" + GPUS.length + " 张桌面卡里，有 " + enc.length + " 张能硬件编码 " + esc(label) + "。</p>";
  if (enc.length) {
    gpuInner += linkList(enc.map(function (gpu) {
      return { href: "/gpu/" + gpu.id + "/", text: shortGpu(gpu) };
    }));
  }
  if (enc.length < GPUS.length) {
    gpuInner += '<p class="fine">其余 ' + (GPUS.length - enc.length) + " 张不能编码 " + esc(label) + "。</p>";
  }
  var encIntro = codec === "av1"
    ? "AV1 硬件编码只有 RTX 40 / 50 系和 RX 7000 系；更早的桌面卡不支持。"
    : (enc.length === GPUS.length
      ? "按厂商文档的世代归类，表里 " + GPUS.length + " 张桌面卡都写明了 " + label + " 编码。"
      : "表里有 " + enc.length + " 张桌面卡写明了 " + label + " 编码。");
  body += section("显卡编码", encIntro, gpuInner);

  var sceneInner = "";
  if (idealScenes.length) {
    sceneInner += "<ul class=\"plain\">" + idealScenes.map(function (scene) {
      return "<li><strong>" + esc(scene.label) + "</strong>：" + esc(scene.detail) + " 首选 " + esc(label) + "。</li>";
    }).join("") + "</ul>";
  }
  if (otherScenes.length) {
    sceneInner += '<p class="fine">' + esc(otherScenes.map(function (scene) {
      return "「" + scene.label + "」首选 " + codecLabel(scene.ideal);
    }).join("；")) + "。显卡或网络跟不上首选时，才会落到 " + esc(label) + " 或其他备选。</p>";
  }
  body += section("什么场景优先用", "", sceneInner);

  var configs = netConfigs();
  var netInner = "<p>支持 " + esc(label) + " 的头显里，" + esc(dec.length ? dec.map(function (headset) {
    var max = headset.maxBitrateMbps[codec];
    return headset.name + " " + (max == null ? "没有公开数字" : "上限 " + max + " Mbps");
  }).join("；") : "没有") + "。</p>";
  if (codec === "h264") {
    var floor = RULES.h264HighFloorMbps;
    var above = configs.filter(function (c) { return c.cap >= floor; }).map(function (c) { return c.label; });
    var below = configs.filter(function (c) { return c.cap < floor; }).map(function (c) { return c.label; });
    netInner += "<p>H.264 的 H.264+ 高码率按 " + floor + " Mbps 起算。按本站网络参考，" +
      (above.length ? "只有 " + esc(above.join("、")) + " 够这个门槛" : "没有哪档能到这个门槛") +
      (below.length ? "；" + esc(below.join("、")) + " 会被网络卡住。" : "。") + "</p>";
  } else {
    var starved = RULES.efficientStarvedBelowMbps;
    var low = configs.filter(function (c) { return c.cap < starved; }).map(function (c) { return c.label; });
    netInner += "<p>" + esc(label) + " 的有效上限低于 " + starved + " Mbps 时，这站按卡在网络算。" +
      (low.length ? "三档 Wi-Fi 和两种接法里，只有 " + esc(low.join("、")) + " 低于这条线。" : "三档 Wi-Fi 和两种接法都没有低于这条线的。") + "</p>";
  }
  netInner += '<p class="fine">' + esc(RULES.networkNote) + '</p><p class="fine"><a href="/table/">完整能力表与出处</a> · <a href="/wifi/">网络参考</a></p>';
  body += section("码率和网络门槛", "", netInner);

  body += '<p class="fine"><a href="/gpu/">全部显卡</a> · <a href="/headsets/">全部头显</a> · <a href="/combo/">显卡与头显组合</a> · ' +
    '<a href="/rig/' + (idealScenes.length ? "?scene=" + idealScenes[0].id : "") + '">去串流诊断</a></p>';

  var sourceIds = [];
  dec.forEach(function (headset) { sourceIds = sourceIds.concat(headset.sourceIds || []); });
  sourceIds = sourceIds.concat(["nvidia-compare", "nvidia-nvenc", "amd-streaming", "amf-vcn"]);
  body += sourcesBlock(sourceIds);

  var pageDate = latestDate([data.codecs[codec], RULES].concat(GPUS, HEADSETS, SCENES, NETWORKS, sourcesFor(sourceIds)));
  writePage(url, layout({
    url: url,
    title: title,
    description: description,
    h1: label + " 串流：显卡编码与头显解码",
    lede: lede,
    crumbs: [
      { name: "首页", path: "/" },
      { name: "编码", path: "/codec/" },
      { name: label, path: url }
    ],
    body: body,
    date: pageDate
  }), "codec", pageDate);
}

/* ------------------------------- 网络页 ------------------------------- */

function effectiveText(headset, codec, cap) {
  if (headset.decode.indexOf(codec) === -1) return "不支持";
  var max = headset.maxBitrateMbps[codec];
  if (max == null) return "没有公开数字";
  if (max <= cap) return max + " Mbps";
  return cap + " Mbps（网络限制）";
}

function networkPage(net) {
  var caps = RULES.networkCapsMbps[net.id];
  var short = shortNet(net);
  var url = "/network/" + net.id + "/";
  var title = short + " 串流：码率上限和能达到的编码";
  var description = short + " 串流参考码率：" + caps.ethernet + " Mbps（电脑用网线），" +
    caps.wireless + " Mbps（电脑也走 Wi-Fi）。看各头显能跑到多少。";

  var body = section(
    "参考码率",
    "数字是按 Virtual Desktop 的接法估的，没有实验室测量。",
    table(["接法", "参考码率"], [
      '<tr><th scope="row">电脑用网线接到路由器</th><td>' + caps.ethernet + " Mbps</td></tr>",
      '<tr><th scope="row">电脑也走 Wi-Fi</th><td>' + caps.wireless + " Mbps</td></tr>"
    ])
  );

  var headInner = '<p class="fine">格子里是头显的编码上限和这档网络上限取较小的那个。没有公开数字的地方不写数字。</p>';
  [["ethernet", "电脑用网线", caps.ethernet], ["wireless", "电脑也走 Wi-Fi", caps.wireless]].forEach(function (row) {
    var rows = HEADSETS.map(function (headset) {
      return '<tr><th scope="row"><a href="/headset/' + headset.id + '/">' + esc(headset.name) + "</a></th>" +
        CODECS.map(function (codec) {
          return "<td>" + esc(effectiveText(headset, codec, row[2])) + "</td>";
        }).join("") + "</tr>";
    });
    headInner += "<h3>" + esc(row[1]) + "（" + row[2] + " Mbps）</h3>" +
      table(["头显", "AV1", "HEVC", "H.264"], rows);
  });
  body += section("各头显在这档网络下能到的上限", "", headInner);

  var floor = RULES.h264HighFloorMbps;
  var starved = RULES.efficientStarvedBelowMbps;
  var threshold = "<ul class=\"plain\">" + [
    ["电脑用网线", caps.ethernet],
    ["电脑也走 Wi-Fi", caps.wireless]
  ].map(function (pair) {
    var cap = pair[1];
    return "<li><strong>" + esc(pair[0]) + "（" + cap + " Mbps）</strong>：H.264 高码率" +
      (cap >= floor ? "够得到 " + floor + " Mbps 起步线" : "到不了 " + floor + " Mbps 起步线") +
      "；AV1 和 HEVC " +
      (cap < starved ? "低于 " + starved + " Mbps，会按卡在网络算" : "高于 " + starved + " Mbps 的下限") + "。</li>";
  }).join("") + "</ul>";
  body += section(
    "会不会被这档网络卡住",
    "H.264+ 要 " + floor + " Mbps 以上才有意义；AV1 和 HEVC 低于 " + starved + " Mbps 时按卡在网络算。",
    threshold
  );

  var pageDate = latestDate([net, RULES].concat(HEADSETS, NETWORKS));
  body += '<p class="fine"><a href="/wifi/">三档网络对照</a> · <a href="/codec/">编码格式</a> · <a href="/combo/">显卡与头显组合</a> · <a href="/rig/">去串流诊断</a></p>';
  body += '<section class="sources"><h2>说明</h2><p class="fine">' + esc(RULES.networkNote) + " 更新于 " + esc(pageDate) + "。</p></section>";

  writePage(url, layout({
    url: url,
    title: title,
    description: description,
    h1: short + " 串流：码率上限和能达到的编码",
    lede: esc(net.detail) + " 数字是经验值，不是实测。",
    crumbs: [
      { name: "首页", path: "/" },
      { name: "网络", path: "/wifi/" },
      { name: short, path: url }
    ],
    body: body,
    date: pageDate
  }), "network", pageDate);
}

/* ------------------------------- 栏目页 ------------------------------- */

function gpuIndexPage() {
  var rows = "";
  var lastGroup = "";
  GPUS.forEach(function (gpu) {
    if (gpu.group !== lastGroup) {
      lastGroup = gpu.group;
      rows += '<tr class="group"><td colspan="4">' + esc(gpu.group) + "</td></tr>";
    }
    rows += '<tr><th scope="row"><a href="/gpu/' + gpu.id + '/">' + esc(gpu.name) + "</a></th>" +
      CODECS.map(function (codec) {
        var ok = gpu.encode.indexOf(codec) !== -1;
        return '<td class="' + (ok ? "yes" : "no") + '">' + (ok ? "能" : "不能") + "</td>";
      }).join("") + "</tr>";
  });

  var body = section(
    "全部桌面显卡",
    "只列写明了硬件编码器的桌面卡，共 " + GPUS.length + " 张。点型号看这张卡配四台头显的结果。",
    table(["显卡", "AV1", "HEVC", "H.264"], rows)
  );
  body += '<p class="fine"><a href="/combo/">显卡与头显组合表</a> · <a href="/compare/">头显两两对比</a> · <a href="/codec/">编码格式</a> · <a href="/table/">能力表与出处</a></p>';

  var pageDate = latestDate(GPUS);
  writePage("/gpu/", layout({
    url: "/gpu/",
    title: "显卡编码器：AV1、HEVC、H.264 支持一览",
    description: "查 " + GPUS.length + " 张桌面显卡能不能硬件编码 AV1、HEVC 和 H.264。点型号看配各头显的串流编码和码率上限。",
    h1: "显卡编码器",
    lede: "写明了硬件编码器的 " + GPUS.length + " 张桌面卡。能编 AV1 才有机会在暗场景用 AV1；点型号看这张卡配四台头显的码率。",
    crumbs: [
      { name: "首页", path: "/" },
      { name: "显卡", path: "/gpu/" }
    ],
    body: body,
    date: pageDate
  }), "hub", pageDate);
}

function headsetsIndexPage() {
  var cards = '<div class="cards">' + HEADSETS.map(function (headset) {
    return '<a class="card" href="/headset/' + headset.id + '/"><strong>' + esc(headset.name) + "</strong><span>" + esc(headset.summary) + "</span></a>";
  }).join("") + "</div>";

  var pairs = [];
  for (var i = 0; i < HEADSETS.length; i += 1) {
    for (var j = i + 1; j < HEADSETS.length; j += 1) {
      pairs.push({
        href: "/compare/" + pairSlug(HEADSETS[i], HEADSETS[j]) + "/",
        text: HEADSETS[i].name + " 对比 " + HEADSETS[j].name
      });
    }
  }

  var body = section("四台头显", "点型号看解码、码率上限和配各显卡的结果。", cards);
  body += section("两两对比", "", linkList(pairs));
  body += '<p class="fine"><a href="/hardware/">更多头显和设备</a> · <a href="/combo/">显卡与头显组合</a> · <a href="/table/">能力表与出处</a></p>';

  var pageDate = latestDate(HEADSETS);
  writePage("/headsets/", layout({
    url: "/headsets/",
    title: "头显串流对照：四台有公开码率上限的头显",
    description: "Meta Quest 3、Quest 3S、PICO 4、PICO 4 Ultra 的串流解码和码率上限。点型号看详情，或两两对比。",
    h1: "头显串流对照",
    lede: "四台能进诊断的头显。点型号看解码、码率上限和配各显卡的结果；下面可以两两对比。",
    crumbs: [
      { name: "首页", path: "/" },
      { name: "头显", path: "/headsets/" }
    ],
    body: body,
    date: pageDate
  }), "hub", pageDate);
}

function wifiIndexPage() {
  var cards = '<div class="cards">' + NETWORKS.map(function (net) {
    var caps = RULES.networkCapsMbps[net.id];
    return '<a class="card" href="/network/' + net.id + '/"><strong>' + esc(shortNet(net)) + "</strong><span>" +
      esc(net.detail) + " 电脑用网线 " + caps.ethernet + " Mbps，电脑也走 Wi-Fi " + caps.wireless + " Mbps。</span></a>";
  }).join("") + "</div>";

  var body = section("三档 Wi-Fi", "点档位看各头显能到的上限，以及会不会被网络卡住。", cards);
  body += '<p class="fine">' + esc(RULES.networkNote) + "</p>";
  body += '<p class="fine"><a href="/codec/">编码格式</a> · <a href="/combo/">显卡与头显组合</a> · <a href="/table/">能力表与出处</a></p>';

  var pageDate = latestDate(NETWORKS.concat([RULES]));
  writePage("/wifi/", layout({
    url: "/wifi/",
    title: "网络参考：Wi-Fi 5、Wi-Fi 6、Wi-Fi 6E 串流码率",
    description: "Wi-Fi 5、Wi-Fi 6、Wi-Fi 6E 在电脑用网线和电脑也走 Wi-Fi 时的参考码率。看每档网络能跑哪种编码。",
    h1: "网络参考",
    lede: "三档 Wi-Fi 在电脑用网线和电脑也走 Wi-Fi 时的参考码率。都是经验值，不是实测。",
    crumbs: [
      { name: "首页", path: "/" },
      { name: "网络", path: "/wifi/" }
    ],
    body: body,
    date: pageDate
  }), "hub", pageDate);
}

function compareIndexPage() {
  var cards = '<div class="cards">';
  for (var i = 0; i < HEADSETS.length; i += 1) {
    for (var j = i + 1; j < HEADSETS.length; j += 1) {
      var a = HEADSETS[i];
      var b = HEADSETS[j];
      cards += '<a class="card" href="/compare/' + pairSlug(a, b) + '/"><strong>' + esc(a.name + " 对比 " + b.name) +
        "</strong><span>" + esc(compareBrief(a, b)) + "</span></a>";
    }
  }
  cards += "</div>";

  var body = section("六组对比", "比的是串流解码、码率上限，以及同一张显卡下的结果。", cards);
  body += '<p class="fine"><a href="/headsets/">头显对照</a> · <a href="/combo/">显卡与头显组合</a> · <a href="/rig/">串流诊断</a></p>';

  var pageDate = latestDate(HEADSETS);
  writePage("/compare/", layout({
    url: "/compare/",
    title: "头显对比：Quest 3、Quest 3S、PICO 4、PICO 4 Ultra",
    description: "四台头显两两对比，比串流解码、码率上限和同一张显卡下的结果。",
    h1: "头显对比",
    lede: "四台头显两两对比。只比串流解码、码率上限，以及同一张显卡下的结果。",
    crumbs: [
      { name: "首页", path: "/" },
      { name: "头显对比", path: "/compare/" }
    ],
    body: body,
    date: pageDate
  }), "hub", pageDate);
}

function codecIndexPage() {
  var cards = '<div class="cards">' + CODECS.map(function (codec) {
    var enc = GPUS.filter(function (gpu) { return gpu.encode.indexOf(codec) !== -1; }).length;
    var dec = HEADSETS.filter(function (headset) { return headset.decode.indexOf(codec) !== -1; }).length;
    return '<a class="card" href="/codec/' + codec + '/"><strong>' + esc(codecLabel(codec)) + "</strong><span>" +
      enc + " 张桌面卡能编，" + dec + " 台头显能解。看码率上限、适用场景和网络门槛。</span></a>";
  }).join("") + "</div>";

  var body = section("三种编码", "PCVR 串流用到的三种编码。", cards);
  body += '<p class="fine"><a href="/wifi/">网络参考</a> · <a href="/combo/">显卡与头显组合</a> · <a href="/table/">能力表与出处</a></p>';

  var pageDate = latestDate(GPUS.concat(HEADSETS));
  writePage("/codec/", layout({
    url: "/codec/",
    title: "编码格式：AV1、HEVC、H.264 的编码和解码支持",
    description: "PCVR 串流的三种编码：哪些显卡能编、哪些头显能解、码率上限和适用场景。",
    h1: "编码格式",
    lede: "PCVR 串流用到的三种编码：AV1、HEVC 和 H.264。分别看哪些卡能编、哪些头显能解、什么场景优先。",
    crumbs: [
      { name: "首页", path: "/" },
      { name: "编码", path: "/codec/" }
    ],
    body: body,
    date: pageDate
  }), "hub", pageDate);
}

function comboIndexPage() {
  var rows = "";
  var lastGroup = "";
  GPUS.forEach(function (gpu) {
    if (gpu.group !== lastGroup) {
      lastGroup = gpu.group;
      rows += '<tr class="group"><td colspan="' + (HEADSETS.length + 1) + '">' + esc(gpu.group) + "</td></tr>";
    }
    var cells = HEADSETS.map(function (headset) {
      return resultCell(run(gpu.id, headset.id, "wifi6e", "dark", true), "/combo/" + gpu.id + "-" + headset.id + "/");
    }).join("");
    rows += '<tr><th scope="row"><a href="/gpu/' + gpu.id + '/">' + esc(shortGpu(gpu)) + "</a></th>" + cells + "</tr>";
  });

  var headers = ["显卡"].concat(HEADSETS.map(function (headset) { return headset.name; }));
  var body = section(
    "全部 " + (GPUS.length * HEADSETS.length) + " 组",
    "按 Wi-Fi 6E、电脑用网线、暗场景估算。格子里是建议编码和码率上限，小字是卡点。点格子进入该组合的完整结论。",
    table(headers, rows, "combo")
  );
  body += '<p class="fine"><a href="/gpu/">全部显卡</a> · <a href="/headsets/">全部头显</a> · <a href="/compare/">头显对比</a> · <a href="/rig/">串流诊断</a></p>';

  var pageDate = latestDate(GPUS.concat(HEADSETS, [WIFI6E, RULES]));
  writePage("/combo/", layout({
    url: "/combo/",
    title: "显卡与头显组合：串流编码和码率总表",
    description: GPUS.length + " 张显卡和 " + HEADSETS.length + " 台头显共 " + (GPUS.length * HEADSETS.length) +
      " 组串流组合，按 Wi-Fi 6E、电脑网线、暗场景给出建议编码和码率上限。",
    h1: "显卡与头显组合",
    lede: GPUS.length + " 张桌面卡和 " + HEADSETS.length + " 台头显，共 " + (GPUS.length * HEADSETS.length) +
      " 组。下表按 Wi-Fi 6E、电脑用网线、暗场景估算，点格子看完整结论。",
    crumbs: [
      { name: "首页", path: "/" },
      { name: "组合", path: "/combo/" }
    ],
    body: body,
    date: pageDate
  }), "hub", pageDate);
}

/* ------------------------------- 清理与索引 ------------------------------- */

function prune(parent, keep) {
  var dir = path.join(ROOT, parent);
  if (!fs.existsSync(dir)) return;
  fs.readdirSync(dir, { withFileTypes: true }).forEach(function (entry) {
    if (!entry.isDirectory()) return;
    if (keep.indexOf(entry.name) === -1) {
      fs.rmSync(path.join(dir, entry.name), { recursive: true, force: true });
    }
  });
}

var STATIC_PAGES = ["/", "/rig/", "/hardware/", "/table/", "/directory/"];

function sitemap() {
  var lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
  ];
  var seen = {};
  var list = [];
  STATIC_PAGES.forEach(function (url) { list.push({ loc: SITE + url, lastmod: data.dataDate }); });
  written.forEach(function (item) { list.push(item); });
  list.forEach(function (item) {
    if (seen[item.loc]) return;
    seen[item.loc] = true;
    lines.push("  <url>");
    lines.push("    <loc>" + esc(item.loc) + "</loc>");
    lines.push("    <lastmod>" + esc(item.lastmod) + "</lastmod>");
    lines.push("  </url>");
  });
  lines.push("</urlset>");
  return lines.join("\n") + "\n";
}

function build() {
  GPUS.forEach(gpuPage);
  HEADSETS.forEach(headsetPage);

  var comboSlugs = [];
  GPUS.forEach(function (gpu) {
    HEADSETS.forEach(function (headset) {
      comboPage(gpu, headset);
      comboSlugs.push(gpu.id + "-" + headset.id);
    });
  });

  var pairs = [];
  for (var i = 0; i < HEADSETS.length; i += 1) {
    for (var j = i + 1; j < HEADSETS.length; j += 1) {
      var a = HEADSETS[i];
      var b = HEADSETS[j];
      comparePage(a, b, pairs.length);
      pairs.push(a.id + "-vs-" + b.id);
    }
  }

  CODECS.forEach(codecPage);
  NETWORKS.forEach(networkPage);

  gpuIndexPage();
  headsetsIndexPage();
  wifiIndexPage();
  compareIndexPage();
  codecIndexPage();
  comboIndexPage();

  prune("gpu", GPUS.map(function (gpu) { return gpu.id; }));
  prune("headset", HEADSETS.map(function (headset) { return headset.id; }));
  prune("combo", comboSlugs);
  prune("compare", pairs);
  prune("codec", CODECS);
  prune("network", NETWORKS.map(function (net) { return net.id; }));

  fs.writeFileSync(path.join(ROOT, "sitemap.xml"), sitemap(), "utf8");
  fs.writeFileSync(path.join(ROOT, "robots.txt"), "User-agent: *\nAllow: /\n\nSitemap: " + SITE + "/sitemap.xml\n", "utf8");
}

build();

console.log("已生成页面 " + written.length + " 个：" +
  "显卡 " + breakdown.gpu + "，头显 " + breakdown.headset + "，组合 " + breakdown.combo +
  "，对比 " + breakdown.compare + "，编码 " + breakdown.codec + "，网络 " + breakdown.network +
  "，栏目 " + breakdown.hub);
console.log("已写入 sitemap.xml 与 robots.txt");
