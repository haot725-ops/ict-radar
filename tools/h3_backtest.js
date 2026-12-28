"use strict";
/* H3 (PREREG-18): quét thanh khoản H1 → CHỜ NẾN XÁC NHẬN rồi mới vào (ý tưởng của người dùng, giống CISD).
   Nến quét S (như H). Nến kế C phải ĐÓNG CỬA vượt mốc tham chiếu (ref ∈ {giá mở S, mốc thanh khoản, giá mở chuỗi nến ngược trước đó = CISD}).
   Vào: LIM = lệnh giới hạn tại ref (chờ giá hồi, tối đa 6 nến) hoặc MKT = mở cửa nến sau C. SL = râu cực trị của S và C ∓ 0,5·ATR. TP = đỉnh/đáy H4, R:R ≥ 3.
   Lọc sideway tùy chọn; thoát F (TP cố định) hoặc B (dời SL về hòa vốn khi +1R). Xu hướng H4 chỉ gắn nhãn.
   Quy tắc khóa: docs/PREREG-18-CONFIRM.md. Chạy ngoài app (Node ≥18). CHẠY ĐÚNG MỘT LẦN cho kết quả chính thức.
   Dùng: node tools/h3_backtest.js [--coins ...] [--start 2021-12-01] [--end 2026-12-21] [--out h3_result.json] [--viewer h3_viewer.html] | --selftest | --synthetic */
const fs = require("fs");
const E = require("./e_backtest.js"), lib = E.lib, arg = E.arg, fmt = E.fmt;
const H = 3600e3, H4 = 4 * H, DAY = 864e5;
const CFG = { atrN: 14, pad: 0.1, maxRiskAtr4: 2, minRiskAtr1: 0.3, smaN: 50, slope: 6, piv4: 2, look4: 60, sweepLook: 48, maxBarsF: 48, maxBarsT: 96, trailK: 1.5, cost: 0.0015, makerCost: 0.0004,
  nTrials: 31, alpha: 0.05, boot: 10000, warmDays: 40, minClusters: 60, top5: 0.5, minSel: 150, ks: [5], biases: ["N"], rrs: [3], exits: ["F", "B"], refs: ["O", "L", "C"], ents: ["LIM", "MKT"], chops: [0, 1], fillBars: 6, beR: 1, pad: 0.5, chopBars: 5, topLook: 24, topTol: 0.1, closeFrac: 0.6, depthAtr: 0.15, maxRangeAtr: 3, sample: 150, bars: { pre: 30, post: 12, max: 160 } };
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
function simOne(p, cd, v, cn) { const c = p.c1, i = cd.i, dir = cd.dir, S = c[i], C = c[i + 1]; if (!C) return null; cn.cand++;
  let ref; if (v.ref === "O") ref = S.o; else if (v.ref === "L") ref = cd.lv; else { const bear = x => dir === 1 ? x.c < x.o : x.c > x.o, m = bear(S) ? i : i - 1; if (m < 0 || !bear(c[m])) { cn.nocisd++; return null; } let st = m; while (st - 1 >= 0 && bear(c[st - 1]) && m - st < 8) st--; ref = c[st].o; }
  if (!(dir * (C.c - ref) > 0 && dir * (C.c - cd.lv) > 0)) return null; cn.conf++;
  if (v.chop) { let w = 0, r = 0; for (let m = i - CFG.chopBars; m <= i + 1; m++) { if (m < 0) continue; const d = dir * (c[m].c - cd.lv); if (d < 0) w++; else if (d > 0) r++; } if (w >= 2 && r >= 2) { cn.chop++; return null; } }
  const a1 = p.atr1[i], J = p.J[i + 1]; if (!(a1 > 0) || J < 0) return null; const a4 = p.atr4[J]; if (!(a4 > 0)) return null;
  const ex = dir === 1 ? Math.min(S.l, C.l) : Math.max(S.h, C.h), SL = ex - dir * CFG.pad * a1; let ke = -1, E0 = 0;
  if (v.ent === "MKT") { ke = i + 2; if (ke >= c.length) return null; E0 = c[ke].o; }
  else { for (let k = i + 2; k <= Math.min(c.length - 1, i + 1 + CFG.fillBars); k++) { const x = c[k]; if (dir === 1 ? x.l <= ref : x.h >= ref) { ke = k; E0 = dir === 1 ? Math.min(ref, x.o) : Math.max(ref, x.o); break; } } if (ke < 0) { cn.nofill++; return null; } }
  const risk = dir * (E0 - SL); if (!(risk > 0) || risk < CFG.minRiskAtr1 * a1 || risk > CFG.maxRiskAtr4 * a4) { cn.risk++; return null; }
  const T = target(p, dir === 1 ? p.cH : p.cL, J, E0, dir); if (T === null) { cn.nott++; return null; } const rr0 = dir * (T - E0) / risk; if (rr0 < v.rr) { cn.rr++; return null; }
  let stop = SL, mfe = 0, res = null; const mb = CFG.maxBarsF;
  for (let k = ke; k <= Math.min(c.length - 1, ke + mb); k++) { const x = c[k], sH = dir === 1 ? x.l <= stop : x.h >= stop, tH = dir === 1 ? x.h >= T : x.l <= T;
    if (sH) { res = { px: stop, R: dir * (stop - E0) / risk, k: k, why: stop === SL ? "SL" : "BE" }; break; } if (tH) { mfe = Math.max(mfe, rr0); res = { px: T, R: rr0, k: k, why: "TP" }; break; }
    mfe = Math.max(mfe, dir * ((dir === 1 ? x.h : x.l) - E0) / risk); if (v.ex === "B" && stop === SL && mfe >= CFG.beR) stop = E0;
    if (k === ke + mb) { res = { px: x.c, R: dir * (x.c - E0) / risk, k: k, why: "T" }; break; } }
  if (!res) return null; const fee = CFG.cost * E0 / risk; cn.fill++;
  return { d: dir, i: ke - 1, t: c[ke].t, e: E0, sl: SL, tg: T, lv: cd.lv, rf: ref, rr0: rr0, x: res.px, xi: res.k, why: res.why, g: res.R, R: res.R - fee, Rm: res.R - CFG.makerCost * E0 / risk, fee: fee, mfe: mfe, nb: res.k - ke, risk: risk / E0, tr: cd.tr }; }
