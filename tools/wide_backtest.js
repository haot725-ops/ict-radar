"use strict";
/* C (PREREG-23): SL RỘNG theo ATR + chốt 3 mốc 1R/2R/3R (mỗi mốc 1/3 vị thế), khung H1. Câu hỏi: khi SL rộng (phí nhỏ theo R) và chốt 3 bậc, có tín hiệu nào dương không?
   Tín hiệu (2): S = quét thanh khoản H1 (đáy swing k=5, đóng cửa quay lại) ; E = EMA9 cắt lên EMA21 H1 + đóng cửa H4 trên SMA50(H4).
   SL = E0 − m·ATR14(H1), m ∈ {2, 3}; TP1/TP2/TP3 = +1R/+2R/+3R, mỗi mốc 1/3; sau TP1: dời SL về hòa vốn (B) hoặc giữ SL gốc (N). Tối đa 120 nến H1, hết giờ thoát phần còn lại ở giá đóng cửa.
   SHORT = đối xứng. 2×2×2 = 8 biến thể. Quy tắc khóa: docs/PREREG-23-WIDE-SL.md. CHẠY ĐÚNG MỘT LẦN.
   Dùng: node tools/wide_backtest.js [--coins ...] [--out wide_result.json] | --selftest | --synthetic */
const C = require("./ab_common.js"), lib = C.lib, CFG = C.CFG, H = 36e5, H4 = 4 * H;
CFG.nTrials = 65; CFG.warmDays = 60;
const W = { k: 5, sweepLook: 48, maxBars: 120, smaN: 50, warm: 400 };
const VARS = []; ["S", "E"].forEach(sg => [2, 3].forEach(m => ["B", "N"].forEach(b => VARS.push({ id: (sg === "S" ? "quét thanh khoản H1" : "EMA9/21 H1 + H4>SMA50") + " | SL " + m + "·ATR | " + (b === "B" ? "dời SL hòa vốn sau 1R" : "giữ SL gốc"), sg: sg, m: m, be: b === "B" }))));
function agg4(X) { const out = [], g = {}; X.forEach((x, i) => { const k = Math.floor(x.t / H4) * H4; (g[k] = g[k] || []).push(i); });
  Object.keys(g).map(Number).sort((a, b) => a - b).forEach(k => { const a = g[k]; if (a.length !== 4 || X[a[0]].t !== k) return; out.push({ t: k, end: k + H4, o: X[a[0]].o, h: Math.max.apply(0, a.map(i => X[i].h)), l: Math.min.apply(0, a.map(i => X[i].l)), c: X[a[3]].c }); }); return out; }
function prep(X) { const n = X.length, c4 = agg4(X), sma = new Array(c4.length).fill(NaN), hi = new Int32Array(n).fill(-1); let s = 0;
  for (let q = 0; q < c4.length; q++) { s += c4[q].c; if (q >= W.smaN) s -= c4[q - W.smaN].c; if (q >= W.smaN - 1) sma[q] = s / W.smaN; } let q = -1;
  for (let i = 0; i < n; i++) { while (q + 1 < c4.length && c4[q + 1].end <= X[i].t + H) q++; hi[i] = q; }
  return { atr: lib.atrArr(X, CFG.atrN), e1: C.emaArr(X, 9), e2: C.emaArr(X, 21), c4: c4, sma: sma, hi: hi }; }
function sweeps(X, I) { const n = X.length, pv = C.pivots(X, W.k), out = []; let open = [], pl = 0;
  for (let i = 1; i < n; i++) { open = open.filter(q => q.p >= i - W.sweepLook); const x = X[i], pierced = open.filter(q => x.l < q.v);
    if (pierced.length) { open = open.filter(q => !(x.l < q.v)); const lv = Math.max.apply(0, pierced.map(q => q.v)); if (x.c > lv) out.push({ at: i }); }
    while (pl < pv.L.length && pv.L[pl].at <= i) { open.push(pv.L[pl]); pl++; } }
  return out; }
