"use strict";
/* X: Chênh lệch FUNDING giữa ~30 coin theo NGÀY — danh mục long-short trung tính đô la (tín hiệu không dùng giá).
   Điểm = funding trung bình L ngày. C (carry/đám đông): bán khống coin funding CAO nhất, mua coin funding THẤP nhất. M: ngược lại.
   Lãi/lỗ = giá + funding thực nhận/trả (mỗi 8h) − phí. 18 biến thể sàng ở NỬA ĐẦU, chọn 1 theo Sharpe, chấm điểm CHỈ ở NỬA SAU.
   Quy tắc khóa: docs/PREREG-19-FUNDING.md. Chạy ngoài app (Node ≥18). CHẠY ĐÚNG MỘT LẦN cho kết quả chính thức.
   Dùng: node tools/x_backtest.js [--start 2021-12-01] [--end 2026-11-30] [--out x_result.json] | --selftest | --synthetic */
const fs = require("fs"), zlib = require("zlib");
const E = require("./e_backtest.js"), lib = E.lib, arg = E.arg, fmt = E.fmt;
const DAY = 864e5;
const CFG = { coins: ["BTC", "ETH", "BNB", "SOL", "XRP", "DOGE", "ADA", "AVAX", "LINK", "LTC", "DOT", "TRX", "ATOM", "NEAR", "UNI", "AAVE", "ETC", "BCH", "FIL", "XLM", "ALGO", "SAND", "MANA", "AXS", "VET", "ICP", "THETA", "FTM", "CRV", "SUSHI"],
  fee: 0.0015, Ls: [3, 7, 14], signs: ["C", "M"], Hs: [1, 3, 7], frac: 0.2, minTop: 3, minCoins: 12, minHist: 700, warmDays: 20, nTrials: 32, alpha: 0.05, boot: 10000, block: 8, minSel: 100, minSharpe: 0.5 };
function allVariants() { const L = []; CFG.signs.forEach(s => CFG.Ls.forEach(l => CFG.Hs.forEach(h => L.push({ id: (s === "C" ? "Carry (bán funding cao)" : "Theo funding (mua funding cao)") + " L" + l + " giữ" + h + "n", s: s, L: l, H: h })))); return L; }
/* ---- funding: tải, phân tích, bảng tích lũy ---- */
function unzipFirst(buf) { let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--; if (e < 0) throw new Error("không phải zip");
  const cdOff = buf.readUInt32LE(e + 16), method = buf.readUInt16LE(cdOff + 10), csz = buf.readUInt32LE(cdOff + 20), lho = buf.readUInt32LE(cdOff + 42), nl = buf.readUInt16LE(lho + 26), xl = buf.readUInt16LE(lho + 28), st = lho + 30 + nl + xl, d = buf.slice(st, st + csz);
  return (method === 0 ? d : zlib.inflateRawSync(d)).toString("utf8"); }
function parseFunding(txt) { const out = []; let ci = 2; txt.split("\n").forEach(l => { l = l.trim(); if (!l) return; const x = l.split(","); if (!/^[0-9]/.test(x[0])) { const q = x.indexOf("last_funding_rate"); if (q >= 0) ci = q; return; } const t = +x[0], r = +x[ci]; if (t > 0 && r === r) out.push({ t: Math.round(t / 60000) * 60000, r: r }); }); return out.sort((a, b) => a.t - b.t); }
async function loadFunding(sym, start, end) { const s = new Date(start + "T00:00:00Z"), e = new Date(end + "T00:00:00Z"), ms = []; for (let y = s.getUTCFullYear(), m = s.getUTCMonth(); y < e.getUTCFullYear() || (y === e.getUTCFullYear() && m <= e.getUTCMonth()); m++) { if (m > 11) { m = 0; y++; } ms.push(y + "-" + String(m + 1).padStart(2, "0")); if (y === e.getUTCFullYear() && m === e.getUTCMonth()) break; }
  const txts = await E.pool(ms, 6, async ym => { const b = await E.httpGet("https://data.binance.vision/data/futures/um/monthly/fundingRate/" + sym + "/" + sym + "-fundingRate-" + ym + ".zip"); return b ? unzipFirst(b) : null; });
  const out = [], seen = {}; txts.forEach(t => { if (t) parseFunding(t).forEach(f => { if (!seen[f.t]) { seen[f.t] = 1; out.push(f); } }); }); return out.sort((a, b) => a.t - b.t); }