function allVariants() { const L = [], RN = { O: "mở-nến-quét", L: "mốc-thanh-khoản", C: "CISD" }; CFG.refs.forEach(rf => CFG.ents.forEach(en => CFG.chops.forEach(ch => CFG.exits.forEach(x => L.push({ id: "xác-nhận:" + RN[rf] + "|" + (en === "LIM" ? "limit" : "thị-trường") + "|" + (ch ? "lọc-sideway" : "không-lọc") + "|" + (x === "B" ? "hòa-vốn+1R" : "TP-cố-định"), k: CFG.ks[0], bias: "N", rr: CFG.rrs[0], ex: x, ref: rf, ent: en, chop: ch }))))); return L; }
function analyze(c1, startMs) { const p = prep(c1), out = { p: p, tr: {}, cn: {} }, cc = {}; allVariants().forEach(v => { const key = v.k + v.bias, cds = (cc[key] = cc[key] || candidates(p, v.k, v.bias)), L = []; let busy = -1;
  cds.forEach(cd => { if (c1[cd.i].t < startMs || cd.i + 1 <= busy) return; const cnv = (out.cn[v.id] = out.cn[v.id] || { cand: 0, conf: 0, chop: 0, nocisd: 0, nofill: 0, risk: 0, nott: 0, rr: 0, fill: 0 }), r = simOne(p, cd, v, cnv); if (!r) return; busy = r.xi; L.push(r); }); out.tr[v.id] = L; }); return out; }
function cboot(trs, al) { const cl = {}; trs.forEach(t => { const k = t.d + "|" + Math.floor(t.t / DAY); (cl[k] = cl[k] || { s: 0, n: 0 }); cl[k].s += t.R; cl[k].n++; }); const cs = Object.values(cl), r = E.rng(777), ms = []; if (!cs.length) return { lo: NaN, hi: NaN };
  for (let b = 0; b < CFG.boot; b++) { let s = 0, m = 0; for (let k = 0; k < cs.length; k++) { const q = cs[Math.floor(r() * cs.length)]; s += q.s; m += q.n; } ms.push(s / m); } ms.sort((a, b) => a - b); return { lo: ms[Math.floor(al * CFG.boot)], hi: ms[Math.min(CFG.boot - 1, Math.floor((1 - al) * CFG.boot))] }; }
