"use strict";
/* M: họ MA (EMA/SMA) trên nến 15m — cắt nhau (X) và hồi về MA (P); 80 biến thể quét trên NỬA ĐẦU, chọn 1 biến thể tốt nhất mỗi luật,
   chấm điểm CHỈ trên NỬA SAU. Quy tắc khóa trong docs/PREREG-13-MA.md. Chạy NGOÀI app (Node ≥18). CHẠY ĐÚNG MỘT LẦN cho kết quả chính thức.
   Dùng: node tools/m_backtest.js [--coins ...] [--start 2021-12-01] [--end 2026-12-21] [--out m_result.json] | --selftest | --synthetic */
const fs = require("fs");
const E = require("./e_backtest.js"), lib = E.lib, arg = E.arg, fmt = E.fmt;
const CFG = { atrN: 14, slLook: 5, slPad: 0.1, minRisk: 0.5, maxRisk: 3, rr: 1.5, maxBars: 32, trailBars: 96, exits: ["F", "T2", "T3"], trend: 200, slope: 5, cost: 0.0015, nTrials: 23, alpha: 0.05, boot: 10000, warmDays: 30, minClusters: 60, top5: 0.5, minSel: 300,
  pairs: [[9, 21], [9, 50], [20, 50], [20, 100], [50, 200]], types: ["EE", "SS", "ES", "SE"], rules: ["X", "P"], filters: ["N", "T"] };
const MS15 = 9e5, DAY = 864e5;
function smaArr(c, n) { const o = new Array(c.length).fill(NaN); let s = 0; for (let i = 0; i < c.length; i++) { s += c[i].c; if (i >= n) s -= c[i - n].c; if (i >= n - 1) o[i] = s / n; } return o; }
function emaArr(c, n) { const o = new Array(c.length).fill(NaN); if (c.length < n) return o; let s = 0; for (let i = 0; i < n; i++) s += c[i].c; let e = s / n; o[n - 1] = e; const a = 2 / (n + 1); for (let i = n; i < c.length; i++) { e = c[i].c * a + e * (1 - a); o[i] = e; } return o; }
function atrArr(c, n) { const o = new Array(c.length).fill(NaN); let a = 0; for (let i = 1; i < c.length; i++) { const tr = Math.max(c[i].h - c[i].l, Math.abs(c[i].h - c[i - 1].c), Math.abs(c[i].l - c[i - 1].c)); if (i <= n) { a += tr; if (i === n) { a /= n; o[i] = a; } } else { a = (a * (n - 1) + tr) / n; o[i] = a; } } return o; }
function indicators(c) { const per = [9, 20, 21, 50, 100, 200], S = {}, Em = {}; per.forEach(p => { S[p] = smaArr(c, p); Em[p] = emaArr(c, p); }); return { S: S, E: Em, atr: atrArr(c, CFG.atrN), t200: S[CFG.trend] }; }
function vid(rule, ty, f, s, flt, ex) { return rule + "|" + ty + "|" + f + "/" + s + "|" + flt + "|" + ex; }
function allVariants() { const L = []; CFG.rules.forEach(r => CFG.types.forEach(ty => CFG.pairs.forEach(p => CFG.filters.forEach(fl => CFG.exits.forEach(ex => L.push({ id: vid(r, ty, p[0], p[1], fl, ex), rule: r, ty: ty, f: p[0], s: p[1], flt: fl, ex: ex })))))); return L; }
function genSignals(c, I, v) { /* trả [{at,dir}] ; at = nến xác nhận (đóng cửa), vào ở mở nến at+1 */
  const F = (v.ty[0] === "E" ? I.E : I.S)[v.f], Sl = (v.ty[1] === "E" ? I.E : I.S)[v.s], out = [];
  for (let i = CFG.trend + 1; i < c.length; i++) {
    const f = F[i], s = Sl[i], fp = F[i - 1], sp = Sl[i - 1]; if (!(f === f && s === s && fp === fp && sp === sp)) continue; let dir = 0;
    if (v.rule === "X") { if (fp <= sp && f > s) dir = 1; else if (fp >= sp && f < s) dir = -1; }
    else { const s5 = Sl[i - CFG.slope]; if (!(s5 === s5)) continue; const x = c[i];
      if (f > s && s > s5 && x.l <= f && x.c > f && x.c > x.o && c[i - 1].c > fp) dir = 1;
      else if (f < s && s < s5 && x.h >= f && x.c < f && x.c < x.o && c[i - 1].c < fp) dir = -1; }
    if (!dir) continue; if (v.flt === "T") { const t = I.t200[i]; if (!(t === t) || (dir === 1 ? !(c[i].c > t) : !(c[i].c < t))) continue; }
    out.push({ at: i, dir: dir }); }
  return out; }
