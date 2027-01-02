"use strict";
/* D (PREREG-24): kiểm lại họ ICT theo ĐÚNG định nghĩa trong tài liệu PDF của người dùng (A dùng định nghĩa xấp xỉ).
   9 biến thể, nến 15m, LONG; SHORT = chạy trên nến đối xứng. Vào lệnh thị trường ở mở nến kế tiếp hoặc lệnh giới hạn; TP cố định 2R (trừ biến thể LEG).
   TBS-thật · TWS · OTE∩FVG (TP 2R / TP = đỉnh chân sóng) · BOS-tiếp-diễn (OB+FVG, không cần quét) · Khung 7Hr P2, P4 (CISD), có/không lọc bias ngày.
   Quy tắc khóa: docs/PREREG-24-ICT-DUNG-DINH-NGHIA.md. CHẠY ĐÚNG MỘT LẦN cho kết quả chính thức.
   Dùng: node tools/ictd_backtest.js [--coins ...] [--out ictd_result.json] | --selftest | --synthetic */
const C = require("./ab_common.js"), lib = C.lib, CFG = C.CFG, MS15 = C.MS15, ICT = require("./ict_backtest.js");
CFG.nTrials = 74;
const P = { k: 3, tbsLook: 20, tbsWin: 3, slPad: 0.1, minRisk: 0.3, maxRisk: 5, rr: 2, maxBars: 192, fillBars: 24, warm: 300, oteA: 0.618, oteB: 0.786, cutoffMin: 1080, obBack: 3, fvgTouch: 0.25, minRRleg: 2 };
const VARS = [["TBS", "TBS thật (thân đóng vượt 20 nến rồi quay lại)"], ["TWS", "TWS (râu quét 20 nến, đóng lại)"], ["OTEFVG2", "OTE∩FVG giới hạn, TP 2R"], ["OTEFVGL", "OTE∩FVG giới hạn, TP = đỉnh chân sóng"], ["BOSC", "BOS tiếp diễn: OB+FVG giới hạn, TP 2R"], ["P2", "7Hr P2 + CISD, TP 2R"], ["P4", "7Hr P4 + CISD, TP 2R"], ["P2D", "7Hr P2 + bias ngày cùng chiều"], ["P4D", "7Hr P4 + bias ngày cùng chiều"]].map(a => ({ m: a[0], id: a[1] }));

/* giờ New York: 2:00 Chủ nhật thứ 2 của tháng 3 → 2:00 Chủ nhật đầu tháng 11 (DST Mỹ) */
function nthSun(y, mo, n) { const d = new Date(Date.UTC(y, mo, 1)); const first = (7 - d.getUTCDay()) % 7; return 1 + first + 7 * (n - 1); }
const dstCache = {};
function nyOff(t) { const y = new Date(t).getUTCFullYear(); let r = dstCache[y]; if (!r) { r = dstCache[y] = { a: Date.UTC(y, 2, nthSun(y, 2, 2), 7), b: Date.UTC(y, 10, nthSun(y, 10, 1), 6) }; } return t >= r.a && t < r.b ? -4 : -5; }
function nyMin(t) { const l = t + nyOff(t) * 36e5; return Math.floor((l % 864e5) / 6e4); } /* phút trong ngày giờ NY */
function omOf(t) { return (nyMin(t) - 1080 + 1440) % 1440; } /* phút kể từ 18:00 NY */

function tooRisky(risk, a) { return !(risk > 0) || risk < P.minRisk * a || risk > P.maxRisk * a; }
function market(X, j, SL, TPmode, TPfix, atr, dir) { /* vào ở mở nến j+1 */
  if (j + 1 >= X.length) return null; const E0 = X[j + 1].o, a = atr[j], risk = E0 - SL; if (tooRisky(risk, a)) return null;
  const TP = TPmode === "R" ? E0 + P.rr * risk : TPfix; if (!(TP > E0) || (TP - E0) / risk < P.rr - 1e-9) return null;
  const r = C.simLong(X, j + 1, E0, SL, TP, j + 1 + P.maxBars, "F", a, 0); return r ? C.mkTrade(r, E0, risk, X[j + 1].t, dir) : null; }
