"use strict";
/* D2: phân kỳ ẨN (hidden divergence) RSI / CVD trên nến 15m — giá đỉnh thấp hơn nhưng chỉ báo đỉnh cao hơn (SHORT); giá đáy cao hơn nhưng chỉ báo đáy thấp hơn (LONG).
   Tín hiệu tiếp diễn xu hướng cũ. Tùy chọn lọc: EMA9 < EMA21 (SHORT) / EMA9 > EMA21 (LONG) tại nến xác nhận.
   6 tín hiệu × 2 cách thoát (F: TP 1,5R · T: trailing chandelier 3·ATR) = 12 biến thể; chọn 1 biến thể tốt nhất cho MỖI cách thoát ở NỬA ĐẦU, chấm điểm CHỈ ở NỬA SAU.
   Quy tắc khóa: docs/PREREG-20-HIDDEN-DIV.md. Chạy ngoài app (Node ≥18). CHẠY ĐÚNG MỘT LẦN cho kết quả chính thức.
   Dùng: node tools/d2_backtest.js [--coins ...] [--start 2021-12-01] [--end 2026-12-21] [--out d2_result.json] | --selftest | --synthetic */
const fs = require("fs");
const E = require("./e_backtest.js"), lib = E.lib, arg = E.arg, fmt = E.fmt;
const CFG = { k: 5, minGap: 8, maxGap: 60, rsiN: 14, rsiDelta: 1, atrN: 14, slPad: 0.1, minRisk: 0.5, maxRisk: 3, rr: 1.5, maxBarsF: 32, maxBarsT: 96, trailK: 3, emaFast: 9, emaSlow: 21,
  cost: 0.0015, makerCost: 0.0004, nTrials: 34, alpha: 0.05, boot: 10000, warmDays: 30, minClusters: 100, top5: 0.5, minSel: 300 };
const MS15 = 9e5, DAY = 864e5;
function rsiArr(c, n) { const r = new Array(c.length).fill(NaN); let g = 0, l = 0; if (c.length <= n) return r;
  for (let i = 1; i <= n; i++) { const d = c[i].c - c[i - 1].c; if (d > 0) g += d; else l -= d; } g /= n; l /= n; r[n] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
  for (let i = n + 1; i < c.length; i++) { const d = c[i].c - c[i - 1].c; g = (g * (n - 1) + (d > 0 ? d : 0)) / n; l = (l * (n - 1) + (d < 0 ? -d : 0)) / n; r[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); }
  return r; }
function pivots(c, k) { const H = [], L = [], n = c.length;
  for (let i = k; i < n - k; i++) { let hi = true, lo = true;
    for (let j = 1; j <= k; j++) { if (!(c[i].h > c[i - j].h && c[i].h > c[i + j].h)) hi = false; if (!(c[i].l < c[i - j].l && c[i].l < c[i + j].l)) lo = false; if (!hi && !lo) break; }
    if (hi) H.push({ p: i, at: i + k }); if (lo) L.push({ p: i, at: i + k }); }
  return { H: H, L: L }; }

function emaArr(c, n) { const o = new Array(c.length).fill(NaN); if (c.length < n) return o; let s = 0, e, al = 2 / (n + 1); for (let i = 0; i < n; i++) s += c[i].c; e = s / n; o[n - 1] = e; for (let i = n; i < c.length; i++) { e = c[i].c * al + e * (1 - al); o[i] = e; } return o; }
function indicators(c) { const n = c.length, cvd = new Array(n); let s = 0; for (let i = 0; i < n; i++) { if (typeof c[i].tb !== "number") throw new Error("thiếu cột taker-buy"); s += 2 * c[i].tb - c[i].v; cvd[i] = s; }
  return { rsi: rsiArr(c, CFG.rsiN), cvd: cvd, atr: lib.atrArr(c, CFG.atrN), piv: pivots(c, CFG.k), e1: emaArr(c, CFG.emaFast), e2: emaArr(c, CFG.emaSlow) }; }
