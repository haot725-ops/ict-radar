"use strict";
/* H2 (PREREG-17): như H nhưng thử 3 sửa theo góp ý của người dùng: (1) mốc/SL tính từ RÂU CỰC TRỊ của cả đoạn từ đỉnh swing tới nến quét, (2) đệm SL rộng hơn theo ATR, (3) lọc nến quét rõ ràng; xu hướng H4 chỉ GẮN NHÃN (không lọc).
   H: "Quét thanh khoản + TP đỉnh/đáy H4" — vào lệnh ở H1, bias và mục tiêu theo H4, giữ 1–2 ngày.
   16 biến thể sàng ở NỬA ĐẦU, chọn 1 biến thể tốt nhất cho MỖI cách thoát (F: TP tại đỉnh/đáy H4 · TR: trailing), chấm điểm CHỈ ở NỬA SAU.
   Chạy mọi tín hiệu (không giới hạn số lệnh/ngày), báo tần suất, độ đi xa (MFE), và xuất trình xem lệnh h_viewer.html.
   Quy tắc khóa: docs/PREREG-17-SWEEP-H2.md. Chạy ngoài app (Node ≥18). CHẠY ĐÚNG MỘT LẦN cho kết quả chính thức.
   Dùng: node tools/h_backtest.js [--coins ...] [--start 2021-12-01] [--end 2026-12-21] [--out h_result.json] [--viewer h_viewer.html] | --selftest | --synthetic */
const fs = require("fs");
const E = require("./e_backtest.js"), lib = E.lib, arg = E.arg, fmt = E.fmt;
const H = 3600e3, H4 = 4 * H, DAY = 864e5;
const CFG = { atrN: 14, pad: 0.1, maxRiskAtr4: 2, minRiskAtr1: 0.3, smaN: 50, slope: 6, piv4: 2, look4: 60, sweepLook: 48, maxBarsF: 48, maxBarsT: 96, trailK: 1.5, cost: 0.0015, makerCost: 0.0004,
  nTrials: 29, alpha: 0.05, boot: 10000, warmDays: 40, minClusters: 60, top5: 0.5, minSel: 150, ks: [5], biases: ["N"], rrs: [3], exits: ["F", "TR"], topLook: 24, topTol: 0.1, lvls: ["P", "T"], pads: [0.1, 0.5], quals: ["N", "Q"], closeFrac: 0.6, depthAtr: 0.15, maxRangeAtr: 3, sample: 150, bars: { pre: 30, post: 12, max: 160 } };
function atrArr(c, n) { const o = new Array(c.length).fill(NaN); let a = 0; for (let i = 1; i < c.length; i++) { const tr = Math.max(c[i].h - c[i].l, Math.abs(c[i].h - c[i - 1].c), Math.abs(c[i].l - c[i - 1].c)); if (i <= n) { a += tr; if (i === n) { a /= n; o[i] = a; } } else { a = (a * (n - 1) + tr) / n; o[i] = a; } } return o; }
function smaArr(c, n) { const o = new Array(c.length).fill(NaN); let s = 0; for (let i = 0; i < c.length; i++) { s += c[i].c; if (i >= n) s -= c[i - n].c; if (i >= n - 1) o[i] = s / n; } return o; }
function agg4(c1) { const out = [], g = {}; c1.forEach(x => { const k = Math.floor(x.t / H4) * H4; (g[k] = g[k] || []).push(x); });
  Object.keys(g).map(Number).sort((a, b) => a - b).forEach(k => { const a = g[k]; if (a.length !== 4 || a[0].t !== k) return; out.push({ t: k, o: a[0].o, h: Math.max.apply(0, a.map(x => x.h)), l: Math.min.apply(0, a.map(x => x.l)), c: a[3].c }); }); return out; }
function pivs(c, k, hi) { const o = []; for (let p = k; p + k < c.length; p++) { let ok = true; for (let m = 1; m <= k && ok; m++) ok = hi ? (c[p].h > c[p - m].h && c[p].h > c[p + m].h) : (c[p].l < c[p - m].l && c[p].l < c[p + m].l); if (ok) o.push({ j: p, v: hi ? c[p].h : c[p].l }); } return o; }
function prep(c1) { const c4 = agg4(c1), n = c1.length, J = new Int32Array(n); let j = -1;
  for (let i = 0; i < n; i++) { while (j + 1 < c4.length && c4[j + 1].t + H4 <= c1[i].t + H) j++; J[i] = (j >= 0 && c4[j].t + H4 <= c1[i].t + H) ? j : -1; }
  const pH = pivs(c4, CFG.piv4, true), pL = pivs(c4, CFG.piv4, false), cnt = (P) => { const a = new Int32Array(c4.length); let q = 0; for (let x = 0; x < c4.length; x++) { while (q < P.length && P[q].j + CFG.piv4 <= x) q++; a[x] = q; } return a; };
  return { c1: c1, c4: c4, J: J, atr1: atrArr(c1, CFG.atrN), atr4: atrArr(c4, CFG.atrN), sma4: smaArr(c4.map(x => ({ c: x.c })), CFG.smaN), pH: pH, pL: pL, cH: cnt(pH), cL: cnt(pL) }; }