function limit(X, j, lim, SL, TPmode, TPfix, atr, dir) { /* lệnh giới hạn đặt sau nến j, hiệu lực fillBars nến */
  const a = atr[j], risk = lim - SL; if (tooRisky(risk, a)) return null; const TP = TPmode === "R" ? lim + P.rr * risk : TPfix; if (!(TP > lim) || (TP - lim) / risk < P.rr - 1e-9) return null;
  for (let k = j + 1; k <= Math.min(X.length - 1, j + P.fillBars); k++) { const x = X[k];
    if (x.l <= lim) { const Ef = Math.min(lim, x.o);
      if (x.l <= SL) { const px = Math.min(SL, x.o), r0 = { g: (px - Ef) / (Ef - SL), k: k, why: "SL", mfe: 0 }; return C.mkTrade(r0, Ef, Ef - SL, x.t, dir); }
      const rk = Ef - SL; if (!(rk > 0)) return null; const r = C.simLong(X, k + 1, Ef, SL, TP, k + P.maxBars, "F", a, 0); return r ? C.mkTrade(r, Ef, rk, x.t, dir) : null; }
    if (x.h >= TP) return null; }
  return null; }

/* ---- TBS thật và TWS ---- */
function lowRef(X, j) { let lo = Infinity, ix = -1; for (let m = j - P.tbsLook; m < j; m++) if (X[m].l < lo) { lo = X[m].l; ix = m; } return { lo: lo, ix: ix }; }
function tbsSignals(X, atr) { const out = [];
  for (let i = P.tbsLook + P.tbsWin + 1; i < X.length - 1; i++) { if (!atr[i] || !(X[i].c > X[i].o)) continue;
    for (let j = i - 1; j >= i - P.tbsWin; j--) { const r = lowRef(X, j); if (r.ix > j - 4) continue;
      if (X[j].c < r.lo && X[i].c > r.lo) { let mn = Infinity; for (let m = j; m <= i; m++) mn = Math.min(mn, X[m].l); if (r.lo - mn >= 0.05 * atr[j]) { out.push({ at: i, low: mn }); break; } } } }
  return out; }
function twsSignals(X, atr) { const out = [];
  for (let i = P.tbsLook + 1; i < X.length - 1; i++) { if (!atr[i]) continue; const r = lowRef(X, i); if (r.ix > i - 4) continue;
    if (X[i].l < r.lo && X[i].c > r.lo && r.lo - X[i].l >= 0.05 * atr[i]) out.push({ at: i, low: X[i].l }); }
  return out; }

/* ---- OTE ∩ FVG (sau quét + CHoCH; chân sóng = từ low quét đến high cao nhất tới CHoCH) ---- */
function oteFvgSignals(X, atr) { const S = ICT.setups(X, atr, null), out = [];
  S.forEach(s => { if (!s.fvg) return; const r = s.legHigh - s.low; if (!(r > 0)) return; const oa = s.legHigh - P.oteB * r, ob = s.legHigh - P.oteA * r, lo = Math.max(oa, s.fvg.lo), hi = Math.min(ob, s.fvg.hi);
    if (hi > lo) out.push({ at: s.at, low: s.low, lim: (lo + hi) / 2, leg: s.legHigh }); });
  return out; }