const SIGS = ["R", "C", "B"], FILTS = ["N", "E"], EXS = ["F", "T"], SN = { R: "RSI", C: "CVD", B: "RSI+CVD" };
function allVariants() { const L = []; SIGS.forEach(g => FILTS.forEach(f => EXS.forEach(x => L.push({ id: "ẩn " + SN[g] + "|" + (f === "E" ? "EMA9/21 thuận hướng" : "không lọc") + "|" + (x === "F" ? "TP 1,5R" : "trailing 3·ATR"), sig: g, filt: f, ex: x, key: g + "|" + f })))); return L; }
function genSignals(c, I) { /* {"R|N":[{at,dir,ext}],...}; at = nến xác nhận (đóng cửa), vào ở mở nến at+1 */
  const out = {}; SIGS.forEach(g => FILTS.forEach(f => out[g + "|" + f] = []));
  [1, -1].forEach(s => { const P = s > 0 ? I.piv.H : I.piv.L, dir = -s, ex = p => s > 0 ? c[p].h : c[p].l;
    for (let q = 1; q < P.length; q++) { const p1 = P[q - 1].p, p2 = P[q].p, at = P[q].at, gap = p2 - p1; if (gap < CFG.minGap || gap > CFG.maxGap || !I.atr[at]) continue;
      if (!(s * (ex(p2) - ex(p1)) < 0)) continue;   /* giá: đỉnh thấp hơn (SHORT) / đáy cao hơn (LONG) */
      const rH = s * (I.rsi[p2] - I.rsi[p1]) >= CFG.rsiDelta, cH = s * (I.cvd[p2] - I.cvd[p1]) > 0, sg = { at: at, dir: dir, ext: ex(p2) };
      const tr = dir === -1 ? I.e1[at] < I.e2[at] : I.e1[at] > I.e2[at], add = g => { out[g + "|N"].push(sg); if (tr) out[g + "|E"].push(sg); };
      if (rH) add("R"); if (cH) add("C"); if (rH && cH) add("B"); } });
  return out; }
function sim(c, i, dir, E0, SL, risk, a, ex) { /* i = nến xác nhận; vào ở mở nến i+1 */
  const mb = ex === "F" ? CFG.maxBarsF : CFG.maxBarsT, TP = E0 + dir * CFG.rr * risk; let stop = SL, best = E0, mfe = 0;
  for (let k = i + 1; k <= Math.min(c.length - 1, i + mb); k++) { const x = c[k];
    if (ex === "F") { const sH = dir === 1 ? x.l <= SL : x.h >= SL, tH = dir === 1 ? x.h >= TP : x.l <= TP; if (sH) return { g: -1, k: k, why: "SL", mfe: mfe }; if (tH) return { g: CFG.rr, k: k, why: "TP", mfe: Math.max(mfe, CFG.rr) }; }
    else if (dir === 1 ? x.l <= stop : x.h >= stop) { const px = dir === 1 ? Math.min(stop, x.o) : Math.max(stop, x.o); return { g: dir * (px - E0) / risk, k: k, why: stop === SL ? "SL" : "TS", mfe: mfe }; }
    mfe = Math.max(mfe, dir * ((dir === 1 ? x.h : x.l) - E0) / risk);
    if (ex === "T") { best = dir === 1 ? Math.max(best, x.h) : Math.min(best, x.l); const ns = best - dir * CFG.trailK * a; if (dir === 1 ? ns > stop : ns < stop) stop = ns; }
    if (k === i + mb) return { g: dir * (x.c - E0) / risk, k: k, why: "T", mfe: mfe }; }
  return null; }
function analyze(c, startMs, Iopt) { const I = Iopt || indicators(c), G = genSignals(c, I), out = { tr: {}, n: {} };
  allVariants().forEach(v => { let busy = -1; const L = []; out.n[v.id] = G[v.key].length;
    G[v.key].slice().sort((x, y) => x.at - y.at).forEach(sg => { if (c[sg.at].t < startMs || sg.at + 1 >= c.length || sg.at < 300 || sg.at + 1 <= busy) return; const a = I.atr[sg.at]; if (!a) return;
      const E0 = c[sg.at + 1].o, SL = sg.ext - sg.dir * CFG.slPad * a, risk = sg.dir * (E0 - SL); if (!(risk > 0) || risk < CFG.minRisk * a || risk > CFG.maxRisk * a) return;
      const r = sim(c, sg.at, sg.dir, E0, SL, risk, a, v.ex); if (!r) return; busy = r.k; const fee = CFG.cost * E0 / risk;
      L.push({ g: r.g, R: r.g - fee, Rm: r.g - CFG.makerCost * E0 / risk, fee: fee, tp: r.g - fee > 0 ? 1 : 0, t: c[sg.at + 1].t, dir: sg.dir, why: r.why, mfe: r.mfe, risk: risk / E0 }); });
    out.tr[v.id] = L; });
  return out; }
