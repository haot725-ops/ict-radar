"use strict";
/* D1…D5: phân kỳ RSI / CVD (+ key level swing H1, + lọc ADX H1) trên nến 15m. Quy tắc khóa trong docs/PREREG-12-DIVERGENCE.md.
   Chạy NGOÀI app (Node ≥18). Dữ liệu: data.binance.vision (có cột taker-buy để dựng CVD).
   Dùng:  node tools/d_backtest.js [--coins ...] [--start 2021-12-01] [--end 2026-12-21] [--out d_result.json]
          node tools/d_backtest.js --selftest | --synthetic
   CHẠY ĐÚNG MỘT LẦN cho kết quả chính thức. */
const fs = require("fs");
const E = require("./e_backtest.js"), lib = E.lib, arg = E.arg, fmt = E.fmt;
const CFG = { k: 5, minGap: 8, maxGap: 60, rsiN: 14, rsiDelta: 1, atrN: 14, band: 0.3, armBars: 60, slPad: 0.1, minRisk: 0.5, maxRisk: 3, rr: 1.5, maxBars: 32, adxN: 14, adxMax: 25, h1k: 5,
  cost: 0.0015, nTrials: 21, alpha: 0.05, boot: 10000, warmDays: 30, minClusters: 100, top5: 0.5 };
const MS15 = 9e5, H1 = 36e5, DAY = 864e5;
function rsiArr(c, n) { const r = new Array(c.length).fill(NaN); let g = 0, l = 0; if (c.length <= n) return r;
  for (let i = 1; i <= n; i++) { const d = c[i].c - c[i - 1].c; if (d > 0) g += d; else l -= d; } g /= n; l /= n; r[n] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
  for (let i = n + 1; i < c.length; i++) { const d = c[i].c - c[i - 1].c; g = (g * (n - 1) + (d > 0 ? d : 0)) / n; l = (l * (n - 1) + (d < 0 ? -d : 0)) / n; r[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); }
  return r; }
function adxArr(b, n) { const m = b.length, out = new Array(m).fill(NaN); if (m < 2 * n + 2) return out; const tr = [], pd = [], md = [];
  for (let i = 1; i < m; i++) { const up = b[i].h - b[i - 1].h, dn = b[i - 1].l - b[i].l; pd.push(up > dn && up > 0 ? up : 0); md.push(dn > up && dn > 0 ? dn : 0); tr.push(Math.max(b[i].h - b[i].l, Math.abs(b[i].h - b[i - 1].c), Math.abs(b[i].l - b[i - 1].c))); }
  let st = 0, sp = 0, sm = 0; for (let i = 0; i < n; i++) { st += tr[i]; sp += pd[i]; sm += md[i]; }
  const dx = []; function pushDx() { const pi = 100 * sp / st, mi = 100 * sm / st; dx.push(pi + mi === 0 ? 0 : 100 * Math.abs(pi - mi) / (pi + mi)); } pushDx();
  for (let i = n; i < tr.length; i++) { st = st - st / n + tr[i]; sp = sp - sp / n + pd[i]; sm = sm - sm / n + md[i]; pushDx(); }
  let a = 0; for (let i = 0; i < n; i++) a += dx[i]; a /= n; out[n + n] = a;     /* dx[j] ứng với nến j+n (do tr lệch 1, st bắt đầu sau n thay đổi) */
  for (let j = n; j < dx.length; j++) { a = (a * (n - 1) + dx[j]) / n; out[j + n] = a; }
  return out; }
function pivots(c, k) { const H = [], L = [], n = c.length;
  for (let i = k; i < n - k; i++) { let hi = true, lo = true;
    for (let j = 1; j <= k; j++) { if (!(c[i].h > c[i - j].h && c[i].h > c[i + j].h)) hi = false; if (!(c[i].l < c[i - j].l && c[i].l < c[i + j].l)) lo = false; if (!hi && !lo) break; }
    if (hi) H.push({ p: i, at: i + k }); if (lo) L.push({ p: i, at: i + k }); }
  return { H: H, L: L }; }