function crosses(X, I) { const out = []; for (let i = 1; i < X.length; i++) { if (!(I.e1[i] > I.e2[i] && I.e1[i - 1] <= I.e2[i - 1])) continue; const q = I.hi[i]; if (q >= 0 && I.sma[q] === I.sma[q] && I.c4[q].c > I.sma[q]) out.push({ at: i }); } return out; }
function simThirds(X, from, E0, risk, lastBar, be) { /* 3 phần bằng nhau chốt ở +1R/+2R/+3R; stop kiểm TRƯỚC TP trong cùng nến; gap qua stop thoát ở giá mở */
  let stop = E0 - risk, tp = 0, sum = 0, mfe = 0; const end = Math.min(X.length - 1, lastBar);
  for (let k = from; k <= end; k++) { const x = X[k];
    if (x.l <= stop) { const px = Math.min(stop, x.o); sum += ((3 - tp) / 3) * ((px - E0) / risk); return { g: sum, k: k, why: tp === 0 ? "SL" : "BE", mfe: mfe }; }
    mfe = Math.max(mfe, (x.h - E0) / risk);
    while (tp < 3 && x.h >= E0 + (tp + 1) * risk) { tp++; sum += tp / 3; if (tp === 1 && be) stop = E0; }
    if (tp >= 3) return { g: sum, k: k, why: "TP", mfe: mfe };
    if (k === lastBar) { sum += ((3 - tp) / 3) * ((x.c - E0) / risk); return { g: sum, k: k, why: "T", mfe: mfe }; } }
  return null; }
function analyze(c, startMs) { const out = { tr: {}, n: {} }; VARS.forEach(v => { out.tr[v.id] = []; out.n[v.id] = 0; });
  [1, -1].forEach(dir => { const X = dir === 1 ? c : C.mirror(c), I = prep(X), S = { S: sweeps(X, I), E: crosses(X, I) };
    VARS.forEach(v => { let busy = -1; const L = S[v.sg]; out.n[v.id] += L.length;
      L.forEach(s => { const a = I.atr[s.at]; if (!a || X[s.at].t < startMs || s.at < W.warm || s.at + 1 >= X.length || s.at + 1 <= busy) return; const E0 = X[s.at + 1].o, risk = v.m * a;
        const r = simThirds(X, s.at + 1, E0, risk, s.at + 1 + W.maxBars, v.be); if (!r) return; busy = r.k; const t = C.mkTrade(r, E0, risk, X[s.at + 1].t, dir); t.lev = Math.abs(E0) / risk; out.tr[v.id].push(t); }); }); });
  Object.keys(out.tr).forEach(id => out.tr[id].sort((a, b) => a.t - b.t)); return out; }