/* ---- BOS tiếp diễn: BOS lên (đóng vượt đỉnh swing) trong xu hướng tăng (2 đáy swing sau cao hơn), vào ở OB+FVG của cú đẩy ---- */
function boscSignals(X, atr) { const pv = C.pivots(X, P.k), out = []; let ph = 0, pl = 0, lastH = null, Ls = [], used = {};
  for (let b = 1; b < X.length - 1; b++) {
    while (ph < pv.H.length && pv.H[ph].at <= b) { lastH = pv.H[ph]; ph++; }
    while (pl < pv.L.length && pv.L[pl].at <= b) { Ls.push(pv.L[pl]); pl++; }
    if (!lastH || used[lastH.p] || !atr[b] || Ls.length < 2 || !(X[b].c > lastH.v) || !(X[b - 1].c <= lastH.v)) continue;
    const L1 = Ls[Ls.length - 1], L0 = Ls[Ls.length - 2]; if (!(L1.v > L0.v) || L1.p > b || L1.p > lastH.p + 1e6) continue; used[lastH.p] = true;
    let lg = L1.p, lv = X[L1.p].l; for (let m = L1.p; m <= b; m++) if (X[m].l < lv) { lv = X[m].l; lg = m; }
    let ob = -1; for (let m = lg; m >= Math.max(0, lg - P.obBack); m--) if (X[m].c < X[m].o) { ob = m; break; } if (ob < 0) continue;
    let fv = null; for (let m = b; m >= lg + 1; m--) if (m - 2 >= Math.max(0, ob) && X[m - 2].h < X[m].l) { fv = { lo: X[m - 2].h, hi: X[m].l }; break; } if (!fv) continue;
    const top = X[ob].h, bot = X[ob].l; if (fv.lo < bot || fv.lo - top > P.fvgTouch * atr[b]) continue;
    out.push({ at: b, low: bot, lim: Math.max(fv.lo, top) }); }
  return out; }

/* ---- Khung 7Hr (giờ NY): Á 18:00–01:00, Âu 01:00–08:00, Mỹ 08:00–15:00; P2/P4 + CISD trong Mỹ trước 12:00 ---- */
function sessionGroups(X) { const G = [], map = {};
  for (let i = 0; i < X.length; i++) { const om = omOf(X[i].t), si = om < 420 ? 0 : om < 840 ? 1 : om < 1260 ? 2 : -1; if (si < 0) continue;
    const gid = Math.round((X[i].t - om * 6e4) / 6e4); let g = map[gid]; if (!g) { g = map[gid] = { id: gid, s: [null, null, null] }; G.push(g); }
    const s = g.s[si]; if (!s) g.s[si] = { a: i, b: i, hi: X[i].h, lo: X[i].l, o: X[i].o, c: X[i].c }; else { s.b = i; s.c = X[i].c; if (X[i].h > s.hi) s.hi = X[i].h; if (X[i].l < s.lo) s.lo = X[i].l; } }
  return G; }
function sessionSignals(X, atr, prof, dayFilter) { const G = sessionGroups(X), out = [];
  for (let g = 0; g < G.length; g++) { const Ge = G[g], As = Ge.s[0], Lo = Ge.s[1], Ny = Ge.s[2]; if (!As || !Lo || !Ny) continue;
    const full = (s, len) => s.b - s.a + 1 >= len; if (!full(As, 24) || !full(Lo, 24) || Ny.b - Ny.a + 1 < 8) continue; /* bỏ nhóm thiếu dữ liệu (≥6h/6h/2h) */
    let bias = false;
    if (prof === "P2") bias = Lo.lo < As.lo && Lo.c > As.lo && Lo.c > Lo.o;
    else bias = As.c < As.o && Lo.c < Lo.o && Lo.lo < As.lo;
    if (!bias) continue;
    if (dayFilter) { const pg = G[g - 1]; if (!pg || !pg.s[0] || !pg.s[2] || Ge.id - pg.id > 3 * 1440) continue; if (!(pg.s[2].c > pg.s[0].o)) continue; }
    let LL = Infinity, q = -1;
    for (let i = Ny.a; i <= Ny.b; i++) { if (omOf(X[i].t) >= P.cutoffMin + 0) break;
      if (X[i].l < LL) { LL = X[i].l; q = i; continue; }
      if (q < 0 || !atr[i]) continue; let lvl, s = q; if (X[q].c < X[q].o) { while (s - 1 >= Ny.a && X[s - 1].c < X[s - 1].o) s--; lvl = X[s].o; } else lvl = X[q].h;
      if (X[i].c > lvl && (prof === "P2" || LL < Lo.lo)) { out.push({ at: i, low: LL }); break; } } }
  return out; }

