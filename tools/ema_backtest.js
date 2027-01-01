"use strict";
/* B (PREREG-22): EMA9/EMA21 trên nến 15m + yếu tố phụ. Tín hiệu: vào ở lúc cắt (X) hoặc ở nhịp hồi chạm EMA21 đầu tiên sau khi cắt (P, tối đa 30 nến).
   Lọc phụ: T = xu hướng H1 (EMA21 > EMA55 cho LONG, nến H1 đã đóng); C = chống đi ngang (ADX14 ≥ 20, khung 15m); V = CVD 8 nến gần nhất cùng chiều.
   SL = cực trị 8 nến gần nhất ∓ 0,1·ATR (rủi ro 0,5–3·ATR); thoát: trailing chandelier 3·ATR (tối đa 96 nến) hoặc TP 2R (tối đa 32 nến). SHORT = đối xứng.
   Quy tắc khóa: docs/PREREG-22-EMA-FILTERS.md. CHẠY ĐÚNG MỘT LẦN cho kết quả chính thức.
   Dùng: node tools/ema_backtest.js [--coins ...] [--out ema_result.json] | --selftest | --synthetic */
const C = require("./ab_common.js"), lib = C.lib, CFG = C.CFG, MS15 = C.MS15, H1 = 36e5;
const B = { fast: 9, slow: 21, h1f: 21, h1s: 55, adxN: 14, adxMin: 20, cvdBars: 8, slBars: 8, slPad: 0.1, minRisk: 0.5, maxRisk: 3, pullMax: 30, maxBarsT: 96, maxBarsF: 32, trailK: 3, rr: 2, warm: 400 };
const VARS = []; [["X", "N", "T"], ["X", "T", "T"], ["X", "TC", "T"], ["X", "TCV", "T"], ["P", "N", "T"], ["P", "T", "T"], ["P", "TC", "T"], ["P", "TCV", "T"], ["X", "TC", "F"], ["P", "TC", "F"], ["X", "TCV", "F"], ["P", "TCV", "F"]].forEach(a => VARS.push({ id: (a[0] === "X" ? "vào lúc cắt" : "vào nhịp hồi EMA21") + " | " + ({ N: "không lọc", T: "+xu hướng H1", TC: "+xu hướng H1 +ADX", TCV: "+xu hướng H1 +ADX +CVD" })[a[1]] + " | " + (a[2] === "T" ? "trailing 3·ATR" : "TP 2R"), en: a[0], f: a[1], ex: a[2] }));
function indicators(X) { const n = X.length, e1 = C.emaArr(X, B.fast), e2 = C.emaArr(X, B.slow), atr = lib.atrArr(X, CFG.atrN), adx = C.adxArr(X, B.adxN), cvd = new Array(n), h1 = C.agg(X, H1), he1 = C.emaArr(h1, B.h1f), he2 = C.emaArr(h1, B.h1s), hi = new Int32Array(n).fill(-1); let s = 0, q = -1;
  for (let i = 0; i < n; i++) { if (typeof X[i].tb !== "number") throw new Error("thiếu cột taker-buy"); s += 2 * X[i].tb - X[i].v; cvd[i] = s; while (q + 1 < h1.length && h1[q + 1].end <= X[i].t + MS15) q++; hi[i] = q; }
  return { e1: e1, e2: e2, atr: atr, adx: adx, cvd: cvd, h1: h1, he1: he1, he2: he2, hi: hi }; }
function pass(I, i, f) { if (f === "N") return true; const h = I.hi[i]; if (h < 0 || !(I.he1[h] > I.he2[h])) return false; if (f === "T") return true; if (!(I.adx[i] >= B.adxMin)) return false; if (f === "TC") return true; return i >= B.cvdBars && I.cvd[i] > I.cvd[i - B.cvdBars]; }
function signals(X, I) { /* {X:[{at}], P:[{at, cross}]} — at = nến đóng cửa xác nhận; vào ở mở nến at+1 */
  const n = X.length, xs = [], ps = []; for (let i = 1; i < n; i++) { if (!(I.e1[i] > I.e2[i] && I.e1[i - 1] <= I.e2[i - 1])) continue; xs.push({ at: i });
    for (let q = i + 1; q <= Math.min(n - 1, i + B.pullMax); q++) { if (!(I.e1[q] > I.e2[q])) break; if (X[q].l <= I.e2[q] && X[q].c > I.e2[q]) { ps.push({ at: q, cross: i }); break; } } }
  return { X: xs, P: ps }; }