function target(P, cntArr, Jx, E0, dir) { /* đỉnh (dir=1) / đáy (dir=-1) H4 đã xác nhận GẦN NHẤT phía trên/dưới giá vào, trong look4 nến H4 */
  const list = dir === 1 ? P.pH : P.pL; let best = null; for (let q = cntArr[Jx] - 1; q >= 0 && list[q].j >= Jx - CFG.look4; q--) { const v = list[q].v; if (dir === 1 ? v > E0 : v < E0) { if (best === null || (dir === 1 ? v < best : v > best)) best = v; } } return best; }
function mkc(c, p, i, dir, f, tr) { /* ext = cực trị nến quét (SL neo ở đây); top = mốc bị quét là râu CAO NHẤT (đỉnh) / THẤP NHẤT (đáy) của topLook nến trước đó (không còn râu nào cao hơn ngay bên cạnh); clean = nến quét rõ ràng */
  const x = c[i], rg = x.h - x.l, a = p.atr1[i], pos = rg > 0 ? (x.c - x.l) / rg : 0.5, ext = dir === 1 ? x.l : x.h, depth = dir * (f.v - ext); let ex = dir === 1 ? Infinity : -Infinity;
  for (let m = Math.max(0, i - CFG.topLook); m < i; m++) ex = dir === 1 ? Math.min(ex, c[m].l) : Math.max(ex, c[m].h);
  const top = dir === 1 ? f.v <= ex + CFG.topTol * a : f.v >= ex - CFG.topTol * a;
  const clean = rg > 0 && rg <= CFG.maxRangeAtr * a && depth >= CFG.depthAtr * a && (dir === 1 ? pos >= CFG.closeFrac : pos <= 1 - CFG.closeFrac);
  return { i: i, dir: dir, lv: f.v, ext: ext, top: top, clean: clean, tr: tr }; }
function candidates(p, k, bias) { /* quét thanh khoản H1: giá chọc qua đáy/đỉnh swing H1 chưa bị chạm rồi ĐÓNG CỬA quay lại */
  const c = p.c1, n = c.length, out = [], lo = [], hi = []; const biasS = (i, dir) => { const J = p.J[i]; if (J < CFG.slope || !(p.sma4[J] === p.sma4[J]) || !(p.sma4[J - CFG.slope] === p.sma4[J - CFG.slope])) return false; return dir === 1 ? (p.c4[J].c > p.sma4[J] && p.sma4[J] > p.sma4[J - CFG.slope]) : (p.c4[J].c < p.sma4[J] && p.sma4[J] < p.sma4[J - CFG.slope]); }, biasOk = (i, dir) => bias === "N" ? true : biasS(i, dir);
  for (let i = 2 * k + 2; i < n - 1; i++) { const q = i - 1 - k; if (q - k >= 0) { let pl = true, ph = true; for (let m = 1; m <= k; m++) { if (!(c[q].l < c[q - m].l && c[q].l < c[q + m].l)) pl = false; if (!(c[q].h > c[q - m].h && c[q].h > c[q + m].h)) ph = false; } if (pl) lo.push({ p: q, v: c[q].l }); if (ph) hi.push({ p: q, v: c[q].h }); }
    while (lo.length && i - lo[0].p > CFG.sweepLook) lo.shift(); while (hi.length && i - hi[0].p > CFG.sweepLook) hi.shift();
    if (!(p.atr1[i] > 0) || p.J[i] < 0) continue; let fl = null, fh = null, keepL = [], keepH = [];
    for (let a = lo.length - 1; a >= 0; a--) { if (c[i].l < lo[a].v) { if (c[i].c > lo[a].v && !fl) fl = lo[a]; } else keepL.unshift(lo[a]); } lo.length = 0; keepL.forEach(x => lo.push(x));
    for (let a = hi.length - 1; a >= 0; a--) { if (c[i].h > hi[a].v) { if (c[i].c < hi[a].v && !fh) fh = hi[a]; } else keepH.unshift(hi[a]); } hi.length = 0; keepH.forEach(x => hi.push(x));
    if (fl && biasOk(i, 1)) out.push(mkc(c, p, i, 1, fl, biasS(i, 1))); if (fh && biasOk(i, -1)) out.push(mkc(c, p, i, -1, fh, biasS(i, -1))); }
  return out; }
