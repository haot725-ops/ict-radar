"use strict";
/* Regression tests for OI validation/fallback and unique D1 backtest accounting. */
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { loadLib } = require("./load.js");
const { Bitget } = require("./data.js");
const M = loadLib().MTF;
const cfg = M.mkCfg();
const M5 = M.TFMS.m5, D1 = M.TFMS.d1, BASE = Date.UTC(2026, 0, 1);
const c5 = Array.from({ length: 400 }, (_, i) => ({ t: BASE + i * M5, o: 100, h: 101, l: 99, c: 100 + i * 0.001, v: 1 }));
const denseOI = c5.map((k, i) => ({ t: k.t + M5, oi: 100000 + i * 10 }));
let passed = 0;
function check(name, condition) { assert.ok(condition, name); passed++; console.log("PASS:", name); }
function sum(o) { return Object.keys(o || {}).reduce((n, k) => n + o[k], 0); }

async function testOkxFallback() {
  const originalFetch = global.fetch, calls = [];
  const nowC5 = c5.slice(-294), baseT = nowC5[0].t + M5;
  const aligned = nowC5.map((k, i) => [String(k.t + M5), "0", String(200000 + i * 5)]);
  function page(points, end) {
    const before = end ? points.filter(x => +x[0] < +end) : points;
    return before.slice(-100).reverse();
  }
  global.fetch = async url => {
    const u = new URL(String(url)), inst = u.searchParams.get("instId"), end = u.searchParams.get("end");
    calls.push(inst);
    let points;
    if (inst === "1000FOO-USDT-SWAP") points = aligned.slice(-45);
    else if (inst === "1MFOO-USDT-SWAP") points = aligned.map(x => [String(+x[0] + 3 * D1), x[1], x[2]]);
    else points = aligned;
    return { status: 200, json: async () => ({ code: "0", data: page(points, end) }) };
  };
  try {
    const api = new Bitget(fs.mkdtempSync(path.join(os.tmpdir(), "ict-oi-safe-")), BASE);
    const validator = oi => M.oiValidate(oi, nowC5, cfg).valid;
    const from1000 = await api.oiSeries("1000FOOUSDT", validator);
    check("OKX prefixless fallback when original symbol returns fewer than 46 points", from1000 && from1000.length === 294 && calls.includes("1000FOO-USDT-SWAP") && calls.includes("FOO-USDT-SWAP"));
    calls.length = 0;
    const from1M = await api.oiSeries("1MFOOUSDT", validator);
    check("OKX prefixless fallback when original timestamps do not align", from1M && from1M.length === 294 && calls.includes("1MFOO-USDT-SWAP") && calls.includes("FOO-USDT-SWAP"));
    const noValidator = await api.oiSeries("FOOUSDT");
    check("OKX fails closed when caller supplies no M5 validator", noValidator === null);
  } finally { global.fetch = originalFetch; }
}

(async () => {
  const valid = M.oiValidate(denseOI, c5, cfg);
  check("dense, correctly aligned OI is valid", valid.valid && valid.alignedPoints >= 46 && valid.validDeltas >= cfg.oi.minPts);
  check("45 raw observations are rejected", M.oiValidate(denseOI.slice(-45), c5, cfg).reason === "INSUFFICIENT_RAW_POINTS");
  check("OI timestamps outside the closed-M5 alignment window are rejected", !M.oiValidate(denseOI.map(x => ({ t: x.t + 3 * D1, oi: x.oi })), c5, cfg).valid);
  const missingOi = M.oiEval(null, c5, 1, 1, 0, 100, cfg);
  check("missing OI remains unavailable and does not earn the OI point", !missingOi.available && !missingOi.ok);
  const clustered = [];
  [[110, 15], [220, 16], [370, 15]].forEach(([start, count]) => { for (let i = 0; i < count; i++) clustered.push({ t: c5[start + i].t + M5, oi: 50000 + clustered.length * 10 }); });
  const sparse = M.oiValidate(clustered, c5, cfg);
  check("46 aligned points with fewer than minPts deltas in the z-score window are rejected", sparse.reason === "INSUFFICIENT_Z_WINDOW_DELTAS" && sparse.alignedPoints >= 46 && sparse.validDeltas < cfg.oi.minPts);
  check("Bitget live log can be selected only when its full M5 validation passes", M.oiValidate(denseOI, c5, cfg).valid && !M.oiValidate(clustered, c5, cfg).valid);

  await testOkxFallback();

  const d1 = Array.from({ length: 46 }, (_, i) => ({ t: BASE + i * D1, o: 100, h: 102 + (i % 5), l: 98 - (i % 4), c: 100 + (i % 7) - 3, v: 1 }));
  const start = BASE + 44 * D1 + 18 * 3600000;
  const m5 = Array.from({ length: 400 }, (_, i) => ({ t: start + i * M5, o: 100, h: 101, l: 99, c: 100 + (i % 4) * 0.1, v: 1 }));
  const gen = M.btGen([{ symbol: "TESTUSDT", d1, h4: [], m15: [], m5 }], null, null);
  let step = gen.next(); while (!step.done) step = gen.next();
  const result = step.value, d1Stats = result.log.d1, report = M.btReport(result);
  check("backtest records one D1 state per unique closed D1 candle/symbol, not per evaluation", d1Stats.unique >= 2 && d1Stats.unique < result.log.steps && d1Stats.bySymbol.TESTUSDT.unique === d1Stats.unique);
  check("unique D1 reason counts reconcile and report prints per-symbol breakdown", sum(d1Stats.reasons) === d1Stats.unique && sum(d1Stats.bySymbol.TESTUSDT.reasons) === d1Stats.unique && report.includes("D1 duy nhất theo nến D1 đóng/mã") && report.includes("TESTUSDT:"));

  console.log("OK", passed, "FAIL 0");
})().catch(e => { console.error(e.stack || e); process.exit(1); });