function tradeFrom(X, I, at, dir, ex) { const a = I.atr[at]; if (!a || at + 1 >= X.length) return null; let lo = Infinity; for (let m = at - B.slBars + 1; m <= at; m++) lo = Math.min(lo, X[m].l);
  const E0 = X[at + 1].o, SL = lo - B.slPad * a, risk = E0 - SL; if (!(risk >= B.minRisk * a && risk <= B.maxRisk * a)) return null;
  const last = at + 1 + (ex === "T" ? B.maxBarsT : B.maxBarsF), r = C.simLong(X, at + 1, E0, SL, E0 + B.rr * risk, last, ex, a, B.trailK); return r ? C.mkTrade(r, E0, risk, X[at + 1].t, dir) : null; }
function analyze(c, startMs) { const out = { tr: {}, n: {} }; VARS.forEach(v => { out.tr[v.id] = []; out.n[v.id] = 0; });
  [1, -1].forEach(dir => { const X = dir === 1 ? c : C.mirror(c), I = indicators(X), S = signals(X, I);
    VARS.forEach(v => { let busy = -1; const L = S[v.en].filter(s => pass(I, s.at, v.f)).sort((a, b) => a.at - b.at); out.n[v.id] += L.length;
      L.forEach(s => { if (X[s.at].t < startMs || s.at < B.warm || s.at + 1 <= busy) return; const tr = tradeFrom(X, I, s.at, dir, v.ex); if (!tr) return; busy = tr.k; out.tr[v.id].push(tr); }); }); });
  Object.keys(out.tr).forEach(id => out.tr[id].sort((a, b) => a.t - b.t)); return out; }
