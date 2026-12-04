"use strict";
/* Mô phỏng "danh sách quét theo ngày" giống bot thật (universePick): mỗi ngày chỉ giữ cặp nằm trong
   nửa top volume + nửa top |biến động| của nến D1 vừa đóng, trong số các cặp ĐÃ TẢI. Chỉ lọc lệnh sau khi chạy (không đổi lõi). */
const D = 864e5, STABLE = /^(USDC|FDUSD|TUSD|USDE|DAI|USDD|PYUSD)USDT$/;
function lastClosed(d1, t) { let lo = 0, hi = d1.length; while (lo < hi) { const m = (lo + hi) >> 1; if (d1[m].t + D <= t) lo = m + 1; else hi = m; } return lo - 1; }
function pickAt(sets, t, o) {
  const rows = [];
  sets.forEach(s => {
    if (STABLE.test(s.symbol)) return;
    const i = lastClosed(s.d1, t); if (i < 0) return; const k = s.d1[i];
    if (!(k.o > 0 && k.c > 0)) return;
    rows.push({ symbol: s.symbol, vol: k.v * k.c, chg: (k.c - k.o) / k.o * 100 });
  });
  const ok = rows.filter(r => r.vol >= o.minVol), half = Math.ceil(o.top / 2);
  const byVol = ok.slice().sort((a, b) => b.vol - a.vol).slice(0, half), byChg = ok.slice().sort((a, b) => Math.abs(b.chg) - Math.abs(a.chg)).slice(0, half);
  const out = new Set(); byVol.concat(byChg).forEach(r => { if (out.size < o.top) out.add(r.symbol); }); return out;
}
/* giữ lệnh mà cặp có trong danh sách của ngày có tín hiệu (t = thời điểm xác nhận). Cache theo giờ để nhanh. */
function filterTrades(sets, trades, o) {
  const cache = {}, kept = [];
  trades.forEach(tr => { const key = Math.floor(tr.t / 36e5); const set = cache[key] || (cache[key] = pickAt(sets, key * 36e5, o)); if (set.has(tr.symbol)) kept.push(tr); });
  return { kept: kept, dropped: trades.length - kept.length };
}
module.exports = { pickAt, filterTrades, lastClosed };
