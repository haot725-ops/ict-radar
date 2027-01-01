"use strict";
/* A (PREREG-21): mô hình vào lệnh ICT/TBS/CRT trên nến 15m, có/không yêu cầu vùng POI khung H4.
   Quét thanh khoản (phá đáy swing rồi đóng lại trên) → CHoCH (đóng cửa vượt đỉnh swing gần nhất trước quét) → vào lệnh theo mô hình:
   FVG (limit 50% FVG), IDM+FVG, OTE (limit 70,5% chân sóng), BOX (quét đáy bằng nhau, vào thị trường), TBS (nến xác nhận), CRT (H1).
   SL = đáy quét − 0,1·ATR; TP = đỉnh cao nhất 48 nến trước nến quét (CRT: đỉnh nến H1 thứ nhất); bắt buộc R:R ≥ 2. SHORT = đối xứng.
   Quy tắc khóa: docs/PREREG-21-ICT-MODELS.md. CHẠY ĐÚNG MỘT LẦN cho kết quả chính thức.
   Dùng: node tools/ict_backtest.js [--coins ...] [--out ict_result.json] | --selftest | --synthetic */
const C = require("./ab_common.js"), lib = C.lib, CFG = C.CFG, MS15 = C.MS15, H4 = 4 * 36e5;
const A = { k: 3, swLook: 80, choLook: 20, fillBars: 24, maxBars: 192, slPad: 0.1, minRisk: 0.3, maxRisk: 5, minRR: 2, tpLook: 48, minRR2: 2, fibOte: 0.705, eqlTol: 0.15, poiTol: 0.5, zoneLife: 30, tbsLook: 20, warm: 300 };
const VARS = [["FVG", 1], ["FVG", 0], ["IDM", 1], ["OTE", 1], ["OTE", 0], ["BOX", 1], ["BOX", 0], ["TBS", 0], ["TBS", 1], ["CRT", 0], ["CRT", 1]].map(a => ({ id: { FVG: "FVG limit 50%", IDM: "IDM+FVG limit", OTE: "OTE limit 70,5%", BOX: "BOX (EQL, vào thị trường)", TBS: "TBS xác nhận", CRT: "CRT H1" }[a[0]] + " | " + (a[1] ? "có POI H4" : "không POI"), m: a[0], poi: !!a[1] }));
function zonesH4(X) { const c4 = C.agg(X, H4), Z = []; for (let m = 2; m < c4.length; m++) if (c4[m - 2].h < c4[m].l) { const lo = c4[m - 2].h, hi = c4[m].l, av = c4[m].end; let die = av + A.zoneLife * H4;
    for (let q = m + 1; q < c4.length && c4[q].end <= die; q++) if (c4[q].c < lo) { die = c4[q].end; break; } Z.push({ lo: lo, hi: hi, av: av, die: die }); } return Z; }
function poiHit(Z, t, low, atr) { for (let q = 0; q < Z.length; q++) { const z = Z[q]; if (z.av <= t && t < z.die && low <= z.hi && low >= z.lo - A.poiTol * atr) return true; } return false; }
function setups(X, atr, Z) { /* tín hiệu quét → CHoCH (LONG). Trả {at=j nến CHoCH, i nến quét, low, eql, poi, fvg, idm, legHigh, tp} */
  const n = X.length, pv = C.pivots(X, A.k), out = []; let pl = 0, ph = 0, open = [], lastHigh = null, cur = null;
  for (let i = 1; i < n; i++) { const x = X[i];
    if (cur) { if (x.l < cur.low) cur = null; else if (i > cur.i && x.c > cur.ref.v) { const s = cur; cur = null; s.at = i; s.legHigh = Math.max.apply(0, X.slice(s.i, i + 1).map(q => q.h)); s.tp = Math.max.apply(0, X.slice(Math.max(0, s.i - A.tpLook), s.i).map(q => q.h));
        s.fvg = null; for (let m = i; m >= s.i + 2; m--) if (X[m - 2].h < X[m].l) { s.fvg = { lo: X[m - 2].h, hi: X[m].l }; break; }
        s.idm = false; for (let p = s.i + 2; p <= i - 2 && !s.idm; p++) if (X[p].l < X[p - 1].l && X[p].l < X[p + 1].l && X[p].l > s.low) for (let q = p + 2; q <= i; q++) if (X[q].l < X[p].l && X[q].l >= s.low) { s.idm = true; break; }
        out.push(s); } else if (i - cur.i > A.choLook) cur = null; }
    open = open.filter(q => q.p >= i - A.swLook);
    const pierced = open.filter(q => x.l < q.v);
    if (pierced.length) { open = open.filter(q => !(x.l < q.v)); const lv = Math.max.apply(0, pierced.map(q => q.v)), lo = Math.min.apply(0, pierced.map(q => q.v));
      if (x.c > lv && lastHigh && lastHigh.p < i && lastHigh.p >= i - A.swLook && atr[i]) cur = { i: i, low: x.l, level: lv, eql: pierced.length >= 2 && (lv - lo) <= A.eqlTol * atr[i], ref: lastHigh, poi: Z ? poiHit(Z, x.t, x.l, atr[i]) : false }; }
    while (pl < pv.L.length && pv.L[pl].at <= i) { open.push(pv.L[pl]); pl++; } while (ph < pv.H.length && pv.H[ph].at <= i) { lastHigh = pv.H[ph]; ph++; } }
  return out; }