function panel(data) { const days = {}; Object.keys(data).forEach(sy => data[sy].k.forEach(b => { days[Math.floor(b.t / DAY)] = 1; })); const ds = Object.keys(days).map(Number).sort((a, b) => a - b), idx = {}; ds.forEach((d, i) => idx[d] = i);
  const o = {}, c = {}, cf = {}; Object.keys(data).forEach(sy => { o[sy] = new Array(ds.length).fill(NaN); c[sy] = new Array(ds.length).fill(NaN); cf[sy] = new Array(ds.length).fill(NaN); data[sy].k.forEach(b => { const i = idx[Math.floor(b.t / DAY)]; o[sy][i] = b.o; c[sy][i] = b.c; });
    const f = data[sy].f; if (f && f.length) { let j = 0, sum = 0; const t0 = f[0].t, t1 = f[f.length - 1].t; ds.forEach((d, i) => { const T = d * DAY; while (j < f.length && f[j].t <= T) { sum += f[j].r; j++; } cf[sy][i] = (T < t0 || T > t1 + 9 * 36e5) ? NaN : sum; }); } });
  return { days: ds, o: o, c: c, cf: cf, syms: Object.keys(data) }; }
/* cf[i] = tổng funding các lần tất toán có thời điểm ≤ 00:00 UTC của ngày i. Một kỳ giữ từ mở cửa d+1 tới mở cửa d+1+H nhận/trả các lần tất toán trong (d+1, d+1+H] = cf[d+1+H] − cf[d+1] (đủ 3H lần). */
function runVariant(P, v, d0, d1) { /* tín hiệu ở đóng cửa ngày d (funding đã biết ≤ 00:00 ngày d+1); vào ở mở cửa d+1, thoát ở mở cửa d+1+H */
  const out = []; let prev = {}; for (let d = v.L; d + 1 + v.H < P.days.length; d += v.H) { if (P.days[d] < d0 || P.days[d] >= d1) continue; const el = [];
    P.syms.forEach(sy => { const f0 = P.cf[sy][d + 1 - v.L], f1 = P.cf[sy][d + 1], fx = P.cf[sy][d + 1 + v.H], e = P.o[sy][d + 1], x = P.o[sy][d + 1 + v.H]; if (f0 === f0 && f1 === f1 && fx === fx && e === e && x === x && e > 0) { const af = (f1 - f0) / v.L; el.push({ sy: sy, sc: v.s === "M" ? af : -af, r: x / e - 1, f: fx - f1 }); } });
    if (el.length < CFG.minCoins) continue; el.sort((p, q) => q.sc - p.sc); const k = Math.max(CFG.minTop, Math.floor(CFG.frac * el.length)), lg = el.slice(0, k), sh = el.slice(-k), w = {}, mr = (a, key) => a.reduce((s, z) => s + z[key], 0) / a.length;
    lg.forEach(z => w[z.sy] = 0.5 / k); sh.forEach(z => w[z.sy] = -0.5 / k); let turn = 0; new Set(Object.keys(w).concat(Object.keys(prev))).forEach(sy => { turn += Math.abs((w[sy] || 0) - (prev[sy] || 0)); }); prev = w;
    const gp = 0.5 * mr(lg, "r") - 0.5 * mr(sh, "r"), gf = -(0.5 * mr(lg, "f") - 0.5 * mr(sh, "f")), g = gp + gf, cost = turn * CFG.fee / 2; out.push({ t: P.days[d] * DAY, H: v.H, gp: gp, gf: gf, g: g, turn: turn, cost: cost, net: g - cost }); }
  return out; }