function cboot(trs, al) { const cl = {}; trs.forEach(t => { const k = t.dir + "|" + Math.floor(t.t / DAY); (cl[k] = cl[k] || { s: 0, n: 0 }); cl[k].s += t.R; cl[k].n++; });
  const cs = Object.values(cl), r = E.rng(777), ms = []; if (!cs.length) return { lo: NaN, hi: NaN };
  for (let b = 0; b < CFG.boot; b++) { let s = 0, m = 0; for (let k = 0; k < cs.length; k++) { const q = cs[Math.floor(r() * cs.length)]; s += q.s; m += q.n; } ms.push(s / m); }
  ms.sort((a, b) => a - b); return { lo: ms[Math.floor(al * CFG.boot)], hi: ms[Math.min(CFG.boot - 1, Math.floor((1 - al) * CFG.boot))] }; }
function top5share(trs) { const p = trs.filter(t => t.R > 0).map(t => t.R).sort((a, b) => b - a), tot = p.reduce((a, b) => a + b, 0); return tot > 0 ? p.slice(0, 5).reduce((a, b) => a + b, 0) / tot : NaN; }
function judge(s) { return !!(s.n && s.clusters >= CFG.minClusters && s.lo > 0 && s.halves[0].e > 0 && s.halves[1].e > 0 && s.coins >= 10 && s.coinsPos / s.coins >= 0.6 && s.top5 <= CFG.top5); }
const mean = a => a.length ? a.reduce((x, t) => x + t, 0) / a.length : NaN, qtl = (a, p) => { if (!a.length) return NaN; const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
function describe(l) { const n = l.length, w = l.filter(t => t.R > 0).map(t => t.R), why = {}; l.forEach(t => why[t.why] = (why[t.why] || 0) + 1); const fm = l.map(t => t.mfe), sh = x => n ? (why[x] || 0) / n : 0;
  return { n: n, win: n ? w.length / n : NaN, gross: mean(l.map(t => t.g)), eMaker: mean(l.map(t => t.Rm)), feeR: mean(l.map(t => t.fee)), riskPct: mean(l.map(t => t.risk)) * 100, winAvg: mean(w), winMax: w.length ? Math.max.apply(0, w) : NaN, winP90: qtl(w, 0.9),
    tp: sh("TP"), sl: sh("SL"), ts: sh("TS"), tm: sh("T"), mfe1: n ? fm.filter(x => x >= 1).length / n : NaN, mfe2: n ? fm.filter(x => x >= 2).length / n : NaN, mfe3: n ? fm.filter(x => x >= 3).length / n : NaN }; }
function runAll(data, tm, tq, t0, t1) { const coins = Object.keys(data), V = allVariants(), al = CFG.alpha / CFG.nTrials / 2, rows = [];
  V.forEach(v => { const l = []; coins.forEach((sy, si) => data[sy].tr[v.id].forEach(t => l.push(Object.assign({}, t, { sy: sy, si: si, h: t.t < tq ? 0 : 1, half: t.t < tm ? 0 : 1 })))); l.sort((a, b) => a.t - b.t);
    const is = l.filter(t => t.half === 0), os = l.filter(t => t.half === 1); rows.push({ v: v, l: l, isN: is.length, isE: mean(is.map(t => t.R)), osN: os.length, osE: mean(os.map(t => t.R)) }); });
  const sel = {}; EXS.forEach(x => { const c = rows.filter(r => r.v.ex === x && r.isN >= CFG.minSel).sort((a, b) => b.isE - a.isE)[0]; if (c) sel[x] = c; });
  const res = {}; Object.keys(sel).forEach(x => { const r = sel[x], os = r.l.filter(t => t.half === 1), st = E.stats(os, al); if (st.n) { const cb = cboot(os, al); st.lo = cb.lo; st.hi = cb.hi; st.top5 = top5share(os); } res[x] = { id: r.v.id, isN: r.isN, isE: r.isE, st: st, os: describe(os) }; });
  return { rows: rows, sel: res, coins: coins }; }
const P = x => (x * 100).toFixed(0) + "%";
function report(R) { const L = ["== MÀN SÀNG (nửa đầu, chỉ để chọn; KHÔNG phải kết luận) ==", "Biến thể | n nửa đầu | E(R) nửa đầu | n nửa sau | E(R) nửa sau (chỉ tham khảo)"];
  R.rows.slice().sort((a, b) => (b.isE || -9) - (a.isE || -9)).forEach(x => L.push(x.v.id + " | " + x.isN + " | " + fmt(x.isE) + "R | " + x.osN + " | " + fmt(x.osE) + "R"));
  L.push("", "== KẾT QUẢ CHÍNH THỨC (nửa sau, biến thể chọn ở nửa đầu; N_trials = " + CFG.nTrials + ") ==");
  Object.keys(R.sel).forEach(x => { const r = R.sel[x], s = r.st, o = r.os; L.push("", "Cách thoát " + x + " → " + r.id + " (nửa đầu " + r.isN + " lệnh, E " + fmt(r.isE) + "R)");
    if (!s.n) { L.push("   nửa sau: 0 lệnh"); return; }
    L.push("   nửa sau: " + s.n + " lệnh | " + s.clusters + " cụm | win " + P(s.win) + " | E(R) sau phí " + fmt(s.e) + "R | CI cụm [" + fmt(s.lo) + ", " + fmt(s.hi) + "] | hai phần tư " + fmt(s.halves[0].e) + " (" + s.halves[0].n + "), " + fmt(s.halves[1].e) + " (" + s.halves[1].n + ") | mã dương " + s.coinsPos + "/" + s.coins + " | top-5 " + P(s.top5));
    L.push("   theo PREREG-20: " + (judge(s) ? "ĐẠT" : "KHÔNG ĐẠT") + " [≥100 cụm: " + (s.clusters >= CFG.minClusters) + ", cận dưới CI>0: " + (s.lo > 0) + ", hai phần tư dương: " + (s.halves[0].e > 0 && s.halves[1].e > 0) + ", ≥10 mã & ≥60% dương: " + (s.coins >= 10 && s.coinsPos / s.coins >= 0.6) + ", top-5 ≤50%: " + (s.top5 <= CFG.top5) + "]");
    L.push("   LỆNH: rủi ro TB " + o.riskPct.toFixed(2) + "% giá | phí TB " + fmt(o.feeR) + "R | kết thúc TP " + P(o.tp) + " · SL " + P(o.sl) + " · trailing " + P(o.ts) + " · hết giờ " + P(o.tm));
    L.push("   TRƯỚC PHÍ " + fmt(o.gross) + "R · sau phí taker " + fmt(s.e) + "R · sau phí maker " + fmt(o.eMaker) + "R | ĐI XA: ≥1R " + P(o.mfe1) + " · ≥2R " + P(o.mfe2) + " · ≥3R " + P(o.mfe3) + " | lệnh thắng TB " + fmt(o.winAvg) + "R, p90 " + fmt(o.winP90) + "R, xa nhất " + fmt(o.winMax) + "R"); });
  if (!Object.keys(R.sel).length) L.push("Không biến thể nào đủ " + CFG.minSel + " lệnh ở nửa đầu."); return L.join("\n"); }
/* ===== kiểm thử ===== */
function flat(n, T0) { T0 = T0 || Date.UTC(2023, 0, 1); const a = []; for (let i = 0; i < n; i++) a.push({ t: T0 + i * MS15, o: 100, h: 101, l: 99, c: 100, v: 10, tb: 5 }); return a; }
function rw(n, seed) { let px = 100; const rr = E.rng(seed), a = []; for (let i = 0; i < n; i++) { const o = px; px = Math.max(1, px * (1 + (rr() - .5) * .008)); a.push({ t: Date.UTC(2023, 0, 1) + i * MS15, o: o, h: Math.max(o, px) * (1 + rr() * .002), l: Math.min(o, px) * (1 - rr() * .002), c: px, v: 100, tb: 30 + rr() * 40 }); } return a; }
function selftest() { let ok = 0; const as = (x, m) => { if (!x) throw new Error("FAIL " + m); ok++; console.log("PASS " + m); };
  let cc = []; for (let i = 0; i < 40; i++) cc.push({ c: 100 + i }); as(rsiArr(cc, 14)[30] === 100, "RSI = 100 khi chỉ tăng");
  const rs = rw(6000, 4), pv = pivots(rs, 5); as(pv.H.length > 300 && pv.H.every(q => q.at === q.p + 5), "pivot đỉnh xác nhận đúng sau 5 nến");
  as(JSON.stringify(pv.H.filter(q => q.at < 3990)) === JSON.stringify(pivots(rs.slice(0, 4000), 5).H.filter(q => q.at < 3990)), "pivot không đổi khi cắt dữ liệu tương lai");
  const ea = emaArr([{ c: 1 }, { c: 2 }, { c: 3 }, { c: 4 }], 2); as(Math.abs(ea[1] - 1.5) < 1e-12 && Math.abs(ea[2] - (3 * 2 / 3 + 1.5 / 3)) < 1e-12, "EMA khởi tạo bằng SMA rồi làm mịn");
  as(allVariants().length === 12 && new Set(allVariants().map(v => v.id)).size === 12, "12 biến thể, id không trùng");
  const n = 400; function mkc(Hs, Ls) { const cl = flat(n); (Hs || []).forEach(h => { cl[h[0]].h = h[1]; }); (Ls || []).forEach(h => { cl[h[0]].l = h[1]; }); return cl; }
  function mkI(Hp, Lp, rsiV, cvdV, f, sl) { const r = new Array(n).fill(50), cv = new Array(n).fill(0); Object.keys(rsiV).forEach(k => r[k] = rsiV[k]); Object.keys(cvdV).forEach(k => { for (let j = +k; j < n; j++) cv[j] = cvdV[k]; });
    return { rsi: r, cvd: cv, atr: new Array(n).fill(2), piv: { H: Hp.map(p => ({ p: p, at: p + 5 })), L: Lp.map(p => ({ p: p, at: p + 5 })) }, e1: new Array(n).fill(f || 1), e2: new Array(n).fill(sl || 2) }; }
  let cl = mkc([[100, 105], [120, 104]]), I = mkI([100, 120], [], { 100: 60, 120: 70 }, { 100: 50, 120: 60 }), G = genSignals(cl, I);
  as(G["R|N"].length === 1 && G["C|N"].length === 1 && G["B|N"].length === 1 && G["R|N"][0].at === 125 && G["R|N"][0].dir === -1, "đỉnh thấp hơn + RSI/CVD đỉnh cao hơn → phân kỳ ẩn giảm: SHORT ở nến xác nhận");
  as(G["R|E"].length === 1, "EMA9 < EMA21 → qua bộ lọc thuận hướng cho SHORT"); G = genSignals(cl, mkI([100, 120], [], { 100: 60, 120: 70 }, { 100: 50, 120: 60 }, 3, 2)); as(G["R|N"].length === 1 && G["R|E"].length === 0, "EMA9 > EMA21 → SHORT bị bộ lọc loại");
  G = genSignals(cl, mkI([100, 120], [], { 100: 60, 120: 70 }, { 100: 50, 120: 40 })); as(G["R|N"].length === 1 && G["C|N"].length === 0 && G["B|N"].length === 0, "CVD không cao hơn → chỉ có tín hiệu RSI");
  cl = mkc([[100, 105], [120, 106]]); G = genSignals(cl, mkI([100, 120], [], { 100: 60, 120: 70 }, { 100: 50, 120: 60 })); as(Object.keys(G).every(k => G[k].length === 0), "giá đỉnh CAO hơn (phân kỳ thường) → KHÔNG tính là ẩn");
  cl = mkc([[100, 105], [120, 104]]); G = genSignals(cl, mkI([100, 120], [], { 100: 70, 120: 60 }, { 100: 50, 120: 20 })); as(Object.keys(G).every(k => G[k].length === 0), "giá đỉnh thấp hơn nhưng chỉ báo cũng thấp hơn → không có tín hiệu");
  cl = mkc([], [[100, 95], [120, 96]]); G = genSignals(cl, mkI([], [100, 120], { 100: 40, 120: 30 }, { 100: 50, 120: 20 }, 3, 2)); as(G["B|N"].length === 1 && G["B|N"][0].dir === 1 && G["B|E"].length === 1, "đáy cao hơn + chỉ báo đáy thấp hơn → phân kỳ ẩn tăng: LONG (EMA9>EMA21 thuận hướng)");
  /* mô phỏng */
  const at = 150, sc = flat(400); sc[at + 1] = { t: sc[at + 1].t, o: 100, h: 100.5, l: 98.5, c: 99, v: 1, tb: 1 }; sc[at + 2] = { t: sc[at + 2].t, o: 99, h: 99.5, l: 95.4, c: 96, v: 1, tb: 1 };
  let r1 = sim(sc, at, -1, 100, 103, 3, 2, "F"); as(r1 && r1.g === 1.5 && r1.why === "TP" && r1.k === at + 2, "F: SHORT chạm TP 1,5R");
  const sc2 = flat(400); sc2[at + 1] = { t: sc2[at + 1].t, o: 100, h: 103.5, l: 95, c: 97, v: 1, tb: 1 }; as(sim(sc2, at, -1, 100, 103, 3, 2, "F").g === -1, "F: cùng nến chạm SL và TP tính SL");
  const st = flat(400); for (let k = 1; k <= 6; k++) st[at + k] = { t: st[at + k].t, o: 100 - 2 * (k - 1), h: 100 - 2 * (k - 1) + 0.5, l: 100 - 2 * k, c: 100 - 2 * k, v: 1, tb: 1 };
  st[at + 7] = { t: st[at + 7].t, o: 88, h: 95, l: 87.5, c: 94, v: 1, tb: 1 }; r1 = sim(st, at, -1, 100, 103, 3, 2, "T"); as(r1.why === "TS" && r1.g > 1 && r1.k === at + 7, "T: trailing dời theo giá rồi thoát ở dừng (+" + r1.g.toFixed(2) + "R)");
  const sg = flat(400); sg[at + 1] = { t: sg[at + 1].t, o: 110, h: 111, l: 109, c: 110, v: 1, tb: 1 }; r1 = sim(sg, at, -1, 100, 103, 3, 2, "T"); as(r1.g < -1 && r1.why === "SL", "T: gap qua SL thoát ở giá mở cửa (xấu hơn −1R)");
  /* analyze: SL, rủi ro, phí */
  function mkA(h2, extra) { const aa = flat(500); aa[380].h = 105; aa[395].h = h2; Object.keys(extra || {}).forEach(k => aa[k] = Object.assign({}, aa[k], extra[k])); const IA = mkI0(); return { aa: aa, IA: IA }; }
  function mkI0() { const m = 500, r = new Array(m).fill(50), cv = new Array(m).fill(0); r[380] = 60; r[395] = 70; for (let j = 380; j < m; j++) cv[j] = 10; for (let j = 395; j < m; j++) cv[j] = 20; return { rsi: r, cvd: cv, atr: new Array(m).fill(2), piv: { H: [{ p: 380, at: 385 }, { p: 395, at: 400 }], L: [] }, e1: new Array(m).fill(1), e2: new Array(m).fill(2) }; }
  let M = mkA(104), AN = analyze(M.aa, 0, M.IA), vF = allVariants().find(v => v.sig === "R" && v.filt === "N" && v.ex === "F").id; as(AN.tr[vF].length === 1 && AN.tr[vF][0].dir === -1, "analyze: lệnh SHORT từ phân kỳ ẩn được mở");
  M = mkA(104, { 405: { l: 90, c: 91 } }); AN = analyze(M.aa, 0, M.IA); as(Math.abs(AN.tr[vF][0].g - 1.5) < 1e-9 && Math.abs(AN.tr[vF][0].R - (1.5 - CFG.cost * 100 / 4.2)) < 1e-9, "SL = cực trị pivot + 0,1·ATR (4,2), TP 1,5R trừ phí đúng");
  M = mkA(104.0001); AN = analyze(M.aa, 0, M.IA); as(AN.tr[vF].length === 1, "rủi ro trong khoảng cho phép");
  const a = analyze(rs, Date.UTC(2023, 0, 5)); const allT = []; Object.keys(a.tr).forEach(id => a.tr[id].forEach(t => allT.push(Object.assign({ id: id }, t))));
  as(allT.length > 100 && allT.every(t => t.why !== "SL" || t.g <= -1 + 1e-9 || /trailing/.test(t.id)) && allT.filter(t => /TP 1,5R/.test(t.id)).every(t => t.why !== "TP" || Math.abs(t.g - 1.5) < 1e-9), "bất biến trên dữ liệu giả (" + allT.length + " lệnh)");
  const cut = rw(6000, 4).slice(0, 4000), ac = analyze(cut, Date.UTC(2023, 0, 5)), id0 = allVariants()[0].id, lim = cut[3700].t; as(a.tr[id0].filter(t => t.t < lim).length > 3 && JSON.stringify(a.tr[id0].filter(t => t.t < lim)) === JSON.stringify(ac.tr[id0].filter(t => t.t < lim)), "không nhìn trước: cắt dữ liệu tương lai không đổi lệnh cũ");
  const data = { A: a, B: analyze(rw(6000, 5), Date.UTC(2023, 0, 5)), C: analyze(rw(6000, 6), Date.UTC(2023, 0, 5)) }, t0 = Date.UTC(2023, 0, 5), t1 = Date.UTC(2023, 0, 1) + 6000 * MS15, tm = (t0 + t1) / 2, tq = (tm + t1) / 2, ms0 = CFG.minSel; CFG.minSel = 5;
  const rv = runAll(data, tm, tq, t0, t1); CFG.minSel = ms0; as(rv.rows.length === 12 && Object.keys(rv.sel).length >= 1, "runAll: 12 biến thể, mỗi cách thoát chọn 1");
  Object.keys(rv.sel).forEach(x => { const r = rv.sel[x]; as(r.st.n === rv.rows.find(q => q.v.id === r.id).osN, "kết quả chính thức chỉ gồm nửa sau (" + x + ")"); });
  as(/TRƯỚC PHÍ/.test(report(rv)), "báo cáo có E trước phí / maker / đi xa");
  console.log("\nselftest d2_backtest: " + ok + " kiểm tra OK"); }
async function main() { if (arg("selftest", false)) return selftest();
  const out = arg("out", "d2_result.json"), start = arg("start", "2021-12-01"), end = arg("end", "2026-12-21"), meta = { start: start, end: end }, data = {};
  const coins = String(arg("coins", "BTC,ETH,SOL,BNB,XRP,DOGE,ADA,AVAX,LINK,LTC")).split(",").map(s => s.trim().toUpperCase()), t0 = Date.parse(start + "T00:00:00Z"), t1 = Date.parse(end + "T00:00:00Z") + DAY, tm = (t0 + t1) / 2, tq = (tm + t1) / 2;
  if (arg("synthetic", false)) { ["GIẢ1", "GIẢ2", "GIẢ3"].forEach((sy, k) => { data[sy] = analyze(rw(96 * 1700, 30 + k), Date.UTC(2023, 0, 1) + 30 * DAY); }); }
  else { const ws = new Date(t0 - CFG.warmDays * DAY).toISOString().slice(0, 10);
    for (const sy of coins) { const sym = sy + "USDT"; process.stdout.write("Tải " + sym + " 15m… "); const c = await E.loadKlines(sym, ws, end, "15m"); console.log(c.length + " nến"); if (c.length < 50000) { console.log("  BỎ " + sym + ": thiếu dữ liệu"); continue; } data[sy] = analyze(c, t0); console.log("  xong " + sym + " | tín hiệu " + Object.keys(data[sy].n).length + " biến thể, lệnh ví dụ: " + Object.keys(data[sy].tr).slice(0, 2).map(k => data[sy].tr[k].length).join("/")); } }
  meta.coins = Object.keys(data); const R = runAll(data, tm, tq, t0, t1), txt = report(R); console.log("\n" + txt);
  fs.writeFileSync(out, JSON.stringify({ when: new Date().toISOString(), title: "Báo cáo backtest D2 (phân kỳ ẩn RSI/CVD, 15m)", core: lib.__HASH, cfg: CFG, meta: meta, screen: R.rows.map(x => ({ id: x.v.id, isN: x.isN, isE: x.isE, osN: x.osN, osE: x.osE })), sel: R.sel }, null, 1)); console.log("\nĐã ghi " + out + " (mã băm lõi " + lib.__HASH + ")"); }
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
module.exports = { CFG, analyze, genSignals, indicators, runAll, judge, allVariants };