function top5share(trs) { const p = trs.filter(t => t.R > 0).map(t => t.R).sort((a, b) => b - a), tot = p.reduce((a, b) => a + b, 0); return tot > 0 ? p.slice(0, 5).reduce((a, b) => a + b, 0) / tot : NaN; }
function judge(s) { return !!(s.n && s.clusters >= CFG.minClusters && s.lo > 0 && s.halves[0].e > 0 && s.halves[1].e > 0 && s.coins >= 10 && s.coinsPos / s.coins >= 0.6 && s.top5 <= CFG.top5); }
const mean = a => a.length ? a.reduce((x, t) => x + t, 0) / a.length : NaN, qtl = (a, p) => { if (!a.length) return NaN; const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
function describe(l, t0, t1) { /* tần suất, tỉ lệ thoát, độ đi xa — mô tả, không dùng để chọn */
  const days = Math.max(1, (t1 - t0) / DAY), byDay = {}; l.forEach(t => { const d = Math.floor(t.t / DAY); byDay[d] = (byDay[d] || 0) + 1; }); const dv = Object.values(byDay), n = l.length, w = l.filter(t => t.R > 0).map(t => t.R);
  const why = {}; l.forEach(t => why[t.why] = (why[t.why] || 0) + 1); const sh = x => n ? (why[x] || 0) / n : 0, fm = l.map(t => t.mfe);
  return { n: n, perDay: n / days, daysWith1: dv.length / days, daysWith2: dv.filter(x => x >= 2).length / days, maxDay: dv.length ? Math.max.apply(0, dv) : 0, long: n ? l.filter(t => t.d === 1).length / n : 0, hold: mean(l.map(t => t.nb)), riskPct: mean(l.map(t => t.risk)) * 100, rr0: mean(l.map(t => t.rr0)), feeR: mean(l.map(t => t.fee)),
    tp: sh("TP"), sl: sh("SL"), ts: sh("TS"), be: sh("BE"), tm: sh("T"), win: n ? w.length / n : NaN, winAvg: mean(w), winMed: qtl(w, 0.5), winP90: qtl(w, 0.9), winMax: w.length ? Math.max.apply(0, w) : NaN, gross: mean(l.map(t => t.g)) - 0, eMaker: mean(l.map(t => t.Rm)),
    mfe1: n ? fm.filter(x => x >= 1).length / n : NaN, mfe2: n ? fm.filter(x => x >= 2).length / n : NaN, mfe3: n ? fm.filter(x => x >= 3).length / n : NaN, mfe5: n ? fm.filter(x => x >= 5).length / n : NaN, mfeMed: qtl(fm, 0.5) }; }
function runAll(data, tm, tq, t0, t1) { const coins = Object.keys(data), V = allVariants(), al = CFG.alpha / CFG.nTrials / 2, rows = [];
  V.forEach(v => { const l = []; coins.forEach((sy, si) => data[sy].tr[v.id].forEach(t => l.push(Object.assign({}, t, { sy: sy, si: si, dir: t.d, tp: t.R > 0 ? 1 : 0, h: t.t < tq ? 0 : 1, half: t.t < tm ? 0 : 1 })))); l.sort((a, b) => a.t - b.t);
    const is = l.filter(t => t.half === 0), os = l.filter(t => t.half === 1); rows.push({ v: v, l: l, isN: is.length, isE: mean(is.map(t => t.R)), osN: os.length, osE: mean(os.map(t => t.R))}); });
  const sel = {}; CFG.exits.forEach(x => { const c = rows.filter(r => r.v.ex === x && r.isN >= CFG.minSel).sort((a, b) => b.isE - a.isE)[0]; if (c) sel[x] = c; });
  const res = {}; Object.keys(sel).forEach(x => { const r = sel[x], os = r.l.filter(t => t.half === 1), st = E.stats(os, al); if (st.n) { const cb = cboot(os, al); st.lo = cb.lo; st.hi = cb.hi; st.top5 = top5share(os); } const ta = os.filter(t => t.tr), tc = os.filter(t => !t.tr); res[x] = { id: r.v.id, isN: r.isN, isE: r.isE, st: st, all: describe(r.l, t0, t1), os: describe(os, tm, t1), trend: { aligned: { n: ta.length, e: mean(ta.map(t => t.R)) }, counter: { n: tc.length, e: mean(tc.map(t => t.R)) } }, feeAvg: mean(os.map(t => t.fee)), funnel: coins.reduce((a, sy) => { const q = data[sy].cn[r.v.id] || {}; Object.keys(q).forEach(k => a[k] = (a[k] || 0) + q[k]); return a; }, {}) }; });
  return { rows: rows, sel: res, coins: coins }; }
const P = x => (x * 100).toFixed(0) + "%";
function report(R) { const L = ["== MÀN SÀNG (nửa đầu, chỉ để chọn; KHÔNG phải kết luận) ==", "Biến thể | n nửa đầu | E(R) nửa đầu | n nửa sau | E(R) nửa sau (chỉ tham khảo)"];
  R.rows.slice().sort((a, b) => (b.isE || -9) - (a.isE || -9)).forEach(x => L.push(x.v.id + " | " + x.isN + " | " + fmt(x.isE) + "R | " + x.osN + " | " + fmt(x.osE) + "R"));
  L.push("", "== KẾT QUẢ CHÍNH THỨC (nửa sau, biến thể chọn ở nửa đầu; N_trials = " + CFG.nTrials + ") ==");
  Object.keys(R.sel).forEach(x => { const r = R.sel[x], s = r.st, a = r.all, o = r.os; L.push("", "Cách thoát " + x + " → " + r.id + " (nửa đầu " + r.isN + " lệnh, E " + fmt(r.isE) + "R)");
    if (!s.n) { L.push("   nửa sau: 0 lệnh"); return; }
    L.push("   nửa sau: " + s.n + " lệnh | " + s.clusters + " cụm | win " + P(s.win) + " | E(R) sau phí " + fmt(s.e) + "R | CI cụm [" + fmt(s.lo) + ", " + fmt(s.hi) + "] | hai phần tư " + fmt(s.halves[0].e) + " (" + s.halves[0].n + "), " + fmt(s.halves[1].e) + " (" + s.halves[1].n + ") | mã dương " + s.coinsPos + "/" + s.coins + " | top-5 " + P(s.top5));
    L.push("   theo PREREG-18: " + (judge(s) ? "ĐẠT" : "KHÔNG ĐẠT") + " [≥60 cụm: " + (s.clusters >= CFG.minClusters) + ", cận dưới CI>0: " + (s.lo > 0) + ", hai phần tư dương: " + (s.halves[0].e > 0 && s.halves[1].e > 0) + ", ≥10 mã & ≥60% dương: " + (s.coins >= 10 && s.coinsPos / s.coins >= 0.6) + ", top-5 ≤50%: " + (s.top5 <= CFG.top5) + "]");
    L.push("   TẦN SUẤT (cả giai đoạn, mọi tín hiệu, 10 mã): " + a.n + " kèo | TB " + a.perDay.toFixed(2) + " kèo/ngày | " + P(a.daysWith1) + " số ngày có ≥1 kèo | " + P(a.daysWith2) + " số ngày có ≥2 kèo | nhiều nhất " + a.maxDay + " kèo/ngày | " + P(a.long) + " là Long");
    const fn = r.funnel; L.push("   PHỄU (cả giai đoạn): " + fn.cand + " nến quét → " + fn.conf + " có nến xác nhận → bỏ do sideway " + (fn.chop || 0) + (fn.nocisd ? " · không có chuỗi CISD " + fn.nocisd : "") + " · không khớp limit " + (fn.nofill || 0) + " · rủi ro ngoài khoảng " + (fn.risk || 0) + " · không có mục tiêu H4 " + (fn.nott || 0) + " · R:R<3 " + (fn.rr || 0) + " → " + fn.fill + " lệnh");
    L.push("   NHÃN XU HƯỚNG H4 (nửa sau, mô tả, không lọc): thuận " + r.trend.aligned.n + " lệnh E " + fmt(r.trend.aligned.e) + "R · ngược " + r.trend.counter.n + " lệnh E " + fmt(r.trend.counter.e) + "R");
    L.push("   LỆNH: rủi ro TB " + a.riskPct.toFixed(2) + "% giá | R:R tới đỉnh/đáy H4 TB " + a.rr0.toFixed(1) + " | phí TB " + fmt(a.feeR) + "R | giữ TB " + a.hold.toFixed(1) + " giờ");
    L.push("   KẾT THÚC (nửa sau): TP " + P(o.tp) + " · SL " + P(o.sl) + " · hòa vốn " + P(o.be) + " · hết giờ " + P(o.tm) + " | trước phí " + fmt(o.gross) + "R · sau phí taker " + fmt(s.e) + "R · sau phí maker " + fmt(o.eMaker) + "R");
    L.push("   ĐI XA (nửa sau, độ đi xa tối đa của giá theo R): trung vị " + o.mfeMed.toFixed(2) + "R | ≥1R " + P(o.mfe1) + " | ≥2R " + P(o.mfe2) + " | ≥3R " + P(o.mfe3) + " | ≥5R " + P(o.mfe5));
    L.push("   LỆNH THẮNG (R sau phí): TB " + fmt(o.winAvg) + "R | trung vị " + fmt(o.winMed) + "R | p90 " + fmt(o.winP90) + "R | xa nhất " + fmt(o.winMax) + "R"); });
  if (!Object.keys(R.sel).length) L.push("Không biến thể nào đủ " + CFG.minSel + " lệnh ở nửa đầu."); return L.join("\n"); }
/* ---- mẫu lệnh cho trình xem ---- */
function pickSample(l, n) { const r = E.rng(777), sh = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; };
  const top = l.slice().sort((a, b) => b.mfe - a.mfe).slice(0, 20), rest = l.filter(t => top.indexOf(t) < 0), W = sh(rest.filter(t => t.R > 0)), S = sh(rest.filter(t => t.R <= 0 && t.why !== "T")), T = sh(rest.filter(t => t.R <= 0 && t.why === "T")), q = Math.max(0, Math.floor((n - top.length) / 3)), out = top.concat(W.slice(0, q), S.slice(0, q), T.slice(0, q));
  return out.sort((a, b) => a.t - b.t); }
