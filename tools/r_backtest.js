"use strict";
/* R: Xếp hạng động lượng / đảo chiều theo NGÀY giữa ~30 coin, danh mục long-short trung tính đô la, giữ 1/2/5 ngày.
   24 biến thể sàng ở NỬA ĐẦU, chọn 1 biến thể tốt nhất (Sharpe), chấm điểm CHỈ ở NỬA SAU. Quy tắc khóa: docs/PREREG-16-RANK.md.
   Chạy ngoài app (Node ≥18). CHẠY ĐÚNG MỘT LẦN cho kết quả chính thức.
   Dùng: node tools/r_backtest.js [--start 2021-12-01] [--end 2026-12-21] [--out r_result.json] | --selftest | --synthetic */
const fs = require("fs");
const E = require("./e_backtest.js"), lib = E.lib, arg = E.arg, fmt = E.fmt;
const DAY = 864e5;
const CFG = { coins: ["BTC", "ETH", "BNB", "SOL", "XRP", "DOGE", "ADA", "AVAX", "LINK", "LTC", "DOT", "TRX", "ATOM", "NEAR", "UNI", "AAVE", "ETC", "BCH", "FIL", "XLM", "ALGO", "SAND", "MANA", "AXS", "VET", "ICP", "THETA", "FTM", "CRV", "SUSHI"],
  fee: 0.0015, Ls: [3, 7, 14, 30], signs: ["M", "R"], Hs: [1, 2, 5], frac: 0.2, minTop: 3, minCoins: 12, minHist: 800, warmDays: 60, nTrials: 27, alpha: 0.05, boot: 10000, block: 8, minSel: 100, minSharpe: 0.5 };
function allVariants() { const L = []; CFG.signs.forEach(s => CFG.Ls.forEach(l => CFG.Hs.forEach(h => L.push({ id: (s === "M" ? "Động lượng" : "Đảo chiều") + " L" + l + " giữ" + h + "n", s: s, L: l, H: h })))); return L; }
function panel(data) { const days = {}; Object.keys(data).forEach(sy => data[sy].forEach(b => { days[Math.floor(b.t / DAY)] = 1; })); const ds = Object.keys(days).map(Number).sort((a, b) => a - b), idx = {}; ds.forEach((d, i) => idx[d] = i);
  const o = {}, c = {}; Object.keys(data).forEach(sy => { o[sy] = new Array(ds.length).fill(NaN); c[sy] = new Array(ds.length).fill(NaN); data[sy].forEach(b => { const i = idx[Math.floor(b.t / DAY)]; o[sy][i] = b.o; c[sy][i] = b.c; }); }); return { days: ds, o: o, c: c, syms: Object.keys(data) }; }
function runVariant(P, v, d0, d1) { /* tín hiệu ở đóng cửa ngày d (chỉ dùng dữ liệu ≤ d); vào ở mở cửa d+1, thoát ở mở cửa d+1+H */
  const out = []; let prev = {}; for (let d = v.L; d + 1 + v.H < P.days.length; d += v.H) { if (P.days[d] < d0 || P.days[d] >= d1) continue; const el = [];
    P.syms.forEach(sy => { const a = P.c[sy][d], b = P.c[sy][d - v.L], e = P.o[sy][d + 1], x = P.o[sy][d + 1 + v.H]; if (a === a && b === b && e === e && x === x && b > 0 && e > 0) el.push({ sy: sy, sc: (a / b - 1) * (v.s === "M" ? 1 : -1), r: x / e - 1 }); });
    if (el.length < CFG.minCoins) continue; el.sort((p, q) => q.sc - p.sc); const k = Math.max(CFG.minTop, Math.floor(CFG.frac * el.length)), lg = el.slice(0, k), sh = el.slice(-k), w = {}, mr = a => a.reduce((s, z) => s + z.r, 0) / a.length;
    lg.forEach(z => w[z.sy] = 0.5 / k); sh.forEach(z => w[z.sy] = -0.5 / k); let turn = 0; new Set(Object.keys(w).concat(Object.keys(prev))).forEach(sy => { turn += Math.abs((w[sy] || 0) - (prev[sy] || 0)); }); prev = w;
    const gL = 0.5 * mr(lg), gS = -0.5 * mr(sh), g = gL + gS, cost = turn * CFG.fee / 2; out.push({ t: P.days[d] * DAY, H: v.H, g: g, gL: gL, gS: gS, turn: turn, cost: cost, net: g - cost }); }
  return out; }