function tbsSignals(X, atr, Z) { const out = []; for (let i = A.tbsLook + 1; i < X.length - 1; i++) { let pl = Infinity; for (let m = i - A.tbsLook; m < i; m++) pl = Math.min(pl, X[m].l);
    if (X[i].l < pl && X[i].c > pl && X[i + 1].c > X[i].h && atr[i + 1]) out.push({ at: i + 1, i: i, low: X[i].l, tp: Math.max.apply(0, X.slice(Math.max(0, i - A.tpLook), i).map(q => q.h)), poi: Z ? poiHit(Z, X[i].t, X[i].l, atr[i]) : false }); } return out; }
function crtSignals(X, atr, Z) { const h1 = C.agg(X, 36e5), out = []; for (let a = 0; a + 1 < h1.length; a++) { const c1 = h1[a], c2 = h1[a + 1]; if (c2.t !== c1.t + 36e5) continue; const e = c2.i1;
    if (c2.l < c1.l && c2.c > c1.l && atr[e]) out.push({ at: e, i: c2.i0, low: c2.l, tp: c1.h, poi: Z ? poiHit(Z, c2.t, c2.l, atr[e]) : false }); } return out; }
function runOrder(X, s, v, atr, dir, E) { /* trả lệnh hoặc null. Kiểm R:R và rủi ro tại lúc đặt lệnh (E0 = giá limit hoặc giá mở nến kế tiếp) */
  const j = s.at, a = atr[j], SL = s.low - A.slPad * a; let lim = null, E0;
  if (v.m === "FVG" || v.m === "IDM") { if (!s.fvg || (v.m === "IDM" && !s.idm)) return null; lim = (s.fvg.lo + s.fvg.hi) / 2; }
  else if (v.m === "OTE") { lim = s.legHigh - A.fibOte * (s.legHigh - s.low); }
  if (lim !== null) E0 = lim; else { if (j + 1 >= X.length) return null; E0 = X[j + 1].o; }
  const risk = E0 - SL, TP = s.tp; if (!(risk > 0) || risk < A.minRisk * a || risk > A.maxRisk * a || !(TP > E0) || (TP - E0) / risk < A.minRR) return null;
  let kf, Ef;
  if (lim === null) { kf = j + 1; Ef = E0; const r = C.simLong(X, kf, Ef, SL, TP, kf + A.maxBars, "F", a, 0); return r ? C.mkTrade(r, Ef, risk, X[kf].t, dir) : null; }
  for (let k = j + 1; k <= Math.min(X.length - 1, j + A.fillBars); k++) { const x = X[k];
    if (x.l <= lim) { Ef = Math.min(lim, x.o); if (x.l <= SL) { const px = Math.min(SL, x.o), r0 = { g: (px - Ef) / (Ef - SL), k: k, why: "SL", mfe: 0 }; return C.mkTrade(r0, Ef, Ef - SL, x.t, dir); }
      const rk = Ef - SL; if (!(rk > 0)) return null; const r = C.simLong(X, k + 1, Ef, SL, TP, k + A.maxBars, "F", a, 0); return r ? C.mkTrade(r, Ef, rk, x.t, dir) : null; }
    if (x.h >= TP) return null; }
  return null; }