function simTrade(c, i, dir, E0, SL, risk, ex, atr) { /* ex: F = TP cố định 1,5R · T2/T3 = SL dời theo (chandelier) cách cực trị 2/3·ATR14, không có TP, tối đa 96 nến */
  if (ex === "T2" || ex === "T3") { const td = (ex === "T2" ? 2 : 3) * atr; let stop = SL, best = E0;
    for (let k = i + 1; k <= Math.min(c.length - 1, i + CFG.trailBars); k++) { const x = c[k];
      if (dir === 1 ? x.l <= stop : x.h >= stop) { const px = dir === 1 ? Math.min(stop, x.o) : Math.max(stop, x.o); return { R: dir * (px - E0) / risk, ex: k }; }
      best = dir === 1 ? Math.max(best, x.h) : Math.min(best, x.l); const ns = best - dir * td; if (dir === 1 ? ns > stop : ns < stop) stop = ns;
      if (k === i + CFG.trailBars) return { R: dir * (x.c - E0) / risk, ex: k }; }
    return null; }
  const TP = E0 + dir * CFG.rr * risk;
  for (let k = i + 1; k <= Math.min(c.length - 1, i + CFG.maxBars); k++) { const x = c[k], slHit = dir === 1 ? x.l <= SL : x.h >= SL, tpHit = dir === 1 ? x.h >= TP : x.l <= TP;
    if (slHit) return { R: -1, ex: k }; if (tpHit) return { R: CFG.rr, ex: k }; if (k === i + CFG.maxBars) return { R: dir * (x.c - E0) / risk, ex: k }; }
  return null; }
function analyze(c, startMs, Iopt) { const I = Iopt || indicators(c), out = { n: {} }, cache = {};
  allVariants().forEach(v => { const ek = v.id.replace(/\|[^|]*$/, ""); const G = (cache[ek] = cache[ek] || genSignals(c, I, v)); let busy = -1; out[v.id] = []; out.n[v.id] = G.length;
    G.forEach(sg => { if (c[sg.at].t < startMs || sg.at + 1 >= c.length || sg.at + 1 <= busy) return; const a = I.atr[sg.at]; if (!(a > 0)) return;
      let ext = sg.dir === 1 ? Infinity : -Infinity; for (let k = sg.at - CFG.slLook + 1; k <= sg.at; k++) ext = sg.dir === 1 ? Math.min(ext, c[k].l) : Math.max(ext, c[k].h);
      const E0 = c[sg.at + 1].o, SL = ext - sg.dir * CFG.slPad * a, risk = sg.dir * (E0 - SL); if (!(risk > 0) || risk < CFG.minRisk * a || risk > CFG.maxRisk * a) return;
      const r = simTrade(c, sg.at, sg.dir, E0, SL, risk, v.ex, a); if (!r) return; busy = r.ex; const nr = r.R - CFG.cost * E0 / risk; out[v.id].push({ R: nr, tp: nr > 0 ? 1 : 0, t: c[sg.at + 1].t, dir: sg.dir, nb: r.ex - sg.at }); }); });
  return out; }
function cboot(trs, al) { const cl = {}; trs.forEach(t => { const k = t.dir + "|" + Math.floor(t.t / DAY); (cl[k] = cl[k] || { s: 0, n: 0 }); cl[k].s += t.R; cl[k].n++; });
  const cs = Object.values(cl), r = E.rng(777), ms = []; if (!cs.length) return { lo: NaN, hi: NaN };
  for (let b = 0; b < CFG.boot; b++) { let s = 0, m = 0; for (let k = 0; k < cs.length; k++) { const q = cs[Math.floor(r() * cs.length)]; s += q.s; m += q.n; } ms.push(s / m); }
  ms.sort((a, b) => a - b); return { lo: ms[Math.floor(al * CFG.boot)], hi: ms[Math.min(CFG.boot - 1, Math.floor((1 - al) * CFG.boot))] }; }