function mean(a) { return a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN; } function sd(a) { const m = mean(a); return a.length > 1 ? Math.sqrt(a.reduce((s, x) => s + (x - m) * (x - m), 0) / (a.length - 1)) : NaN; }
function sharpe(l, H) { const r = l.map(x => x.net), s = sd(r); return s > 0 ? mean(r) / s * Math.sqrt(365 / H) : NaN; }
function bboot(r, al, seed) { const n = r.length; if (n < 10) return { lo: NaN, hi: NaN }; const rg = E.rng(seed || 777), ms = [], B = CFG.block, nb = Math.ceil(n / B); for (let b = 0; b < CFG.boot; b++) { let s = 0, m = 0; for (let k = 0; k < nb; k++) { const st = Math.floor(rg() * n); for (let j = 0; j < B && m < n; j++) { s += r[(st + j) % n]; m++; } } ms.push(s / m); } ms.sort((a, b) => a - b); return { lo: ms[Math.floor(al * CFG.boot)], hi: ms[Math.min(CFG.boot - 1, Math.floor((1 - al) * CFG.boot))] }; }
function maxdd(l) { let e = 0, pk = 0, dd = 0; l.forEach(x => { e += x.net; pk = Math.max(pk, e); dd = Math.max(dd, pk - e); }); return dd; }
function evalSet(l, H, al) { const r = l.map(x => x.net), n = l.length; if (!n) return { n: 0 }; const mid = Math.floor(n / 2), q1 = l.slice(0, mid), q2 = l.slice(mid), cb = bboot(r, al), yr = {}; l.forEach(x => { const y = new Date(x.t).getUTCFullYear(); (yr[y] = yr[y] || []).push(x.net); });
  return { n: n, perYear: 365 / H, mean: mean(r), ann: mean(r) * 365 / H, sharpe: sharpe(l, H), lo: cb.lo, hi: cb.hi, h1: mean(q1.map(x => x.net)), h2: mean(q2.map(x => x.net)), gross: mean(l.map(x => x.g)), long: mean(l.map(x => x.gL)), short: mean(l.map(x => x.gS)), cost: mean(l.map(x => x.cost)), turn: mean(l.map(x => x.turn)), dd: maxdd(l), hit: l.filter(x => x.net > 0).length / n, years: Object.keys(yr).map(y => [y, mean(yr[y]) * 365 / H, yr[y].length]) }; }
function judge(s) { return !!(s.n && s.lo > 0 && s.h1 > 0 && s.h2 > 0 && s.sharpe >= CFG.minSharpe); }
function runAll(P, tm, t1) { const V = allVariants(), al = CFG.alpha / CFG.nTrials / 2, rows = [], t0 = P.days[0]; tm = tm / DAY; t1 = t1 / DAY;
  V.forEach(v => { const isl = runVariant(P, v, t0, tm), osl = runVariant(P, v, tm, t1); rows.push({ v: v, isl: isl, osl: osl, isN: isl.length, isS: sharpe(isl, v.H), isE: mean(isl.map(x => x.net)), osN: osl.length, osS: sharpe(osl, v.H), osE: mean(osl.map(x => x.net)) }); });
  const c = rows.filter(r => r.isN >= CFG.minSel && r.isS === r.isS).sort((a, b) => b.isS - a.isS)[0], sel = c ? { id: c.v.id, isS: c.isS, isN: c.isN, st: evalSet(c.osl, c.v.H, al), is: evalSet(c.isl, c.v.H, al) } : null; return { rows: rows, sel: sel }; }