const SIG = { TBS: tbsSignals, TWS: twsSignals, OTEFVG2: oteFvgSignals, OTEFVGL: oteFvgSignals, BOSC: boscSignals };
function trade(v, X, s, atr, dir) { const a = atr[s.at], SL = s.low - P.slPad * a;
  if (v.m === "TBS" || v.m === "TWS" || v.m.charAt(0) === "P") return market(X, s.at, SL, "R", 0, atr, dir);
  if (v.m === "OTEFVGL") return limit(X, s.at, s.lim, SL, "F", s.leg, atr, dir);
  return limit(X, s.at, s.lim, SL, "R", 0, atr, dir); }
function analyze(c, startMs) { const out = { tr: {}, n: {} }; VARS.forEach(v => { out.tr[v.id] = []; out.n[v.id] = 0; });
  [1, -1].forEach(dir => { const X = dir === 1 ? c : C.mirror(c), atr = lib.atrArr(X, CFG.atrN), cache = {};
    VARS.forEach(v => { let L;
      if (v.m.charAt(0) === "P") L = sessionSignals(X, atr, v.m.slice(0, 2), v.m.length > 2);
      else { const key = v.m === "OTEFVGL" ? "OTEFVG2" : v.m; L = cache[key] || (cache[key] = SIG[key](X, atr)); }
      out.n[v.id] += L.length; let busy = -1;
      L.slice().sort((a, b) => a.at - b.at).forEach(s => { if (X[s.at].t < startMs || s.at < P.warm || s.at + 1 <= busy) return; const tr = trade(v, X, s, atr, dir); if (!tr) return; busy = tr.k; out.tr[v.id].push(tr); }); }); });
  Object.keys(out.tr).forEach(id => out.tr[id].sort((a, b) => a.t - b.t)); return out; }