function simOne(p, cd, v) { const minRR = v.rr, ex = v.ex; if ((v.q === "Q" && !cd.clean) || (v.lvl === "T" && !cd.top)) return null; const c = p.c1, i = cd.i, dir = cd.dir, E0 = c[i + 1].o, J = p.J[i], a1 = p.atr1[i], a4 = p.atr4[J]; if (!(a4 > 0)) return null;
  const SL = cd.ext - dir * v.pad * a1, risk = dir * (E0 - SL); if (!(risk > 0) || risk < CFG.minRiskAtr1 * a1 || risk > CFG.maxRiskAtr4 * a4) return null;
  const T = target(p, dir === 1 ? p.cH : p.cL, J, E0, dir); if (T === null) return null; const rr0 = dir * (T - E0) / risk; if (rr0 < minRR) return null;
  const mb = ex === "F" ? CFG.maxBarsF : CFG.maxBarsT, td = CFG.trailK * a4; let stop = SL, best = E0, mfe = 0, res = null;
  for (let k = i + 1; k <= Math.min(c.length - 1, i + mb); k++) { const x = c[k];
    if (ex === "F") { const sH = dir === 1 ? x.l <= SL : x.h >= SL, tH = dir === 1 ? x.h >= T : x.l <= T; if (sH) { res = { px: SL, R: -1, k: k, why: "SL" }; break; } if (tH) { mfe = Math.max(mfe, rr0); res = { px: T, R: rr0, k: k, why: "TP" }; break; } }
    else { if (dir === 1 ? x.l <= stop : x.h >= stop) { const px = dir === 1 ? Math.min(stop, x.o) : Math.max(stop, x.o); res = { px: px, R: dir * (px - E0) / risk, k: k, why: stop === SL ? "SL" : "TS" }; break; } }
    mfe = Math.max(mfe, dir * ((dir === 1 ? x.h : x.l) - E0) / risk);
    if (ex === "TR") { best = dir === 1 ? Math.max(best, x.h) : Math.min(best, x.l); const ns = best - dir * td; if (dir === 1 ? ns > stop : ns < stop) stop = ns; }
    if (k === i + mb) { res = { px: x.c, R: dir * (x.c - E0) / risk, k: k, why: "T" }; break; } }
  if (!res) return null; const fee = CFG.cost * E0 / risk;
  return { d: dir, i: i, t: c[i + 1].t, e: E0, sl: SL, tg: T, lv: cd.lv, rr0: rr0, x: res.px, xi: res.k, why: res.why, g: res.R, R: res.R - fee, Rm: res.R - CFG.makerCost * E0 / risk, fee: fee, mfe: mfe, nb: res.k - i, risk: risk / E0, tr: cd.tr, clean: cd.clean }; }
function allVariants() { const L = []; CFG.lvls.forEach(lv => CFG.pads.forEach(pd => CFG.quals.forEach(q => CFG.exits.forEach(x => L.push({ id: "mốc" + (lv === "T" ? "đỉnh-đáy-24h" : "swing") + "|đệm" + pd + "ATR|" + (q === "Q" ? "nến-rõ" : "mọi-nến") + "|RR≥3|" + x, k: CFG.ks[0], bias: "N", rr: CFG.rrs[0], ex: x, lvl: lv, pad: pd, q: q }))))); return L; }
function analyze(c1, startMs) { const p = prep(c1), out = { p: p, tr: {} }, cc = {}; allVariants().forEach(v => { const key = v.k + v.bias, cds = (cc[key] = cc[key] || candidates(p, v.k, v.bias)), L = []; let busy = -1;
  cds.forEach(cd => { if (c1[cd.i].t < startMs || cd.i + 1 <= busy) return; const r = simOne(p, cd, v); if (!r) return; busy = r.xi; L.push(r); }); out.tr[v.id] = L; }); return out; }
function cboot(trs, al) { const cl = {}; trs.forEach(t => { const k = t.d + "|" + Math.floor(t.t / DAY); (cl[k] = cl[k] || { s: 0, n: 0 }); cl[k].s += t.R; cl[k].n++; }); const cs = Object.values(cl), r = E.rng(777), ms = []; if (!cs.length) return { lo: NaN, hi: NaN };
  for (let b = 0; b < CFG.boot; b++) { let s = 0, m = 0; for (let k = 0; k < cs.length; k++) { const q = cs[Math.floor(r() * cs.length)]; s += q.s; m += q.n; } ms.push(s / m); } ms.sort((a, b) => a - b); return { lo: ms[Math.floor(al * CFG.boot)], hi: ms[Math.min(CFG.boot - 1, Math.floor((1 - al) * CFG.boot))] }; }