function toH1(c) { const m = new Map(); c.forEach(x => { const key = Math.floor(x.t / H1); let g = m.get(key); if (!g) m.set(key, g = []); g.push(x); });
  const out = []; Array.from(m.keys()).sort((a, b) => a - b).forEach(key => { const g = m.get(key); if (g.length !== 4) return; out.push({ t: key * H1, o: g[0].o, h: Math.max.apply(null, g.map(x => x.h)), l: Math.min.apply(null, g.map(x => x.l)), c: g[3].c }); });
  return out; }
function indicators(c) {
  const n = c.length, cvd = new Array(n); let s = 0; for (let i = 0; i < n; i++) { if (typeof c[i].tb !== "number") throw new Error("thiếu cột taker-buy"); s += 2 * c[i].tb - c[i].v; cvd[i] = s; }
  const h1 = toH1(c), adx = adxArr(h1, CFG.adxN), hp = pivots(h1, CFG.h1k), lev = { H: [], L: [] };
  hp.H.forEach(q => { let to = Infinity; for (let j = q.p + 1; j < h1.length; j++) if (h1[j].c > h1[q.p].h) { to = h1[j].t + H1; break; } lev.H.push({ p: h1[q.p].h, from: h1[q.at].t + H1, to: to }); });
  hp.L.forEach(q => { let to = Infinity; for (let j = q.p + 1; j < h1.length; j++) if (h1[j].c < h1[q.p].l) { to = h1[j].t + H1; break; } lev.L.push({ p: h1[q.p].l, from: h1[q.at].t + H1, to: to }); });
  const ends = h1.map(x => x.t + H1);
  return { rsi: rsiArr(c, CFG.rsiN), cvd: cvd, atr: lib.atrArr(c, CFG.atrN), piv: pivots(c, CFG.k),
    levelNear: function (s, price, band, T) { return (s > 0 ? lev.H : lev.L).some(q => q.from <= T && T < q.to && Math.abs(q.p - price) <= band); },
    adxAt: function (T) { let lo = 0, hi = ends.length - 1, r = -1; while (lo <= hi) { const mid = (lo + hi) >> 1; if (ends[mid] <= T) { r = mid; lo = mid + 1; } else hi = mid - 1; } return r < 0 ? NaN : adx[r]; } };
}
const VIDS = ["D1", "D2", "D3a", "D3b", "D4", "D5"];
function genSignals(c, I) { /* trả {D1:[{at,dir,ext}],...}; at = nến xác nhận (đóng cửa), vào ở mở nến at+1 */
  const out = {}; VIDS.forEach(v => out[v] = []);
  [1, -1].forEach(s => {   /* s=+1: đỉnh (SHORT), s=-1: đáy (LONG) */
    const P = s > 0 ? I.piv.H : I.piv.L, dir = -s, ex = p => s > 0 ? c[p].h : c[p].l; let armed = null;
    for (let q = 0; q < P.length; q++) {
      const cur = P[q], p2 = cur.p, at = cur.at, a = I.atr[at], T = c[at].t + MS15;
      if (armed) {   /* thử kích hoạt D3b với pivot này làm p3 */
        const ap = armed.p; let dead = p2 - ap > CFG.armBars;
        if (!dead) for (let k = ap + 1; k <= at; k++) if (s * (c[k].c - ex(ap)) > CFG.band * armed.a) { dead = true; break; }
        if (dead) armed = null;
        else if (s * (ex(p2) - ex(ap)) >= -CFG.band * a && s * (I.cvd[p2] - I.cvd[ap]) < 0) {
          const sg = { at: at, dir: dir, ext: ex(p2) }; out.D3b.push(sg);
          const near = I.levelNear(s, ex(p2), CFG.band * a, T); if (near) { out.D4.push(sg); const ad = I.adxAt(T); if (ad < CFG.adxMax) out.D5.push(sg); }
          armed = null;
        }
      }
      if (q === 0) continue; const pr = P[q - 1], p1 = pr.p, gap = p2 - p1; if (gap < CFG.minGap || gap > CFG.maxGap) continue;
      if (!(s * (ex(p2) - ex(p1)) > 0) || !a) continue;
      const rsiD = s * (I.rsi[p2] - I.rsi[p1]) <= -CFG.rsiDelta, cvdD = s * (I.cvd[p2] - I.cvd[p1]) < 0, sg = { at: at, dir: dir, ext: ex(p2) };
      if (rsiD) out.D1.push(sg); if (cvdD) out.D2.push(sg); if (rsiD && cvdD) out.D3a.push(sg);
      if (rsiD && !cvdD) armed = { p: p2, a: a };
    }
  });
  return out;
}
function simTrade(c, i, dir, E0, SL, risk) { /* i = nến xác nhận; vào ở mở nến i+1 */
  const TP = E0 + dir * CFG.rr * risk;
  for (let k = i + 1; k <= Math.min(c.length - 1, i + CFG.maxBars); k++) {
    const x = c[k], slHit = dir === 1 ? x.l <= SL : x.h >= SL, tpHit = dir === 1 ? x.h >= TP : x.l <= TP;
    if (slHit) return { R: -1, ex: k }; if (tpHit) return { R: CFG.rr, ex: k };
    if (k === i + CFG.maxBars) return { R: dir * (x.c - E0) / risk, ex: k };
  }
  return null; }
