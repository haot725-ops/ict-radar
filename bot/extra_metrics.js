"use strict";
/* Chỉ số báo cáo bổ sung (CHỈ ĐỌC kết quả, không đổi logic): R theo tháng UTC, % tháng dương, drawdown tối đa (R, theo thời điểm đóng lệnh),
   tương quan giữa R theo ngày và lợi suất D1 của BTC. Ngày không có lệnh tính R = 0. */
const DAY = 864e5;
const num = x => Number.isFinite(x) ? x : 0;
function corr(a, b) {
  const n = Math.min(a.length, b.length); if (n < 3) return null;
  let ma = 0, mb = 0; for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; } ma /= n; mb /= n;
  let sab = 0, saa = 0, sbb = 0; for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; sab += x * y; saa += x * x; sbb += y * y; }
  return saa > 0 && sbb > 0 ? sab / Math.sqrt(saa * sbb) : null;
}
function extraMetrics(trades, sets) {
  const f = (Array.isArray(trades) ? trades : []).filter(t => t && t.filled && Number.isFinite(t.R) && Number.isFinite(t.endT));
  const out = { filled: f.length, monthlyR: {}, months: 0, positiveMonths: 0, pctPositiveMonths: null, worstMonthR: null, bestMonthR: null, maxDrawdownR: 0, drawdownFrom: null, drawdownTo: null, btcCorrelationDaily: null, btcCorrDays: 0 };
  if (!f.length) return out;
  const s = f.slice().sort((a, b) => a.endT - b.endT);
  for (const t of s) { const k = new Date(t.endT).toISOString().slice(0, 7); out.monthlyR[k] = +((out.monthlyR[k] || 0) + t.R).toFixed(2); }
  const ms = Object.values(out.monthlyR); out.months = ms.length; out.positiveMonths = ms.filter(x => x > 0).length;
  out.pctPositiveMonths = ms.length ? out.positiveMonths / ms.length : null; out.worstMonthR = Math.min(...ms); out.bestMonthR = Math.max(...ms);
  let eq = 0, peak = 0, peakT = s[0].endT; for (const t of s) { eq += t.R; if (eq > peak) { peak = eq; peakT = t.endT; } if (peak - eq > out.maxDrawdownR) { out.maxDrawdownR = +(peak - eq).toFixed(2); out.drawdownFrom = new Date(peakT).toISOString().slice(0, 10); out.drawdownTo = new Date(t.endT).toISOString().slice(0, 10); } }
  const btc = (Array.isArray(sets) ? sets : []).find(x => x && x.symbol === "BTCUSDT");
  if (btc && Array.isArray(btc.d1) && btc.d1.length > 3) {
    const ret = {}; const d = btc.d1.slice().sort((a, b) => a.t - b.t);
    for (let i = 1; i < d.length; i++) if (d[i - 1].c > 0) ret[Math.floor(d[i].t / DAY)] = d[i].c / d[i - 1].c - 1;
    const day = {}; for (const t of s) { const k = Math.floor(t.endT / DAY); day[k] = (day[k] || 0) + t.R; }
    const k0 = Math.floor(s[0].endT / DAY), k1 = Math.floor(s[s.length - 1].endT / DAY), a = [], b = [];
    for (let k = k0; k <= k1; k++) if (ret[k] !== undefined) { a.push(num(day[k])); b.push(ret[k]); }
    out.btcCorrDays = a.length; const c = corr(a, b); out.btcCorrelationDaily = c === null ? null : +c.toFixed(3);
  }
  return out;
}
function lines(m) {
  if (!m || !m.filled) return ["CHỈ SỐ BỔ SUNG: chưa có lệnh khớp."];
  const L = ["CHỈ SỐ BỔ SUNG (chỉ để đọc, không đổi kết luận đã đăng ký):"];
  L.push("  R theo tháng UTC: " + Object.keys(m.monthlyR).sort().map(k => k + " " + (m.monthlyR[k] >= 0 ? "+" : "") + m.monthlyR[k]).join(" · "));
  L.push("  tháng dương: " + m.positiveMonths + "/" + m.months + " (" + (m.pctPositiveMonths * 100).toFixed(0) + "%) · tháng tệ nhất " + m.worstMonthR + "R · tốt nhất " + m.bestMonthR + "R");
  L.push("  drawdown tối đa: " + m.maxDrawdownR + "R" + (m.drawdownFrom ? " (" + m.drawdownFrom + " → " + m.drawdownTo + ")" : ""));
  L.push("  tương quan R/ngày với lợi suất D1 BTC: " + (m.btcCorrelationDaily === null ? "không tính được" : m.btcCorrelationDaily) + " (" + m.btcCorrDays + " ngày; ~0 = không phụ thuộc BTC, gần ±1 = chỉ là beta)");
  return L;
}
module.exports = { extraMetrics, lines, corr };
