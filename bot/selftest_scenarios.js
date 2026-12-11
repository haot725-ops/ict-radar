"use strict";
/* Kiểm thử các cờ THỬ NGHIỆM trong index.exp.html: fallback sweep cấp 1/2, kịch bản A (POI H4 + MSS/CISD, không sweep).
   Mặc định đọc ../index.exp.html. Chạy: node bot/selftest_scenarios.js */
const path = require("path");
if (!process.env.INDEX_HTML) process.env.INDEX_HTML = path.join(__dirname, "..", "index.exp.html");
const { loadLib } = require("./load.js");
const M = loadLib().MTF, T15 = M.TFMS.m15; let ok = 0, fail = 0;
function t(name, cond, info) { if (cond) ok++; else { fail++; console.log("FAIL:", name, info === undefined ? "" : JSON.stringify(info)); } }
const mk = (rows, ms) => rows.map((x, i) => ({ t: i * (ms || T15), o: x[0], h: x[1], l: x[2], c: x[3], v: 100 }));
const atrFlat = (n, a) => Array(n).fill(a);

/* ---- 1. mặc định TẮT, hồ sơ live2_* bật đúng cờ ---- */
{
  const c = M.mkCfg();
  t("mặc định: fallback 1 tắt", c.sweepFallback && c.sweepFallback.enabled === false);
  t("mặc định: fallback 2 tắt", c.sweepFallback2 && c.sweepFallback2.enabled === false);
  t("mặc định: kịch bản A tắt", c.scenA && c.scenA.enabled === false);
  t("tham số fallback 2 = 24/6/2ATR, đệm 0.5%", c.sweepFallback2.nM15 === 24 && c.sweepFallback2.maxReclaim === 6 && c.sweepFallback2.maxAtr === 2 && c.sweepFallback2.buf === 0.005);
  t("tham số fallback 1 = 12/4/2ATR", c.sweepFallback.nM15 === 12 && c.sweepFallback.maxReclaim === 4 && c.sweepFallback.maxAtr === 2);
  const b = M.mkCfg(M.PROFILES.live2_base), f2 = M.mkCfg(M.PROFILES.live2_fb2), a = M.mkCfg(M.PROFILES.live2_a), all = M.mkCfg(M.PROFILES.live2_all);
  t("live2_base: H4 PD 55/45 bật, không fallback/A", b.h4pd.on && b.h4pd.eq === 0.55 && !b.sweepFallback.enabled && !b.scenA.enabled);
  t("live2_fb2: bật cả fallback 1 và 2, không A", f2.sweepFallback.enabled && f2.sweepFallback2.enabled && !f2.scenA.enabled);
  t("live2_a: chỉ bật A", a.scenA.enabled && !a.sweepFallback.enabled && !a.sweepFallback2.enabled);
  t("live2_all: bật tất cả", all.scenA.enabled && all.sweepFallback.enabled && all.sweepFallback2.enabled);
  t("giữ nguyên cổng D1 loose trong live2", b.d1.pdVeto === false && b.d1.structWins === true && b.d1.eqLo === 0.45);
}

/* ---- 2. vùng đệm ---- */
{
  const z = [{ k: "OB", top: 102, bottom: 100, sc: 3 }], b = M.bufZones(z, 0.005);
  t("bufZones nới ±0.5%", Math.abs(b[0].top - 102.51) < 1e-9 && Math.abs(b[0].bottom - 99.5) < 1e-9 && b[0]._z === z[0]);
  t("bufZones 0 giữ nguyên mảng", M.bufZones(z, 0) === z);
}

/* ---- 3. cửa sổ/reclaim của fallback (qua sweepsMR với cấu hình gộp như evaluate) ---- */
{
  const base = [[100,101,99.5,100.5],[100.5,101,100,100.2],[100.2,100.8,100,100.4],[100.4,100.9,100.1,100.6],[100.6,101,100.2,100.8]];
  const pool = [{ side: "SSL", p: 99.5, from: 0, src: "EQL", w: 3 }];
  const fill = k => Array.from({ length: k }, (_, i) => [100.8 + i * 0.02, 101.2 + i * 0.02, 100.5, 100.9 + i * 0.02]);
  const merged = FB => { const c = M.mkCfg(); c.sweep.maxReclaim = FB.maxReclaim; c.sweep.maxAtr = FB.maxAtr; c.chain.nM15 = FB.nM15; return c; };
  const mainC = M.mkCfg(), F1 = M.mkCfg().sweepFallback, F2 = M.mkCfg().sweepFallback2;
  /* sweep cũ: đâm nến 5, reclaim nến 6, rồi 9 nến đi ngang => n = 17, breach cách đây 12 nến */
  const old = mk(base.concat([[100.8,100.9,99.3,99.45],[99.45,99.9,99.2,99.8]], fill(9)));
  const n = old.length, at = atrFlat(n, 1);
  t("sweep cũ 12 nến: tầng chính (6 nến) không nhận", M.sweepsMR(old, at, pool, mainC, n - mainC.chain.nM15).length === 0);
  t("sweep cũ 12 nến: fallback 1 (12 nến) nhận", M.sweepsMR(old, at, pool, merged(F1), n - F1.nM15).length === 1);
  /* sweep còn cũ hơn: cách đây ~20 nến => fallback 1 không nhận, fallback 2 (24) nhận */
  const older = mk(base.concat([[100.8,100.9,99.3,99.45],[99.45,99.9,99.2,99.8]], fill(17)));
  const n2 = older.length, at2 = atrFlat(n2, 1);
  t("sweep ~20 nến: fallback 1 không nhận", M.sweepsMR(older, at2, pool, merged(F1), n2 - F1.nM15).length === 0);
  t("sweep ~20 nến: fallback 2 nhận", M.sweepsMR(older, at2, pool, merged(F2), n2 - F2.nM15).length === 1);
  /* reclaim chậm 5 nến: tầng chính/fb1 loại, fb2 (6) nhận */
  const slow = mk(base.concat([[100.8,100.9,99.3,99.4],[99.4,99.45,99.2,99.3],[99.3,99.4,99.1,99.2],[99.2,99.4,99.0,99.3],[99.3,99.4,99.1,99.25],[99.25,100.5,99.2,100.4]], fill(2)));
  const n3 = slow.length, at3 = atrFlat(n3, 1);
  t("reclaim ở nến thứ 5: tầng chính loại", M.sweepsMR(slow, at3, pool, mainC, 0).length === 0);
  t("reclaim ở nến thứ 5: fallback 1 (tối đa 4) loại", M.sweepsMR(slow, at3, pool, merged(F1), 0).length === 0);
  t("reclaim ở nến thứ 5: fallback 2 (tối đa 6) nhận", M.sweepsMR(slow, at3, pool, merged(F2), 0).length === 1);
}