const P2 = x => (x * 100).toFixed(2) + "%";
function report(R, P) { const L = ["== MÀN SÀNG (nửa đầu, chỉ để chọn; KHÔNG phải kết luận) ==", "Biến thể | số kỳ nửa đầu | Sharpe nửa đầu (sau phí) | TB/kỳ nửa đầu | số kỳ nửa sau | Sharpe nửa sau (chỉ tham khảo)"];
  R.rows.slice().sort((a, b) => (b.isS || -9) - (a.isS || -9)).forEach(x => L.push(x.v.id + " | " + x.isN + " | " + fmt(x.isS) + " | " + P2(x.isE) + " | " + x.osN + " | " + fmt(x.osS)));
  L.push("", "== KẾT QUẢ CHÍNH THỨC (nửa sau, biến thể chọn ở nửa đầu; N_trials = " + CFG.nTrials + ") =="); const s = R.sel; if (!s) { L.push("Không biến thể nào đủ " + CFG.minSel + " kỳ ở nửa đầu."); return L.join("\n"); } const o = s.st;
  L.push("Biến thể được chọn → " + s.id + " (nửa đầu " + s.isN + " kỳ, Sharpe " + fmt(s.isS) + ")");
  if (!o.n) { L.push("   nửa sau: 0 kỳ"); return L.join("\n"); }
  L.push("   nửa sau: " + o.n + " kỳ | TB sau phí " + P2(o.mean) + "/kỳ (≈ " + (o.ann * 100).toFixed(1) + "%/năm, danh mục trung tính 1x tổng gộp) | Sharpe " + fmt(o.sharpe) + " | CI khối [" + P2(o.lo) + ", " + P2(o.hi) + "] | hai nửa của nửa sau " + P2(o.h1) + " / " + P2(o.h2) + " | sụt giảm tối đa " + (o.dd * 100).toFixed(1) + "% | kỳ lãi " + (o.hit * 100).toFixed(0) + "%");
  L.push("   theo PREREG-16: " + (judge(o) ? "ĐẠT" : "KHÔNG ĐẠT") + " [cận dưới CI>0: " + (o.lo > 0) + ", hai nửa dương: " + (o.h1 > 0 && o.h2 > 0) + ", Sharpe ≥ " + CFG.minSharpe + ": " + (o.sharpe >= CFG.minSharpe) + "]");
  L.push("   PHÂN TÍCH (nửa sau, mỗi kỳ): trước phí " + P2(o.gross) + " = chân mua " + P2(o.long) + " + chân bán khống " + P2(o.short) + " | phí " + P2(o.cost) + " | vòng quay " + o.turn.toFixed(2) + "x/kỳ");
  L.push("   THEO NĂM (nửa sau, %/năm sau phí): " + o.years.map(y => y[0] + ": " + (y[1] * 100).toFixed(1) + "% (" + y[2] + " kỳ)").join(" · ")); L.push("   Số coin trong bảng xếp hạng (trung bình): " + (P.syms.length) + " coin có dữ liệu"); return L.join("\n"); }