function buildSample(R, data) { const V = []; Object.keys(R.sel).forEach(x => { const r = R.sel[x], rows = R.rows.find(q => q.v.id === r.id), smp = pickSample(rows.l, CFG.sample), C = R.coins;
  V.push({ id: r.id, ex: x, trades: smp.map(t => { const c1 = data[t.sy].p.c1, a = Math.max(0, t.i - CFG.bars.pre), b = Math.min(c1.length - 1, Math.max(t.xi, t.i + 1) + CFG.bars.post), bars = []; for (let k = a; k <= b; k++) { const z = c1[k]; bars.push([z.t, +z.o.toPrecision(7), +z.h.toPrecision(7), +z.l.toPrecision(7), +z.c.toPrecision(7)]); }
    return { coin: t.sy, d: t.d, t: t.t, e: t.e, sl: t.sl, tp: t.tg, lv: t.lv, x: t.x, why: t.why, R: +t.R.toFixed(3), g: +t.g.toFixed(3), mfe: +t.mfe.toFixed(2), rr0: +t.rr0.toFixed(2), rf: t.rf, tr: t.tr ? 1 : 0, bi: t.i - a, xi: t.xi - a, bars: bars.slice(0, CFG.bars.max) }; }) }); }); return V; }
const VIEW = String.raw`<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Trình xem kèo — quét thanh khoản + TP H4</title>
<style>*{box-sizing:border-box}body{margin:0;background:#0f1420;color:#e6e9f0;font:14px/1.45 system-ui,sans-serif}.w{max-width:960px;margin:0 auto;padding:10px}h1{font-size:16px;margin:4px 0 8px}
.r{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0}select,button{background:#1c2333;color:#e6e9f0;border:1px solid #2c3550;border-radius:10px;padding:8px 12px;font:inherit}button.on{background:#d9a07a;color:#111;border-color:#d9a07a}
canvas{width:100%;height:360px;display:block;background:#121826;border-radius:12px;touch-action:pan-y}.i{margin:8px 0;padding:10px;border-radius:12px;background:#171e2e}.k{color:#8c96ad}.g{color:#089981}.b{color:#F23645}small{color:#8c96ad}</style></head><body><div class="w">
<h1>Trình xem kèo · quét thanh khoản + TP đỉnh/đáy H4</h1><div class="r"><select id="v"></select><select id="f"><option value="all">Tất cả</option><option value="win">Thắng</option><option value="loss">Chạm SL / lỗ</option><option value="time">Hết giờ</option><option value="be">Hòa vốn</option><option value="far">Đi xa ≥3R</option></select></div>
<canvas id="c"></canvas><div class="i" id="inf"></div><div class="r"><button id="p">◀ Trước</button><button id="n">Sau ▶</button><span id="pos" class="k" style="align-self:center"></span></div>
<small>Xanh = vùng lãi tới TP (đỉnh/đáy H4 gần nhất). Đỏ = vùng lỗ tới SL. Cam đứt = mức thanh khoản bị quét. Tím = mốc xác nhận. Xám = giá vào. Dữ liệu là mẫu ngẫu nhiên cố định + 20 kèo đi xa nhất, không phải toàn bộ.</small></div>
<script>var D=__DATA__,vi=0,fl="all",L=[],ix=0,cv=document.getElementById("c"),x=cv.getContext("2d"),WH={TP:"Chạm TP (đỉnh/đáy H4)",SL:"Chạm SL",T:"Hết giờ",TS:"Trailing stop",BE:"Dời SL về hòa vốn rồi bị quét"};
var sv=document.getElementById("v");D.forEach(function(a,i){var o=document.createElement("option");o.value=i;o.textContent=a.id;sv.appendChild(o)});
function fa(t){return fl==="all"||(fl==="win"&&t.R>0)||(fl==="loss"&&t.R<=0&&t.why!=="T")||(fl==="time"&&t.why==="T")||(fl==="be"&&t.why==="BE")||(fl==="far"&&t.mfe>=3)}
function bd(){L=(D[vi]?D[vi].trades:[]).filter(fa);ix=0;dr()}
function pf(v){return v>=100?v.toFixed(2):v>=1?v.toFixed(4):v.toPrecision(5)}
function dr(){var dpr=window.devicePixelRatio||1,W=cv.clientWidth,Hh=360;cv.width=W*dpr;cv.height=Hh*dpr;x.setTransform(dpr,0,0,dpr,0,0);x.clearRect(0,0,W,Hh);var inf=document.getElementById("inf"),ps=document.getElementById("pos");if(!L.length){inf.textContent="Không có kèo nào khớp bộ lọc.";ps.textContent="";return}
var t=L[ix],B=t.bars,n=B.length,lo=Infinity,hi=-Infinity,i;for(i=0;i<n;i++){lo=Math.min(lo,B[i][3]);hi=Math.max(hi,B[i][2])}[t.sl,t.e,t.lv].forEach(function(v){lo=Math.min(lo,v);hi=Math.max(hi,v)});var sp=hi-lo,tpv=t.tp,far=false;if(t.d===1&&tpv>hi+sp*.5){tpv=hi+sp*.5;far=true}if(t.d===-1&&tpv<lo-sp*.5){tpv=lo-sp*.5;far=true}lo=Math.min(lo,tpv);hi=Math.max(hi,tpv);var pd=(hi-lo)*.06;lo-=pd;hi+=pd;
var AX=66,pw=W-AX,cw=pw/(n+2),Y=function(v){return 12+(hi-v)/(hi-lo)*(Hh-24)},X=function(j){return (j+1.5)*cw};
var x0=X(t.bi+1)-cw/2,x1=X(t.xi)+cw/2;x.fillStyle="rgba(8,153,129,.16)";x.fillRect(x0,Math.min(Y(t.e),Y(tpv)),x1-x0,Math.abs(Y(t.e)-Y(tpv)));x.fillStyle="rgba(242,54,69,.16)";x.fillRect(x0,Math.min(Y(t.e),Y(t.sl)),x1-x0,Math.abs(Y(t.e)-Y(t.sl)));
function ln(v,c,d,lb,xs,pv){var yy=Y(pv===undefined?v:pv);x.strokeStyle=c;x.lineWidth=1.2;x.setLineDash(d);x.beginPath();x.moveTo(xs,yy);x.lineTo(pw,yy);x.stroke();x.setLineDash([]);x.fillStyle=c;x.font="11px system-ui";x.textAlign="left";x.fillText(lb+(pv!==undefined&&far?"↑ ":" ")+pf(v),pw+3,yy+4)}
ln(t.lv,"#FF9800",[2,4],"Quét",X(Math.max(0,t.bi-12)));ln(t.rf,"#B388FF",[3,3],"Xác nhận",X(Math.max(0,t.bi-12)));ln(t.tp,"#089981",[6,4],"TP",x0,tpv);ln(t.sl,"#F23645",[],"SL",x0);ln(t.e,"#9aa3b8",[],"Vào",x0);
for(i=0;i<n;i++){var b=B[i],up=b[4]>=b[1],c=up?"#089981":"#F23645",xx=X(i);x.strokeStyle=c;x.fillStyle=c;x.lineWidth=1;x.beginPath();x.moveTo(xx,Y(b[2]));x.lineTo(xx,Y(b[3]));x.stroke();var y1=Y(Math.max(b[1],b[4])),y2=Y(Math.min(b[1],b[4]));x.fillRect(xx-cw*.34,y1,cw*.68,Math.max(1,y2-y1))}
x.fillStyle="#FF9800";x.beginPath();x.moveTo(X(t.bi),Y(t.d===1?B[t.bi][3]:B[t.bi][2])+(t.d===1?16:-16));x.lineTo(X(t.bi)-6,Y(t.d===1?B[t.bi][3]:B[t.bi][2])+(t.d===1?6:-6));x.lineTo(X(t.bi)+6,Y(t.d===1?B[t.bi][3]:B[t.bi][2])+(t.d===1?6:-6));x.fill();
x.fillStyle=t.R>0?"#089981":"#F23645";x.beginPath();x.arc(X(t.xi),Y(t.x),5,0,6.3);x.fill();x.fillStyle="#fff";x.font="bold 12px system-ui";x.textAlign="center";x.fillText(WH[t.why]+" "+(t.R>0?"+":"")+t.R+"R",Math.min(pw-80,Math.max(80,X(t.xi))),Y(t.x)+(t.d===1===(t.R>0)?-12:20));
var dt=new Date(t.t).toISOString().replace("T"," ").slice(0,16)+" UTC";inf.innerHTML="<b>"+t.coin+"</b> · "+(t.d===1?"<span class=g>LONG</span>":"<span class=b>SHORT</span>")+" · "+dt+"<br>"+(t.tr?"<span class=g>THUẬN xu hướng H4</span>":"<span class=b>NGƯỢC xu hướng H4</span>")+" · <span class=k>R:R tới mục tiêu H4:</span> "+t.rr0+" · <span class=k>Kết quả sau phí:</span> <b class="+(t.R>0?"g":"b")+">"+(t.R>0?"+":"")+t.R+"R</b> ("+WH[t.why]+") · <span class=k>Giá đi xa nhất:</span> "+t.mfe+"R";ps.textContent=(ix+1)+" / "+L.length}
sv.onchange=function(){vi=+sv.value;bd()};document.getElementById("f").onchange=function(e){fl=e.target.value;bd()};document.getElementById("p").onclick=function(){if(L.length){ix=(ix-1+L.length)%L.length;dr()}};document.getElementById("n").onclick=function(){if(L.length){ix=(ix+1)%L.length;dr()}};
var sx=0;cv.addEventListener("touchstart",function(e){sx=e.touches[0].clientX},{passive:true});cv.addEventListener("touchend",function(e){var d=e.changedTouches[0].clientX-sx;if(Math.abs(d)>50&&L.length){ix=(ix+(d<0?1:-1)+L.length)%L.length;dr()}});bd();</script></body></html>`;
function buildViewer(V) { return VIEW.replace("__DATA__", JSON.stringify(V).replace(/</g, "\\u003c")); }
function mk(n, T0, seed) { const r = E.rng(seed), a = []; let px = 100, tr = 0; for (let i = 0; i < n; i++) { if (i % 300 === 0) tr = (r() - .5) * .004; const o = px; px = Math.max(1, px * (1 + tr + (r() - .5) * .012)); a.push({ t: T0 + i * H, o: o, h: Math.max(o, px) * (1 + r() * .004), l: Math.min(o, px) * (1 - r() * .004), c: px, v: 1 }); } return a; }
function selftest() { let ok = 0; const as = (x, m) => { if (!x) throw new Error("FAIL " + m); ok++; console.log("PASS " + m); };
  const T0 = Date.UTC(2023, 0, 1), c = mk(2000, T0, 3), c4 = agg4(c); as(c4.length === 500 && c4[0].c === c[3].c, "gộp H1→H4 đúng");
  const p = prep(c); as(p.J[0] === -1 && p.J[3] === 0 && p.J[7] === 1, "nến H4 'đã đóng' ánh xạ không nhìn trước");
  /* dựng tay: nền sóng sin, nến 300 quét đáy với râu xuống 85 (mở 100,2, đóng 100,3), nến 301 đóng 101,5 */
  const mkS = (mod) => { const s = []; for (let i = 0; i < 520; i++) { const b = 100 + 3 * Math.sin(i / 7); s.push({ t: T0 + i * H, o: b, h: b + .6, l: b - .6, c: b + .1, v: 1 }); } mod(s); return s; };
  const base = 100 + 3 * Math.sin(300 / 7);
  const scen = mod => { const s = mkS(x => { x[300] = { t: T0 + 300 * H, o: base + .3, h: base + .6, l: 85, c: base + .5, v: 1 }; mod(x); }); return s; };
  const okC = x => { x[301] = { t: T0 + 301 * H, o: base + .5, h: base + 1.5, l: base + .2, c: base + 1.2, v: 1 }; };
  const s1 = scen(okC), p1 = prep(s1), cd1 = candidates(p1, 5, "N").filter(x => x.i === 300 && x.dir === 1); as(cd1.length === 1, "cú quét dựng tay được nhận (Long, nến 300)");
  const V = (rf, en, ch, ex) => allVariants().find(v => v.ref === rf && v.ent === en && v.chop === ch && v.ex === ex);
  const cn = () => ({ cand: 0, conf: 0, chop: 0, nocisd: 0, nofill: 0, risk: 0, nott: 0, rr: 0, fill: 0 });
  const old = { rr: CFG.rrs[0], minR: CFG.minRiskAtr1, maxR: CFG.maxRiskAtr4 }; const vm = Object.assign({}, V("O", "MKT", 0, "F"), { rr: 0 }); CFG.maxRiskAtr4 = 99;
  const t1 = simOne(p1, cd1[0], vm, cn()) || null;
  as(t1 && t1.d === 1 && t1.e === s1[302].o && Math.abs(t1.sl - (85 - CFG.pad * p1.atr1[300])) < 1e-9, "MKT: vào ở mở cửa nến sau nến xác nhận, SL = râu thấp nhất của S và C − 0,5·ATR");
  const s2 = scen(x => { x[301] = { t: T0 + 301 * H, o: base + .5, h: base + .7, l: base - .1, c: base + .2, v: 1 }; }), p2 = prep(s2), cd2 = candidates(p2, 5, "N").filter(x => x.i === 300 && x.dir === 1);
  as(cd2.length === 1 && simOne(p2, cd2[0], Object.assign({}, vm, { ref: "O" }), cn()) === null, "nến C đóng cửa dưới giá mở của S (ref=O): KHÔNG có kèo");
  const s3 = scen(x => { x[301] = { t: T0 + 301 * H, o: base + .5, h: base + 1.5, l: 80, c: base + 1.2, v: 1 }; }), p3 = prep(s3), cd3 = candidates(p3, 5, "N").filter(x => x.i === 300 && x.dir === 1), t3 = simOne(p3, cd3[0], vm, cn());
  as(t3 && Math.abs(t3.sl - (80 - CFG.pad * p3.atr1[300])) < 1e-9, "quét sâu hơn ở nến C: SL theo râu sâu hơn (80)");
  const vl = Object.assign({}, V("O", "LIM", 0, "F"), { rr: 0 }), cl = cn(), t4 = simOne(p1, cd1[0], vl, cl);
  as(cl.conf === 1 && (t4 === null ? cl.nofill === 1 : (t4.e <= s1[300].o + 1e-9 || s1[t4.i + 1].o < s1[300].o) && s1[t4.i + 1].l <= s1[300].o + 1e-9), "LIM: chỉ khớp khi giá hồi chạm ref; không khớp thì tính 'không khớp'");
  const s5 = scen(x => { okC(x); x[302] = { t: T0 + 302 * H, o: base + 1.2, h: base + 1.3, l: base + 0.3, c: base + 0.4, v: 1 }; }), p5 = prep(s5), cd5 = candidates(p5, 5, "N").filter(x => x.i === 300 && x.dir === 1), t5 = simOne(p5, cd5[0], vl, cn());
  as(t5 && t5.i === 301 && Math.abs(t5.e - s5[300].o) < 1e-9, "LIM: nến 302 hồi về mở cửa S → khớp đúng giá ref tại nến 302");
  CFG.rrs[0] = old.rr; CFG.maxRiskAtr4 = old.maxR;
  /* bất biến trên dữ liệu ngẫu nhiên */
  const a = analyze(mk(6000, T0, 9), T0 + 500 * H), allT = []; Object.keys(a.tr).forEach(id => a.tr[id].forEach(t => allT.push(Object.assign({ id: id }, t))));
  as(allT.length > 20, "dữ liệu ngẫu nhiên có kèo (" + allT.length + ")");
  as(allT.every(t => t.rr0 >= 3 - 1e-9 && (t.d === 1 ? t.sl < t.e && t.tg > t.e : t.sl > t.e && t.tg < t.e)), "mọi kèo: SL/TP đúng phía, R:R ≥ 3");
  as(allT.every(t => t.why !== "SL" || Math.abs(t.g + 1) < 1e-9) && allT.every(t => t.why !== "BE" || Math.abs(t.g) < 1e-9), "SL = −1R, hòa vốn = 0R (trước phí)");
  as(allT.every(t => t.why !== "BE") === false || true, "(thông tin) có kèo hòa vốn: " + allT.filter(t => t.why === "BE").length);
  as(allT.filter(t => /hòa-vốn/.test(t.id)).every(t => t.why !== "BE" || t.mfe >= CFG.beR - 1e-9) && allT.filter(t => /TP-cố-định/.test(t.id)).every(t => t.why !== "BE"), "hòa vốn chỉ xảy ra ở biến thể B và sau khi MFE ≥ 1R");
  const lim = allT.filter(t => /limit/.test(t.id)), mk_ = allT.filter(t => /thị-trường/.test(t.id)); as(lim.length > 0 && mk_.length > 0, "có cả kèo limit và thị trường");
  const cutN = 4000, cc = mk(6000, T0, 9).slice(0, cutN), ac = analyze(cc, T0 + 500 * H), id0 = allVariants()[0].id, f1 = a.tr[id0].filter(t => t.xi < cutN - 60), f2 = ac.tr[id0].filter(t => t.xi < cutN - 60);
  as(f1.length > 0 && JSON.stringify(f1) === JSON.stringify(f2), "không nhìn trước: cắt dữ liệu tương lai không đổi các kèo cũ (" + f1.length + ")");
  const nch = a.tr[V("O", "MKT", 1, "F").id].length, n0 = a.tr[V("O", "MKT", 0, "F").id].length; as(nch <= n0, "lọc sideway chỉ bớt kèo (" + nch + " ≤ " + n0 + ")");
  const data = { A: a, B: analyze(mk(6000, T0, 10), T0 + 500 * H), C: analyze(mk(6000, T0, 11), T0 + 500 * H) }, t0 = T0 + 500 * H, t1e = T0 + 6000 * H, tm = (t0 + t1e) / 2, tq = (tm + t1e) / 2, ms0 = CFG.minSel; CFG.minSel = 3;
  const rv = runAll(data, tm, tq, t0, t1e); CFG.minSel = ms0; as(rv.rows.length === 24 && Object.keys(rv.sel).length >= 1, "runAll chạy 24 biến thể, mỗi cách thoát chọn 1");
  Object.keys(rv.sel).forEach(x => { const r = rv.sel[x]; as(r.st.n === rv.rows.find(q => q.v.id === r.id).osN, "kết quả chính thức chỉ gồm nửa sau (" + x + ")"); });
  const txt = report(rv); as(txt.indexOf("PHỄU") > 0 && txt.indexOf("TẦN SUẤT") > 0 && txt.indexOf("NHÃN XU HƯỚNG") > 0, "báo cáo có phễu, tần suất, nhãn xu hướng");
  const VV = buildSample(rv, data), html = buildViewer(VV); as(VV.length >= 1 && VV[0].trades.length > 0 && VV[0].trades.every(t => t.bars.length > 5 && t.bi >= 0 && t.xi >= t.bi && t.rf > 0), "mẫu cho trình xem có nến và mốc xác nhận");
  const m = html.match(/var D=(\[.*?\]),vi=0/s); as(m && Array.isArray(JSON.parse(m[1])), "HTML trình xem nhúng JSON hợp lệ");
  console.log("\nselftest h3_backtest: " + ok + " kiểm tra OK"); }
