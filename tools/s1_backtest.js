"use strict";
/* S1/S2: quét thanh khoản → xác nhận cấu trúc (BOS/CHoCH nội bộ kiểu Lux) → vào lệnh GIỚI HẠN khi giá hồi về vùng FVG/OB, SL ngoài cực trị nến quét.
   Quy tắc khóa trong docs/PREREG-11-S1S2.md (mở rộng PREREG). Chạy NGOÀI app (Node ≥18). Dữ liệu: data.binance.vision, nến 15m.
   Phần cấu trúc (pivot, BOS/CHoCH, OB, FVG) lấy NGUYÊN VĂN hàm luxCalc trong index.html lúc chạy (đọc văn bản, không chép tay) nên khớp lớp "Lux" của app.
   Dùng:  node tools/s1_backtest.js [--coins BTC,...] [--start 2021-12-01] [--end 2026-12-21] [--out s1_result.json]
          node tools/s1_backtest.js --selftest | --synthetic
   CHẠY ĐÚNG MỘT LẦN cho kết quả chính thức. */
const fs = require("fs"), path = require("path");
const E = require("./e_backtest.js"), lib = E.lib, arg = E.arg, fmt = E.fmt;
/* ===== tham số KHÓA (PREREG-11) ===== */
const CFG = { look: 20, wick: 0.1, maxRange: 3, closeFrac: 0.7, atrN: 14, confirmBars: 8, fillBars: 16, holdBars: 48, slPad: 0.1, minRisk: 0.5, maxRisk: 3, minRR: 1.5, rr2: 2,
  feeA: 0.0015, feeBtp: 0.0004, feeBother: 0.0010, nTrials: 15, alpha: 0.05, boot: 10000, warmDays: 30, minClusters: 100, top5: 0.5 };