function analyze(c, startMs) { const out = { tr: {}, n: {} }; VARS.forEach(v => { out.tr[v.id] = []; out.n[v.id] = 0; });
  [1, -1].forEach(dir => { const X = dir === 1 ? c : C.mirror(c), atr = lib.atrArr(X, CFG.atrN), Z = zonesH4(X), S = setups(X, atr, Z), T = tbsSignals(X, atr, Z), K = crtSignals(X, atr, Z);
    VARS.forEach(v => { let busy = -1; const src = v.m === "TBS" ? T : v.m === "CRT" ? K : S.filter(s => v.m !== "BOX" || s.eql); const L = src.filter(s => (!v.poi || s.poi)).sort((a, b) => a.at - b.at); out.n[v.id] += L.length;
      L.forEach(s => { if (X[s.at].t < startMs || s.at < A.warm || s.at + 1 <= busy) return; const tr = runOrder(X, s, v, atr, dir); if (!tr) return; busy = tr.k; out.tr[v.id].push(tr); }); }); });
  Object.keys(out.tr).forEach(id => out.tr[id].sort((a, b) => a.t - b.t)); return out; }
function selftest() { let ok = 0; const as = (x, m) => { if (!x) throw new Error("FAIL " + m); ok++; console.log("PASS " + m); }; const F = C.flat, n = 500;
  as(VARS.length === 11 && new Set(VARS.map(v => v.id)).size === 11, "11 biến thể, id không trùng");
  const M = C.mirror([{ t: 0, o: 10, h: 12, l: 9, c: 11, v: 5, tb: 3 }]); as(M[0].h === -9 && M[0].l === -12 && M[0].o === -10 && M[0].tb === 2, "nến đối xứng: h/l đảo dấu, taker-buy ↔ taker-sell");
  /* dựng kịch bản LONG: đáy swing 95 tại 100, đỉnh swing 104 tại 110, rơi xuống quét đáy ở 120 (low 93, close 96), rồi tăng vượt 104 ở 124 */
  function scen() { const c = F(n); for (let i = 0; i < n; i++) { c[i].o = c[i].h = c[i].l = c[i].c = 100; c[i].h = 100.5; c[i].l = 99.5; }
    const set = (i, o, h, l, cl) => { c[i].o = o; c[i].h = h; c[i].l = l; c[i].c = cl; };
    set(100, 99, 99.5, 95, 97); for (let i = 101; i <= 104; i++) set(i, 99.5, 100.2, 99, 99.8); set(110, 100, 104, 99.6, 100.5);
    set(120, 99.8, 100, 93, 96.5); set(121, 96.5, 98, 96, 97.5); set(122, 97.5, 99, 97, 98.5); set(123, 98.5, 102, 98, 101.5); set(124, 101.5, 106, 101, 105); set(125, 105, 105.5, 104.4, 105); return c; }
  const c = scen(), atr = new Array(n).fill(2), S = setups(c, atr, null);
  as(S.length === 1 && S[0].i === 120 && S[0].at === 124 && S[0].low === 93 && S[0].ref.v === 104, "quét đáy (120) rồi CHoCH (124) nhận đúng mốc 104");
  as(S[0].fvg && S[0].fvg.lo === 99 && S[0].fvg.hi === 101, "FVG bò hình thành trong nhịp hồi (99–101)");
  as(S[0].legHigh === 106 && S[0].tp >= 100, "chân sóng cao nhất 106; TP lấy đỉnh trước nến quét");
  const sNo = setups(c.map((x, i) => i >= 124 && i <= 135 ? Object.assign({}, x, { o: 102, c: 103.5, h: 103.9, l: 101 }) : x), atr, null); as(sNo.length === 0, "chưa đóng cửa vượt 104 → không có CHoCH");
  const cLL = scen(); cLL[122].l = 92; as(setups(cLL, atr, null).length === 0, "tạo đáy thấp hơn đáy quét trước CHoCH → hủy thiết lập");
  /* vào lệnh */
  const sg = Object.assign({}, S[0], { tp: 115 }); const vF = VARS[1], vT = VARS.find(v => v.m === "OTE" && !v.poi), vB = VARS.find(v => v.m === "BOX" && !v.poi);
  const cN = scen(); for (let i = 126; i < 300; i++) { cN[i].o = cN[i].c = 105; cN[i].h = 105.5; cN[i].l = 104.5; } let tr = runOrder(cN, sg, vF, atr, 1); as(tr === null, "limit 100 không chạm: nến sau CHoCH không hồi xuống 100 → không khớp");
  const c2 = scen(); c2[126] = { t: c2[126].t, o: 105, h: 105.2, l: 99.5, c: 102, v: 1, tb: 1 }; c2[127] = { t: c2[127].t, o: 102, h: 116, l: 101.5, c: 115, v: 1, tb: 1 };
  tr = runOrder(c2, sg, vF, atr, 1); const SL = 93 - 0.2; as(tr && Math.abs(tr.g - (115 - 100) / (100 - SL)) < 1e-9 && tr.why === "TP", "FVG limit khớp ở 100, TP 115 đạt: R = " + (tr && tr.g.toFixed(3)));
  as(tr && tr.t === c2[126].t, "thời điểm lệnh = nến khớp, không phải lúc đặt");
  const sg2 = Object.assign({}, sg, { eql: false }); tr = runOrder(c2, sg2, vT, atr, 1); as(tr === null || tr.t >= c2[126].t, "OTE: nếu có lệnh thì chỉ sau khi đặt (không nhìn trước)");
  const c3 = scen(); c3[126] = { t: c3[126].t, o: 105, h: 105.2, l: 90, c: 91, v: 1, tb: 1 }; tr = runOrder(c3, sg, vF, atr, 1); as(tr && tr.why === "SL" && tr.g < -0.99, "khớp rồi chạm SL cùng nến → tính SL (bảo thủ)");
  const sgB = Object.assign({}, S[0], { tp: 130 }); const c4 = scen(); c4[125] = { t: c4[125].t, o: 105, h: 131, l: 104.6, c: 130.5, v: 1, tb: 1 }; const atr3 = new Array(n).fill(3); tr = runOrder(c4, sgB, vB, atr3, 1); as(tr && tr.why === "TP" && tr.k === 125, "vào thị trường ở mở nến kế, TP đạt");
  as(runOrder(c, Object.assign({}, S[0], { tp: 106 }), vB, atr, 1) === null, "R:R < 2 → bỏ lệnh");
  /* phí */
  as(tr && Math.abs(tr.fee - CFG.cost * 105 / (105 - 92.7)) < 1e-9, "phí = 0,15% · giá / khoảng rủi ro");
  /* đối xứng */
  const rs = C.synth(6000, 4), a1 = analyze(rs, Date.UTC(2023, 0, 5)), allT = []; Object.keys(a1.tr).forEach(id => a1.tr[id].forEach(t => allT.push(t)));
  as(allT.length > 0 && allT.every(t => t.why !== "SL" || t.g <= -0.999 + 1e-9 || t.g < 0) && allT.every(t => isFinite(t.R)), "dữ liệu giả: " + allT.length + " lệnh, mọi lệnh hữu hạn, SL luôn lỗ");
  const cut = rs.slice(0, 4000), a2 = analyze(cut, Date.UTC(2023, 0, 5)), lim = cut[3600].t; let same = true, cnt = 0; Object.keys(a1.tr).forEach(id => { const p = a1.tr[id].filter(t => t.t < lim), q = a2.tr[id].filter(t => t.t < lim); cnt += p.length; if (JSON.stringify(p.map(t => t.t + ":" + t.dir)) !== JSON.stringify(q.map(t => t.t + ":" + t.dir))) same = false; });
  as(same, "không nhìn trước: cắt dữ liệu tương lai không đổi thời điểm/hướng lệnh cũ (" + cnt + " lệnh so sánh)");
  const data = { A: a1, B: analyze(C.synth(6000, 5), Date.UTC(2023, 0, 5)), D: analyze(C.synth(6000, 6), Date.UTC(2023, 0, 5)) }, t0 = Date.UTC(2023, 0, 5), t1 = Date.UTC(2023, 0, 1) + 6000 * MS15, tm = (t0 + t1) / 2, tq = (tm + t1) / 2, R = C.scoreAll(data, VARS, tm, tq);
  as(R.rows.length === 11 && R.rows.every(r => !r.st.n || r.st.n === r.os.n), "chấm điểm 11 biến thể, chỉ dùng nửa sau"); as(/TỔNG/.test(C.report(R, "A", "PREREG-21")), "báo cáo có dòng tổng");
  console.log("\nselftest ict_backtest: " + ok + " kiểm tra OK"); }
if (require.main === module) C.runMain({ name: "ict", analyze: analyze, variants: VARS, label: "Báo cáo backtest A (ICT/TBS/CRT, 15m)", prereg: "PREREG-21", selftest: selftest }).catch(e => { console.error(e); process.exit(1); });
module.exports = { A, VARS, analyze, setups, runOrder };