/* ---- 4. kịch bản A ---- */
{
  const cfg = M.mkCfg(); cfg.scenA.enabled = true;
  function chain(finalRows) {
    const rows = []; let p = 105;
    for (let i = 0; i < 30; i++) { const o = p, c = p + (i % 2 ? 0.4 : -0.3); rows.push([o, Math.max(o, c) + 0.3, Math.min(o, c) - 0.3, c]); p = c; }
    const o0 = p;
    for (let i = 0; i < 4; i++) { const o = p, c = p - 1.2; rows.push([o, o + 0.1, c - 0.1, c]); p = c; }
    finalRows(rows, o0, p);
    const c15 = M.prep(mk(rows)); return { c15, A: M.lean(c15, T15, cfg.swing.m15), n: rows.length };
  }
  const good = chain((rows, o0, p) => { rows.push([p, o0 + 0.9, p - 0.1, o0 + 0.7]); rows.push([o0 + 0.7, o0 + 3.4, o0 + 0.5, o0 + 3.2]); rows.push([o0 + 3.2, o0 + 4, o0 + 2.9, o0 + 3.7]); });
  const zoneIn = [{ k: "OB", top: 102, bottom: 99.5, sc: 3 }];
  const r = M.scenarioA(good.c15, good.A, zoneIn, 1, cfg, good.n, good.n - 8);
  t("A: POI + CISD/MSS + FVG => nhận", r.ok === true && r.swAt && r.swAt.src === "swing", r);
  t("A: trả POI gốc (không phải bản đã nới)", r.ok && r.poi.top === 102 && r.poi.bottom === 99.5);
  t("A: điểm quét giả không tính là key sweep (src=swing)", r.ok && r.swAt.src === "swing" && r.swAt.depth === 0);
  const far = M.scenarioA(good.c15, good.A, [{ k: "OB", top: 130, bottom: 128, sc: 3 }], 1, cfg, good.n, good.n - 8);
  t("A: có MSS/CISD nhưng giá không chạm POI => loại (NO_POI)", far.ok === false && far.code === "NO_POI", far);
  const nomss = chain((rows, o0, p) => { rows.push([p, p + 0.3, p - 0.2, p + 0.1]); rows.push([p + 0.1, p + 0.4, p - 0.1, p + 0.2]); rows.push([p + 0.2, p + 0.5, p, p + 0.3]); });
  const nm = M.scenarioA(nomss.c15, nomss.A, zoneIn, 1, cfg, nomss.n, nomss.n - 8);
  t("A: chỉ chạm POI, chưa có MSS/CISD => loại", nm.ok === false && nm.code === "NO_SWEEP", nm);
  const nofvg = chain((rows, o0, p) => { rows.push([p, o0 + 0.9, p - 0.1, o0 + 0.7]); rows.push([o0 + 0.7, o0 + 0.9, p - 0.3, o0 + 0.2]); rows.push([o0 + 0.2, o0 + 0.8, p - 0.3, o0 + 0.4]); });
  const nf = M.scenarioA(nofvg.c15, nofvg.A, zoneIn, 1, cfg, nofvg.n, nofvg.n - 8);
  t("A: CISD nhưng không có FVG displacement => loại khi needFvg", nf.ok === false, nf);
  const cfg2 = M.mkCfg(); cfg2.scenA.enabled = true; cfg2.scenA.needFvg = false;
  const nf2 = M.scenarioA(nofvg.c15, nofvg.A, zoneIn, 1, cfg2, nofvg.n, nofvg.n - 8);
  t("A: tắt needFvg thì nhận (đối chứng)", nf2.ok === true, nf2);
  /* buf: POI cách vùng chạm 0.3% vẫn nhận nhờ vùng đệm */
  const near = M.scenarioA(good.c15, good.A, [{ k: "OB", top: 101.2, bottom: 99.8, sc: 3 }], 1, cfg, good.n, good.n - 8);
  t("A: vùng đệm ±0.5% cho phép chạm sát POI", near.ok === true, near);
  const farBuf = M.scenarioA(good.c15, good.A, [{ k: "OB", top: 100.8, bottom: 99.8, sc: 3 }], 1, cfg, good.n, good.n - 8);
  t("A: ngoài vùng đệm thì loại", farBuf.ok === false, farBuf);
}

console.log("OK " + ok + " FAIL " + fail);
process.exit(fail ? 1 : 0);
