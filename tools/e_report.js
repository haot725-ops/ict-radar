"use strict";
/* Tạo báo cáo HTML (biểu đồ) từ e_result.json [+ e_result_trades.json]. Không cần mạng/thư viện.
   Dùng:  node tools/e_report.js [e_result.json] [e_report.html] */
const fs = require("fs");
const inF = process.argv[2] || "e_result.json", outF = process.argv[3] || "e_report.html";
const R = JSON.parse(fs.readFileSync(inF, "utf8")), tf = inF.replace(/\.json$/, "") + "_trades.json";
const T = fs.existsSync(tf) ? JSON.parse(fs.readFileSync(tf, "utf8")) : null;
const esc = s => String(s).replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
const f2 = x => x == null ? "–" : (x >= 0 ? "+" : "") + x.toFixed(2);
const GOOD = "#16c784", BAD = "#ea3943", DIM = "#7d8798", FG = "#e6e9ef", LINE = "#26303f";
const W = 360;
function scale(d0, d1, r0, r1) { return v => r0 + (v - d0) / (d1 - d0 || 1) * (r1 - r0); }
function ticks(a, b, n) { const st = (b - a) / n, mag = Math.pow(10, Math.floor(Math.log10(st))), q = st / mag, s = (q < 1.5 ? 1 : q < 3.5 ? 2 : q < 7.5 ? 5 : 10) * mag, o = []; for (let v = Math.ceil(a / s) * s; v <= b + 1e-9; v += s) o.push(+v.toFixed(6)); return o; }
function bars(items, o) { /* items: [{l, v, lo?, hi?, n?}] cột dọc, 0 ở giữa */
  const h = o.h || 150, L = 38, Rr = 8, Tp = 10, B = 26, lo = Math.min(0, ...items.map(i => i.lo !== undefined ? i.lo : i.v)), hi = Math.max(0, ...items.map(i => i.hi !== undefined ? i.hi : i.v)), pad = (hi - lo) * .12 || .1;
  const y = scale(hi + pad, lo - pad, Tp, h - B), bw = (W - L - Rr) / items.length, rg = hi - lo + 2 * pad, dec = rg < .05 ? 3 : rg < 1 ? 2 : rg < 10 ? 1 : 0;
  let s = `<svg viewBox="0 0 ${W} ${h}" width="100%">`;
  ticks(lo - pad, hi + pad, 4).forEach(t => { s += `<line x1="${L}" x2="${W - Rr}" y1="${y(t)}" y2="${y(t)}" stroke="${t === 0 ? DIM : LINE}" stroke-width="${t === 0 ? 1 : .5}"/><text x="${L - 4}" y="${y(t) + 3}" fill="${DIM}" font-size="9" text-anchor="end">${t.toFixed(dec)}</text>`; });
  items.forEach((it, i) => { const x = L + i * bw + bw * .2, w = bw * .6, y0 = y(0), y1 = y(it.v), c = it.c || (it.v >= 0 ? GOOD : BAD);
    s += `<rect x="${x}" y="${Math.min(y0, y1)}" width="${w}" height="${Math.max(1, Math.abs(y1 - y0))}" fill="${c}" rx="2"/>`;
    if (it.lo !== undefined) s += `<line x1="${x + w / 2}" x2="${x + w / 2}" y1="${y(it.lo)}" y2="${y(it.hi)}" stroke="${FG}" stroke-width="1.2"/><line x1="${x + w / 2 - 3}" x2="${x + w / 2 + 3}" y1="${y(it.lo)}" y2="${y(it.lo)}" stroke="${FG}"/><line x1="${x + w / 2 - 3}" x2="${x + w / 2 + 3}" y1="${y(it.hi)}" y2="${y(it.hi)}" stroke="${FG}"/>`;
    s += `<text x="${x + w / 2}" y="${h - 14}" fill="${DIM}" font-size="9" text-anchor="middle">${esc(it.l)}</text>`; if (it.n !== undefined) s += `<text x="${x + w / 2}" y="${h - 4}" fill="${DIM}" font-size="8" text-anchor="middle">${it.n}</text>`; });
  return s + "</svg>";
}
function equity(rows, t0, t1) { /* rows đã sắp theo thời gian: [t, sym, dir, R] */
  const h = 170, L = 40, Rr = 8, Tp = 10, B = 20; let c = 0; const pts = [], step = Math.max(1, Math.floor(rows.length / 500));
  rows.forEach((r, i) => { c += r[3]; if (i % step === 0 || i === rows.length - 1) pts.push([r[0], c]); });
  const lo = Math.min(0, ...pts.map(p => p[1])), hi = Math.max(0, ...pts.map(p => p[1])), pad = (hi - lo) * .08 || 1, y = scale(hi + pad, lo - pad, Tp, h - B), x = scale(t0, t1, L, W - Rr);
  let s = `<svg viewBox="0 0 ${W} ${h}" width="100%">`;
  ticks(lo - pad, hi + pad, 4).forEach(t => { s += `<line x1="${L}" x2="${W - Rr}" y1="${y(t)}" y2="${y(t)}" stroke="${t === 0 ? DIM : LINE}" stroke-width="${t === 0 ? 1 : .5}"/><text x="${L - 4}" y="${y(t) + 3}" fill="${DIM}" font-size="9" text-anchor="end">${t}</text>`; });
  for (let yr = new Date(t0).getUTCFullYear() + 1; Date.UTC(yr, 0, 1) < t1; yr++) { const xx = x(Date.UTC(yr, 0, 1)); s += `<line x1="${xx}" x2="${xx}" y1="${Tp}" y2="${h - B}" stroke="${LINE}" stroke-width=".5"/><text x="${xx}" y="${h - 6}" fill="${DIM}" font-size="9" text-anchor="middle">${yr}</text>`; }
  const d = pts.map((p, i) => (i ? "L" : "M") + x(p[0]).toFixed(1) + " " + y(p[1]).toFixed(1)).join(" "), last = pts[pts.length - 1][1];
  return s + `<path d="${d}" fill="none" stroke="${last >= 0 ? GOOD : BAD}" stroke-width="1.6"/><text x="${W - Rr}" y="${y(last) - 5}" fill="${FG}" font-size="10" text-anchor="end">${last >= 0 ? "+" : ""}${last.toFixed(0)}R</text></svg>`;
}
function hist(rows) {
  const lo = -1.5, hi = 3, nb = 18, cnt = new Array(nb).fill(0); rows.forEach(r => { const k = Math.max(0, Math.min(nb - 1, Math.floor((r[3] - lo) / (hi - lo) * nb))); cnt[k]++; });
  const it = cnt.map((n, i) => { const m = lo + (i + .5) * (hi - lo) / nb; return { l: i % 3 === 0 ? m.toFixed(1) : "", v: n, c: m >= 0 ? GOOD : BAD }; });
  return bars(it, { h: 130 });
}
R.res.forEach(v => { v.st = v.st || {}; const s = v.st; s.n = s.n || 0; s.clusters = s.clusters || 0; s.win = s.win || 0; s.coinsPos = s.coinsPos || 0; s.coins = s.coins || 0; s.years = s.years || {}; s.halves = (s.halves && s.halves.length === 2) ? s.halves : [{ n: 0, e: 0 }, { n: 0, e: 0 }]; ["e","lo","hi"].forEach(k => { if (s[k] == null) s[k] = 0; }); (s.halves || []).forEach(x => { if (x.e == null) x.e = 0; }); Object.keys(s.years || {}).forEach(y => { if (s.years[y].e == null) s.years[y].e = 0; }); });
const ev = R.res.map(v => ({ l: v.id, v: v.st.e, lo: v.st.lo, hi: v.st.hi, n: v.st.n }));
const main = R.res.find(v => /CHÍNH/.test(v.name)) || R.res[3];
let h = `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Báo cáo backtest</title><style>
body{margin:0;background:#0b0f17;color:${FG};font:14px/1.45 system-ui,sans-serif;padding:14px;max-width:760px;margin:auto}h1{font-size:18px;margin:4px 0}h2{font-size:14px;margin:22px 0 6px;color:#9fb0c8}.card{background:#121a27;border:1px solid ${LINE};border-radius:12px;padding:10px 12px;margin:8px 0}
.sm{color:${DIM};font-size:12px}table{border-collapse:collapse;width:100%;font-size:12px}td,th{padding:5px 6px;border-bottom:1px solid ${LINE};text-align:right;white-space:nowrap}th:first-child,td:first-child{text-align:left}.sc{overflow-x:auto}
.tabs{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}.tabs button{background:#121a27;color:${FG};border:1px solid ${LINE};border-radius:8px;padding:6px 10px;font-size:12px}.tabs button.on{background:#1d2b44;border-color:#4f7cff}.pn{display:none}.pn.on{display:block}
.pos{color:${GOOD}}.neg{color:${BAD}}.v{padding:8px 10px;border-radius:10px;font-weight:600;margin:8px 0}</style></head><body>
<h1>Báo cáo backtest E1/E2</h1><div class="sm">Chạy lúc ${esc(R.when)} · mã băm lõi ${esc(R.core)} · ${esc((R.meta.coins || []).join(", "))} · ${esc(R.meta.start)} → ${esc(R.meta.end)} · phí khứ hồi 0.15%</div>`;
const ok = main.st.lo > 0 && main.st.halves.every(x => x.e > 0) && main.st.coinsPos >= Math.ceil(main.st.coins * .6);
h += `<div class="v" style="background:${ok ? "#10331f" : "#3a1519"}">${esc(main.name)}: ${ok ? "ĐẠT" : "KHÔNG ĐẠT"} theo tiêu chí đã khóa · E(R) ${f2(main.st.e)}R, CI95 [${f2(main.st.lo)}, ${f2(main.st.hi)}], ${main.st.coinsPos}/${main.st.coins} mã dương</div>`;
h += `<h2>Kỳ vọng sau phí mỗi lệnh (R) · vạch = CI95</h2><div class="card">${bars(ev, { h: 190 })}<div class="sm">Số dưới mỗi cột = số lệnh. Cột nằm dưới đường 0 = lỗ trung bình mỗi lệnh.</div></div>`;
h += `<h2>Bảng 9 biến thể</h2><div class="card sc"><table><tr><th>Biến thể</th><th>Lệnh</th><th>Thắng</th><th>E(R)</th><th>Nửa 1</th><th>Nửa 2</th><th>Mã +</th></tr>` + R.res.map(v => { const s = v.st; return `<tr><td>${esc(v.id)}</td><td>${s.n}</td><td>${(s.win * 100).toFixed(0)}%</td><td class="${s.e >= 0 ? "pos" : "neg"}">${f2(s.e)}</td><td class="${s.halves[0].e >= 0 ? "pos" : "neg"}">${f2(s.halves[0].e)}</td><td class="${s.halves[1].e >= 0 ? "pos" : "neg"}">${f2(s.halves[1].e)}</td><td>${s.coinsPos}/${s.coins}</td></tr>`; }).join("") + `</table></div>`;
h += `<h2>Chi tiết từng biến thể</h2><div class="tabs">` + R.res.map((v, i) => `<button data-i="${i}" class="${v === main ? "on" : ""}">${esc(v.id)}</button>`).join("") + `</div>`;
const t0 = Date.parse(R.meta.start + "T00:00:00Z"), t1 = Date.parse(R.meta.end + "T00:00:00Z") + 864e5;
R.res.forEach((v, i) => {
  const s = v.st, yrs = Object.keys(s.years).sort(), rows = T && T.v[v.id];
  h += `<div class="pn${v === main ? " on" : ""}" id="p${i}"><div class="sm">${esc(v.name)} · ${s.n} lệnh · ${s.clusters} cụm độc lập · tỷ lệ thắng ${(s.win * 100).toFixed(0)}%</div>`;
  if (rows && rows.length) h += `<div class="card"><b>Đường vốn (tổng R cộng dồn theo thời gian)</b>${equity(rows, t0, t1)}</div>`;
  else h += `<div class="card sm">Không có file lệnh chi tiết nên chưa vẽ được đường vốn.</div>`;
  h += `<div class="card"><b>E(R) theo năm</b>${bars(yrs.map(y => ({ l: y, v: s.years[y].e, n: s.years[y].n })), { h: 140 })}</div>`;
  h += `<div class="card"><b>Hai nửa thời gian</b>${bars(s.halves.map((x, k) => ({ l: k ? "Nửa sau" : "Nửa đầu", v: x.e, n: x.n })), { h: 130 })}</div>`;
  if (rows && rows.length) {
    const cs = T.coins, byc = cs.map((c, k) => { const a = rows.filter(r => r[1] === k); return { l: c, v: a.length ? a.reduce((p, r) => p + r[3], 0) / a.length : 0, n: a.length }; });
    h += `<div class="card"><b>E(R) theo mã</b>${bars(byc, { h: 150 })}</div><div class="card"><b>Phân bố R mỗi lệnh</b>${hist(rows)}<div class="sm">Xanh = lệnh lời, đỏ = lệnh lỗ.</div></div>`;
  }
  h += `</div>`;
});
h += `<script>document.querySelectorAll('.tabs button').forEach(function(b){b.onclick=function(){document.querySelectorAll('.tabs button').forEach(function(x){x.classList.remove('on')});b.classList.add('on');document.querySelectorAll('.pn').forEach(function(p){p.classList.remove('on')});document.getElementById('p'+b.dataset.i).classList.add('on')}})</script></body></html>`;
fs.writeFileSync(outF, h); console.log("Đã ghi " + outF + (T ? " (có đường vốn)" : " (không có file lệnh)"));