function mean(a) { return a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN; } function sd(a) { const m = mean(a); return a.length > 1 ? Math.sqrt(a.reduce((s, x) => s + (x - m) * (x - m), 0) / (a.length - 1)) : NaN; }
function sharpe(l, H) { const r = l.map(x => x.net), s = sd(r); return s > 0 ? mean(r) / s * Math.sqrt(365 / H) : NaN; }
function bboot(r, al, seed) { const n = r.length; if (n < 10) return { lo: NaN, hi: NaN }; const rg = E.rng(seed || 777), ms = [], B = CFG.block, nb = Math.ceil(n / B); for (let b = 0; b < CFG.boot; b++) { let s = 0, m = 0; for (let k = 0; k < nb; k++) { const st = Math.floor(rg() * n); for (let j = 0; j < B && m < n; j++) { s += r[(st + j) % n]; m++; } } ms.push(s / m); } ms.sort((a, b) => a - b); return { lo: ms[Math.floor(al * CFG.boot)], hi: ms[Math.min(CFG.boot - 1, Math.floor((1 - al) * CFG.boot))] }; }
function maxdd(l) { let e = 0, pk = 0, dd = 0; l.forEach(x => { e += x.net; pk = Math.max(pk, e); dd = Math.max(dd, pk - e); }); return dd; }
function evalSet(l, H, al) { const r = l.map(x => x.net), n = l.length; if (!n) return { n: 0 }; const mid = Math.floor(n / 2), q1 = l.slice(0, mid), q2 = l.slice(mid), cb = bboot(r, al), yr = {}; l.forEach(x => { const y = new Date(x.t).getUTCFullYear(); (yr[y] = yr[y] || []).push(x.net); });
  return { n: n, perYear: 365 / H, mean: mean(r), ann: mean(r) * 365 / H, sharpe: sharpe(l, H), lo: cb.lo, hi: cb.hi, h1: mean(q1.map(x => x.net)), h2: mean(q2.map(x => x.net)), gross: mean(l.map(x => x.g)), gp: mean(l.map(x => x.gp)), gf: mean(l.map(x => x.gf)), cost: mean(l.map(x => x.cost)), turn: mean(l.map(x => x.turn)), dd: maxdd(l), hit: l.filter(x => x.net > 0).length / n, years: Object.keys(yr).map(y => [y, mean(yr[y]) * 365 / H, yr[y].length]) }; }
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
  L.push("   nửa sau: " + o.n + " kỳ | TB sau phí " + P2(o.mean) + "/kỳ (≈ " + (o.ann * 100).toFixed(1) + "%/năm, danh mục trung tính 1x tổng gộp, đã gồm funding) | Sharpe " + fmt(o.sharpe) + " | CI khối [" + P2(o.lo) + ", " + P2(o.hi) + "] | hai nửa của nửa sau " + P2(o.h1) + " / " + P2(o.h2) + " | sụt giảm tối đa " + (o.dd * 100).toFixed(1) + "% | kỳ lãi " + (o.hit * 100).toFixed(0) + "%");
  L.push("   theo PREREG-19: " + (judge(o) ? "ĐẠT" : "KHÔNG ĐẠT") + " [cận dưới CI>0: " + (o.lo > 0) + ", hai nửa dương: " + (o.h1 > 0 && o.h2 > 0) + ", Sharpe ≥ " + CFG.minSharpe + ": " + (o.sharpe >= CFG.minSharpe) + "]");
  L.push("   PHÂN TÍCH (nửa sau, mỗi kỳ): trước phí " + P2(o.gross) + " = giá " + P2(o.gp) + " + funding " + P2(o.gf) + " | phí " + P2(o.cost) + " | vòng quay " + o.turn.toFixed(2) + "x/kỳ");
  L.push("   THEO NĂM (nửa sau, %/năm sau phí): " + o.years.map(y => y[0] + ": " + (y[1] * 100).toFixed(1) + "% (" + y[2] + " kỳ)").join(" · ")); L.push("   Số coin trong bảng xếp hạng (trung bình): " + (P.syms.length) + " coin có dữ liệu"); return L.join("\n"); }

function synth(n, seed, mode, nc) { /* mode "neg": coin funding cao có lợi suất giá thấp hơn (carry thắng); "none": độc lập */
  const r = E.rng(seed), T0 = Date.UTC(2021, 0, 1), data = {}; for (let k = 0; k < nc; k++) { let px = 100, lvl = (r() - .5) * 0.0006; const a = [], f = [];
    for (let i = 0; i < n; i++) { if (i % 15 === 0) lvl = (r() - .5) * 0.0006; const dr = mode === "neg" ? -lvl * 8 : 0, o = px; px = Math.max(.01, px * (1 + dr + (r() - .5) * 0.04)); a.push({ t: T0 + i * DAY, o: o, h: Math.max(o, px), l: Math.min(o, px), c: px, v: 1 });
      [0, 8, 16].forEach(h => f.push({ t: Math.round((T0 + i * DAY + h * 36e5 + 3) / 60000) * 60000, r: lvl + (r() - .5) * 0.00002 })); }
    data["C" + k] = { k: a, f: f }; } return data; }
