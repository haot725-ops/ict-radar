"use strict";
/* Selftest cho FP (footprint): gom lệnh khớp, mất cân bằng chéo, POC, hấp thụ, vùng entry. */
const fs = require("fs"), path = require("path"), vm = require("vm");
const html = fs.readFileSync(process.env.INDEX_HTML || path.join(__dirname, "..", "index.html"), "utf8");
const m = /<script id="fp">([\s\S]*?)<\/script>/.exec(html);
if (!m) { console.log("Thiếu <script id=\"fp\">"); process.exit(1); }
const sb = { Math, Object, Array, Number, isFinite }; vm.createContext(sb); vm.runInContext(m[1], sb);
const FP = vm.runInContext("FP", sb);
let ok = 0, fail = 0;
function t(name, c) { if (c) ok++; else { fail++; console.log("FAIL", name); } }
const T0 = 1e12, MIN = 6e4;
t("niceStep", FP.niceStep(0.37) === 0.5 && FP.niceStep(12) === 20 && FP.niceStep(22) === 25 && FP.niceStep(0) === 1);
/* 2 nến 1 phút, tick 1 */
const tr = [
  [T0 + 1, 100.2, 5, 0], [T0 + 2, 100.7, 2, 1], [T0 + 3, 101.1, 10, 0], [T0 + 4, 101.5, 1, 1], [T0 + 5, 100.9, 1, 1],
  [T0 + MIN + 1, 101.2, 4, 1], [T0 + MIN + 2, 100.4, 6, 0], [T0 + 3 * MIN, 999, 9, 0] /* ngoài khoảng */
];
const r = FP.build(tr, { t0: T0, tfMs: MIN, n: 2, tick: 1, ratio: 3 });
const c0 = r.candles[0], c1 = r.candles[1];
t("tổng mua/bán nến 0", Math.abs(c0.buy - 15) < 1e-9 && Math.abs(c0.sell - 4) < 1e-9 && Math.abs(c0.delta - 11) < 1e-9);
t("vol nến 0", Math.abs(c0.vol - 19) < 1e-9 && c0.cnt === 5);
t("OHLC theo lệnh", c0.o === 100.2 && c0.c === 100.9 && c0.h === 101.5 && c0.l === 100.2);
t("bỏ lệnh ngoài khoảng", c1.vol === 10 && Math.abs(c1.sell - 4) < 1e-9);
t("số mức giá", c0.rows.length === 2 && r.rowsN === 2 && r.kmin === 100 && r.kmax === 101);
const r101 = c0.rows[0], r100 = c0.rows[1];
t("mức 101: mua 10 bán 1", r101.price === 101 && Math.abs(r101.buy - 10) < 1e-9 && Math.abs(r101.sell - 1) < 1e-9);
t("POC là mức nhiều khối lượng nhất", c0.poc === 101 && r101.poc && !r100.poc);
/* mất cân bằng: mua ở 101 (10) so với bán ở 100 (3): 10 >= 3*3 */
t("mất cân bằng mua chéo", r101.bi === true && r100.bi === false);
t("không có mất cân bằng bán sai", r101.si === false);
/* hướng m: m=1 là bán chủ động */
const rs = FP.build([[T0, 50, 7, 1]], { t0: T0, tfMs: MIN, n: 1, tick: 1 });
t("m=1 là bán", rs.candles[0].sell === 7 && rs.candles[0].buy === 0 && rs.candles[0].delta === -7);
/* stack */
const st = []; for (let k = 0; k < 6; k++) { st.push([T0 + k, 200 + k, 1, 1]); st.push([T0 + 10 + k, 200 + k + 1, 9, 0]); }
const rst = FP.build(st, { t0: T0, tfMs: MIN, n: 1, tick: 1, ratio: 3 });
t("mua dồn liên tiếp", rst.candles[0].stackBuy >= 3);
/* autoTick */
const big = []; for (let i = 0; i < 100; i++) big.push([T0 + i, 1000 + i, 1, i % 2]);
const at = FP.autoTick(big, { t0: T0, tfMs: MIN, n: 1 });
t("autoTick hợp lý", at >= 5 && at <= 10);
t("autoTick rỗng", FP.autoTick([], { t0: T0, tfMs: MIN, n: 1 }) === 1);
/* insight: giá tăng, delta âm => hấp thụ */
const ab = FP.build([[T0, 10, 1, 0], [T0 + 1, 11, 9, 1], [T0 + 2, 12, 1, 0]], { t0: T0, tfMs: MIN, n: 1, tick: 1 });
const ins = FP.insight(ab, null);
t("nhận ra hấp thụ mua", ins[0].d === -1 && /hấp thụ/.test(ins[0].t));
const iz = FP.insight(ab, { bottom: 10, top: 11 });
t("insight vùng entry", iz.some(x => x.zone && x.zone.sell > 0));
t("insight vùng chưa chạm", FP.insight(ab, { bottom: 500, top: 510 }).some(x => /chưa chạm/.test(x.t)));
t("insight rỗng", FP.insight(FP.build([], { t0: T0, tfMs: MIN, n: 2, tick: 1 }), null).length === 0);
console.log("OK " + ok + " FAIL " + fail);
process.exit(fail ? 1 : 0);