const MS15 = 9e5, DAY = 864e5;
/* ===== lấy luxCalc nguyên văn từ index.html ===== */
function loadLux(file) {
  const s = fs.readFileSync(file || path.join(__dirname, "..", "index.html"), "utf8"), a = s.indexOf("function luxPivots(c, size) {"), tail = "return { sw: sw, inn: inn, eq: eq, fv: fv, lv: lv, n: n };", b0 = s.indexOf(tail, a);
  if (a < 0 || b0 < 0) throw new Error("không tìm thấy luxCalc trong index.html"); const b = s.indexOf("}", b0 + tail.length) + 1;
  return new Function("tfms", s.slice(a, b) + "\n;return luxCalc;")(MS15);
}
let LUX = null;
function sweepSig(c, atr, i) { /* giống hàm sig của E1 (PREREG mục 7/8): trả {dir, lo, hi} với lo/hi = biên 20 nến trước */
  if (i < 210) return null; const x = c[i], a = atr[i]; if (!a || x.h - x.l > CFG.maxRange * a || x.h === x.l) return null;
  let lo = Infinity, hi = -Infinity; for (let k = i - CFG.look; k < i; k++) { if (c[k].l < lo) lo = c[k].l; if (c[k].h > hi) hi = c[k].h; }
  const pos = (x.c - x.l) / (x.h - x.l);
  if (x.l < lo - CFG.wick * a && x.c > lo && x.c > x.o && pos >= CFG.closeFrac) return { dir: 1, lo: lo, hi: hi };
  if (x.h > hi + CFG.wick * a && x.c < hi && x.c < x.o && pos <= 1 - CFG.closeFrac) return { dir: -1, lo: lo, hi: hi };
  return null;
}
/* tìm các thiết lập (độc lập với việc đang có lệnh hay không); D = kết quả luxCalc (hoặc giả lập khi kiểm thử) */
function setups(c, D, startMs) {
  const atr = lib.atrArr(c, CFG.atrN), n = c.length, evAt = {}, fvAt = {}, obAt = {}, out = [];
  D.inn.ev.forEach(e => { (evAt[e.i] = evAt[e.i] || []).push(e); });
  D.fv.forEach(g => { (fvAt[g.f] = fvAt[g.f] || []).push(g); });
  D.inn.obs.forEach(o => { (obAt[o.f] = obAt[o.f] || []).push(o); });
  for (let s = 210; s < n - 1; s++) {
    if (c[s].t < startMs) continue; const sg = sweepSig(c, atr, s); if (!sg) continue; const d = sg.dir, ext = d === 1 ? c[s].l : c[s].h;
    let brk = -1;
    for (let k = s + 1; k <= Math.min(n - 1, s + CFG.confirmBars); k++) {
      if (d === 1 ? c[k].l <= ext : c[k].h >= ext) break;                       /* giá đã lấy cực trị nến quét → vô hiệu */
      if ((evAt[k] || []).some(e => e.dir === d)) { brk = k; break; }
    }
    if (brk < 0) continue;
    let z = null, kind = "";
    for (let f = brk; f >= s + 1 && !z; f--) { const g = (fvAt[f] || []).filter(q => q.dir === d && q.i >= s).pop(); if (g) { z = g; kind = "FVG"; } }
    if (!z) { const o = (obAt[brk] || []).filter(q => q.dir === d).pop(); if (o) { z = o; kind = "OB"; } }
    if (!z) continue;
    const entry = (z.top + z.bottom) / 2, a = atr[brk]; if (!a) continue;
    if (d === 1 ? !(entry < c[brk].c) : !(entry > c[brk].c)) continue;             /* vùng phải nằm phía hồi của giá đóng */
    const SL = d === 1 ? ext - CFG.slPad * a : ext + CFG.slPad * a, risk = d * (entry - SL);
    if (!(risk > 0) || risk < CFG.minRisk * a || risk > CFG.maxRisk * a) continue;
    out.push({ s: s, brk: brk, dir: d, entry: entry, SL: SL, risk: risk, tgt: d === 1 ? sg.hi : sg.lo, kind: kind });
  }
  return out;
}
/* khớp lệnh giới hạn rồi quản lý lệnh. Trả {R: gộp (chưa phí), tp, fillT, exit, f: entry/risk} | {cancel: chỉ số nến cuối chờ} | null (hết dữ liệu) */
function simSetup(c, st, TP) {
  const d = st.dir, n = c.length; let fill = -1, last = st.brk;
  for (let j = st.brk + 1; j <= Math.min(n - 1, st.brk + CFG.fillBars); j++) {
    last = j; const x = c[j];
    if (d === 1 ? x.o <= st.SL : x.o >= st.SL) return { cancel: j };
    if (d === 1 ? x.l <= st.entry : x.h >= st.entry) { fill = j; break; }
  }
  if (fill < 0) return last >= st.brk + CFG.fillBars ? { cancel: last } : null;
  const fx = c[fill]; if (d === 1 ? fx.l <= st.SL : fx.h >= st.SL) return { R: -1, tp: 0, fillT: fx.t, exit: fill, f: st.entry / st.risk };   /* cùng nến vào và chạm SL = thua */
  for (let k = fill + 1; k <= Math.min(n - 1, fill + CFG.holdBars); k++) {
    const x = c[k], slHit = d === 1 ? x.l <= st.SL : x.h >= st.SL, tpHit = d === 1 ? x.h >= TP : x.l <= TP;
    if (slHit) return { R: -1, tp: 0, fillT: fx.t, exit: k, f: st.entry / st.risk };
    if (tpHit) return { R: d * (TP - st.entry) / st.risk, tp: 1, fillT: fx.t, exit: k, f: st.entry / st.risk };
    if (k === fill + CFG.holdBars) return { R: d * (x.c - st.entry) / st.risk, tp: 0, fillT: fx.t, exit: k, f: st.entry / st.risk };
  }
  return null;
}
function analyze(c, startMs, Dopt) {
  const D = Dopt || (LUX = LUX || loadLux())(c), L = setups(c, D, startMs), out = { S1: [], S2: [], n: L.length };
  ["S1", "S2"].forEach(v => {
    let busy = -1;
    L.forEach(st => {
      if (st.s <= busy) return; let TP;
      if (v === "S1") { TP = st.tgt; if (!(st.dir * (TP - st.entry) / st.risk >= CFG.minRR)) return; } else TP = st.entry + st.dir * CFG.rr2 * st.risk;
      const r = simSetup(c, st, TP); if (!r) return; if (r.cancel !== undefined) { busy = r.cancel; return; }
      busy = r.exit; out[v].push({ g: r.R, tp: r.tp, t: r.fillT, dir: st.dir, f: r.f, kind: st.kind });
    });
  });
  return out;
}
/* ===== thống kê ===== */
function cboot(trs, al) { /* CI hai phía bootstrap theo cụm (chiều + ngày UTC), 10.000 lần, hạt giống cố định */
  const cl = {}; trs.forEach(t => { const k = t.dir + "|" + Math.floor(t.t / DAY); (cl[k] = cl[k] || { s: 0, n: 0 }); cl[k].s += t.R; cl[k].n++; });
  const cs = Object.values(cl), r = E.rng(777), ms = []; if (!cs.length) return { lo: NaN, hi: NaN, clusters: 0 };
  for (let b = 0; b < CFG.boot; b++) { let s = 0, m = 0; for (let k = 0; k < cs.length; k++) { const q = cs[Math.floor(r() * cs.length)]; s += q.s; m += q.n; } ms.push(s / m); }
  ms.sort((a, b) => a - b); return { lo: ms[Math.floor(al * CFG.boot)], hi: ms[Math.min(CFG.boot - 1, Math.floor((1 - al) * CFG.boot))], clusters: cs.length };
}
function top5share(trs) { const p = trs.filter(t => t.R > 0).map(t => t.R).sort((a, b) => b - a), tot = p.reduce((a, b) => a + b, 0); return tot > 0 ? p.slice(0, 5).reduce((a, b) => a + b, 0) / tot : NaN; }
const VARS = [["S1", "A", "S1: TP = biên 20 nến (RR ≥ 1.5), phí A (CHÍNH)"], ["S2", "A", "S2: TP = 2R, phí A"], ["S1", "B", "S1, phí B (chỉ tham khảo)"], ["S2", "B", "S2, phí B (chỉ tham khảo)"]];
function judge(s) { return !!(s.n && s.clusters >= CFG.minClusters && s.lo > 0 && s.halves[0].e > 0 && s.halves[1].e > 0 && s.coins >= 10 && s.coinsPos / s.coins >= 0.6 && s.top5 <= CFG.top5); }
function runAll(data, tm) {
  const res = [], coins = Object.keys(data), trs = {}, al = CFG.alpha / CFG.nTrials / 2;
  VARS.forEach(v => {
    const l = []; coins.forEach((sy, si) => data[sy][v[0]].forEach(t => { const R = t.g - (v[1] === "A" ? CFG.feeA : (t.tp ? CFG.feeBtp : CFG.feeBother)) * t.f; l.push({ R: R, tp: t.tp, t: t.t, sy: sy, si: si, dir: t.dir, h: t.t < tm ? 0 : 1 }); }));
    l.sort((a, b) => a.t - b.t); const st = E.stats(l, al); if (st.n) { const cb = cboot(l, al); st.lo = cb.lo; st.hi = cb.hi; st.top5 = top5share(l); }
    const id = v[0] + (v[1] === "B" ? "b" : ""); trs[id] = l; res.push({ id: id, name: v[2], st: st, scored: v[1] === "A" });
  });
  return { res: res, trs: trs, coins: coins };
}
function report(res) {
  const L = ["Biến thể | n lệnh | cụm | win | E(R) sau phí | CI cụm (1−0,05/15) | nửa đầu | nửa sau | mã dương | top-5/R dương"];
  res.forEach(r => { const s = r.st; if (!s.n) { L.push(r.id + " " + r.name + " | 0"); return; }
    L.push(r.id + " " + r.name + " | " + s.n + " | " + s.clusters + " | " + (s.win * 100).toFixed(0) + "% | " + fmt(s.e) + "R | [" + fmt(s.lo) + ", " + fmt(s.hi) + "] | " + fmt(s.halves[0].e) + " (" + s.halves[0].n + ") | " + fmt(s.halves[1].e) + " (" + s.halves[1].n + ") | " + s.coinsPos + "/" + s.coins + " | " + (s.top5 * 100).toFixed(0) + "%");
    L.push("    theo năm: " + Object.keys(s.years).sort().map(y => y + " " + fmt(s.years[y].e) + " (" + s.years[y].n + ")").join(" · ")); });
  L.push(""); res.filter(r => r.scored).forEach(r => { const s = r.st; L.push(r.id + " theo tiêu chí PREREG-11: " + (judge(s) ? "ĐẠT" : "KHÔNG ĐẠT") + (s.n ? " [≥100 cụm: " + (s.clusters >= CFG.minClusters) + ", cận dưới CI>0: " + (s.lo > 0) + ", hai nửa dương: " + (s.halves[0].e > 0 && s.halves[1].e > 0) + ", ≥10 mã và ≥60% dương: " + (s.coins >= 10 && s.coinsPos / s.coins >= 0.6) + ", top-5 ≤50%: " + (s.top5 <= CFG.top5) + "]" : "")); });
  L.push("Phí B chỉ để biết độ nhạy với cách khớp lệnh; nếu chỉ phí B đạt thì kết luận là 'phụ thuộc thực thi', KHÔNG phải ĐẠT.");
  return L.join("\n");
}
/* ===== kiểm thử ===== */
function mk(spec, T0) { T0 = T0 || Date.UTC(2023, 0, 1); return spec.map((b, i) => ({ t: T0 + i * MS15, o: b[0], h: b[1], l: b[2], c: b[3], v: 1 })); }
function selftest() {
  let ok = 0; const as = (x, m) => { if (!x) throw new Error("FAIL " + m); ok++; console.log("PASS " + m); };
  const lc = loadLux(); as(typeof lc === "function", "trích luxCalc từ index.html");
  let px = 100; const rr = E.rng(3), rs = []; for (let i = 0; i < 4000; i++) { const o = px; px = Math.max(1, px * (1 + (rr() - .5) * .01)); rs.push({ t: Date.UTC(2023, 0, 1) + i * MS15, o: o, h: Math.max(o, px) * (1 + rr() * .003), l: Math.min(o, px) * (1 - rr() * .003), c: px, v: 1 }); }
  const Dr = lc(rs); as(Dr.inn.ev.length > 20 && Dr.fv.length > 5, "luxCalc chạy trên dữ liệu giả (" + Dr.inn.ev.length + " sự kiện, " + Dr.fv.length + " FVG)");
  /* nhân quả: kết quả sự kiện/FVG tới nến k không đổi khi cắt bớt dữ liệu sau k */
  const cut = 3000, Dc = lc(rs.slice(0, cut)), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  as(same(Dr.inn.ev.filter(e => e.i < cut - 5).map(e => [e.kind, e.dir, e.i, e.p]), Dc.inn.ev.filter(e => e.i < cut - 5).map(e => [e.kind, e.dir, e.i, e.p])), "sự kiện cấu trúc không nhìn trước tương lai");
  as(same(Dr.fv.filter(g => g.f < cut - 5).map(g => [g.dir, g.f, g.top, g.bottom]), Dc.fv.filter(g => g.f < cut - 5).map(g => [g.dir, g.f, g.top, g.bottom])), "FVG không nhìn trước tương lai");
  /* kịch bản dựng tay (Lux giả) */
  const base = []; for (let i = 0; i < 270; i++) base.push([105, 106, 104, 105]); base[240] = [105, 110, 104, 105];
  const sw = 250, atr = lib.atrArr(mk(base), 14);
  function scen(post, ev, fv) {
    const b = base.slice(); b[sw] = [104.5, 105, 103, 104.8]; b[251] = [104.8, 105.4, 104.6, 105.2]; b[252] = [105.2, 105.9, 105, 105.7]; b[253] = [105.7, 106.4, 105.6, 106.2];
    post.forEach((p, k) => b[254 + k] = p); const c = mk(b); const D = { inn: { ev: ev === undefined ? [{ kind: "BOS", dir: 1, i: 253, from: 245, p: 106 }] : ev, obs: [] }, fv: fv === undefined ? [{ i: 252, f: 253, top: 105.0, bottom: 104.4, dir: 1 }] : fv };
    return { c: c, r: analyze(c, 0, D) };
  }
  const a253 = lib.atrArr(mk(base), 14)[253], SLv = 103 - CFG.slPad * lib.atrArr(scen([]).c, 14)[253], ent = 104.7, risk = ent - SLv;
  let q = scen([[106.2, 106.3, 104.6, 105], [105, 107, 104.9, 106.9], [106.9, 110.6, 106.5, 110.2]]);
  as(q.r.n === 1, "một thiết lập hợp lệ");
  as(q.r.S2.length === 1 && Math.abs(q.r.S2[0].g - 2) < 1e-9 && q.r.S2[0].tp === 1, "S2: khớp ở vùng giữa 104.7 rồi chạm TP 2R");
  as(q.r.S1.length === 1 && Math.abs(q.r.S1[0].g - (110 - ent) / risk) < 1e-9, "S1: TP = đỉnh 20 nến trước (110), R=" + (q.r.S1[0] ? q.r.S1[0].g.toFixed(3) : "-"));
  q = scen([[106.2, 106.3, 104.6, 105], [105, 105.1, 102.0, 102.5]]);
  as(q.r.S2.length === 1 && q.r.S2[0].g === -1, "khớp xong chạm SL = −1R");
  q = scen([[106.2, 106.3, 102.0, 105]]);
  as(q.r.S2.length === 1 && q.r.S2[0].g === -1, "cùng nến vừa khớp vừa chạm SL = thua");
  q = scen([[106.2, 106.3, 105.3, 106], [106, 106.5, 105.4, 106.2], [106.2, 106.6, 105.5, 106.4]].concat(new Array(14).fill([106.4, 106.6, 105.5, 106.4])));
  as(q.r.n === 1 && q.r.S2.length === 0, "không hồi về vùng trong 16 nến → hủy, không có lệnh");
  q = scen([], []);
  as(q.r.n === 0, "không có xác nhận cấu trúc → không có thiết lập");
  q = scen([[106.2, 106.3, 104.6, 105]], undefined, []);
  as(q.r.n === 0, "không có FVG/OB → bỏ");
  const bb = base.slice(); bb[240] = [105, 106, 104, 105]; const c0 = (function () { const b = bb.slice(); b[sw] = [104.5, 105, 103, 104.8]; b[251] = [104.8, 105.4, 104.6, 105.2]; b[252] = [105.2, 105.9, 105, 105.7]; b[253] = [105.7, 106.4, 105.6, 106.2]; b[254] = [106.2, 106.3, 104.6, 105]; b[255] = [105, 106.6, 104.9, 106.4]; b[256] = [106.4, 106.8, 106, 106.6]; for (let z = 0; z < 60; z++) b.push([105, 106, 104, 105]); return mk(b); })();
  const r0 = analyze(c0, 0, { inn: { ev: [{ kind: "BOS", dir: 1, i: 253, from: 245, p: 106 }], obs: [] }, fv: [{ i: 252, f: 253, top: 105.0, bottom: 104.4, dir: 1 }] });
  as(r0.n === 1 && r0.S1.length === 0 && r0.S2.length === 1, "S1 bỏ khi RR tới biên < 1.5, S2 vẫn chạy");
  const sh = scen([[106.2, 106.3, 104.6, 105]], [{ kind: "BOS", dir: -1, i: 253, from: 245, p: 104 }]); as(sh.r.n === 0, "sự kiện ngược chiều không xác nhận");
  const tmp = fs.mkdtempSync(path.join(require("os").tmpdir(), "s1_")), bad = path.join(tmp, "x.html"); fs.writeFileSync(bad, "<html>"); let th = false; try { loadLux(bad); } catch (e) { th = true; } as(th, "thiếu luxCalc thì báo lỗi, không chạy lặng lẽ");
  const a = analyze(rs, Date.UTC(2023, 0, 3)); as(a.n > 0, "đường ống dữ liệu giả sinh thiết lập (" + a.n + ", S1 " + a.S1.length + ", S2 " + a.S2.length + ")");
  const rv = runAll({ X: a }, Date.UTC(2023, 1, 1)); as(rv.res.length === 4 && rv.res[1].st.n === a.S2.length, "thống kê chạy được");
  console.log("\nselftest s1_backtest: " + ok + " kiểm tra OK");
}
async function main() {
  if (arg("selftest", false)) return selftest();
  const out = arg("out", "s1_result.json"), start = arg("start", "2021-12-01"), end = arg("end", "2026-12-21"), meta = { start: start, end: end }, data = {};
  const coins = String(arg("coins", "BTC,ETH,SOL,BNB,XRP,DOGE,ADA,AVAX,LINK,LTC")).split(",").map(s => s.trim().toUpperCase()), t0 = Date.parse(start + "T00:00:00Z"), t1 = Date.parse(end + "T00:00:00Z") + DAY, tm = (t0 + t1) / 2;
  if (arg("synthetic", false)) { let px = 100; const rr = E.rng(9), T0 = Date.UTC(2021, 2, 1); ["S1", "S2", "S3"].forEach(sy => { const cs = []; for (let i = 0; i < 96 * 1700; i++) { const o = px; px = Math.max(1, px * (1 + (rr() - .5) * .006)); cs.push({ t: T0 + i * MS15, o: o, h: Math.max(o, px) * (1 + rr() * .002), l: Math.min(o, px) * (1 - rr() * .002), c: px, v: 1 }); } data[sy] = analyze(cs, t0); }); }
  else {
    const ws = new Date(t0 - CFG.warmDays * DAY).toISOString().slice(0, 10);
    for (const sy of coins) { const sym = sy + "USDT"; process.stdout.write("Tải " + sym + " 15m… "); const c = await E.loadKlines(sym, ws, end, "15m"); console.log(c.length + " nến");
      if (c.length < 50000) { console.log("  BỎ " + sym + ": thiếu dữ liệu"); continue; } data[sy] = analyze(c, t0); console.log("  thiết lập " + data[sy].n + ", S1 " + data[sy].S1.length + ", S2 " + data[sy].S2.length); }
  }
  meta.coins = Object.keys(data); const R = runAll(data, tm), txt = report(R.res); console.log("\n" + txt);
  fs.writeFileSync(out, JSON.stringify({ when: new Date().toISOString(), title: "Báo cáo backtest S1/S2 (quét → xác nhận → hồi về vùng, 15m)", core: lib.__HASH, cfg: CFG, meta: meta, res: R.res }, null, 1));
  const tr = { coins: R.coins, v: {} }; Object.keys(R.trs).forEach(k => tr.v[k] = R.trs[k].map(t => [t.t, t.si, t.dir, +t.R.toFixed(4)])); fs.writeFileSync(out.replace(/\.json$/, "") + "_trades.json", JSON.stringify(tr));
  console.log("\nĐã ghi " + out + " (mã băm lõi " + lib.__HASH + ")");
}
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
module.exports = { CFG, analyze, setups, simSetup, runAll, judge, loadLux };