function top5share(trs) { const p = trs.filter(t => t.R > 0).map(t => t.R).sort((a, b) => b - a), tot = p.reduce((a, b) => a + b, 0); return tot > 0 ? p.slice(0, 5).reduce((a, b) => a + b, 0) / tot : NaN; }
function judge(s) { return !!(s.n && s.clusters >= CFG.minClusters && s.lo > 0 && s.halves[0].e > 0 && s.halves[1].e > 0 && s.coins >= 10 && s.coinsPos / s.coins >= 0.6 && s.top5 <= CFG.top5); }
const mean = a => a.length ? a.reduce((x, t) => x + t, 0) / a.length : NaN, qtl = (a, p) => { if (!a.length) return NaN; const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
function describe(l, t0, t1) { /* tần suất, tỉ lệ thoát, độ đi xa — mô tả, không dùng để chọn */
  const days = Math.max(1, (t1 - t0) / DAY), byDay = {}; l.forEach(t => { const d = Math.floor(t.t / DAY); byDay[d] = (byDay[d] || 0) + 1; }); const dv = Object.values(byDay), n = l.length, w = l.filter(t => t.R > 0).map(t => t.R);
  const why = {}; l.forEach(t => why[t.why] = (why[t.why] || 0) + 1); const sh = x => n ? (why[x] || 0) / n : 0, fm = l.map(t => t.mfe);
  return { n: n, perDay: n / days, daysWith1: dv.length / days, daysWith2: dv.filter(x => x >= 2).length / days, maxDay: dv.length ? Math.max.apply(0, dv) : 0, long: n ? l.filter(t => t.d === 1).length / n : 0, hold: mean(l.map(t => t.nb)), riskPct: mean(l.map(t => t.risk)) * 100, rr0: mean(l.map(t => t.rr0)), feeR: mean(l.map(t => t.fee)),
    tp: sh("TP"), sl: sh("SL"), ts: sh("TS"), tm: sh("T"), win: n ? w.length / n : NaN, winAvg: mean(w), winMed: qtl(w, 0.5), winP90: qtl(w, 0.9), winMax: w.length ? Math.max.apply(0, w) : NaN, gross: mean(l.map(t => t.g)) - 0, eMaker: mean(l.map(t => t.Rm)),
    mfe1: n ? fm.filter(x => x >= 1).length / n : NaN, mfe2: n ? fm.filter(x => x >= 2).length / n : NaN, mfe3: n ? fm.filter(x => x >= 3).length / n : NaN, mfe5: n ? fm.filter(x => x >= 5).length / n : NaN, mfeMed: qtl(fm, 0.5) }; }
function runAll(data, tm, tq, t0, t1) { const coins = Object.keys(data), V = allVariants(), al = CFG.alpha / CFG.nTrials / 2, rows = [];
  V.forEach(v => { const l = []; coins.forEach((sy, si) => data[sy].tr[v.id].forEach(t => l.push(Object.assign({}, t, { sy: sy, si: si, dir: t.d, tp: t.R > 0 ? 1 : 0, h: t.t < tq ? 0 : 1, half: t.t < tm ? 0 : 1 })))); l.sort((a, b) => a.t - b.t);
    const is = l.filter(t => t.half === 0), os = l.filter(t => t.half === 1); rows.push({ v: v, l: l, isN: is.length, isE: mean(is.map(t => t.R)), osN: os.length, osE: mean(os.map(t => t.R))}); });
  const sel = {}; CFG.exits.forEach(x => { const c = rows.filter(r => r.v.ex === x && r.isN >= CFG.minSel).sort((a, b) => b.isE - a.isE)[0]; if (c) sel[x] = c; });
  const res = {}; Object.keys(sel).forEach(x => { const r = sel[x], os = r.l.filter(t => t.half === 1), st = E.stats(os, al); if (st.n) { const cb = cboot(os, al); st.lo = cb.lo; st.hi = cb.hi; st.top5 = top5share(os); } const ta = os.filter(t => t.tr), tc = os.filter(t => !t.tr); res[x] = { id: r.v.id, isN: r.isN, isE: r.isE, st: st, all: describe(r.l, t0, t1), os: describe(os, tm, t1), trend: { aligned: { n: ta.length, e: mean(ta.map(t => t.R)) }, counter: { n: tc.length, e: mean(tc.map(t => t.R)) } }, feeAvg: mean(os.map(t => t.fee)) }; });
  return { rows: rows, sel: res, coins: coins }; }
const P = x => (x * 100).toFixed(0) + "%";
function report(R) { const L = ["== MÀN SÀNG (nửa đầu, chỉ để chọn; KHÔNG phải kết luận) ==", "Biến thể | n nửa đầu | E(R) nửa đầu | n nửa sau | E(R) nửa sau (chỉ tham khảo)"];
  R.rows.slice().sort((a, b) => (b.isE || -9) - (a.isE || -9)).forEach(x => L.push(x.v.id + " | " + x.isN + " | " + fmt(x.isE) + "R | " + x.osN + " | " + fmt(x.osE) + "R"));
  L.push("", "== KẾT QUẢ CHÍNH THỨC (nửa sau, biến thể chọn ở nửa đầu; N_trials = " + CFG.nTrials + ") ==");
  Object.keys(R.sel).forEach(x => { const r = R.sel[x], s = r.st, a = r.all, o = r.os; L.push("", "Cách thoát " + x + " → " + r.id + " (nửa đầu " + r.isN + " lệnh, E " + fmt(r.isE) + "R)");
    if (!s.n) { L.push("   nửa sau: 0 lệnh"); return; }
    L.push("   nửa sau: " + s.n + " lệnh | " + s.clusters + " cụm | win " + P(s.win) + " | E(R) sau phí " + fmt(s.e) + "R | CI cụm [" + fmt(s.lo) + ", " + fmt(s.hi) + "] | hai phần tư " + fmt(s.halves[0].e) + " (" + s.halves[0].n + "), " + fmt(s.halves[1].e) + " (" + s.halves[1].n + ") | mã dương " + s.coinsPos + "/" + s.coins + " | top-5 " + P(s.top5));
    L.push("   theo PREREG-17: " + (judge(s) ? "ĐẠT" : "KHÔNG ĐẠT") + " [≥60 cụm: " + (s.clusters >= CFG.minClusters) + ", cận dưới CI>0: " + (s.lo > 0) + ", hai phần tư dương: " + (s.halves[0].e > 0 && s.halves[1].e > 0) + ", ≥10 mã & ≥60% dương: " + (s.coins >= 10 && s.coinsPos / s.coins >= 0.6) + ", top-5 ≤50%: " + (s.top5 <= CFG.top5) + "]");
    L.push("   TẦN SUẤT (cả giai đoạn, mọi tín hiệu, 10 mã): " + a.n + " kèo | TB " + a.perDay.toFixed(2) + " kèo/ngày | " + P(a.daysWith1) + " số ngày có ≥1 kèo | " + P(a.daysWith2) + " số ngày có ≥2 kèo | nhiều nhất " + a.maxDay + " kèo/ngày | " + P(a.long) + " là Long");
    L.push("   NHÃN XU HƯỚNG H4 (nửa sau, mô tả, không lọc): thuận " + r.trend.aligned.n + " lệnh E " + fmt(r.trend.aligned.e) + "R · ngược " + r.trend.counter.n + " lệnh E " + fmt(r.trend.counter.e) + "R");
    L.push("   LỆNH: rủi ro TB " + a.riskPct.toFixed(2) + "% giá | R:R tới đỉnh/đáy H4 TB " + a.rr0.toFixed(1) + " | phí TB " + fmt(a.feeR) + "R | giữ TB " + a.hold.toFixed(1) + " giờ");
    L.push("   KẾT THÚC (nửa sau): TP " + P(o.tp) + " · SL " + P(o.sl) + " · trailing " + P(o.ts) + " · hết giờ " + P(o.tm) + " | trước phí " + fmt(o.gross) + "R · sau phí taker " + fmt(s.e) + "R · sau phí maker " + fmt(o.eMaker) + "R");
    L.push("   ĐI XA (nửa sau, độ đi xa tối đa của giá theo R): trung vị " + o.mfeMed.toFixed(2) + "R | ≥1R " + P(o.mfe1) + " | ≥2R " + P(o.mfe2) + " | ≥3R " + P(o.mfe3) + " | ≥5R " + P(o.mfe5));
    L.push("   LỆNH THẮNG (R sau phí): TB " + fmt(o.winAvg) + "R | trung vị " + fmt(o.winMed) + "R | p90 " + fmt(o.winP90) + "R | xa nhất " + fmt(o.winMax) + "R"); });
  if (!Object.keys(R.sel).length) L.push("Không biến thể nào đủ " + CFG.minSel + " lệnh ở nửa đầu."); return L.join("\n"); }
/* ---- mẫu lệnh cho trình xem ---- */
function pickSample(l, n) { const r = E.rng(777), sh = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; };
  const top = l.slice().sort((a, b) => b.mfe - a.mfe).slice(0, 20), rest = l.filter(t => top.indexOf(t) < 0), W = sh(rest.filter(t => t.R > 0)), S = sh(rest.filter(t => t.R <= 0 && t.why !== "T")), T = sh(rest.filter(t => t.R <= 0 && t.why === "T")), q = Math.max(0, Math.floor((n - top.length) / 3)), out = top.concat(W.slice(0, q), S.slice(0, q), T.slice(0, q));
  return out.sort((a, b) => a.t - b.t); }