function top5share(trs) { const p = trs.filter(t => t.R > 0).map(t => t.R).sort((a, b) => b - a), tot = p.reduce((a, b) => a + b, 0); return tot > 0 ? p.slice(0, 5).reduce((a, b) => a + b, 0) / tot : NaN; }
function winStats(l) { /* R sau phí của các lệnh thắng (R>0): trung bình, trung vị, p90, xa nhất; và số nến giữ trung bình */
  const w = l.filter(t => t.R > 0).map(t => t.R).sort((a, b) => a - b); if (!w.length) return { n: 0 }; const q = p => w[Math.min(w.length - 1, Math.floor(p * w.length))];
  return { n: w.length, avg: w.reduce((a, b) => a + b, 0) / w.length, med: q(0.5), p90: q(0.9), max: w[w.length - 1], hold: l.reduce((a, t) => a + (t.nb || 0), 0) / l.length * 15 / 60 }; }
function judge(s) { return !!(s.n && s.clusters >= CFG.minClusters && s.lo > 0 && s.halves[0].e > 0 && s.halves[1].e > 0 && s.coins >= 10 && s.coinsPos / s.coins >= 0.6 && s.top5 <= CFG.top5); }
function runAll(data, tm, tq) { const coins = Object.keys(data), V = allVariants(), al = CFG.alpha / CFG.nTrials / 2, rows = [];
  V.forEach(v => { const l = []; coins.forEach((sy, si) => data[sy][v.id].forEach(t => l.push({ R: t.R, tp: t.tp, nb: t.nb, t: t.t, sy: sy, si: si, dir: t.dir, h: t.t < tq ? 0 : 1, half: t.t < tm ? 0 : 1 }))); l.sort((a, b) => a.t - b.t);
    const is = l.filter(t => t.half === 0), os = l.filter(t => t.half === 1), mean = a => a.length ? a.reduce((x, t) => x + t.R, 0) / a.length : NaN; rows.push({ v: v, l: l, isN: is.length, isE: mean(is), osN: os.length, osE: mean(os), w: winStats(l) }); });
  const sel = {}; CFG.rules.forEach(r => { const c = rows.filter(x => x.v.rule === r && x.isN >= CFG.minSel).sort((a, b) => b.isE - a.isE)[0]; if (c) sel[r] = c; });
  const res = {}; Object.keys(sel).forEach(r => { const os = sel[r].l.filter(t => t.half === 1), st = E.stats(os, al); if (st.n) { const cb = cboot(os, al); st.lo = cb.lo; st.hi = cb.hi; st.top5 = top5share(os); } res[r] = { id: sel[r].v.id, isN: sel[r].isN, isE: sel[r].isE, st: st, win: winStats(os) }; });
  return { rows: rows, sel: res, coins: coins }; }
function report(R) { const L = ["== MÀN SÀNG (nửa đầu, chỉ để chọn; KHÔNG phải kết luận) ==", "Biến thể | n nửa đầu | E(R) nửa đầu | n nửa sau | E(R) nửa sau (chỉ tham khảo) | R thắng TB | R thắng xa nhất (cả hai nửa, mô tả)"];
  R.rows.slice().sort((a, b) => (b.isE || -9) - (a.isE || -9)).forEach(x => L.push(x.v.id + " | " + x.isN + " | " + fmt(x.isE) + "R | " + x.osN + " | " + fmt(x.osE) + "R | " + (x.w.n ? fmt(x.w.avg) + "R | " + fmt(x.w.max) + "R" : "n/a")));
  L.push("", "== KẾT QUẢ CHÍNH THỨC (nửa sau, biến thể đã chọn ở nửa đầu; N_trials = " + CFG.nTrials + ") =="); Object.keys(R.sel).forEach(r => { const x = R.sel[r], s = x.st;
    L.push("Luật " + r + " → " + x.id + " (nửa đầu " + x.isN + " lệnh, E " + fmt(x.isE) + "R)");
    if (!s.n) { L.push("   nửa sau: 0 lệnh"); return; }
    L.push("   nửa sau: " + s.n + " lệnh | " + s.clusters + " cụm | win " + (s.win * 100).toFixed(0) + "% | E(R) sau phí " + fmt(s.e) + "R | CI cụm [" + fmt(s.lo) + ", " + fmt(s.hi) + "] | hai phần tư " + fmt(s.halves[0].e) + " (" + s.halves[0].n + "), " + fmt(s.halves[1].e) + " (" + s.halves[1].n + ") | mã dương " + s.coinsPos + "/" + s.coins + " | top-5 " + (s.top5 * 100).toFixed(0) + "%");
    L.push("   lệnh THẮNG (R sau phí): " + (x.win.n ? x.win.n + " lệnh | TB " + fmt(x.win.avg) + "R | trung vị " + fmt(x.win.med) + "R | p90 " + fmt(x.win.p90) + "R | XA NHẤT " + fmt(x.win.max) + "R | giữ lệnh TB " + x.win.hold.toFixed(1) + " giờ" : "không có"));
    L.push("   theo PREREG-13: " + (judge(s) ? "ĐẠT" : "KHÔNG ĐẠT") + " [≥60 cụm: " + (s.clusters >= CFG.minClusters) + ", cận dưới CI>0: " + (s.lo > 0) + ", hai phần tư dương: " + (s.halves[0].e > 0 && s.halves[1].e > 0) + ", ≥10 mã & ≥60% dương: " + (s.coins >= 10 && s.coinsPos / s.coins >= 0.6) + ", top-5 ≤50%: " + (s.top5 <= CFG.top5) + "]"); });
  if (!Object.keys(R.sel).length) L.push("Không biến thể nào đủ " + CFG.minSel + " lệnh ở nửa đầu."); return L.join("\n"); }
