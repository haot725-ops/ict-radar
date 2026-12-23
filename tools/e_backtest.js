"use strict";
/* E1/E2 backtest: quét thanh khoản + CVD + VPVR (+ OI, heatmap ước tính). Quy tắc khóa trong docs/PREREG.md mục 8.
   Chạy NGOÀI app (Node ≥18, không cần thư viện, không cần khóa API). Dữ liệu: data.binance.vision (miễn phí, chỉ dùng cá nhân/nghiên cứu).
   Dùng lõi app qua bot/load.js: atrArr, stratTrades, BT_MODES, STRAT_COST, nên cùng mô phỏng SL/TP và phí với app. KHÔNG sửa lõi.
   Cách dùng:  node tools/e_backtest.js --coins BTC,ETH,SOL,BNB,XRP,DOGE,ADA,AVAX,LINK,LTC [--start 2021-12-01] [--end 2026-12-21] [--cache ./e_cache] [--out e_result.json]
               node tools/e_backtest.js --synthetic     (chạy thử toàn bộ đường ống bằng dữ liệu giả, không cần mạng)
               node tools/e_backtest.js --selftest      (kiểm tra các hàm bằng dữ liệu giả)
   CHẠY ĐÚNG MỘT LẦN cho kết quả chính thức; mỗi lần chạy lại phải ghi vào sổ đếm N_trials trong PREREG. */
const fs = require("fs"), path = require("path"), https = require("https"), zlib = require("zlib");
const { loadLib } = require("../bot/load.js");
const lib = loadLib(path.join(__dirname, "..", "index.html"));
const A = process.argv.slice(2), arg = (k, d) => { const i = A.indexOf("--" + k); return i < 0 ? d : (A[i + 1] && !A[i + 1].startsWith("--") ? A[i + 1] : true); };
const MS15 = 9e5, MS5 = 3e5;
/* ===== tham số KHÓA (PREREG mục 8) ===== */
const CFG = { look: 20, wick: 0.1, maxRange: 3, closeFrac: 0.7, cvdWin: 5, hvnWin: 192, hvnBins: 70, oiLag: 3, oiRank: 200, oiPct: 0.9, hmBin: 0.5, hmRange: 5, hmPct: 0.75, hmLife: 500, sl: 1.5, mode: 1,
  mix: [[10, 0.30], [25, 0.30], [50, 0.25], [100, 0.15]], mmr: 0.005 };