function analyze(c, startMs, Iopt) {
  const I = Iopt || indicators(c), G = genSignals(c, I), out = { n: {} };
  VIDS.forEach(v => { let busy = -1; out[v] = []; out.n[v] = G[v].length;
    G[v].slice().sort((x, y) => x.at - y.at).forEach(sg => {
      if (c[sg.at].t < startMs || sg.at + 1 >= c.length || sg.at < 300 || sg.at + 1 <= busy) return; const a = I.atr[sg.at]; if (!a) return;
      const E0 = c[sg.at + 1].o, SL = sg.ext - sg.dir * CFG.slPad * a, risk = sg.dir * (E0 - SL);
      if (!(risk > 0) || risk < CFG.minRisk * a || risk > CFG.maxRisk * a) return;
      const r = simTrade(c, sg.at, sg.dir, E0, SL, risk); if (!r) return; busy = r.ex;
      out[v].push({ R: r.R - CFG.cost * E0 / risk, tp: r.R > 0 ? 1 : 0, t: c[sg.at + 1].t, dir: sg.dir }); });
  });
  return out; }
function cboot(trs, al) { const cl = {}; trs.forEach(t => { const k = t.dir + "|" + Math.floor(t.t / DAY); (cl[k] = cl[k] || { s: 0, n: 0 }); cl[k].s += t.R; cl[k].n++; });
  const cs = Object.values(cl), r = E.rng(777), ms = []; if (!cs.length) return { lo: NaN, hi: NaN };
  for (let b = 0; b < CFG.boot; b++) { let s = 0, m = 0; for (let k = 0; k < cs.length; k++) { const q = cs[Math.floor(r() * cs.length)]; s += q.s; m += q.n; } ms.push(s / m); }
  ms.sort((a, b) => a - b); return { lo: ms[Math.floor(al * CFG.boot)], hi: ms[Math.min(CFG.boot - 1, Math.floor((1 - al) * CFG.boot))] }; }
function top5share(trs) { const p = trs.filter(t => t.R > 0).map(t => t.R).sort((a, b) => b - a), tot = p.reduce((a, b) => a + b, 0); return tot > 0 ? p.slice(0, 5).reduce((a, b) => a + b, 0) / tot : NaN; }
const NAMES = { D1: "D1: phân kỳ RSI", D2: "D2: phân kỳ CVD", D3a: "D3a: RSI+CVD cùng lúc", D3b: "D3b: RSI armed → CVD kích hoạt", D4: "D4: D3b + key level swing H1", D5: "D5: D4 + ADX H1<25 (CHÍNH)" };
function judge(s) { return !!(s.n && s.clusters >= CFG.minClusters && s.lo > 0 && s.halves[0].e > 0 && s.halves[1].e > 0 && s.coins >= 10 && s.coinsPos / s.coins >= 0.6 && s.top5 <= CFG.top5); }
function runAll(data, tm) { const res = [], coins = Object.keys(data), trs = {}, al = CFG.alpha / CFG.nTrials / 2;
  VIDS.forEach(v => { const l = []; coins.forEach((sy, si) => data[sy][v].forEach(t => l.push({ R: t.R, tp: t.tp, t: t.t, sy: sy, si: si, dir: t.dir, h: t.t < tm ? 0 : 1 }))); l.sort((a, b) => a.t - b.t);
    const st = E.stats(l, al); if (st.n) { const cb = cboot(l, al); st.lo = cb.lo; st.hi = cb.hi; st.top5 = top5share(l); } trs[v] = l; res.push({ id: v, name: NAMES[v], st: st }); });
  return { res: res, trs: trs, coins: coins }; }
