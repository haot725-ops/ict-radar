"use strict";
const assert = require("assert");
const { loadLib } = require("./load.js");
const M = loadLib().MTF;
let n = 0;
function ok(condition, message) { assert(condition, message); n++; console.log("PASS: " + message); }
const cfg = M.mkCfg();
ok(cfg.d1.eqGate === false && cfg.d1.pdVeto === false, "D1 chỉ định hướng, không chặn equilibrium/PD live");
ok(cfg.h4pd.on === true && cfg.h4pd.lookback === 60 && cfg.h4pd.eq === 0.55, "cổng POI H4 bật với vùng đệm 55/45");
ok(typeof M.h4pdPos === "function", "có hàm đo vị trí POI trong range H4");
const bars = [];
for (let i = 0; i < 60; i++) bars.push({ h: 100 + (i === 20 ? 100 : 0), l: 100 - (i === 40 ? 20 : 0) });
const discount = M.h4pdPos(bars, 105, 100, 60);
const premium = M.h4pdPos(bars, 190, 180, 60);
ok(discount.pos <= 0.55, "POI Long ở Discount H4 được chấp nhận");
ok(premium.pos >= 0.45, "POI Short ở Premium H4 được chấp nhận");
ok(M.REASONS.indexOf("H4_PD_VETO") >= 0, "schema nhận diện H4_PD_VETO");
console.log("OK " + n + " FAIL 0");