function selftest() { let ok = 0; const as = (x, m) => { if (!x) throw new Error("FAIL " + m); ok++; console.log("PASS " + m); }; const F = C.flat;
  as(VARS.length === 9 && new Set(VARS.map(v => v.id)).size === 9, "9 biến thể, id không trùng");
  as(omOf(Date.UTC(2027, 0, 4, 23, 0)) === 0 && omOf(Date.UTC(2027, 6, 6, 22, 0)) === 0, "18:00 NY = 23:00 UTC mùa đông, 22:00 UTC mùa hè");
  as(nyMin(Date.UTC(2027, 2, 14, 6, 59)) === 1 * 60 + 59 && nyMin(Date.UTC(2027, 2, 14, 7, 0)) === 3 * 60, "DST Mỹ 2027 bắt đầu 14/3 lúc 2:00 NY (nhảy sang 3:00)");
  as(nyMin(Date.UTC(2027, 10, 7, 5, 59)) === 1 * 60 + 59 && nyMin(Date.UTC(2027, 10, 7, 6, 0)) === 1 * 60, "DST Mỹ 2027 kết thúc 7/11 (1:00 lặp lại)");
  const n = 600, flat = () => { const c = F(n); for (let i = 0; i < n; i++) { c[i].o = c[i].c = 100; c[i].h = 100.5; c[i].l = 99.5; } return c; }, set = (c, i, o, h, l, cl) => { c[i].o = o; c[i].h = h; c[i].l = l; c[i].c = cl; };
  const atr = new Array(n).fill(2);
  /* TBS: thân nến 300 đóng dưới đáy 20 nến (99.5) nhưng nến 301 đóng cửa quay lại trên, xanh */
  let c = flat(); set(c, 300, 99.4, 99.6, 97.5, 98.5); set(c, 301, 98.6, 100.4, 98.4, 100.2); let S = tbsSignals(c, atr);
  as(S.length === 1 && S[0].at === 301 && S[0].low === 97.5, "TBS: thân đóng dưới mức (300), nến 301 đóng lại trên → tín hiệu tại 301, SL gốc = đáy 97.5");
  c = flat(); set(c, 300, 99.4, 99.6, 97.5, 99.7); as(tbsSignals(c, atr).length === 0, "nến râu quét đóng lại ngay trong nến đó KHÔNG phải TBS");
  as(twsSignals(c, atr).length === 1 && twsSignals(c, atr)[0].at === 300, "…mà là TWS");
  c = flat(); set(c, 300, 99.4, 99.6, 97.5, 98.5); set(c, 301, 98.6, 99.2, 98.4, 99.0); as(tbsSignals(c, atr).length === 0, "chưa đóng lại trên mức → không có TBS");
  /* vào lệnh TBS: vào mở nến 302, SL 97.5−0.2=97.3, TP 2R */
  c = flat(); set(c, 300, 99.4, 99.6, 97.5, 98.5); set(c, 301, 98.6, 100.4, 98.4, 100.2); set(c, 302, 100.2, 100.4, 100, 100.3); set(c, 303, 100.3, 109, 100.1, 108);
  let tr = market(c, 301, 97.5 - 0.2, "R", 0, atr, 1); as(tr && tr.why === "TP" && Math.abs(tr.g - 2) < 1e-9 && tr.t === c[302].t, "TBS vào ở mở nến kế (302), TP đạt = +2R gộp");
  as(market(c, 301, 100.1, "R", 0, atr, 1) === null, "rủi ro quá nhỏ (<0,3 ATR) → bỏ");
  /* lệnh giới hạn: không khớp thì hủy; chạm TP trước khi khớp thì hủy */
  c = flat(); for (let i = 302; i < 340; i++) set(c, i, 105, 105.5, 104.5, 105); as(limit(c, 301, 100, 97.3, "R", 0, atr, 1) === null, "limit không chạm → không khớp");
  c = flat(); set(c, 302, 103, 106, 102.5, 105); as(limit(c, 301, 100, 97.3, "R", 0, atr, 1) === null, "giá chạm TP 2R trước khi khớp → hủy");
  c = flat(); set(c, 302, 103, 103.5, 99.9, 101); set(c, 303, 101, 106.5, 100.8, 106); tr = limit(c, 301, 100, 97.3, "R", 0, atr, 1); as(tr && tr.why === "TP" && tr.t === c[302].t, "limit khớp ở 302, TP đạt ở 303 (không xét TP ở nến khớp)");
  c = flat(); set(c, 302, 103, 103.5, 90, 91); tr = limit(c, 301, 100, 97.3, "R", 0, atr, 1); as(tr && tr.why === "SL" && tr.g < -0.99, "khớp rồi chạm SL cùng nến → SL");
  /* 7Hr: dựng 1 nhóm P4 (LONG): Á giảm, Âu giảm vượt đáy Á, Mỹ quét đáy Âu rồi CISD. 15m, bắt đầu 18:00 NY (23:00 UTC mùa đông) */
  const t0 = Date.UTC(2027, 0, 4, 23, 0), N2 = 96 * 3; const X = F(N2); for (let i = 0; i < N2; i++) { X[i].t = t0 + i * MS15; X[i].o = X[i].c = 100; X[i].h = 100.3; X[i].l = 99.7; }
  for (let i = 0; i < 28; i++) { const p = 100 - i * 0.05; X[i].o = p; X[i].c = p - 0.04; X[i].h = p + 0.1; X[i].l = p - 0.1; } /* Á: giảm nhẹ, đáy ~98.7 */
  for (let i = 28; i < 56; i++) { const p = 98.6 - (i - 28) * 0.08; X[i].o = p; X[i].c = p - 0.07; X[i].h = p + 0.1; X[i].l = p - 0.1; } /* Âu: giảm sâu hơn, đáy ~96.3 */
  const ny0 = 56; for (let i = ny0; i < ny0 + 28; i++) { X[i].o = X[i].c = 96.5; X[i].h = 96.7; X[i].l = 96.3; }
  X[ny0 + 2] = Object.assign(X[ny0 + 2], { o: 96.4, c: 96.0, h: 96.5, l: 95.6 }); /* quét đáy Âu (96.3…) */
  X[ny0 + 3] = Object.assign(X[ny0 + 3], { o: 96.0, c: 96.9, h: 97.0, l: 95.9 }); /* CISD: đóng trên mở của nến giảm */
  const big = X.map((x, i) => x), atrX = new Array(N2).fill(1);
  const ss = sessionSignals(big, atrX, "P4", false); as(ss.length === 1 && ss[0].at === ny0 + 3 && ss[0].low === 95.6, "P4: quét đáy Âu rồi CISD → tín hiệu tại nến CISD, SL gốc = đáy quét");
  as(sessionSignals(big, atrX, "P2", false).length === 0, "cùng dữ liệu không phải P2 (Âu không quét-rồi-đảo chiều)");
  const noSweep = big.map(x => Object.assign({}, x)); noSweep[ny0 + 2].l = 96.31; as(sessionSignals(noSweep, atrX, "P4", false).length === 0, "Mỹ không quét đáy Âu → không có P4");
  as(sessionSignals(big, atrX, "P4", true).length === 0, "bộ lọc bias ngày: không có ngày trước → bỏ");
  /* đối xứng và không nhìn trước */
  const rs = C.synth(9000, 4), a1 = analyze(rs, Date.UTC(2023, 0, 5)), all = []; Object.keys(a1.tr).forEach(id => a1.tr[id].forEach(t => all.push(t)));
  as(all.length > 0 && all.every(t => isFinite(t.R)) && all.every(t => t.why !== "SL" || t.g < 0), "dữ liệu giả: " + all.length + " lệnh, mọi lệnh hữu hạn, SL luôn lỗ");
  const cnts = VARS.map(v => v.id + "=" + a1.tr[v.id].length).join(", "); console.log("  số lệnh giả theo biến thể: " + cnts);
  const cut = rs.slice(0, 6200), a2 = analyze(cut, Date.UTC(2023, 0, 5)), lim = cut[5500].t; let same = true, cnt = 0;
  Object.keys(a1.tr).forEach(id => { const p = a1.tr[id].filter(t => t.t < lim), q = a2.tr[id].filter(t => t.t < lim); cnt += p.length; if (JSON.stringify(p.map(t => t.t + ":" + t.dir)) !== JSON.stringify(q.map(t => t.t + ":" + t.dir))) same = false; });
  as(same, "không nhìn trước: cắt dữ liệu tương lai không đổi thời điểm/hướng lệnh cũ (" + cnt + " lệnh so sánh)");
  const t0s = Date.UTC(2023, 0, 5), t1s = Date.UTC(2023, 0, 1) + 9000 * MS15, tm = (t0s + t1s) / 2, tq = (tm + t1s) / 2, data = { A: a1, B: analyze(C.synth(9000, 5), t0s) }, R = C.scoreAll(data, VARS, tm, tq);
  as(R.rows.length === 9 && /TỔNG/.test(C.report(R, "D", "PREREG-24")), "chấm điểm 9 biến thể, báo cáo có dòng tổng");
  console.log("\nselftest ictd_backtest: " + ok + " kiểm tra OK"); }
if (require.main === module) C.runMain({ name: "ictd", analyze: analyze, variants: VARS, label: "Báo cáo backtest D (ICT đúng định nghĩa PDF, 15m)", prereg: "PREREG-24", selftest: selftest }).catch(e => { console.error(e); process.exit(1); });
module.exports = { P, VARS, analyze, tbsSignals, twsSignals, oteFvgSignals, boscSignals, sessionSignals };