function selftest() { let ok = 0; const as = (x, m) => { if (!x) throw new Error("FAIL " + m); ok++; console.log("PASS " + m); };
  as(VARS.length === 12 && new Set(VARS.map(v => v.id)).size === 12, "12 biến thể, id không trùng");
  const up = []; for (let i = 0; i < 100; i++) up.push({ t: i, o: 100 + i, h: 101 + i, l: 99.5 + i, c: 100.8 + i, v: 1, tb: 1 }); const ad = C.adxArr(up, 14); as(ad[99] > 90 && isNaN(ad[20]) && !isNaN(ad[27]), "ADX: xu hướng tăng đều → rất cao; đủ nến mới có giá trị");
  as(C.adxArr(C.flat(100), 14)[99] === 0, "ADX: giá đi ngang hoàn toàn = 0");
  /* kịch bản: giảm dần rồi tăng mạnh → cắt lên */
  const n = 700, c = C.flat(n); for (let i = 0; i < n; i++) { const p = i < 400 ? 200 - 0.1 * i : 160 + 0.4 * (i - 400); c[i].o = p; c[i].c = p + (i < 400 ? -0.05 : 0.2); c[i].h = Math.max(c[i].o, c[i].c) + 0.1; c[i].l = Math.min(c[i].o, c[i].c) - 0.1; c[i].tb = 8; c[i].v = 10; }
  const I = indicators(c), S = signals(c, I); as(S.X.length >= 1 && S.X.every(s => I.e1[s.at] > I.e2[s.at] && I.e1[s.at - 1] <= I.e2[s.at - 1]), "tín hiệu cắt lên: EMA9 vượt EMA21 đúng nến xác nhận (" + S.X.length + ")");
  const sx = S.X.find(s => s.at > 395); as(!!sx && pass(I, sx.at, "N") && pass(I, sx.at, "TCV") === (I.hi[sx.at] >= 0 && I.he1[I.hi[sx.at]] > I.he2[I.hi[sx.at]] && I.adx[sx.at] >= 20 && I.cvd[sx.at] > I.cvd[sx.at - 8]), "bộ lọc khớp định nghĩa (xu hướng H1, ADX, CVD)");
  as(I.hi.every((h, i) => h < 0 || I.h1[h].end <= c[i].t + MS15) && I.hi.every((h, i) => h + 1 >= I.h1.length || I.h1[h + 1].end > c[i].t + MS15), "H1 dùng nến ĐÃ ĐÓNG: không nhìn trước");
  const tr = tradeFrom(c, I, 500, 1, "T"); as(tr === null || (tr.t === c[501].t && isFinite(tr.R)), "lệnh vào ở mở nến kế tiếp của nến xác nhận");
  /* pullback: dựng tay */
  const e = C.flat(120); const I2 = { e1: new Array(120).fill(1), e2: new Array(120).fill(2) }; for (let i = 0; i < 120; i++) { I2.e1[i] = i >= 50 ? 101 : 99; I2.e2[i] = 100; e[i].l = 103; e[i].c = 104; } e[58].l = 99.9; e[58].c = 100.4; const S2 = signals(e, I2);
  as(S2.X.length === 1 && S2.X[0].at === 50 && S2.P.length === 1 && S2.P[0].at === 58, "nhịp hồi: nến đầu tiên chạm EMA21 và đóng trên nó");
  I2.e1[55] = 99; as(signals(e, I2).P.every(p => p.cross !== 50), "EMA9 cắt xuống lại trước khi hồi → hủy nhịp hồi");
  const rs = C.synth(6000, 4), a1 = analyze(rs, Date.UTC(2023, 0, 5)), allT = []; Object.keys(a1.tr).forEach(id => a1.tr[id].forEach(t => allT.push(t))); as(allT.length > 100 && allT.every(t => isFinite(t.R) && (t.why !== "SL" || t.g < 0)), "dữ liệu giả: " + allT.length + " lệnh hợp lệ");
  const cut = rs.slice(0, 4000), a2 = analyze(cut, Date.UTC(2023, 0, 5)), lim = cut[3600].t; let same = true, cnt = 0; Object.keys(a1.tr).forEach(id => { const p = a1.tr[id].filter(t => t.t < lim), q = a2.tr[id].filter(t => t.t < lim); cnt += p.length; if (JSON.stringify(p.map(t => t.t + ":" + t.dir)) !== JSON.stringify(q.map(t => t.t + ":" + t.dir))) same = false; });
  as(same && cnt > 30, "không nhìn trước: cắt dữ liệu tương lai không đổi lệnh cũ (" + cnt + " lệnh so sánh)");
  const data = { A: a1, B: analyze(C.synth(6000, 5), Date.UTC(2023, 0, 5)), D: analyze(C.synth(6000, 6), Date.UTC(2023, 0, 5)) }, t0 = Date.UTC(2023, 0, 5), t1 = Date.UTC(2023, 0, 1) + 6000 * MS15, tm = (t0 + t1) / 2, tq = (tm + t1) / 2, R = C.scoreAll(data, VARS, tm, tq);
  as(R.rows.length === 12 && R.rows.every(r => !r.st.n || r.st.n === r.os.n), "chấm điểm 12 biến thể, chỉ dùng nửa sau"); as(/TỔNG/.test(C.report(R, "B", "PREREG-22")), "báo cáo có dòng tổng");
  console.log("\nselftest ema_backtest: " + ok + " kiểm tra OK"); }
if (require.main === module) C.runMain({ name: "ema", analyze: analyze, variants: VARS, label: "Báo cáo backtest B (EMA9/21 + yếu tố phụ, 15m)", prereg: "PREREG-22", selftest: selftest }).catch(e => { console.error(e); process.exit(1); });
module.exports = { B, VARS, analyze, signals, indicators };