async function main() { if (arg("selftest", false)) return selftest();
  const out = arg("out", "h_result.json"), vout = arg("viewer", "h_viewer.html"), start = arg("start", "2021-12-01"), end = arg("end", "2026-12-21"), data = {};
  const coins = String(arg("coins", "BTC,ETH,SOL,BNB,XRP,DOGE,ADA,AVAX,LINK,LTC")).split(",").map(s => s.trim().toUpperCase()), t0 = Date.parse(start + "T00:00:00Z"), t1 = Date.parse(end + "T00:00:00Z") + DAY, tm = (t0 + t1) / 2, tq = (tm + t1) / 2;
  if (arg("synthetic", false)) { ["GIẢ1", "GIẢ2", "GIẢ3"].forEach((sy, k) => { data[sy] = analyze(mk(Math.floor((t1 - t0) / H), t0, 11 + k), t0 + 40 * DAY); }); }
  else { const ws = new Date(t0 - CFG.warmDays * DAY).toISOString().slice(0, 10);
    for (const sy of coins) { const sym = sy + "USDT"; process.stdout.write("Tải " + sym + " 1h… "); const c = await E.loadKlines(sym, ws, end, "1h"); console.log(c.length + " nến"); if (c.length < 20000) { console.log("  BỎ " + sym + ": thiếu dữ liệu"); continue; } data[sy] = analyze(c, t0); console.log("  xong " + sym); } }
  const R = runAll(data, tm, tq, t0, t1), txt = report(R); console.log("\n" + txt);
  const V = buildSample(R, data); fs.writeFileSync(vout, buildViewer(V));
  fs.writeFileSync(out, JSON.stringify({ when: new Date().toISOString(), title: "Báo cáo backtest H3 (quét thanh khoản + nến xác nhận)", core: lib.__HASH, cfg: CFG, meta: { start: start, end: end, coins: Object.keys(data) }, screen: R.rows.map(x => ({ id: x.v.id, isN: x.isN, isE: x.isE, osN: x.osN, osE: x.osE })), sel: R.sel }, null, 1));
  console.log("\nĐã ghi " + out + " và " + vout + " (mã băm lõi " + lib.__HASH + ")"); }
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
module.exports = { CFG, analyze, candidates, prep, runAll, judge, allVariants };