function flat(n, nc, rate) { const T0 = Date.UTC(2021, 0, 1), data = {}; for (let k = 0; k < nc; k++) { const a = [], f = [], lv = rate(k); for (let i = 0; i < n; i++) { a.push({ t: T0 + i * DAY, o: 100, h: 100, l: 100, c: 100, v: 1 }); [0, 8, 16].forEach(h => f.push({ t: T0 + i * DAY + h * 36e5, r: lv })); } data["C" + k] = { k: a, f: f }; } return data; }
function selftest() { let ok = 0; const as = (x, m) => { if (!x) throw new Error("FAIL " + m); ok++; console.log("PASS " + m); };
  as(allVariants().length === 18 && new Set(allVariants().map(v => v.id)).size === 18, "18 biến thể, id không trùng");
  as(parseFunding("calc_time,funding_interval_hours,last_funding_rate\n1640995200003,8,0.0001\n1641024000000,8,-0.00005\n").length === 2 && parseFunding("1640995200003,8,0.0001\n")[0].t === 1640995200000, "đọc CSV funding (có/không dòng tiêu đề), làm tròn mili-giây tất toán");
  const fd = flat(60, 15, k => 0.0001 * (k - 7)), Pf = panel(fd); as(Pf.syms.length === 15 && Pf.days.length === 60, "bảng dữ liệu gióng theo ngày");
  as(Math.abs((Pf.cf.C14[20] - Pf.cf.C14[19]) - 3 * 0.0007) < 1e-12 && Math.abs((Pf.cf.C0[30] - Pf.cf.C0[10]) - 60 * -0.0007) < 1e-12, "tích lũy funding: đúng 3 lần tất toán mỗi ngày (cả lần 00:00 ở biên)");
  const vC = allVariants().find(q => q.s === "C" && q.L === 3 && q.H === 1), vM = allVariants().find(q => q.s === "M" && q.L === 3 && q.H === 1), vC3 = allVariants().find(q => q.s === "C" && q.L === 3 && q.H === 3);
  const LC = runVariant(Pf, vC, 0, 1e18), LM = runVariant(Pf, vM, 0, 1e18), LC3 = runVariant(Pf, vC3, 0, 1e18);
  as(LC.length > 10 && LC.every(x => Math.abs(x.gp) < 1e-12 && x.gf > 0), "giá phẳng: Carry (bán funding cao) nhận funding dương, không lãi/lỗ giá");
  as(LM.every(x => x.gf < 0 && Math.abs(x.gf + LC[0].gf) < 1e-12), "ngược dấu: 'Theo funding' trả đúng số funding mà Carry nhận");
  as(Math.abs(LC3[0].gf / LC[0].gf - 3) < 1e-9, "giữ 3 ngày nhận gấp 3 funding của giữ 1 ngày");
  as(LC.every(x => Math.abs(x.net - (x.gp + x.gf - x.cost)) < 1e-12 && Math.abs(x.g - (x.gp + x.gf)) < 1e-12), "mỗi kỳ: net = giá + funding − phí");
  as(Math.abs(LC[0].turn - 1) < 1e-9 && Math.abs(LC[0].cost - CFG.fee / 2) < 1e-12, "kỳ đầu mua vào toàn bộ (vòng quay 1x), phí = vòng quay × 0,075%");
  const dm = synth(700, 3, "neg", 20), P = panel(dm), v = allVariants().find(q => q.s === "C" && q.L === 7 && q.H === 3), L1 = runVariant(P, v, 0, 1e18);
  const cut = {}; Object.keys(dm).forEach(sy => cut[sy] = { k: dm[sy].k.slice(0, 500), f: dm[sy].f.filter(x => x.t < dm[sy].k[500].t) }); const Lc = runVariant(panel(cut), v, 0, 1e18), same = L1.slice(0, Lc.length - 2);
  as(Lc.length > 80 && JSON.stringify(same.map(x => x.net)) === JSON.stringify(Lc.slice(0, same.length).map(x => x.net)), "không nhìn trước: cắt dữ liệu tương lai (giá và funding) không đổi các kỳ cũ");
  const sc = evalSet(L1, 3, 0.01), vm2 = allVariants().find(q => q.s === "M" && q.L === 7 && q.H === 3), sm = evalSet(runVariant(P, vm2, 0, 1e18), 3, 0.01); as(sc.gp > 0 && sm.gp < 0, "dữ liệu có hiệu ứng: Carry lãi giá, 'Theo funding' lỗ giá");
  const dn = synth(700, 4, "none", 20), sn = evalSet(runVariant(panel(dn), v, 0, 1e18), 3, 0.01); as(Math.abs(sn.gp) < 0.01 && sn.mean < sn.gross, "dữ liệu ngẫu nhiên: giá ≈ 0, sau phí thấp hơn trước phí");
  const tm = Date.UTC(2021, 0, 1) + 350 * DAY, t1 = Date.UTC(2021, 0, 1) + 700 * DAY, _ms = CFG.minSel; CFG.minSel = 20; const R = runAll(P, tm, t1); CFG.minSel = _ms;
  as(R.rows.length === 18 && R.sel && R.sel.st.n > 20, "runAll chạy, chọn 1 biến thể"); as(R.sel.st.n === R.rows.find(r => r.v.id === R.sel.id).osN, "kết quả chính thức chỉ gồm nửa sau");
  as(report(R, P).indexOf("PHÂN TÍCH") > 0, "báo cáo có phần phân tích giá/funding/phí");
  console.log("\nselftest x_backtest: " + ok + " kiểm tra OK"); }