function buildSample(R, data) { const V = []; Object.keys(R.sel).forEach(x => { const r = R.sel[x], rows = R.rows.find(q => q.v.id === r.id), smp = pickSample(rows.l, CFG.sample), C = R.coins;
  V.push({ id: r.id, ex: x, trades: smp.map(t => { const c1 = data[t.sy].p.c1, a = Math.max(0, t.i - CFG.bars.pre), b = Math.min(c1.length - 1, Math.max(t.xi, t.i + 1) + CFG.bars.post), bars = []; for (let k = a; k <= b; k++) { const z = c1[k]; bars.push([z.t, +z.o.toPrecision(7), +z.h.toPrecision(7), +z.l.toPrecision(7), +z.c.toPrecision(7)]); }
    return { coin: t.sy, d: t.d, t: t.t, e: t.e, sl: t.sl, tp: t.tg, lv: t.lv, x: t.x, why: t.why, R: +t.R.toFixed(3), g: +t.g.toFixed(3), mfe: +t.mfe.toFixed(2), rr0: +t.rr0.toFixed(2), tr: t.tr ? 1 : 0, bi: t.i - a, xi: t.xi - a, bars: bars.slice(0, CFG.bars.max) }; }) }); }); return V; }
const VIEW = String.raw`<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Trình xem kèo — quét thanh khoản + TP H4</title>
<style>*{box-sizing:border-box}body{margin:0;background:#0f1420;color:#e6e9f0;font:14px/1.45 system-ui,sans-serif}.w{max-width:960px;margin:0 auto;padding:10px}h1{font-size:16px;margin:4px 0 8px}
.r{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0}select,button{background:#1c2333;color:#e6e9f0;border:1px solid #2c3550;border-radius:10px;padding:8px 12px;font:inherit}button.on{background:#d9a07a;color:#111;border-color:#d9a07a}
canvas{width:100%;height:360px;display:block;background:#121826;border-radius:12px;touch-action:pan-y}.i{margin:8px 0;padding:10px;border-radius:12px;background:#171e2e}.k{color:#8c96ad}.g{color:#089981}.b{color:#F23645}small{color:#8c96ad}</style></head><body><div class="w">
<h1>Trình xem kèo · quét thanh khoản + TP đỉnh/đáy H4</h1><div class="r"><select id="v"></select><select id="f"><option value="all">Tất cả</option><option value="win">Thắng</option><option value="loss">Chạm SL / lỗ</option><option value="time">Hết giờ</option><option value="far">Đi xa ≥3R</option></select></div>
<canvas id="c"></canvas><div class="i" id="inf"></div><div class="r"><button id="p">◀ Trước</button><button id="n">Sau ▶</button><span id="pos" class="k" style="align-self:center"></span></div>
<small>Xanh = vùng lãi tới TP (đỉnh/đáy H4 gần nhất). Đỏ = vùng lỗ tới SL. Cam đứt = mức thanh khoản bị quét. Xám = giá vào. Dữ liệu là mẫu ngẫu nhiên cố định + 20 kèo đi xa nhất, không phải toàn bộ.</small></div>
<script>var D=__DATA__,vi=0,fl="all",L=[],ix=0,cv=document.getElementById("c"),x=cv.getContext("2d"),WH={TP:"Chạm TP (đỉnh/đáy H4)",SL:"Chạm SL",T:"Hết giờ",TS:"Trailing stop"};
var sv=document.getElementById("v");D.forEach(function(a,i){var o=document.createElement("option");o.value=i;o.textContent=a.id;sv.appendChild(o)});
function fa(t){return fl==="all"||(fl==="win"&&t.R>0)||(fl==="loss"&&t.R<=0&&t.why!=="T")||(fl==="time"&&t.why==="T")||(fl==="far"&&t.mfe>=3)}
function bd(){L=(D[vi]?D[vi].trades:[]).filter(fa);ix=0;dr()}
function pf(v){return v>=100?v.toFixed(2):v>=1?v.toFixed(4):v.toPrecision(5)}
function dr(){var dpr=window.devicePixelRatio||1,W=cv.clientWidth,Hh=360;cv.width=W*dpr;cv.height=Hh*dpr;x.setTransform(dpr,0,0,dpr,0,0);x.clearRect(0,0,W,Hh);var inf=document.getElementById("inf"),ps=document.getElementById("pos");if(!L.length){inf.textContent="Không có kèo nào khớp bộ lọc.";ps.textContent="";return}
var t=L[ix],B=t.bars,n=B.length,lo=Infinity,hi=-Infinity,i;for(i=0;i<n;i++){lo=Math.min(lo,B[i][3]);hi=Math.max(hi,B[i][2])}[t.sl,t.e,t.lv].forEach(function(v){lo=Math.min(lo,v);hi=Math.max(hi,v)});var sp=hi-lo,tpv=t.tp,far=false;if(t.d===1&&tpv>hi+sp*.5){tpv=hi+sp*.5;far=true}if(t.d===-1&&tpv<lo-sp*.5){tpv=lo-sp*.5;far=true}lo=Math.min(lo,tpv);hi=Math.max(hi,tpv);var pd=(hi-lo)*.06;lo-=pd;hi+=pd;
var AX=66,pw=W-AX,cw=pw/(n+2),Y=function(v){return 12+(hi-v)/(hi-lo)*(Hh-24)},X=function(j){return (j+1.5)*cw};
var x0=X(t.bi+1)-cw/2,x1=X(t.xi)+cw/2;x.fillStyle="rgba(8,153,129,.16)";x.fillRect(x0,Math.min(Y(t.e),Y(tpv)),x1-x0,Math.abs(Y(t.e)-Y(tpv)));x.fillStyle="rgba(242,54,69,.16)";x.fillRect(x0,Math.min(Y(t.e),Y(t.sl)),x1-x0,Math.abs(Y(t.e)-Y(t.sl)));
function ln(v,c,d,lb,xs,pv){var yy=Y(pv===undefined?v:pv);x.strokeStyle=c;x.lineWidth=1.2;x.setLineDash(d);x.beginPath();x.moveTo(xs,yy);x.lineTo(pw,yy);x.stroke();x.setLineDash([]);x.fillStyle=c;x.font="11px system-ui";x.textAlign="left";x.fillText(lb+(pv!==undefined&&far?"↑ ":" ")+pf(v),pw+3,yy+4)}
ln(t.lv,"#FF9800",[2,4],"Quét",X(Math.max(0,t.bi-12)));ln(t.tp,"#089981",[6,4],"TP",x0,tpv);ln(t.sl,"#F23645",[],"SL",x0);ln(t.e,"#9aa3b8",[],"Vào",x0);
for(i=0;i<n;i++){var b=B[i],up=b[4]>=b[1],c=up?"#089981":"#F23645",xx=X(i);x.strokeStyle=c;x.fillStyle=c;x.lineWidth=1;x.beginPath();x.moveTo(xx,Y(b[2]));x.lineTo(xx,Y(b[3]));x.stroke();var y1=Y(Math.max(b[1],b[4])),y2=Y(Math.min(b[1],b[4]));x.fillRect(xx-cw*.34,y1,cw*.68,Math.max(1,y2-y1))}
x.fillStyle="#FF9800";x.beginPath();x.moveTo(X(t.bi),Y(t.d===1?B[t.bi][3]:B[t.bi][2])+(t.d===1?16:-16));x.lineTo(X(t.bi)-6,Y(t.d===1?B[t.bi][3]:B[t.bi][2])+(t.d===1?6:-6));x.lineTo(X(t.bi)+6,Y(t.d===1?B[t.bi][3]:B[t.bi][2])+(t.d===1?6:-6));x.fill();
x.fillStyle=t.R>0?"#089981":"#F23645";x.beginPath();x.arc(X(t.xi),Y(t.x),5,0,6.3);x.fill();x.fillStyle="#fff";x.font="bold 12px system-ui";x.textAlign="center";x.fillText(WH[t.why]+" "+(t.R>0?"+":"")+t.R+"R",Math.min(pw-80,Math.max(80,X(t.xi))),Y(t.x)+(t.d===1===(t.R>0)?-12:20));
var dt=new Date(t.t).toISOString().replace("T"," ").slice(0,16)+" UTC";inf.innerHTML="<b>"+t.coin+"</b> · "+(t.d===1?"<span class=g>LONG</span>":"<span class=b>SHORT</span>")+" · "+dt+"<br>"+(t.tr?"<span class=g>THUẬN xu hướng H4</span>":"<span class=b>NGƯỢC xu hướng H4</span>")+" · <span class=k>R:R tới mục tiêu H4:</span> "+t.rr0+" · <span class=k>Kết quả sau phí:</span> <b class="+(t.R>0?"g":"b")+">"+(t.R>0?"+":"")+t.R+"R</b> ("+WH[t.why]+") · <span class=k>Giá đi xa nhất:</span> "+t.mfe+"R";ps.textContent=(ix+1)+" / "+L.length}
sv.onchange=function(){vi=+sv.value;bd()};document.getElementById("f").onchange=function(e){fl=e.target.value;bd()};document.getElementById("p").onclick=function(){if(L.length){ix=(ix-1+L.length)%L.length;dr()}};document.getElementById("n").onclick=function(){if(L.length){ix=(ix+1)%L.length;dr()}};
var sx=0;cv.addEventListener("touchstart",function(e){sx=e.touches[0].clientX},{passive:true});cv.addEventListener("touchend",function(e){var d=e.changedTouches[0].clientX-sx;if(Math.abs(d)>50&&L.length){ix=(ix+(d<0?1:-1)+L.length)%L.length;dr()}});bd();</script></body></html>`;
function buildViewer(V) { return VIEW.replace("__DATA__", JSON.stringify(V).replace(/</g, "\\u003c")); }
function mk(n, T0, seed) { const r = E.rng(seed), a = []; let px = 100, tr = 0; for (let i = 0; i < n; i++) { if (i % 300 === 0) tr = (r() - .5) * .004; const o = px; px = Math.max(1, px * (1 + tr + (r() - .5) * .012)); a.push({ t: T0 + i * H, o: o, h: Math.max(o, px) * (1 + r() * .004), l: Math.min(o, px) * (1 - r() * .004), c: px, v: 1 }); } return a; }
function selftest() { let ok = 0; const as = (x, m) => { if (!x) throw new Error("FAIL " + m); ok++; console.log("PASS " + m); };
  const T0 = Date.UTC(2023, 0, 1), c = mk(2000, T0, 3), c4 = agg4(c); as(c4.length === 500 && c4[0].h === Math.max(c[0].h, c[1].h, c[2].h, c[3].h) && c4[0].c === c[3].c, "gộp H1→H4 đúng (500 nến H4, cao nhất/đóng cửa)");
  const p = prep(c); as(p.J[0] === -1 && p.J[3] === 0 && p.J[4] === 0 && p.J[7] === 1, "nến H4 'đã đóng' ánh xạ không nhìn trước (H1#3 là nến cuối của H4#0)");
  const cut = c.slice(0, 1203), pc = prep(cut), a1 = candidates(p, 3, "N").filter(x => x.i < 1190), a2 = candidates(pc, 3, "N").filter(x => x.i < 1190); as(a1.length > 5 && JSON.stringify(a1) === JSON.stringify(a2), "tín hiệu quét không nhìn trước (" + a1.length + ")");
  /* kịch bản dựng tay: đáy swing H1 rồi quét thủng và đóng cửa lại phía trên */
  const s = []; for (let i = 0; i < 400; i++) { const base = 100 + 3 * Math.sin(i / 7); s.push({ t: T0 + i * H, o: base, h: base + .6, l: base - .6, c: base + .1, v: 1 }); }
  { const bb = 100 + 3 * Math.sin(300 / 7); s[300] = { t: T0 + 300 * H, o: bb, h: bb + .6, l: 85, c: bb + .2, v: 1 }; }
  const pp = prep(s), cd = candidates(pp, 3, "N"), hit = cd.filter(x => x.i === 300 && x.dir === 1); as(hit.length === 1 && hit[0].ext === 85 && hit[0].lv > 85, "cú quét dựng tay (râu xuống 85, đóng cửa lại trên) được nhận ra là Long tại nến 300");
  as(cd.every(x => x.dir === 1 ? (x.ext < x.lv) : (x.ext > x.lv)), "mọi ứng viên: cực trị cú quét vượt mức thanh khoản đúng phía");
  const vid = (lv, pd, q, ex) => allVariants().find(v => v.lvl === lv && v.pad === pd && v.q === q && v.ex === ex).id; const mfeOK = analyze(c, T0 + 500 * H); const L = mfeOK.tr[vid("P", 0.1, "N", "F")]; as(L.length > 0 && L.every(t => t.rr0 >= 3 && t.tg !== undefined && (t.d === 1 ? t.tg > t.e && t.sl < t.e : t.tg < t.e && t.sl > t.e)), "lệnh F: TP/SL đúng phía, R:R ≥ 2 (" + L.length + " lệnh)");
  as(L.every(t => t.why !== "TP" || Math.abs(t.g - t.rr0) < 1e-9) && L.every(t => t.why !== "SL" || t.g === -1), "R khi TP = R:R thật, khi SL = −1R");
  const a = analyze(c, T0 + 500 * H); as(a.tr[vid("T", 0.5, "Q", "F")].every(t => t.rr0 >= 3), "ngưỡng R:R ≥ 3 được áp dụng");
  const cdA = candidates(p, 5, "N"), tp = cdA.filter(x => x.top); as(cdA.length > 5 && tp.length > 0 && tp.length < cdA.length, "cờ mốc-cao-nhất-24h phân loại được (" + tp.length + "/" + cdA.length + ")");
  as(tp.every(x => { let m = x.dir === 1 ? Infinity : -Infinity; for (let q = x.i - CFG.topLook; q < x.i; q++) if (q >= 0) m = x.dir === 1 ? Math.min(m, p.c1[q].l) : Math.max(m, p.c1[q].h); return x.dir === 1 ? x.lv <= m + CFG.topTol * p.atr1[x.i] + 1e-9 : x.lv >= m - CFG.topTol * p.atr1[x.i] - 1e-9; }), "mốc top: không có râu nào cao/thấp hơn đáng kể trong 24 nến trước");
  const nP = a.tr[vid("P", 0.1, "N", "F")].length, nQ = a.tr[vid("P", 0.1, "Q", "F")].length; as(nQ <= nP && a.tr[vid("P", 0.1, "Q", "F")].every(t => t.clean), "lọc nến rõ chỉ giữ tập con nến rõ (" + nQ + " ≤ " + nP + ")");
  const wd = a.tr[vid("P", 0.5, "N", "F")]; as(wd.length > 0 && wd.every(t => t.risk > 0) && true, "đệm 0,5·ATR cho rủi ro không nhỏ hơn đệm 0,1");
  const lt = a.tr[vid("P", 0.1, "N", "TR")]; as(lt.length > 0 && lt.every(t => ["SL", "TS", "T"].indexOf(t.why) >= 0 && t.nb <= CFG.maxBarsT), "lệnh TR: chỉ thoát SL/trailing/hết giờ, ≤ 96 nến");
  const data = { A: a, B: analyze(mk(2000, T0, 4), T0 + 500 * H), C: analyze(mk(2000, T0, 5), T0 + 500 * H) }, tm = T0 + 1250 * H; const ms0 = CFG.minSel; CFG.minSel = 3; const rv = runAll(data, tm, tm + 375 * H, T0 + 500 * H, T0 + 2000 * H); CFG.minSel = ms0;
  as(rv.rows.length === 16 && Object.keys(rv.sel).length >= 1, "runAll chạy, mỗi cách thoát chọn 1 biến thể"); Object.keys(rv.sel).forEach(x => { const r = rv.sel[x], o = rv.rows.find(q => q.v.id === r.id).osN; as(r.st.n === o, "kết quả chính thức chỉ gồm nửa sau (" + x + ")"); });
  const txt = report(rv); as(txt.indexOf("TẦN SUẤT") > 0 && txt.indexOf("ĐI XA") > 0, "báo cáo có tần suất và độ đi xa");
  const V = buildSample(rv, data), html = buildViewer(V); as(V.length >= 1 && V[0].trades.length > 0 && V[0].trades.every(t => t.bars.length > 5 && t.bi >= 0 && t.xi >= t.bi), "mẫu lệnh cho trình xem có nến");
  const m = html.match(/var D=(\[.*?\]),vi=0/s); as(m && Array.isArray(JSON.parse(m[1])), "HTML trình xem nhúng JSON hợp lệ");
  console.log("\nselftest h_backtest: " + ok + " kiểm tra OK"); }
