"use strict";

var assert = require("assert");
var rigurl = require("./rigurl.js");
var data = require("../data/rig.json");

var parsed = rigurl.parseSearch("?gpu=rtx-4070&headset=quest3&network=wifi6e&scene=dark&backhaul=ethernet");
assert.strictEqual(parsed.gpu, "rtx-4070");
assert.strictEqual(parsed.backhaul, "ethernet");
assert.strictEqual(rigurl.parseSearch("").gpu, undefined);
assert.strictEqual(rigurl.parseSearch("?utm_source=x&gpu=rtx-4060").gpu, "rtx-4060");

var full = rigurl.fromSearch(data, "?gpu=rtx-4070&headset=quest3&network=wifi6e&scene=dark&backhaul=ethernet");
assert.strictEqual(full.gpuId, "rtx-4070");
assert.strictEqual(full.headsetId, "quest3");
assert.strictEqual(full.networkId, "wifi6e");
assert.strictEqual(full.sceneId, "dark");
assert.strictEqual(full.ethernet, true);
assert.strictEqual(rigurl.hasAny(full), true);

var wireless = rigurl.fromSearch(data, "?gpu=unknown&backhaul=wireless");
assert.strictEqual(wireless.gpuId, "unknown");
assert.strictEqual(wireless.ethernet, false);

var invalid = rigurl.fromSearch(data, "?gpu=rtx-9999&headset=nope&network=wifi9&scene=x&backhaul=wire");
assert.strictEqual(invalid.gpuId, "");
assert.strictEqual(invalid.headsetId, "");
assert.strictEqual(invalid.networkId, "");
assert.strictEqual(invalid.sceneId, "");
assert.strictEqual(invalid.ethernet, null);
assert.strictEqual(rigurl.hasAny(invalid), false);

var query = rigurl.toQuery({
  gpuId: "rtx-4070",
  headsetId: "quest3",
  networkId: "wifi6e",
  sceneId: "dark",
  ethernet: false
});
assert.strictEqual(query, "?gpu=rtx-4070&headset=quest3&network=wifi6e&scene=dark&backhaul=wireless");

var roundtrip = rigurl.fromSearch(data, query);
assert.strictEqual(roundtrip.gpuId, "rtx-4070");
assert.strictEqual(roundtrip.ethernet, false);

assert.strictEqual(rigurl.toQuery({ gpuId: "", headsetId: "", networkId: "", sceneId: "", ethernet: null }), "");
assert.strictEqual(rigurl.parseSearch("?gpu=rtx%204070&scene=dark").gpu, "rtx 4070");

var own = { gpuId: "rtx-4060", headsetId: "", networkId: "", sceneId: "", ethernet: null };
assert.strictEqual(rigurl.mergeSearch(own, "?utm_source=reddit&gpu=rtx-4070&utm_medium=cpc"),
  "?gpu=rtx-4060&utm_source=reddit&utm_medium=cpc");
assert.strictEqual(rigurl.mergeSearch({}, "?utm_source=x"), "?utm_source=x");
assert.strictEqual(rigurl.mergeSearch({ gpuId: "rtx-4060" }, ""), "?gpu=rtx-4060");
assert.strictEqual(rigurl.mergeSearch({}, ""), "");
assert.strictEqual(rigurl.mergeSearch(own, "?gpu=rtx-4070&headset=quest3"), "?gpu=rtx-4060");

console.log("rigurl.test.js passed");