function synth1h(n, seed) { let px = 100; const rr = C.E.rng(seed), a = []; for (let i = 0; i < n; i++) { const o = px; px = Math.max(1, px * (1 + (rr() - .5) * .016)); a.push({ t: Date.UTC(2023, 0, 1) + i * H, o: o, h: Math.max(o, px) * (1 + rr() * .004), l: Math.min(o, px) * (1 - rr() * .004), c: px, v: 100, tb: 30 + rr() * 40 }); } return a; }
function selftest() { let ok = 0; const as = (x, m) => { if (!x) throw new Error("FAIL " + m); ok++; console.log("PASS " + m); }, near = (a, b) => Math.abs(a - b) < 1e-9;
  as(VARS.length === 8 && new Set(VARS.map(v => v.id)).size === 8, "8 biến thể, id không trùng");
  const mk = (n, f) => { const c = []; for (let i = 0; i < n; i++) c.push(Object.assign({ t: Date.UTC(2023, 0, 1) + i * H, o: 100, h: 100.5, l: 99.5, c: 100, v: 1, tb: 1 }, f(i) || {})); return c; };
  let X = mk(50, i => i === 11 ? { h: 104 } : i === 12 ? { h: 106, l: 103 } : i === 13 ? { h: 110, l: 103 } : null), r = simThirds(X, 10, 100, 2, 40, true); as(r && r.why === "TP" && near(r.g, 2) && r.k === 12, "chạm lần lượt 1R, 2R, 3R → (1+2+3)/3 = 2R");
  X = mk(50, i => i === 11 ? { l: 97 } : null); r = simThirds(X, 10, 100, 2, 40, true); as(near(r.g, -1) && r.why === "SL", "chạm SL ngay → −1R");
  X = mk(50, i => i === 11 ? { h: 102.5 } : i === 12 ? { l: 99.9 } : null); r = simThirds(X, 10, 100, 2, 40, true); as(near(r.g, 1 / 3) && r.why === "BE", "chạm 1R rồi về hòa vốn (có dời SL) → +1/3R");
  r = simThirds(X, 10, 100, 2, 40, false); as(r.why === "T" || r.g < 1 / 3 + 1e-9, "không dời SL: phần còn lại tiếp tục chịu rủi ro (+1/3R rồi chờ)");
  X = mk(50, i => i === 11 ? { h: 102.5 } : i === 12 ? { l: 97, o: 99.5 } : null); r = simThirds(X, 10, 100, 2, 40, false); as(near(r.g, 1 / 3 + (2 / 3) * -1) && r.why === "BE", "không dời SL: 1R rồi thủng SL gốc → 1/3 − 2/3 = −1/3R");
  X = mk(50, i => i === 11 ? { h: 104, l: 97 } : null); r = simThirds(X, 10, 100, 2, 40, true); as(near(r.g, -1), "cùng nến chạm SL và TP → SL (bảo thủ)");
  X = mk(50, i => i === 11 ? { o: 95, h: 96, l: 94, c: 95 } : null); r = simThirds(X, 10, 100, 2, 40, true); as(near(r.g, (95 - 100) / 2) && r.g < -1, "gap qua SL → thoát ở giá mở, xấu hơn −1R");
  X = mk(60, i => i === 11 ? { h: 102.5 } : i >= 12 ? { c: 101, h: 101.5, l: 100.5 } : null); r = simThirds(X, 10, 100, 2, 30, true); as(r.why === "T" && near(r.g, 1 / 3 + (2 / 3) * 0.5), "hết giờ: phần còn lại thoát ở giá đóng cửa");
  /* tín hiệu */
  const I0 = { e1: [], e2: [], c4: [], sma: [], hi: new Int32Array(0) }, cs = mk(200, () => null); const ps = sweeps(cs.map((x, i) => i === 30 ? Object.assign({}, x, { l: 90, c: 91 }) : i === 60 ? Object.assign({}, x, { l: 89.5, c: 100.2 }) : x), I0);
  as(ps.length === 1 && ps[0].at === 60, "quét đáy swing (pivot k=5 đã xác nhận) rồi đóng cửa quay lại → tín hiệu ở nến quét");
  const rs = synth1h(9000, 4), a1 = analyze(rs, Date.UTC(2023, 0, 1) + 100 * H), allT = []; Object.keys(a1.tr).forEach(id => a1.tr[id].forEach(t => allT.push(t))); as(allT.length > 100 && allT.every(t => isFinite(t.R) && t.g >= -3 && t.lev > 5), "dữ liệu giả: " + allT.length + " lệnh hợp lệ, đòn bẩy ngụ ý " + (allT.reduce((s, t) => s + t.lev, 0) / allT.length).toFixed(0) + "x");
  const cut = rs.slice(0, 6000), a2 = analyze(cut, Date.UTC(2023, 0, 1) + 100 * H), lim = cut[5500].t; let same = true, cnt = 0; Object.keys(a1.tr).forEach(id => { const p = a1.tr[id].filter(t => t.t < lim), q = a2.tr[id].filter(t => t.t < lim); cnt += p.length; if (JSON.stringify(p.map(t => t.t + ":" + t.dir)) !== JSON.stringify(q.map(t => t.t + ":" + t.dir))) same = false; });
  as(same && cnt > 30, "không nhìn trước: cắt dữ liệu tương lai không đổi lệnh cũ (" + cnt + " lệnh)");
  const data = { A: a1, B: analyze(synth1h(9000, 5), Date.UTC(2023, 0, 1) + 100 * H), D: analyze(synth1h(9000, 6), Date.UTC(2023, 0, 1) + 100 * H) }, t0 = Date.UTC(2023, 0, 1) + 100 * H, t1 = Date.UTC(2023, 0, 1) + 9000 * H, tm = (t0 + t1) / 2, tq = (tm + t1) / 2, R = C.scoreAll(data, VARS, tm, tq);
  as(R.rows.length === 8 && R.rows.every(q => !q.st.n || q.st.n === q.os.n), "chấm điểm 8 biến thể, chỉ nửa sau"); as(/TỔNG/.test(C.report(R, "C", "PREREG-23")), "báo cáo có dòng tổng");
  console.log("\nselftest wide_backtest: " + ok + " kiểm tra OK"); }
if (require.main === module) C.runMain({ name: "wide", tf: "1h", minBars: 30000, synth: synth1h, synthN: 40000, analyze: analyze, variants: VARS, label: "Báo cáo backtest C (SL rộng theo ATR, chốt 1R/2R/3R, H1)", prereg: "PREREG-23", selftest: selftest }).catch(e => { console.error(e); process.exit(1); });
module.exports = { W, VARS, analyze, simThirds };