function flat(n, T0) { const a = []; for (let i = 0; i < n; i++) a.push({ t: (T0 || Date.UTC(2023, 0, 1)) + i * MS15, o: 100, h: 101, l: 99, c: 100, v: 1 }); return a; }
function selftest() { let ok = 0; const as = (x, m) => { if (!x) throw new Error("FAIL " + m); ok++; console.log("PASS " + m); };
  let c = []; for (let i = 0; i < 30; i++) c.push({ c: i + 1 }); as(smaArr(c, 5)[9] === 8, "SMA đúng"); as(Math.abs(emaArr(c, 5)[4] - 3) < 1e-9, "EMA hạt giống = SMA"); as(emaArr(c, 5)[29] > smaArr(c, 5)[29], "EMA bám giá hơn SMA khi tăng đều");
  as(allVariants().length === 240 && new Set(allVariants().map(v => v.id)).size === 240, "240 biến thể (80 vào lệnh × 3 cách thoát), id không trùng");
  const rr = E.rng(5); let px = 100; const rs = []; for (let i = 0; i < 40000; i++) { const o = px; px = Math.max(1, px * (1 + (rr() - .5) * .008)); rs.push({ t: Date.UTC(2023, 0, 1) + i * MS15, o: o, h: Math.max(o, px) * (1 + rr() * .002), l: Math.min(o, px) * (1 - rr() * .002), c: px, v: 1 }); }
  const I = indicators(rs), v = allVariants()[0], G = genSignals(rs, I, v); as(G.length > 50 && G.every(g => g.at > CFG.trend), "tín hiệu cắt sinh ra (" + G.length + ")");
  const I2 = indicators(rs.slice(0, 5000)), G2 = genSignals(rs.slice(0, 5000), I2, v); as(JSON.stringify(G.filter(g => g.at < 4990)) === JSON.stringify(G2.filter(g => g.at < 4990)), "tín hiệu không nhìn trước (cắt dữ liệu tương lai không đổi)");
  const fl = flat(900); as(allVariants().every(w => genSignals(fl, indicators(fl), w).length === 0), "giá phẳng: không tín hiệu");
  /* mô phỏng lệnh: Long vào 100, SL 99, rủi ro 1, TP 101,5 */
  const sc = [{ o: 100, h: 100, l: 100, c: 100 }, { o: 100, h: 101.6, l: 99.5, c: 101 }]; const t1 = simTrade(sc, 0, 1, 100, 99, 1); as(t1 && t1.R === 1.5, "TP trúng = +1,5R");
  const sc2 = [{ o: 100, h: 100, l: 100, c: 100 }, { o: 100, h: 101.6, l: 98.9, c: 101 }]; const t2 = simTrade(sc2, 0, 1, 100, 99, 1); as(t2 && t2.R === -1, "cùng nến chạm cả SL và TP → tính SL (thận trọng)");
  const trT = rs.map((x, i) => (i % 2 ? { ...x, c: x.c * 1.0003 } : x)); as(Array.isArray(analyze(trT, Date.UTC(2023, 0, 5))["X|EE|9/21|N|F"] || []), "analyze chạy");
  const a = analyze(rs, Date.UTC(2023, 0, 5)); const tm = Date.UTC(2023, 0, 1) + 20000 * MS15, rv = runAll({ A: a, B: a }, tm, tm + 10000 * MS15); as(Object.keys(rv.sel).length >= 1 && rv.rows.length === 240, "runAll chạy và chọn biến thể");
  Object.keys(rv.sel).forEach(r => as(rv.sel[r].st.n === 0 || rv.sel[r].st.n === rv.rows.find(x => x.v.id === rv.sel[r].id).osN, "kết quả chính thức chỉ gồm nửa sau (" + r + ")"));
  const tr = [{ o: 100, h: 100.2, l: 99.8, c: 100 }, { o: 100, h: 102, l: 99.9, c: 102 }, { o: 102, h: 105, l: 101.5, c: 105 }, { o: 105, h: 105.2, l: 103.9, c: 104 }]; const tt = simTrade(tr, 0, 1, 100, 99, 1, "T2", 0.5); as(tt && Math.abs(tt.R - 4) < 1e-9 && tt.ex === 3, "trailing 2·ATR: đỉnh 105 → dừng 104 → +4R");
  const tg = [{ o: 100, h: 100, l: 100, c: 100 }, { o: 98, h: 98.5, l: 97, c: 97.5 }]; const tx = simTrade(tg, 0, 1, 100, 99, 1, "T2", 0.5); as(tx && tx.R === -2, "trailing: gap xuống dưới SL → thoát ở giá mở cửa (−2R, trượt giá thật)");
  const ts = [{ o: 100, h: 100, l: 100, c: 100 }, { o: 100, h: 101.2, l: 98, c: 98.5 }]; as(simTrade(ts, 0, -1, 100, 101, 1, "T3", 0.5).R === -1, "trailing Short: chạm SL ban đầu = −1R");
  console.log("\nselftest m_backtest: " + ok + " kiểm tra OK"); }