function synth(n, seed, mom, nc) { const r = E.rng(seed), T0 = Date.UTC(2021, 0, 1), data = {}; for (let k = 0; k < nc; k++) { let px = 100, dr = 0; const a = []; for (let i = 0; i < n; i++) { if (i % 20 === 0) dr = mom ? (r() - .5) * 0.02 : 0; const o = px; px = Math.max(.01, px * (1 + dr + (r() - .5) * 0.04)); a.push({ t: T0 + i * DAY, o: o, h: Math.max(o, px), l: Math.min(o, px), c: px, v: 1 }); } data["C" + k] = a; } return data; }
function selftest() { let ok = 0; const as = (x, m) => { if (!x) throw new Error("FAIL " + m); ok++; console.log("PASS " + m); };
  as(allVariants().length === 24 && new Set(allVariants().map(v => v.id)).size === 24, "24 biến thể, id không trùng");
  const dm = synth(900, 3, true, 20), P = panel(dm); as(P.syms.length === 20 && P.days.length === 900, "bảng dữ liệu gióng theo ngày");
  const v = allVariants().find(q => q.s === "M" && q.L === 7 && q.H === 5), L1 = runVariant(P, v, 0, 1e18); as(L1.length > 100 && L1.every(x => Math.abs(x.net - (x.g - x.cost)) < 1e-12), "mỗi kỳ: net = gộp − phí");
  as(Math.abs(L1[0].turn - 1) < 1e-9 && L1[0].cost === L1[0].turn * CFG.fee / 2, "kỳ đầu mua vào toàn bộ (vòng quay 1x), phí = vòng quay × 0,075%");
  /* không nhìn trước: cắt dữ liệu sau ngày d không đổi kết quả các kỳ có thoát trước mốc cắt */
  const cut = {}; Object.keys(dm).forEach(sy => cut[sy] = dm[sy].slice(0, 600)); const Lc = runVariant(panel(cut), v, 0, 1e18), same = L1.slice(0, Lc.length - 2); as(Lc.length > 80 && JSON.stringify(same.map(x => x.net)) === JSON.stringify(Lc.slice(0, same.length).map(x => x.net)), "không nhìn trước: cắt dữ liệu tương lai không đổi các kỳ cũ");
  const sm = evalSet(L1, 5, 0.01), vr = allVariants().find(q => q.s === "R" && q.L === 7 && q.H === 5), sr = evalSet(runVariant(P, vr, 0, 1e18), 5, 0.01); as(sm.gross > 0 && sr.gross < 0, "dữ liệu có quán tính: động lượng lãi trước phí, đảo chiều lỗ trước phí");
  const dn = synth(900, 4, false, 20), Pn = panel(dn), sn = evalSet(runVariant(Pn, v, 0, 1e18), 5, 0.01); as(Math.abs(sn.gross) < 0.01 && sn.mean < sn.gross, "dữ liệu ngẫu nhiên: trước phí ≈ 0, sau phí thấp hơn");
  const a = { rows: null }; const tm = Date.UTC(2021, 0, 1) + 450 * DAY, t1 = Date.UTC(2021, 0, 1) + 900 * DAY; const _ms = CFG.minSel; CFG.minSel = 20; const R = runAll(P, tm, t1); CFG.minSel = _ms; as(R.rows.length === 24 && R.sel && R.sel.st.n > 20, "runAll chạy, chọn 1 biến thể");
  as(R.sel.st.n === R.rows.find(r => r.v.id === R.sel.id).osN, "kết quả chính thức chỉ gồm nửa sau"); as(R.sel.st.sharpe > 0 && judge(R.sel.st) === (R.sel.st.lo > 0 && R.sel.st.h1 > 0 && R.sel.st.h2 > 0 && R.sel.st.sharpe >= 0.5), "chấm điểm nhất quán trên dữ liệu có quán tính");
  as(report(R, P).indexOf("PHÂN TÍCH") > 0, "báo cáo có phần phân tích chân mua/bán khống và phí");
  console.log("\nselftest r_backtest: " + ok + " kiểm tra OK"); }
async function main() { if (arg("selftest", false)) return selftest();
  const out = arg("out", "r_result.json"), start = arg("start", "2021-12-01"), end = arg("end", "2026-12-21"), data = {}, t0 = Date.parse(start + "T00:00:00Z"), t1 = Date.parse(end + "T00:00:00Z") + DAY, tm = (t0 + t1) / 2;
  if (arg("synthetic", false)) Object.assign(data, synth(1800, 21, true, 24));
  else { const ws = new Date(t0 - CFG.warmDays * DAY).toISOString().slice(0, 10); for (const sy of CFG.coins) { const sym = sy + "USDT"; process.stdout.write("Tải " + sym + " 1d… "); let c = []; try { c = await E.loadKlines(sym, ws, end, "1d"); } catch (e) { } console.log(c.length + " nến"); if (c.length < CFG.minHist) { console.log("  BỎ " + sym + ": thiếu dữ liệu (cần ≥" + CFG.minHist + " ngày)"); continue; } data[sy] = c; } }
  const P = panel(data), R = runAll(P, tm, t1), txt = report(R, P); console.log("\n" + txt); const slim = R.rows.map(x => ({ id: x.v.id, isN: x.isN, isS: x.isS, isE: x.isE, osN: x.osN, osS: x.osS, osE: x.osE }));
  fs.writeFileSync(out, JSON.stringify({ when: new Date().toISOString(), title: "Báo cáo backtest R (xếp hạng động lượng/đảo chiều theo ngày)", core: lib.__HASH, cfg: CFG, meta: { start: start, end: end, coins: P.syms }, screen: slim, sel: R.sel ? { id: R.sel.id, isS: R.sel.isS, isN: R.sel.isN, st: R.sel.st, is: R.sel.is } : null }, null, 1)); console.log("\nĐã ghi " + out + " (mã băm lõi " + lib.__HASH + ")"); }
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
module.exports = { CFG, allVariants, panel, runVariant, runAll, evalSet, judge };