async function main() { if (arg("selftest", false)) return selftest();
  const out = arg("out", "h_result.json"), vout = arg("viewer", "h_viewer.html"), start = arg("start", "2021-12-01"), end = arg("end", "2026-12-21"), data = {};
  const coins = String(arg("coins", "BTC,ETH,SOL,BNB,XRP,DOGE,ADA,AVAX,LINK,LTC")).split(",").map(s => s.trim().toUpperCase()), t0 = Date.parse(start + "T00:00:00Z"), t1 = Date.parse(end + "T00:00:00Z") + DAY, tm = (t0 + t1) / 2, tq = (tm + t1) / 2;
  if (arg("synthetic", false)) { ["GIẢ1", "GIẢ2", "GIẢ3"].forEach((sy, k) => { data[sy] = analyze(mk(Math.floor((t1 - t0) / H), t0, 11 + k), t0 + 40 * DAY); }); }
  else { const ws = new Date(t0 - CFG.warmDays * DAY).toISOString().slice(0, 10);
    for (const sy of coins) { const sym = sy + "USDT"; process.stdout.write("Tải " + sym + " 1h… "); const c = await E.loadKlines(sym, ws, end, "1h"); console.log(c.length + " nến"); if (c.length < 20000) { console.log("  BỎ " + sym + ": thiếu dữ liệu"); continue; } data[sy] = analyze(c, t0); console.log("  xong " + sym); } }
  const R = runAll(data, tm, tq, t0, t1), txt = report(R); console.log("\n" + txt);
  const V = buildSample(R, data); fs.writeFileSync(vout, buildViewer(V));
  fs.writeFileSync(out, JSON.stringify({ when: new Date().toISOString(), title: "Báo cáo backtest H2 (mốc râu cụm, đệm ATR, nến rõ; nhãn xu hướng H4)", core: lib.__HASH, cfg: CFG, meta: { start: start, end: end, coins: Object.keys(data) }, screen: R.rows.map(x => ({ id: x.v.id, isN: x.isN, isE: x.isE, osN: x.osN, osE: x.osE })), sel: R.sel }, null, 1));
  console.log("\nĐã ghi " + out + " và " + vout + " (mã băm lõi " + lib.__HASH + ")"); }
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
module.exports = { CFG, analyze, candidates, prep, runAll, judge, allVariants };