async function main() { if (arg("selftest", false)) return selftest();
  const out = arg("out", "m_result.json"), start = arg("start", "2021-12-01"), end = arg("end", "2026-12-21"), meta = { start: start, end: end }, data = {};
  const coins = String(arg("coins", "BTC,ETH,SOL,BNB,XRP,DOGE,ADA,AVAX,LINK,LTC")).split(",").map(s => s.trim().toUpperCase()), t0 = Date.parse(start + "T00:00:00Z"), t1 = Date.parse(end + "T00:00:00Z") + DAY, tm = (t0 + t1) / 2, tq = (tm + t1) / 2;
  if (arg("synthetic", false)) { let px = 100; const rr = E.rng(9), T0 = Date.UTC(2021, 2, 1); ["S1", "S2", "S3"].forEach(sy => { const cs = []; for (let i = 0; i < 96 * 1700; i++) { const o = px; px = Math.max(1, px * (1 + (rr() - .5) * .006)); cs.push({ t: T0 + i * MS15, o: o, h: Math.max(o, px) * (1 + rr() * .002), l: Math.min(o, px) * (1 - rr() * .002), c: px, v: 100 }); } data[sy] = analyze(cs, t0); }); }
  else { const ws = new Date(t0 - CFG.warmDays * DAY).toISOString().slice(0, 10);
    for (const sy of coins) { const sym = sy + "USDT"; process.stdout.write("Tải " + sym + " 15m… "); const c = await E.loadKlines(sym, ws, end, "15m"); console.log(c.length + " nến"); if (c.length < 50000) { console.log("  BỎ " + sym + ": thiếu dữ liệu"); continue; } data[sy] = analyze(c, t0); console.log("  xong " + sym); } }
  meta.coins = Object.keys(data); const R = runAll(data, tm, tq), txt = report(R); console.log("\n" + txt);
  fs.writeFileSync(out, JSON.stringify({ when: new Date().toISOString(), title: "Báo cáo backtest M (họ MA 15m)", core: lib.__HASH, cfg: CFG, meta: meta, screen: R.rows.map(x => ({ id: x.v.id, isN: x.isN, isE: x.isE, osN: x.osN, osE: x.osE })), sel: R.sel }, null, 1));
  console.log("\nĐã ghi " + out + " (mã băm lõi " + lib.__HASH + ")"); }
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
module.exports = { CFG, analyze, genSignals, indicators, runAll, judge, allVariants };