async function main() { if (arg("selftest", false)) return selftest();
  const out = arg("out", "x_result.json"), start = arg("start", "2021-12-01"), end = arg("end", "2026-11-30"), data = {}, t0 = Date.parse(start + "T00:00:00Z"), t1 = Date.parse(end + "T00:00:00Z") + DAY, tm = (t0 + t1) / 2;
  if (arg("synthetic", false)) Object.assign(data, synth(1800, 21, "neg", 24));
  else { const ws = new Date(t0 - CFG.warmDays * DAY).toISOString().slice(0, 10); for (const sy of CFG.coins) { const sym = sy + "USDT"; process.stdout.write("Tải " + sym + " 1d + funding… "); let k = [], f = []; try { k = await E.loadKlines(sym, ws, end, "1d"); f = await loadFunding(sym, ws, end); } catch (e) { console.log("lỗi " + e.message); } console.log(k.length + " nến, " + f.length + " lần funding");
      if (k.length < CFG.minHist || f.length < CFG.minHist * 2) { console.log("  BỎ " + sym + ": thiếu dữ liệu (cần ≥" + CFG.minHist + " ngày giá và ≥" + (CFG.minHist * 2) + " lần funding)"); continue; } data[sy] = { k: k, f: f }; }
    if (Object.keys(data).length < CFG.minCoins) { console.log("DỪNG: chỉ có " + Object.keys(data).length + " coin đủ dữ liệu funding (cần ≥" + CFG.minCoins + "). Dán các dòng 'Tải …' ở trên cho người hỗ trợ để xem định dạng file funding."); process.exit(2); } }
  const P = panel(data), R = runAll(P, tm, t1), txt = report(R, P); console.log("\n" + txt); const slim = R.rows.map(x => ({ id: x.v.id, isN: x.isN, isS: x.isS, isE: x.isE, osN: x.osN, osS: x.osS, osE: x.osE }));
  fs.writeFileSync(out, JSON.stringify({ when: new Date().toISOString(), title: "Báo cáo backtest X (chênh lệch funding giữa các coin)", core: lib.__HASH, cfg: CFG, meta: { start: start, end: end, coins: P.syms }, screen: slim, sel: R.sel ? { id: R.sel.id, isS: R.sel.isS, isN: R.sel.isN, st: R.sel.st, is: R.sel.is } : null }, null, 1)); console.log("\nĐã ghi " + out + " (mã băm lõi " + lib.__HASH + ")"); }
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