/* ===== zip một tệp (deflate) ===== */
function unzipFirst(buf) {
  let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error("không phải zip");
  const cdOff = buf.readUInt32LE(e + 16), method = buf.readUInt16LE(cdOff + 10), csz = buf.readUInt32LE(cdOff + 20), lho = buf.readUInt32LE(cdOff + 42);
  const nl = buf.readUInt16LE(lho + 26), xl = buf.readUInt16LE(lho + 28), start = lho + 30 + nl + xl, data = buf.slice(start, start + csz);
  return (method === 0 ? data : zlib.inflateRawSync(data)).toString("utf8");
}
/* ===== tải có cache ===== */
const CACHE = arg("cache", "./e_cache");
function curlGet(url) {   /* dự phòng: curl tôn trọng proxy/CA của máy (Node https thì không) */
  const cp = require("child_process"), tmp = path.join(require("os").tmpdir(), "ebt_" + process.pid + "_" + Math.random().toString(36).slice(2));
  try {
    const code = cp.execFileSync("curl", ["-sS", "-L", "--retry", "4", "--retry-delay", "2", "-o", tmp, "-w", "%{http_code}", url], { encoding: "utf8" }).trim();
    if (code === "404") return null;
    if (code !== "200") throw new Error("HTTP " + code + " " + url);
    return fs.readFileSync(tmp);
  } finally { try { fs.unlinkSync(tmp); } catch (e) {} }
}
function httpGet(url, tries) {
  const viaNode = new Promise((res, rej) => {
    const go = n => https.get(url, r => {
      if (r.statusCode === 404) { r.resume(); return res(null); }
      if (r.statusCode !== 200) { r.resume(); return n > 0 ? setTimeout(() => go(n - 1), 800) : rej(new Error("HTTP " + r.statusCode + " " + url)); }
      const b = []; r.on("data", d => b.push(d)); r.on("end", () => res(Buffer.concat(b)));
    }).on("error", er => n > 0 ? setTimeout(() => go(n - 1), 800) : rej(er));
    go(tries === undefined ? 3 : tries);
  });
  return viaNode.catch(er => { if (process.env.EBT_NO_CURL) throw er; return curlGet(url); });
}
async function getText(rel) {
  const f = path.join(CACHE, rel.replace(/\//g, "_") + ".csv");
  if (fs.existsSync(f)) return fs.readFileSync(f, "utf8");
  const b = await httpGet("https://data.binance.vision/" + rel);
  if (!b) return null;
  const t = unzipFirst(b); fs.mkdirSync(CACHE, { recursive: true }); fs.writeFileSync(f, t); return t;
}
async function pool(items, n, fn) { const out = new Array(items.length); let k = 0; await Promise.all(Array.from({ length: n }, async () => { while (k < items.length) { const i = k++; out[i] = await fn(items[i], i); } })); return out; }
const pad = n => String(n).padStart(2, "0");
function days(s, e) { const o = []; for (let t = Date.parse(s + "T00:00:00Z"); t <= Date.parse(e + "T00:00:00Z"); t += 864e5) { const d = new Date(t); o.push(d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate())); } return o; }
/* ===== phân tích CSV ===== */
function parseKlines(txt, ms) {
  const out = [];
  txt.split("\n").forEach(l => { if (!l || l.charCodeAt(0) > 57 || l.charCodeAt(0) < 48) return; const x = l.split(","); let t = +x[0]; if (t > 1e14) t = Math.floor(t / 1000);
    if (x.length >= 10 && t > 0) out.push({ t: t, o: +x[1], h: +x[2], l: +x[3], c: +x[4], v: +x[5], tb: +x[9] }); });
  return out.sort((a, b) => a.t - b.t);
}
function parseMetrics(txt) {
  const out = [];
  txt.split("\n").forEach((l, i) => { if (!l || l.startsWith("create_time")) return; const x = l.split(","), t = Date.parse(x[0].replace(" ", "T") + "Z"); if (!(t > 0)) return;
    out.push({ t: t, oiv: +x[3], tkr: +x[7] }); });
  return out.sort((a, b) => a.t - b.t);
}
async function loadKlines(sym, start, end, tf) {
  const ms = tf === "5m" ? MS5 : MS15, s = new Date(start + "T00:00:00Z"), e = new Date(end + "T00:00:00Z"), out = [];
  const months = []; for (let y = s.getUTCFullYear(), m = s.getUTCMonth(); y < e.getUTCFullYear() || (y === e.getUTCFullYear() && m <= e.getUTCMonth()); m++) { if (m > 11) { m = 0; y++; } months.push([y, m]); if (y === e.getUTCFullYear() && m === e.getUTCMonth()) break; }
  const lastD = new Date(Date.UTC(e.getUTCFullYear(), e.getUTCMonth() + 1, 0)).getUTCDate();
  const txts = await pool(months, 6, async ([y, m]) => {
    const ym = y + "-" + pad(m + 1), full = !(y === e.getUTCFullYear() && m === e.getUTCMonth() && e.getUTCDate() < lastD);
    if (full) { const t = await getText("data/futures/um/monthly/klines/" + sym + "/" + tf + "/" + sym + "-" + tf + "-" + ym + ".zip"); if (t) return [t]; }
    const dl = days(ym + "-01", ym + "-" + pad(lastD)).filter(d => d >= start && d <= end), r = [];
    for (const d of dl) { const t = await getText("data/futures/um/daily/klines/" + sym + "/" + tf + "/" + sym + "-" + tf + "-" + d + ".zip"); if (t) r.push(t); }
    return r;
  });
  txts.forEach(a => a.forEach(t => parseKlines(t, ms).forEach(k => { if (k.t >= Date.parse(start + "T00:00:00Z") && k.t < Date.parse(end + "T00:00:00Z") + 864e5) out.push(k); })));
  const seen = {}; return out.filter(k => !seen[k.t] && (seen[k.t] = 1)).sort((a, b) => a.t - b.t);
}
async function loadMetrics(sym, start, end) {
  const ds = days(start, end), txts = await pool(ds, 10, d => getText("data/futures/um/daily/metrics/" + sym + "/" + sym + "-metrics-" + d + ".zip"));
  const out = []; txts.forEach(t => { if (t) parseMetrics(t).forEach(r => out.push(r)); });
  const seen = {}; return out.filter(k => !seen[k.t] && (seen[k.t] = 1)).sort((a, b) => a.t - b.t);
}
/* ===== kiểm múi giờ metrics: tương quan tỉ lệ taker mua/bán của metrics với klines 5m ===== */
function pearson(a, b) { const n = a.length; if (n < 30) return NaN; let ma = 0, mb = 0, i; for (i = 0; i < n; i++) { ma += a[i]; mb += b[i]; } ma /= n; mb /= n; let sab = 0, saa = 0, sbb = 0; for (i = 0; i < n; i++) { sab += (a[i] - ma) * (b[i] - mb); saa += (a[i] - ma) * (a[i] - ma); sbb += (b[i] - mb) * (b[i] - mb); } return sab / Math.sqrt(saa * sbb); }
function tzScan(k5, met) {
  const mm = new Map(); met.forEach(r => mm.set(r.t, r.tkr)); let best = null; const res = [];
  for (let h = -12; h <= 12; h++) for (const off of [0, MS5]) {
    const a = [], b = []; k5.forEach(k => { const m = mm.get(k.t + off + h * 36e5); const r = k.tb / (k.v - k.tb); if (m !== undefined && isFinite(r) && isFinite(m) && k.v > 0) { a.push(r); b.push(m); } });
    const c = pearson(a, b); res.push({ h: h, off: off / 6e4, corr: c, n: a.length }); if (!isNaN(c) && (!best || c > best.corr)) best = { h: h, off: off / 6e4, corr: c, n: a.length };
  }
  return best;
}
/* ===== đặc trưng ===== */
function sig(c, P, i) { /* quét thanh khoản (PREREG mục 7 + mục 8: đóng ở 30% đúng chiều) */
  if (i < 210) return null; const x = c[i], a = P.atr[i]; if (!a || x.h - x.l > CFG.maxRange * a || x.h === x.l) return null;
  let lo = Infinity, hi = -Infinity; for (let k = i - CFG.look; k < i; k++) { if (c[k].l < lo) lo = c[k].l; if (c[k].h > hi) hi = c[k].h; }
  const pos = (x.c - x.l) / (x.h - x.l);
  if (x.l < lo - CFG.wick * a && x.c > lo && x.c > x.o && pos >= CFG.closeFrac) return { dir: 1, lvl: lo };
  if (x.h > hi + CFG.wick * a && x.c < hi && x.c < x.o && pos <= 1 - CFG.closeFrac) return { dir: -1, lvl: hi };
  return null;
}
function cvdDiv(c, cum, i, dir) { /* CVD không tạo đáy/đỉnh mới khi giá tạo đáy/đỉnh mới trong 5 nến */
  let k0 = i - 1; for (let k = i - CFG.cvdWin; k < i; k++) if (dir === 1 ? c[k].l <= c[k0].l : c[k].h >= c[k0].h) k0 = k;
  return dir === 1 ? cum[i] > cum[k0] : cum[i] < cum[k0];
}
function hvn(c, i, lvl) { /* VPVR 48h, 70 bin, HVN = bin > median + 1 std; mức quét nằm trong bin HVN ±1 */
  const s = i - CFG.hvnWin, nb = CFG.hvnBins; let mn = Infinity, mx = -Infinity; for (let k = s; k < i; k++) { if (c[k].l < mn) mn = c[k].l; if (c[k].h > mx) mx = c[k].h; }
  if (!(mx > mn)) return false; const w = (mx - mn) / nb, v = new Array(nb).fill(0);
  for (let k = s; k < i; k++) { const a = Math.max(0, Math.floor((c[k].l - mn) / w)), b = Math.min(nb - 1, Math.floor((c[k].h - mn) / w)), q = c[k].v / (b - a + 1); for (let j = a; j <= b; j++) v[j] += q; }
  const sorted = v.slice().sort((x, y) => x - y), med = (sorted[nb / 2 - 1] + sorted[nb / 2]) / 2; let m = 0; v.forEach(x => m += x); m /= nb; let sd = 0; v.forEach(x => sd += (x - m) * (x - m)); sd = Math.sqrt(sd / nb);
  const li = Math.min(nb - 1, Math.max(0, Math.floor((lvl - mn) / w)));
  for (let j = li - 1; j <= li + 1; j++) if (j >= 0 && j < nb && v[j] > med + sd) return true; return false;
}
function oiFeat(oi, i) { /* biến đổi OI 3 kỳ 15m và hạng phần trăm của |Δ| trong 200 kỳ trước; trả về {d, spike} */
  const d = k => (oi[k] > 0 && oi[k - CFG.oiLag] > 0) ? oi[k] / oi[k - CFG.oiLag] - 1 : NaN, cur = d(i); if (isNaN(cur)) return null;
  const arr = []; for (let k = i - CFG.oiRank; k < i; k++) { const x = d(k); if (!isNaN(x)) arr.push(Math.abs(x)); } if (arr.length < 100) return null;
  arr.sort((a, b) => a - b); const th = arr[Math.floor(CFG.oiPct * arr.length)]; return { d: cur, spike: Math.abs(cur) >= th && Math.abs(cur) > 0 };
}
/* ===== heatmap thanh lý ước tính (cùng mô hình với app, tăng dần) ===== */
function HM() { return { L: [], S: [], scale: 1, n: 0 }; }
function hmIns(arr, o, desc) { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (desc ? arr[m].p > o.p : arr[m].p < o.p) lo = m + 1; else hi = m; } arr.splice(lo, 0, o); }
function hmStep(h, i, q, oiPrev, oiNow) {
  while (h.L.length && h.L[0].p >= q.l) h.L.shift();       /* long bị thanh lý khi giá xuống chạm */
  while (h.S.length && h.S[0].p <= q.h) h.S.shift();       /* short bị thanh lý khi giá lên chạm */
  const dv = oiNow - oiPrev;
  if (dv > 0) { const px = (q.h + q.l + q.c) / 3; CFG.mix.forEach(m => { const w = dv * 0.5 * m[1] / h.scale; hmIns(h.L, { p: px * (1 - 1 / m[0] + CFG.mmr), w: w, i0: i }, true); hmIns(h.S, { p: px * (1 + 1 / m[0] - CFG.mmr), w: w, i0: i }, false); }); }
  else if (dv < 0 && oiPrev > 0) { h.scale *= Math.max(0, 1 + dv / oiPrev); if (h.scale < 1e-9) { h.L.forEach(o => o.w *= h.scale); h.S.forEach(o => o.w *= h.scale); h.scale = 1; } }
  if (i % 96 === 0) { h.L = h.L.filter(o => o.i0 >= i - CFG.hmLife); h.S = h.S.filter(o => o.i0 >= i - CFG.hmLife); }
}
function hmNear(h, dir, lvl, atr) { /* mức quét nằm trong ±0,5 ATR và tổng trọng số ≥ phân vị 75 của 21 cửa sổ quanh đó */
  const arr = dir === 1 ? h.L : h.S, bw = CFG.hmBin * atr, sums = []; for (let j = -10; j <= 10; j++) { const ctr = lvl + j * bw; let s = 0; for (let k = 0; k < arr.length; k++) if (Math.abs(arr[k].p - ctr) <= bw) s += arr[k].w; sums.push(s); }
  const mine = sums[10]; if (!(mine > 0)) return false; const sorted = sums.slice().sort((a, b) => a - b); return mine >= sorted[Math.floor(CFG.hmPct * sorted.length)];
}
/* ===== xây tín hiệu có đặc trưng cho một mã ===== */
function build(c, met) {
  const n = c.length, P = { atr: lib.atrArr(c, 14) }, cum = new Array(n).fill(0); for (let i = 0; i < n; i++) cum[i] = (i ? cum[i - 1] : 0) + (2 * c[i].tb - c[i].v);
  let oi = null; if (met && met.length) { oi = new Array(n).fill(NaN); let j = 0; for (let i = 0; i < n; i++) { while (j + 1 < met.length && met[j + 1].t <= c[i].t + 2 * MS5) j++; if (met[j].t <= c[i].t + 2 * MS5 && c[i].t + 2 * MS5 - met[j].t <= 3 * MS5) oi[i] = met[j].oiv; } }
  const h = HM(), out = [];
  for (let i = 0; i < n; i++) {
    const s = sig(c, P, i);
    if (s) { const f = { i: i, dir: s.dir, t: c[i].t, c1: cvdDiv(c, cum, i, s.dir), c2: hvn(c, i, s.lvl), oi: null, hm: null };
      if (oi) { f.oi = oiFeat(oi, i); f.hm = (oi[i - 1] > 0) ? hmNear(h, s.dir, s.lvl, P.atr[i]) : null; } out.push(f); }
    if (oi && i > 0 && oi[i] > 0 && oi[i - 1] > 0) hmStep(h, i, c[i], oi[i - 1], oi[i]);
  }
  return { P: P, sigs: out };
}
/* ===== các biến thể (cố định, 9 lần thử) ===== */
const VARS = [
  ["V0", "D: quét + đóng 30%", f => true],
  ["V1", "D + CVD phân kỳ", f => f.c1],
  ["V2", "D + HVN", f => f.c2],
  ["V3", "E1 = D + CVD + HVN (CHÍNH)", f => f.c1 && f.c2],
  ["V4", "E1 + OI tăng đột biến", f => f.c1 && f.c2 && f.oi && f.oi.spike && f.oi.d > 0],
  ["V5", "E1 + OI giảm đột biến", f => f.c1 && f.c2 && f.oi && f.oi.spike && f.oi.d < 0],
  ["V6", "E1 + heatmap", f => f.c1 && f.c2 && f.hm === true],
  ["V7", "E1 + heatmap + OI tăng", f => f.c1 && f.c2 && f.hm === true && f.oi && f.oi.spike && f.oi.d > 0],
  ["V8", "E1 + heatmap + OI giảm", f => f.c1 && f.c2 && f.hm === true && f.oi && f.oi.spike && f.oi.d < 0]
];
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function stats(trs, al) { /* trs: [{R,tp,t,sy,dir,h}]; al = mức đuôi mỗi phía của CI (mặc định 0.025 = CI95) */
  al = al || 0.025;
  const n = trs.length; if (!n) return { n: 0 };
  let sum = 0, w = 0; trs.forEach(t => { sum += t.R; if (t.tp > 0) w++; });
  const cl = {}; trs.forEach(t => { const k = t.dir + "|" + Math.floor(t.t / 864e5); (cl[k] = cl[k] || { s: 0, n: 0 }); cl[k].s += t.R; cl[k].n++; });
  const cs = Object.values(cl), r = rng(12345), B = 2000, ms = [];
  for (let b = 0; b < B; b++) { let s = 0, m = 0; for (let k = 0; k < cs.length; k++) { const q = cs[Math.floor(r() * cs.length)]; s += q.s; m += q.n; } ms.push(s / m); }
  ms.sort((a, b) => a - b);
  const by = {}; trs.forEach(t => { const y = new Date(t.t).getUTCFullYear(); (by[y] = by[y] || []).push(t.R); });
  const yr = {}; Object.keys(by).forEach(y => yr[y] = { n: by[y].length, e: by[y].reduce((a, b) => a + b, 0) / by[y].length });
  const h = [0, 1].map(q => { const l = trs.filter(t => t.h === q); return { n: l.length, e: l.length ? l.reduce((a, b) => a + b.R, 0) / l.length : NaN }; });
  const sy = {}; trs.forEach(t => sy[t.sy] = (sy[t.sy] || 0) + t.R); const sk = Object.keys(sy), pos = sk.filter(k => sy[k] > 0).length;
  return { n: n, clusters: cs.length, win: w / n, e: sum / n, lo: ms[Math.floor(al * B)], hi: ms[Math.floor((1 - al) * B)], years: yr, halves: h, coinsPos: pos, coins: sk.length };
}
function fmt(x, d) { return isFinite(x) ? (x >= 0 ? "+" : "") + x.toFixed(d === undefined ? 2 : d) : "n/a"; }
function runVariants(data, mid) {
  const res = [];
  VARS.forEach(v => {
    const trs = []; Object.keys(data).forEach(sy => { const d = data[sy], sg = d.sigs.filter(f => v[2](f)).map(f => ({ i: f.i, dir: f.dir }));
      lib.stratTrades(d.c, d.P, sg, CFG.sl, lib.BT_MODES[CFG.mode], mid).forEach(t => trs.push({ R: t.R, tp: t.tp, t: d.c[t.i].t, sy: sy, dir: t.dir, h: t.h })); });
    res.push({ id: v[0], name: v[1], st: stats(trs) });
  });
  return res;
}
function report(res) {
  const L = []; L.push("Biến thể | n lệnh | cụm | win | E(R) sau phí | CI95 cụm | nửa đầu | nửa sau | mã dương");
  res.forEach(r => { const s = r.st; if (!s.n) { L.push(r.id + " " + r.name + " | 0"); return; }
    L.push(r.id + " " + r.name + " | " + s.n + " | " + s.clusters + " | " + (s.win * 100).toFixed(0) + "% | " + fmt(s.e) + "R | [" + fmt(s.lo) + ", " + fmt(s.hi) + "] | " + fmt(s.halves[0].e) + " (" + s.halves[0].n + ") | " + fmt(s.halves[1].e) + " (" + s.halves[1].n + ") | " + s.coinsPos + "/" + s.coins);
    L.push("    theo năm: " + Object.keys(s.years).sort().map(y => y + " " + fmt(s.years[y].e) + " (" + s.years[y].n + ")").join(" · ")); });
  const p = res.find(r => r.id === "V3").st, ok = p.n && p.clusters >= 100 && p.lo > 0 && p.halves[0].e > 0 && p.halves[1].e > 0 && p.coins >= 10 && p.coinsPos / p.coins >= 0.6;
  L.push(""); L.push("V3 (biến thể chính) theo tiêu chí PREREG mục 8: " + (ok ? "ĐẠT" : "KHÔNG ĐẠT") + " [≥100 cụm: " + (p.clusters >= 100) + ", cận dưới CI95>0: " + (p.lo > 0) + ", hai nửa dương: " + (p.halves && p.halves[0].e > 0 && p.halves[1].e > 0) + ", ≥10 mã và ≥60% dương: " + (p.coins >= 10 && p.coinsPos / p.coins >= 0.6) + "]");
  return L.join("\n");
}
/* ===== dữ liệu giả để thử đường ống ===== */
function synth(seed, n) {
  const r = rng(seed), c = [], met = []; let px = 100, oi = 1e9; const T0 = Date.UTC(2023, 0, 1);
  for (let i = 0; i < n; i++) { const o = px, tr = (r() - 0.5) * 0.004 + Math.sin(i / 200) * 0.0004; px = Math.max(1, px * (1 + tr)); const h = Math.max(o, px) * (1 + r() * 0.003), l = Math.min(o, px) * (1 - r() * 0.003), v = 100 + r() * 100;
    c.push({ t: T0 + i * MS15, o: o, h: h, l: l, c: px, v: v, tb: v * (0.4 + r() * 0.2) });
    for (let q = 0; q < 3; q++) { oi *= 1 + (r() - 0.5) * 0.004; met.push({ t: T0 + i * MS15 + q * MS5 + MS5, oiv: oi, tkr: 1 }); } }
  return { c: c, met: met };
}
function selftest() {
  let ok = 0; const as = (x, m) => { if (!x) throw new Error("FAIL " + m); ok++; console.log("PASS " + m); };
  const z = zlib.deflateRawSync(Buffer.from("a,b\n1,2\n")); const hdr = Buffer.alloc(30); hdr.writeUInt32LE(0x04034b50, 0); hdr.writeUInt16LE(8, 8); hdr.writeUInt32LE(z.length, 18); hdr.writeUInt16LE(0, 26); hdr.writeUInt16LE(0, 28);
  const cd = Buffer.alloc(46); cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt16LE(8, 10); cd.writeUInt32LE(z.length, 20); cd.writeUInt32LE(0, 42);
  const ee = Buffer.alloc(22); ee.writeUInt32LE(0x06054b50, 0); ee.writeUInt32LE(30 + z.length, 16);
  as(unzipFirst(Buffer.concat([hdr, z, cd, ee])) === "a,b\n1,2\n", "đọc zip một tệp");
  const k = parseKlines("open_time,open,high,low,close,volume,close_time,qv,count,tbv,tbq,ign\n1700000000000,1,2,0.5,1.5,10,0,0,0,4,0,0\n", MS15); as(k.length === 1 && k[0].tb === 4, "đọc klines có dòng tiêu đề");
  as(parseKlines("1700000000000000,1,2,0.5,1.5,10,0,0,0,4,0,0\n", MS15)[0].t === 1700000000000, "đổi micro giây sang mili giây");
  const m = parseMetrics("create_time,symbol,sum_open_interest,sum_open_interest_value,a,b,c,d\n2026-12-21 00:05:00,BTCUSDT,1,2,3,4,5,6\n2026-12-21 00:00:00,BTCUSDT,1,1,3,4,5,7\n"); as(m.length === 2 && m[0].oiv === 1 && m[0].tkr === 7 && m[0].t === Date.UTC(2026, 11, 21), "đọc metrics, sắp theo thời gian, UTC");
  /* heatmap tăng dần so với vét cạn */
  const h = HM(), c = [{ h: 101, l: 99, c: 100 }, { h: 100.3, l: 99.9, c: 100 }, { h: 101, l: 90, c: 91 }]; hmStep(h, 1, c[0], 1000, 1100); hmStep(h, 2, c[1], 1100, 1200);
  as(h.L.length === 8 && h.S.length === 8, "tạo 4 mức đòn bẩy × 2 chiều mỗi kỳ OI tăng"); hmStep(h, 3, c[2], 1200, 1100);
  as(h.L.every(o => o.p < 90) && h.L.length < 8, "long bị tiêu thụ khi giá xuống xuyên qua");
  /* đường ống đầy đủ trên dữ liệu giả */
  const s = synth(7, 6000), r = build(s.c, s.met); as(r.sigs.length > 5, "sinh được tín hiệu trên dữ liệu giả (" + r.sigs.length + ")");
  as(r.sigs.some(f => f.oi) && r.sigs.some(f => f.hm !== null), "có đặc trưng OI và heatmap");
  const rv = runVariants({ X: { c: s.c, P: r.P, sigs: r.sigs } }, (210 + s.c.length) / 2); as(rv.length === 9 && rv[0].st.n > 0, "chạy đủ 9 biến thể");
  console.log("\nselftest e_backtest: " + ok + " kiểm tra OK");
}
/* ===== chính ===== */
async function main() {
  if (arg("selftest", false)) return selftest();
  const out = arg("out", "e_result.json"); let data = {}, mid, meta = {};
  if (arg("synthetic", false)) {
    ["S1", "S2", "S3", "S4"].forEach((sy, j) => { const s = synth(100 + j, 20000), b = build(s.c, s.met); data[sy] = { c: s.c, P: b.P, sigs: b.sigs }; }); mid = (210 + 20000) / 2; meta = { synthetic: true };
  } else {
    const start = arg("start", "2021-12-01"), end = arg("end", "2026-12-21"), coins = String(arg("coins", "BTC,ETH,SOL,BNB,XRP,DOGE,ADA,AVAX,LINK,LTC")).split(",").map(s => s.trim().toUpperCase());
    console.log("Kiểm múi giờ metrics (BTCUSDT, 3 ngày cuối)…");
    const td = days(end, end).concat([]), d3 = days(new Date(Date.parse(end) - 2 * 864e5).toISOString().slice(0, 10), end);
    const k5 = [], met = []; for (const d of d3) { const a = await getText("data/futures/um/daily/klines/BTCUSDT/5m/BTCUSDT-5m-" + d + ".zip"), b = await getText("data/futures/um/daily/metrics/BTCUSDT/BTCUSDT-metrics-" + d + ".zip"); if (a) parseKlines(a, MS5).forEach(x => k5.push(x)); if (b) parseMetrics(b).forEach(x => met.push(x)); }
    const tz = tzScan(k5, met); console.log("  tương quan tốt nhất:", JSON.stringify(tz)); meta.tz = tz;
    if (!tz || tz.corr < 0.3) { console.error("DỪNG: không xác nhận được múi giờ/độ lệch của metrics (tương quan thấp). Không chạy tiếp."); process.exit(2); }
    if (tz.h !== 0) { console.error("DỪNG: create_time lệch " + tz.h + " giờ so với UTC. Cần xem lại trước khi chạy."); process.exit(3); }
    for (const sy of coins) {
      const sym = sy + "USDT"; process.stdout.write("Tải " + sym + "… ");
      const c = await loadKlines(sym, start, end, "15m"), met2 = await loadMetrics(sym, start, end);
      console.log(c.length + " nến 15m, " + met2.length + " dòng metrics");
      if (c.length < 5000 || met2.length < 5000) { console.log("  BỎ " + sym + ": thiếu dữ liệu"); continue; }
      const b = build(c, met2); data[sy] = { c: c, P: b.P, sigs: b.sigs };
    }
    mid = Date.parse(start + "T00:00:00Z"); const t0 = mid, t1 = Date.parse(end + "T00:00:00Z") + 864e5; mid = null; meta.start = start; meta.end = end; meta.coins = Object.keys(data);
    /* chia hai nửa theo THỜI GIAN: dùng chỉ số nến chung gần nhất của mã đầu tiên */
    const first = data[Object.keys(data)[0]].c, tm = (t0 + t1) / 2; let ix = first.findIndex(k => k.t >= tm); mid = ix;
    /* các mã có độ dài khác nhau: đặt lại h theo thời gian bằng cách dùng chỉ số trung bình theo mã */
    Object.keys(data).forEach(sy => { data[sy].mid = data[sy].c.findIndex(k => k.t >= tm); });
  }
  const res = []; /* chạy từng biến thể, mỗi mã dùng mốc chia nửa riêng */
  VARS.forEach(v => {
    const trs = []; Object.keys(data).forEach(sy => { const d = data[sy], sg = d.sigs.filter(f => v[2](f)).map(f => ({ i: f.i, dir: f.dir })), md = d.mid !== undefined ? d.mid : mid;
      lib.stratTrades(d.c, d.P, sg, CFG.sl, lib.BT_MODES[CFG.mode], md).forEach(t => trs.push({ R: t.R, tp: t.tp, t: d.c[t.i].t, sy: sy, dir: t.dir, h: t.h })); });
    res.push({ id: v[0], name: v[1], st: stats(trs) });
  });
  /* ghi từng lệnh (chỉ để vẽ biểu đồ; không ảnh hưởng thống kê) */
  try { const cs = Object.keys(data), tr = { coins: cs, v: {} }; VARS.forEach(v => { const o = []; cs.forEach((sy, si) => { const d = data[sy], sg = d.sigs.filter(f => v[2](f)).map(f => ({ i: f.i, dir: f.dir })), md = d.mid !== undefined ? d.mid : mid; lib.stratTrades(d.c, d.P, sg, CFG.sl, lib.BT_MODES[CFG.mode], md).forEach(t => o.push([d.c[t.i].t, si, t.dir, +t.R.toFixed(4)])); }); o.sort((x, y) => x[0] - y[0]); tr.v[v[0]] = o; }); fs.writeFileSync(out.replace(/\.json$/, "") + "_trades.json", JSON.stringify(tr)); } catch (e) { console.error("không ghi được file lệnh:", e.message); }
  const txt = report(res); console.log("\n" + txt);
  fs.writeFileSync(out, JSON.stringify({ when: new Date().toISOString(), core: lib.__HASH, cfg: CFG, meta: meta, res: res }, null, 1)); console.log("\nĐã ghi " + out + " (mã băm lõi " + lib.__HASH + ")");
}
module.exports = { lib, loadKlines, stats, fmt, pool, days, pad, rng, httpGet, arg };
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