function report(res) { const L = ["Biến thể | n lệnh | cụm | win | E(R) sau phí | CI cụm (1−0,05/21) | nửa đầu | nửa sau | mã dương | top-5/R dương"];
  res.forEach(r => { const s = r.st; if (!s.n) { L.push(r.id + " " + r.name + " | 0"); return; }
    L.push(r.id + " " + r.name + " | " + s.n + " | " + s.clusters + " | " + (s.win * 100).toFixed(0) + "% | " + fmt(s.e) + "R | [" + fmt(s.lo) + ", " + fmt(s.hi) + "] | " + fmt(s.halves[0].e) + " (" + s.halves[0].n + ") | " + fmt(s.halves[1].e) + " (" + s.halves[1].n + ") | " + s.coinsPos + "/" + s.coins + " | " + (s.top5 * 100).toFixed(0) + "%");
    L.push("    theo năm: " + Object.keys(s.years).sort().map(y => y + " " + fmt(s.years[y].e) + " (" + s.years[y].n + ")").join(" · ")); });
  L.push(""); res.forEach(r => { const s = r.st; L.push(r.id + " theo tiêu chí PREREG-12: " + (judge(s) ? "ĐẠT" : "KHÔNG ĐẠT") + (s.n ? " [≥100 cụm: " + (s.clusters >= CFG.minClusters) + ", cận dưới CI>0: " + (s.lo > 0) + ", hai nửa dương: " + (s.halves[0].e > 0 && s.halves[1].e > 0) + ", ≥10 mã và ≥60% dương: " + (s.coins >= 10 && s.coinsPos / s.coins >= 0.6) + ", top-5 ≤50%: " + (s.top5 <= CFG.top5) + "]" : "")); });
  return L.join("\n"); }
