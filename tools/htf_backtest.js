"use strict";
/* H0/H1: quét đỉnh/đáy NGÀY HÔM TRƯỚC (PDH/PDL) trên nến 1h, vào lệnh nến kế, SL ở cực trị nến quét, TP 1:1.5 toàn phần.
   Quy tắc khóa trong docs/PREREG.md mục 9. Chạy NGOÀI app (Node ≥18). Dữ liệu: data.binance.vision.
   Dùng:  node tools/htf_backtest.js [--coins BTC,...] [--start 2021-12-01] [--end 2026-12-21] [--out htf_result.json]
          node tools/htf_backtest.js --selftest | --synthetic
   CHẠY ĐÚNG MỘT LẦN cho kết quả chính thức. */
const fs = require("fs");
const E = require("./e_backtest.js"), lib = E.lib, arg = E.arg, fmt = E.fmt;
/* ===== tham số KHÓA (PREREG mục 9) ===== */
const CFG = { atrN: 14, minDepth: 0.25, minRisk: 0.5, maxRisk: 3, rr: 1.5, maxBars: 48, cost: 0.0015, emaN: 200, ciAlpha: 0.0125, warmDays: 275 };
const H1MS = 36e5, DAY = 864e5;
function emaDaily(dc) { /* dc: [{d, c}] theo ngày; EMA200 bắt đầu bằng SMA 200 ngày đầu; trả map d -> ema tại cuối ngày d */
  const m = {}; if (dc.length < CFG.emaN) return m; let e = 0, i; for (i = 0; i < CFG.emaN; i++) e += dc[i].c; e /= CFG.emaN; m[dc[CFG.emaN - 1].d] = e; const a = 2 / (CFG.emaN + 1);
  for (i = CFG.emaN; i < dc.length; i++) { e = dc[i].c * a + e * (1 - a); m[dc[i].d] = e; } return m;
}
function simTrade(c, i, dir, E0, SL, risk) {
  const TP = E0 + dir * CFG.rr * risk; let R = null, ex = c.length - 1;
  for (let k = i + 1; k <= Math.min(c.length - 1, i + CFG.maxBars); k++) {
    const x = c[k], slHit = dir === 1 ? x.l <= SL : x.h >= SL, tpHit = dir === 1 ? x.h >= TP : x.l <= TP;
    if (slHit) { R = -1; ex = k; break; } if (tpHit) { R = CFG.rr; ex = k; break; }
    if (k === i + CFG.maxBars || k === c.length - 1) { R = dir * (x.c - E0) / risk; ex = k; break; }
  }
  if (R === null) return null; return { R: R - CFG.cost * E0 / risk, ex: ex };
}
function analyze(c, startMs) { /* trả {H0:[trade], H1:[trade]} */
  const atr = lib.atrArr(c, CFG.atrN), dayOf = c.map(x => Math.floor(x.t / DAY)), D = {}; /* D[d] = {h,l,c} */
  c.forEach((x, i) => { const d = dayOf[i], q = D[d]; if (!q) D[d] = { h: x.h, l: x.l, c: x.c }; else { if (x.h > q.h) q.h = x.h; if (x.l < q.l) q.l = x.l; q.c = x.c; } });
  const dk = Object.keys(D).map(Number).sort((a, b) => a - b), ema = emaDaily(dk.map(d => ({ d: d, c: D[d].c }))), out = { H0: [], H1: [] };
  const busy = { H0: -1, H1: -1 }; let curD = -1, tL = false, tH = false;
  for (let i = 1; i < c.length - 1; i++) {
    const d = dayOf[i]; if (d !== curD) { curD = d; tL = false; tH = false; }
    const pd = D[d - 1]; if (!pd || dayOf[i - 1] < d - 1 && !D[d - 1]) continue; const a = atr[i]; if (!a) continue; const x = c[i];
    let sL = false, sH = false;
    if (x.l < pd.l) { if (!tL) { tL = true; if (pd.l - x.l >= CFG.minDepth * a && x.c > pd.l) sL = true; } }
    if (x.h > pd.h) { if (!tH) { tH = true; if (x.h - pd.h >= CFG.minDepth * a && x.c < pd.h) sH = true; } }
    if (sL === sH) continue; if (x.t < startMs) continue;
    const dir = sL ? 1 : -1, E0 = c[i + 1].o, SL = dir === 1 ? x.l : x.h, risk = dir * (E0 - SL);
    if (!(risk > 0) || risk < CFG.minRisk * a || risk > CFG.maxRisk * a) continue;
    const reg = ema[d - 1] !== undefined && D[d - 1] ? (D[d - 1].c > ema[d - 1] ? 1 : D[d - 1].c < ema[d - 1] ? -1 : 0) : null;
    ["H0", "H1"].forEach(v => {
      if (i + 1 <= busy[v]) return; if (v === "H1" && (reg === null || reg !== dir)) return;
      const r = simTrade(c, i, dir, E0, SL, risk); if (!r) return; busy[v] = r.ex; out[v].push({ R: r.R, tp: r.R > 0 ? 1 : 0, t: x.t, dir: dir });
    });
  }
  return out;
}
const VARS = [["H0", "PDH/PDL 1h (CHÍNH)"], ["H1", "H0 + lọc EMA200 ngày"]];
function judge(s) { return !!(s.n && s.clusters >= 100 && s.lo > 0 && s.halves[0].e > 0 && s.halves[1].e > 0 && s.coins >= 10 && s.coinsPos / s.coins >= 0.6); }
function runAll(data, tm) { /* data: {sy: trades-by-variant} */
  const res = [], coins = Object.keys(data), trs = {};
  VARS.forEach(v => { const l = []; coins.forEach((sy, si) => data[sy][v[0]].forEach(t => l.push({ R: t.R, tp: t.tp, t: t.t, sy: sy, si: si, dir: t.dir, h: t.t < tm ? 0 : 1 }))); l.sort((a, b) => a.t - b.t); trs[v[0]] = l; res.push({ id: v[0], name: v[1], st: E.stats(l, CFG.ciAlpha) }); });
  return { res: res, trs: trs, coins: coins };
}
function report(res) {
  const L = ["Biến thể | n lệnh | cụm | win | E(R) sau phí | CI97.5 cụm | nửa đầu | nửa sau | mã dương"];
  res.forEach(r => { const s = r.st; if (!s.n) { L.push(r.id + " " + r.name + " | 0"); return; }
    L.push(r.id + " " + r.name + " | " + s.n + " | " + s.clusters + " | " + (s.win * 100).toFixed(0) + "% | " + fmt(s.e) + "R | [" + fmt(s.lo) + ", " + fmt(s.hi) + "] | " + fmt(s.halves[0].e) + " (" + s.halves[0].n + ") | " + fmt(s.halves[1].e) + " (" + s.halves[1].n + ") | " + s.coinsPos + "/" + s.coins);
    L.push("    theo năm: " + Object.keys(s.years).sort().map(y => y + " " + fmt(s.years[y].e) + " (" + s.years[y].n + ")").join(" · ")); });
  L.push(""); res.forEach(r => L.push(r.id + " theo tiêu chí PREREG mục 9: " + (judge(r.st) ? "ĐẠT" : "KHÔNG ĐẠT") + (r.st.n ? " [≥100 cụm: " + (r.st.clusters >= 100) + ", cận dưới CI97.5>0: " + (r.st.lo > 0) + ", hai nửa dương: " + (r.st.halves[0].e > 0 && r.st.halves[1].e > 0) + ", ≥10 mã và ≥60% dương: " + (r.st.coins >= 10 && r.st.coinsPos / r.st.coins >= 0.6) + "]" : "")));
  return L.join("\n");
}
function mkBars(spec) { /* [[o,h,l,c],...] bắt đầu 2023-01-01 UTC, mỗi nến 1h */ const T0 = Date.UTC(2023, 0, 1); return spec.map((b, i) => ({ t: T0 + i * H1MS, o: b[0], h: b[1], l: b[2], c: b[3], v: 1 })); }
function selftest() {
  let ok = 0; const as = (x, m) => { if (!x) throw new Error("FAIL " + m); ok++; console.log("PASS " + m); };
  const base = []; for (let i = 0; i < 24; i++) base.push([105, 106, 104, 105]); base[3] = [105, 106, 100, 105]; base[8] = [105, 110, 104, 105];   /* ngày 0: PDL=100, PDH=110 */
  const d1 = []; for (let i = 0; i < 24; i++) d1.push([105, 106, 104, 105]);
  d1[2] = [104, 104.5, 99, 101]; d1[3] = [101, 104.5, 100.5, 104];   /* quét PDL, đóng lại trên; nến sau chạm TP */
  let c = mkBars(base.concat(d1)), st = c[24].t, r = analyze(c, 0);
  as(r.H0.length === 1 && r.H0[0].dir === 1, "phát hiện quét PDL → Long");
  const risk = 101 - 99, want = 1.5 - CFG.cost * 101 / risk; as(Math.abs(r.H0[0].R - want) < 1e-9, "TP 1.5R trừ phí đúng (" + r.H0[0].R.toFixed(4) + ")");
  const d1s = d1.slice(); d1s[3] = [101, 102, 98.5, 99]; r = analyze(mkBars(base.concat(d1s)), 0); as(r.H0.length === 1 && Math.abs(r.H0[0].R - (-1 - CFG.cost * 101 / risk)) < 1e-9, "SL = −1R trừ phí");
  const d1n = d1.slice(); d1n[2] = [104, 104.5, 99.9, 101]; r = analyze(mkBars(base.concat(d1n)), 0); as(r.H0.length === 0, "độ sâu quét < 0.25 ATR bị loại");
  const d1c = d1.slice(); d1c[2] = [104, 104.5, 99, 99.5]; r = analyze(mkBars(base.concat(d1c)), 0); as(r.H0.length === 0, "đóng cửa không quay lại trên mức thì không có tín hiệu");
  const d1s2 = d1.slice(); d1s2[1] = [105, 106, 99.5, 99.8]; r = analyze(mkBars(base.concat(d1s2)), 0); as(r.H0.length === 0, "mức đã bị phá trước đó trong ngày thì không tính");
  const d1sh = d1.slice(); d1sh[2] = [105, 112, 104, 109]; d1sh[3] = [109, 109.5, 104, 105]; r = analyze(mkBars(base.concat(d1sh)), 0); as(r.H0.length === 1 && r.H0[0].dir === -1, "quét PDH → Short");
  r = analyze(mkBars(base.concat(d1)), Date.UTC(2023, 0, 5)); as(r.H0.length === 0, "tín hiệu trước mốc bắt đầu không tính");
  /* đường ống dữ liệu giả */
  let px = 100; const rr = E.rng(5), T0 = Date.UTC(2021, 2, 1), cs = []; for (let i = 0; i < 24 * 900; i++) { const o = px; px = Math.max(1, px * (1 + (rr() - .5) * .012)); cs.push({ t: T0 + i * H1MS, o: o, h: Math.max(o, px) * (1 + rr() * .004), l: Math.min(o, px) * (1 - rr() * .004), c: px, v: 1 }); }
  const a = analyze(cs, Date.UTC(2021, 11, 1)); as(a.H0.length > 50 && a.H1.length > 10 && a.H1.length < a.H0.length, "dữ liệu giả sinh lệnh (" + a.H0.length + "/" + a.H1.length + ")");
  const rv = runAll({ X: a }, Date.UTC(2023, 6, 1)); as(rv.res.length === 2 && rv.res[0].st.n === a.H0.length, "thống kê chạy được");
  console.log("\nselftest htf_backtest: " + ok + " kiểm tra OK");
}
async function main() {
  if (arg("selftest", false)) return selftest();
  const out = arg("out", "htf_result.json"), start = arg("start", "2021-12-01"), end = arg("end", "2026-12-21"), meta = { start: start, end: end }, data = {};
  const coins = String(arg("coins", "BTC,ETH,SOL,BNB,XRP,DOGE,ADA,AVAX,LINK,LTC")).split(",").map(s => s.trim().toUpperCase()), t0 = Date.parse(start + "T00:00:00Z"), t1 = Date.parse(end + "T00:00:00Z") + DAY, tm = (t0 + t1) / 2;
  if (arg("synthetic", false)) { let px = 100; const rr = E.rng(9), T0 = Date.UTC(2021, 2, 1); ["S1", "S2", "S3"].forEach(sy => { const cs = []; for (let i = 0; i < 24 * 1850; i++) { const o = px; px = Math.max(1, px * (1 + (rr() - .5) * .012)); cs.push({ t: T0 + i * H1MS, o: o, h: Math.max(o, px) * (1 + rr() * .004), l: Math.min(o, px) * (1 - rr() * .004), c: px, v: 1 }); } data[sy] = analyze(cs, t0); }); }
  else {
    const ws = new Date(t0 - CFG.warmDays * DAY).toISOString().slice(0, 10);
    for (const sy of coins) { const sym = sy + "USDT"; process.stdout.write("Tải " + sym + " 1h… "); const c = await E.loadKlines(sym, ws, end, "1h"); console.log(c.length + " nến");
      if (c.length < 5000) { console.log("  BỎ " + sym + ": thiếu dữ liệu"); continue; } data[sy] = analyze(c, t0); }
  }
  meta.coins = Object.keys(data); const R = runAll(data, tm), txt = report(R.res); console.log("\n" + txt);
  fs.writeFileSync(out, JSON.stringify({ when: new Date().toISOString(), title: "Báo cáo backtest H0/H1 (PDH/PDL 1h)", core: lib.__HASH, cfg: CFG, meta: meta, res: R.res }, null, 1));
  const tr = { coins: R.coins, v: {} }; Object.keys(R.trs).forEach(k => tr.v[k] = R.trs[k].map(t => [t.t, t.si, t.dir, +t.R.toFixed(4)])); fs.writeFileSync(out.replace(/\.json$/, "") + "_trades.json", JSON.stringify(tr));
  console.log("\nĐã ghi " + out + " (mã băm lõi " + lib.__HASH + ")");
}
main().catch(e => { console.error(e); process.exit(1); });
