"use strict";
/* Phần dùng chung cho backtest A (ICT/TBS/CRT — PREREG-21) và B (EMA9/21 + yếu tố phụ — PREREG-22).
   Mọi logic viết cho LONG; SHORT = chạy trên nến đối xứng (mirror) rồi đổi dấu. Không nhìn trước: mọi tín hiệu chỉ dùng nến đã đóng. */
const E = require("./e_backtest.js"), lib = E.lib, fmt = E.fmt;
const MS15 = 9e5, DAY = 864e5;
const CFG = { cost: 0.0015, makerCost: 0.0004, nTrials: 57, alpha: 0.05, boot: 10000, minClusters: 100, top5: 0.5, warmDays: 30, atrN: 14 };
const mean = a => a.length ? a.reduce((x, t) => x + t, 0) / a.length : NaN, qtl = (a, p) => { if (!a.length) return NaN; const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const mirror = c => c.map(x => ({ t: x.t, o: -x.o, h: -x.l, l: -x.h, c: -x.c, v: x.v, tb: x.v - x.tb }));
function emaArr(c, n) { const o = new Array(c.length).fill(NaN); if (c.length < n) return o; let s = 0, e, al = 2 / (n + 1); for (let i = 0; i < n; i++) s += c[i].c; e = s / n; o[n - 1] = e; for (let i = n; i < c.length; i++) { e = c[i].c * al + e * (1 - al); o[i] = e; } return o; }
function pivots(c, k) { const H = [], L = [], n = c.length;
  for (let i = k; i < n - k; i++) { let hi = true, lo = true;
    for (let j = 1; j <= k; j++) { if (!(c[i].h > c[i - j].h && c[i].h > c[i + j].h)) hi = false; if (!(c[i].l < c[i - j].l && c[i].l < c[i + j].l)) lo = false; if (!hi && !lo) break; }
    if (hi) H.push({ p: i, at: i + k, v: c[i].h }); if (lo) L.push({ p: i, at: i + k, v: c[i].l }); }
  return { H: H, L: L }; }
function agg(c, per) { /* gộp nến 15m thành khung lớn; chỉ giữ nhóm đủ nến. Mỗi nến: t (mở), end (đóng), i0 (chỉ số nến 15m đầu), i1 (cuối) */
  const cnt = per / MS15, out = []; let i = 0;
  while (i < c.length) { const k = Math.floor(c[i].t / per) * per; let j = i; while (j < c.length && Math.floor(c[j].t / per) * per === k) j++;
    if (j - i === cnt && c[i].t === k) { let h = -Infinity, l = Infinity, v = 0, tb = 0; for (let m = i; m < j; m++) { h = Math.max(h, c[m].h); l = Math.min(l, c[m].l); v += c[m].v; tb += c[m].tb || 0; } out.push({ t: k, end: k + per, i0: i, i1: j - 1, o: c[i].o, h: h, l: l, c: c[j - 1].c, v: v, tb: tb }); }
    i = j; }
  return out; }
function adxArr(c, n) { const o = new Array(c.length).fill(NaN); if (c.length < 2 * n + 2) return o; let sT = 0, sP = 0, sM = 0; const dx = new Array(c.length).fill(NaN); let adx = 0;
  for (let i = 1; i < c.length; i++) { const up = c[i].h - c[i - 1].h, dn = c[i - 1].l - c[i].l, pd = up > dn && up > 0 ? up : 0, md = dn > up && dn > 0 ? dn : 0, tr = Math.max(c[i].h - c[i].l, Math.abs(c[i].h - c[i - 1].c), Math.abs(c[i].l - c[i - 1].c));
    if (i <= n) { sT += tr; sP += pd; sM += md; } else { sT = sT - sT / n + tr; sP = sP - sP / n + pd; sM = sM - sM / n + md; }
    if (i >= n) { const pi = 100 * sP / sT, mi = 100 * sM / sT; dx[i] = pi + mi === 0 ? 0 : 100 * Math.abs(pi - mi) / (pi + mi); }
    if (i === 2 * n - 1) { let s = 0; for (let q = n; q <= 2 * n - 1; q++) s += dx[q]; adx = s / n; o[i] = adx; } else if (i > 2 * n - 1) { adx = (adx * (n - 1) + dx[i]) / n; o[i] = adx; } }
  return o; }
function simLong(X, from, E0, SL, TP, lastBar, mode, atr, trailK) { /* kiểm từ nến `from`; mode F: TP cố định; T: trailing chandelier (TP=Infinity). SL luôn ưu tiên khi cùng nến; SL có gap thì thoát ở giá mở cửa */
  const risk = E0 - SL; let stop = SL, best = E0, mfe = 0;
  for (let k = from; k <= Math.min(X.length - 1, lastBar); k++) { const x = X[k];
    if (x.l <= stop) { const px = Math.min(stop, x.o); return { g: (px - E0) / risk, k: k, why: stop === SL ? "SL" : "TS", mfe: mfe }; }
    if (mode === "F" && x.h >= TP) return { g: (TP - E0) / risk, k: k, why: "TP", mfe: Math.max(mfe, (TP - E0) / risk) };
    mfe = Math.max(mfe, (x.h - E0) / risk);
    if (mode === "T") { best = Math.max(best, x.h); const ns = best - trailK * atr; if (ns > stop) stop = ns; }
    if (k === Math.min(X.length - 1, lastBar)) return k === lastBar ? { g: (x.c - E0) / risk, k: k, why: "T", mfe: mfe } : null; }
  return null; }
function mkTrade(r, E0, risk, t, dir, cfg) { const fee = (cfg || CFG).cost * Math.abs(E0) / risk; return { g: r.g, R: r.g - fee, Rm: r.g - CFG.makerCost * Math.abs(E0) / risk, fee: fee, tp: r.g - fee > 0 ? 1 : 0, t: t, dir: dir, why: r.why, mfe: r.mfe, risk: risk / Math.abs(E0), k: r.k }; }
function cboot(trs, al) { const cl = {}; trs.forEach(t => { const k = t.dir + "|" + Math.floor(t.t / DAY); (cl[k] = cl[k] || { s: 0, n: 0 }); cl[k].s += t.R; cl[k].n++; });
  const cs = Object.values(cl), r = E.rng(777), ms = []; if (!cs.length) return { lo: NaN, hi: NaN };
  for (let b = 0; b < CFG.boot; b++) { let s = 0, m = 0; for (let k = 0; k < cs.length; k++) { const q = cs[Math.floor(r() * cs.length)]; s += q.s; m += q.n; } ms.push(s / m); }
  ms.sort((a, b) => a - b); return { lo: ms[Math.floor(al * CFG.boot)], hi: ms[Math.min(CFG.boot - 1, Math.floor((1 - al) * CFG.boot))] }; }
function top5share(trs) { const p = trs.filter(t => t.R > 0).map(t => t.R).sort((a, b) => b - a), tot = p.reduce((a, b) => a + b, 0); return tot > 0 ? p.slice(0, 5).reduce((a, b) => a + b, 0) / tot : NaN; }
function judge(s) { return !!(s.n && s.clusters >= CFG.minClusters && s.lo > 0 && s.halves[0].e > 0 && s.halves[1].e > 0 && s.coins >= 10 && s.coinsPos / s.coins >= 0.6 && s.top5 <= CFG.top5); }
function describe(l) { const n = l.length, w = l.filter(t => t.R > 0).map(t => t.R), why = {}; l.forEach(t => why[t.why] = (why[t.why] || 0) + 1); const fm = l.map(t => t.mfe), sh = x => n ? (why[x] || 0) / n : 0;
  return { n: n, win: n ? w.length / n : NaN, gross: mean(l.map(t => t.g)), eMaker: mean(l.map(t => t.Rm)), feeR: mean(l.map(t => t.fee)), riskPct: mean(l.map(t => t.risk)) * 100, winAvg: mean(w), winP90: qtl(w, 0.9),
    tp: sh("TP"), sl: sh("SL"), ts: sh("TS"), tm: sh("T"), mfe1: n ? fm.filter(x => x >= 1).length / n : NaN, mfe2: n ? fm.filter(x => x >= 2).length / n : NaN, mfe3: n ? fm.filter(x => x >= 3).length / n : NaN }; }
function scoreAll(data, V, tm, tq) { /* mọi biến thể chấm ở NỬA SAU, ngưỡng Bonferroni theo nTrials; nửa đầu chỉ để tham khảo */
  const coins = Object.keys(data), al = CFG.alpha / CFG.nTrials / 2, rows = [];
  V.forEach(v => { const l = []; coins.forEach((sy, si) => (data[sy].tr[v.id] || []).forEach(t => l.push(Object.assign({}, t, { sy: sy, si: si, h: t.t < tq ? 0 : 1, half: t.t < tm ? 0 : 1 })))); l.sort((a, b) => a.t - b.t);
    const is = l.filter(t => t.half === 0), os = l.filter(t => t.half === 1), st = E.stats(os, al);
    if (st.n) { const cb = cboot(os, al); st.lo = cb.lo; st.hi = cb.hi; st.top5 = top5share(os); }
    rows.push({ v: v, isN: is.length, isE: mean(is.map(t => t.R)), st: st, os: describe(os), pass: judge(st) }); });
  return { rows: rows, coins: coins }; }
const P = x => (x * 100).toFixed(0) + "%";
function report(R, label, prereg) { const L = ["== " + label + " — KẾT QUẢ CHÍNH THỨC (nửa sau dữ liệu; N_trials = " + CFG.nTrials + "; theo " + prereg + ") ==", "(nửa đầu chỉ tham khảo: n và E(R) ở cột 'đầu')", ""];
  R.rows.forEach(r => { const s = r.st, o = r.os; L.push(r.v.id + "  [đầu: " + r.isN + " lệnh, " + fmt(r.isE) + "R]");
    if (!s.n) { L.push("   nửa sau: 0 lệnh"); return; }
    L.push("   nửa sau: " + s.n + " lệnh | " + s.clusters + " cụm | win " + P(s.win) + " | E(R) sau phí " + fmt(s.e) + "R | CI cụm [" + fmt(s.lo) + ", " + fmt(s.hi) + "] | hai phần tư " + fmt(s.halves[0].e) + " (" + s.halves[0].n + "), " + fmt(s.halves[1].e) + " (" + s.halves[1].n + ") | mã dương " + s.coinsPos + "/" + s.coins + " | top-5 " + P(s.top5));
    L.push("   => " + (r.pass ? "ĐẠT" : "KHÔNG ĐẠT") + " [≥" + CFG.minClusters + " cụm: " + (s.clusters >= CFG.minClusters) + ", cận dưới CI>0: " + (s.lo > 0) + ", hai phần tư dương: " + (s.halves[0].e > 0 && s.halves[1].e > 0) + ", ≥10 mã & ≥60% dương: " + (s.coins >= 10 && s.coinsPos / s.coins >= 0.6) + ", top-5 ≤50%: " + (s.top5 <= CFG.top5) + "]");
    L.push("   rủi ro TB " + o.riskPct.toFixed(2) + "% giá | phí TB " + fmt(o.feeR) + "R | TP " + P(o.tp) + " · SL " + P(o.sl) + " · trailing " + P(o.ts) + " · hết giờ " + P(o.tm) + " | TRƯỚC PHÍ " + fmt(o.gross) + "R · sau phí maker " + fmt(o.eMaker) + "R | ĐI XA ≥1R " + P(o.mfe1) + " · ≥2R " + P(o.mfe2) + " · ≥3R " + P(o.mfe3) + " | thắng TB " + fmt(o.winAvg) + "R, p90 " + fmt(o.winP90) + "R"); });
  const np = R.rows.filter(r => r.pass).length; L.push("", "TỔNG: " + np + "/" + R.rows.length + " biến thể ĐẠT." + (np ? "" : " Không biến thể nào có bằng chứng lợi thế.")); return L.join("\n"); }
function synth(n, seed) { let px = 100; const rr = E.rng(seed), a = []; for (let i = 0; i < n; i++) { const o = px; px = Math.max(1, px * (1 + (rr() - .5) * .008)); a.push({ t: Date.UTC(2023, 0, 1) + i * MS15, o: o, h: Math.max(o, px) * (1 + rr() * .002), l: Math.min(o, px) * (1 - rr() * .002), c: px, v: 100, tb: 30 + rr() * 40 }); } return a; }
function flat(n) { const a = []; for (let i = 0; i < n; i++) a.push({ t: Date.UTC(2023, 0, 1) + i * MS15, o: 100, h: 101, l: 99, c: 100, v: 10, tb: 5 }); return a; }
async function runMain(o) { /* o: {name, analyze(c,t0), variants, label, prereg, out, defaultEnd, selftest} */
  const arg = E.arg; if (arg("selftest", false)) return o.selftest();
  const tf = o.tf || "15m", out = arg("out", o.name + "_result.json"), start = arg("start", "2021-12-01"), end = arg("end", "2026-12-21"), data = {};
  const coins = String(arg("coins", "BTC,ETH,SOL,BNB,XRP,DOGE,ADA,AVAX,LINK,LTC")).split(",").map(s => s.trim().toUpperCase()), t0 = Date.parse(start + "T00:00:00Z"), t1 = Date.parse(end + "T00:00:00Z") + DAY, tm = (t0 + t1) / 2, tq = (tm + t1) / 2;
  if (arg("synthetic", false)) { ["GIẢ1", "GIẢ2", "GIẢ3"].forEach((sy, k) => { data[sy] = o.analyze((o.synth || synth)(o.synthN || 96 * 1700, 30 + k), Date.UTC(2023, 0, 1) + 30 * DAY); }); }
  else { const ws = new Date(t0 - CFG.warmDays * DAY).toISOString().slice(0, 10);
    for (const sy of coins) { const sym = sy + "USDT"; process.stdout.write("Tải " + sym + " " + tf + "… "); const c = await E.loadKlines(sym, ws, end, tf); console.log(c.length + " nến"); if (c.length < (o.minBars || 50000)) { console.log("  BỎ " + sym + ": thiếu dữ liệu"); continue; } data[sy] = o.analyze(c, t0); console.log("  xong " + sym + " | lệnh: " + Object.keys(data[sy].tr).map(k => data[sy].tr[k].length).join("/")); } }
  const R = scoreAll(data, o.variants, tm, tq), txt = report(R, o.label, o.prereg); console.log("\n" + txt);
  fs.writeFileSync(out, JSON.stringify({ when: new Date().toISOString(), title: o.label, core: lib.__HASH, cfg: CFG, meta: { start: start, end: end, coins: Object.keys(data) }, rows: R.rows.map(r => ({ id: r.v.id, isN: r.isN, isE: r.isE, st: r.st, os: r.os, pass: r.pass })) }, null, 1)); console.log("\nĐã ghi " + out); }
const fs = require("fs");
module.exports = { E, lib, fmt, CFG, MS15, DAY, mean, qtl, mirror, emaArr, pivots, agg, adxArr, simLong, mkTrade, cboot, top5share, judge, describe, scoreAll, report, synth, flat, runMain };