/* ===== kiểm thử ===== */
function flat(n, T0) { T0 = T0 || Date.UTC(2023, 0, 1); const a = []; for (let i = 0; i < n; i++) a.push({ t: T0 + i * MS15, o: 100, h: 101, l: 99, c: 100, v: 10, tb: 5 }); return a; }
function selftest() {
  let ok = 0; const as = (x, m) => { if (!x) throw new Error("FAIL " + m); ok++; console.log("PASS " + m); };
  /* RSI */
  let c = []; for (let i = 0; i < 40; i++) c.push({ c: 100 + i }); as(rsiArr(c, 14)[30] === 100, "RSI = 100 khi chỉ tăng");
  c = []; for (let i = 0; i < 60; i++) c.push({ c: 100 + (i % 2 ? 1 : -1) }); const rz = rsiArr(c, 14)[50]; as(Math.abs(rz - 50) < 5, "RSI quanh 50 khi dao động đều (" + rz.toFixed(1) + ")");
  /* pivot: xác nhận sau k nến, không nhìn trước */
  let px = 100; const rr = E.rng(4), rs = []; for (let i = 0; i < 6000; i++) { const o = px; px = Math.max(1, px * (1 + (rr() - .5) * .008)); const hi = Math.max(o, px) * (1 + rr() * .002), lo = Math.min(o, px) * (1 - rr() * .002); rs.push({ t: Date.UTC(2023, 0, 1) + i * MS15, o: o, h: hi, l: lo, c: px, v: 100, tb: 30 + rr() * 40 }); }
  const pv = pivots(rs, 5); as(pv.H.length > 300 && pv.H.every(q => q.at === q.p + 5), "pivot đỉnh xác nhận đúng sau 5 nến (" + pv.H.length + ")");
  const pc = pivots(rs.slice(0, 4000), 5); as(JSON.stringify(pv.H.filter(q => q.at < 3990)) === JSON.stringify(pc.H.filter(q => q.at < 3990)), "pivot không đổi khi cắt dữ liệu tương lai");
  /* H1 + ADX + level */
  as(toH1(rs).length === Math.floor(6000 / 4) || toH1(rs).length === 1500 || toH1(rs).length === 1499 || toH1(rs).length === 1501, "gộp H1 đủ 4 nến");
  const hb = []; for (let i = 0; i < 200; i++) hb.push({ o: 100 + i, h: 101 + i, l: 99 + i, c: 100.5 + i }); const ax = adxArr(hb, 14); as(ax[150] > 90, "ADX cao khi xu hướng thẳng (" + ax[150].toFixed(1) + ")");
  const hz = []; for (let i = 0; i < 200; i++) hz.push({ o: 100, h: 100 + (i % 2 ? 1 : 0.5), l: 99 - (i % 2 ? 0 : 0.5), c: 100 }); as(adxArr(hz, 14)[150] < 25, "ADX thấp khi đi ngang");
  const I0 = indicators(rs); as(I0.piv.H.length > 300 && typeof I0.adxAt(rs[3000].t) === "number", "indicators chạy trên dữ liệu giả");
  /* tín hiệu dựng tay: pivot giả */
  const n = 400, cc = flat(n); function mk(Hs, rsi, cvd) { /* Hs: [[p, high]] */ const cl = flat(n); Hs.forEach(h => { cl[h[0]].h = h[1]; }); return cl; }
  function mkI(cl, H, rsiV, cvdV, extra) { const r = new Array(n).fill(50), cv = new Array(n).fill(0); Object.keys(rsiV).forEach(k => r[k] = rsiV[k]); Object.keys(cvdV).forEach(k => { for (let j = +k; j < n; j++) cv[j] = cvdV[k]; });
    return Object.assign({ rsi: r, cvd: cv, atr: new Array(n).fill(2), piv: { H: H.map(p => ({ p: p, at: p + 5 })), L: [] }, levelNear: () => false, adxAt: () => 10 }, extra || {}); }
  let cl = mk([[100, 105], [120, 106]]), I = mkI(cl, [100, 120], { 100: 70, 120: 60 }, { 100: 50, 120: 20 }), G = genSignals(cl, I);
  as(G.D1.length === 1 && G.D2.length === 1 && G.D3a.length === 1 && G.D3b.length === 0 && G.D1[0].at === 125 && G.D1[0].dir === -1, "phân kỳ RSI+CVD cùng cặp pivot → D1/D2/D3a, SHORT ở nến xác nhận");
  I = mkI(cl, [100, 120], { 100: 70, 120: 60 }, { 100: 50, 120: 60 }); G = genSignals(cl, I); as(G.D1.length === 1 && G.D2.length === 0 && G.D3a.length === 0, "CVD chưa phân kỳ → chỉ D1");
  I = mkI(cl, [100, 120], { 100: 60, 120: 70 }, { 100: 50, 120: 20 }); G = genSignals(cl, I); as(G.D1.length === 0 && G.D2.length === 1 && G.D3a.length === 0, "RSI không phân kỳ → chỉ D2");
  cl = mk([[100, 105], [120, 106], [140, 106.2]]); I = mkI(cl, [100, 120, 140], { 100: 70, 120: 60, 140: 55 }, { 100: 50, 120: 60, 140: 40 }); G = genSignals(cl, I);
  as(G.D3b.length === 1 && G.D3b[0].at === 145, "D3b: armed ở p2 (CVD còn theo giá), kích hoạt ở p3 khi CVD yếu đi");
  I = mkI(cl, [100, 120, 140], { 100: 70, 120: 60, 140: 55 }, { 100: 50, 120: 60, 140: 70 }); G = genSignals(cl, I); as(G.D3b.length === 0, "p3 mà CVD vẫn mạnh → chưa báo");
  const cl2 = mk([[100, 105], [120, 106], [200, 106.2]]); I = mkI(cl2, [100, 120, 200], { 100: 70, 120: 60, 200: 55 }, { 100: 50, 120: 60, 200: 40 }); G = genSignals(cl2, I); as(G.D3b.length === 0, "quá 60 nến thì armed hết hạn");
  const cl3 = mk([[100, 105], [120, 106], [140, 106.2]]); cl3[130].c = 107.5; I = mkI(cl3, [100, 120, 140], { 100: 70, 120: 60, 140: 55 }, { 100: 50, 120: 60, 140: 40 }); G = genSignals(cl3, I); as(G.D3b.length === 0, "giá đóng cửa vượt đỉnh p2 + 0,3·ATR → hủy armed");
  I = mkI(cl, [100, 120, 140], { 100: 70, 120: 60, 140: 55 }, { 100: 50, 120: 60, 140: 40 }, { levelNear: () => true }); G = genSignals(cl, I); as(G.D4.length === 1 && G.D5.length === 1, "có key level và ADX thấp → D4 và D5");
  I = mkI(cl, [100, 120, 140], { 100: 70, 120: 60, 140: 55 }, { 100: 50, 120: 60, 140: 40 }, { levelNear: () => true, adxAt: () => 40 }); G = genSignals(cl, I); as(G.D4.length === 1 && G.D5.length === 0, "ADX cao → D5 bị loại, D4 vẫn có");
  I = mkI(cl, [100, 120, 140], { 100: 70, 120: 60, 140: 55 }, { 100: 50, 120: 60, 140: 40 }); G = genSignals(cl, I); as(G.D4.length === 0, "không có key level → không có D4");
  /* mô phỏng lệnh */
  const sc = flat(400), at = 150; sc[at + 1] = { t: sc[at + 1].t, o: 100, h: 100.5, l: 98.5, c: 99, v: 10, tb: 5 }; sc[at + 2] = { t: sc[at + 2].t, o: 99, h: 99.5, l: 95.4, c: 96, v: 10, tb: 5 };
  const sI = mkI(sc, [], {}, {}); sI.atr = new Array(400).fill(2);
  let r1 = simTrade(sc, at, -1, 100, 103, 3); as(r1 && r1.R === 1.5 && r1.ex === at + 2, "SHORT chạm TP 1.5R (vào mở 100, SL 103)");
  const sc2 = flat(400); sc2[at + 1] = { t: sc2[at + 1].t, o: 100, h: 103.5, l: 99.5, c: 102, v: 1, tb: 1 }; r1 = simTrade(sc2, at, -1, 100, 103, 3); as(r1.R === -1, "chạm SL = −1R");
  const sc3 = flat(400); sc3[at + 1] = { t: sc3[at + 1].t, o: 100, h: 103.5, l: 95, c: 97, v: 1, tb: 1 }; r1 = simTrade(sc3, at, -1, 100, 103, 3); as(r1.R === -1, "cùng nến chạm cả SL và TP tính SL");
  const sc4 = flat(400); r1 = simTrade(sc4, at, -1, 100, 103, 3); as(r1.ex === at + 32 && Math.abs(r1.R - 0) < 1e-9, "hết 32 nến thoát ở giá đóng");
  /* SL & rủi ro trong analyze */
  function mkA(hi395, extra) { const aa = flat(500); aa[380].h = 103; aa[395].h = hi395; Object.keys(extra || {}).forEach(k => aa[k] = Object.assign({}, aa[k], extra[k]));
    const IA = { rsi: new Array(500).fill(50), cvd: new Array(500).fill(0), atr: new Array(500).fill(2), piv: { H: [{ p: 380, at: 385 }, { p: 395, at: 400 }], L: [] }, levelNear: () => false, adxAt: () => 10 }; IA.rsi[380] = 70; return { aa: aa, IA: IA }; }
  let M = mkA(104); const GA = genSignals(M.aa, M.IA); as(GA.D1.length === 1 && GA.D1[0].at === 400, "analyze: có tín hiệu D1 dựng tay");
  let AN = analyze(M.aa, 0, M.IA); as(AN.D1.length === 1 && AN.D1[0].dir === -1, "analyze: lệnh SHORT được mở (SL 104,2, rủi ro 4,2 trong [1; 6])");
  M = mkA(112); AN = analyze(M.aa, 0, M.IA); as(AN.D1.length === 0, "rủi ro > 3·ATR bị loại");
  M = mkA(104, { 405: { l: 90, c: 91 } }); AN = analyze(M.aa, 0, M.IA); as(AN.D1.length === 1 && Math.abs(AN.D1[0].R - (1.5 - CFG.cost * 100 / 4.2)) < 1e-9, "SL ở cực trị pivot + 0,1·ATR, TP 1,5R trừ phí đúng (R=" + (AN.D1[0] ? AN.D1[0].R.toFixed(4) : "-") + ")");
  const a = analyze(rs, Date.UTC(2023, 0, 5)); as(VIDS.every(v => Array.isArray(a[v])) && a.n.D1 > 20, "đường ống dữ liệu giả chạy (D1 " + a.n.D1 + " tín hiệu, " + a.D1.length + " lệnh)");
  const rv = runAll({ X: a }, Date.UTC(2023, 1, 1)); as(rv.res.length === 6 && rv.res[0].st.n === a.D1.length, "thống kê chạy được");
  console.log("\nselftest d_backtest: " + ok + " kiểm tra OK");
}
async function main() {
  if (arg("selftest", false)) return selftest();
  const out = arg("out", "d_result.json"), start = arg("start", "2021-12-01"), end = arg("end", "2026-12-21"), meta = { start: start, end: end }, data = {};
  const coins = String(arg("coins", "BTC,ETH,SOL,BNB,XRP,DOGE,ADA,AVAX,LINK,LTC")).split(",").map(s => s.trim().toUpperCase()), t0 = Date.parse(start + "T00:00:00Z"), t1 = Date.parse(end + "T00:00:00Z") + DAY, tm = (t0 + t1) / 2;
  if (arg("synthetic", false)) { let px = 100; const rr = E.rng(9), T0 = Date.UTC(2021, 2, 1); ["S1", "S2", "S3"].forEach(sy => { const cs = []; for (let i = 0; i < 96 * 1700; i++) { const o = px; px = Math.max(1, px * (1 + (rr() - .5) * .006)); cs.push({ t: T0 + i * MS15, o: o, h: Math.max(o, px) * (1 + rr() * .002), l: Math.min(o, px) * (1 - rr() * .002), c: px, v: 100, tb: 30 + rr() * 40 }); } data[sy] = analyze(cs, t0); }); }
  else {
    const ws = new Date(t0 - CFG.warmDays * DAY).toISOString().slice(0, 10);
    for (const sy of coins) { const sym = sy + "USDT"; process.stdout.write("Tải " + sym + " 15m… "); const c = await E.loadKlines(sym, ws, end, "15m"); console.log(c.length + " nến");
      if (c.length < 50000) { console.log("  BỎ " + sym + ": thiếu dữ liệu"); continue; } data[sy] = analyze(c, t0); console.log("  tín hiệu " + VIDS.map(v => v + " " + data[sy].n[v]).join(", ") + " | lệnh " + VIDS.map(v => v + " " + data[sy][v].length).join(", ")); }
  }
  meta.coins = Object.keys(data); const R = runAll(data, tm), txt = report(R.res); console.log("\n" + txt);
  fs.writeFileSync(out, JSON.stringify({ when: new Date().toISOString(), title: "Báo cáo backtest D1–D5 (phân kỳ RSI/CVD, 15m)", core: lib.__HASH, cfg: CFG, meta: meta, res: R.res }, null, 1));
  const tr = { coins: R.coins, v: {} }; Object.keys(R.trs).forEach(k => tr.v[k] = R.trs[k].map(t => [t.t, t.si, t.dir, +t.R.toFixed(4)])); fs.writeFileSync(out.replace(/\.json$/, "") + "_trades.json", JSON.stringify(tr));
  console.log("\nĐã ghi " + out + " (mã băm lõi " + lib.__HASH + ")");
}
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
module.exports = { CFG, analyze, genSignals, indicators, runAll, judge };
