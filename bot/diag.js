"use strict";
/* Chẩn đoán kèo backtest (bước cải thiện): (1) tách R theo nhiều chiều; (2) mô phỏng lại CÙNG các lệnh với cách thoát khác (counterfactual).
   Không đổi bot. Mọi phép thử đều in kèm tập dev (70% đầu theo thời gian) và holdout (30% cuối) – chỉ coi là cải thiện nếu CẢ HAI đều tốt hơn gốc. */
const sum = a => a.reduce((x, t) => x + t.R, 0);
const agg = a => a.length ? a.length + " lệnh · thắng " + Math.round(a.filter(t => t.R > 0).length / a.length * 100) + "% · " + sum(a).toFixed(1) + "R · TB " + (sum(a) / a.length).toFixed(2) + "R" : "0 lệnh";
const hourUtc = t => new Date(t.fillT || t.t).getUTCHours();
const session = h => h < 7 ? "Á (00–07 UTC)" : h < 12 ? "Âu (07–12)" : h < 20 ? "Mỹ (12–20)" : "Khuya (20–24)";
const DIMS = [
  ["hướng", t => t.side],
  ["phiên (giờ UTC lúc khớp)", t => session(hourUtc(t))],
  ["khoảng cách SL (% giá)", t => t.riskPct < 0.5 ? "<0.5%" : t.riskPct < 1 ? "0.5–1%" : t.riskPct < 2 ? "1–2%" : "≥2%"],
  ["RR mục tiêu", t => t.rr < 2.5 ? "<2.5" : t.rr < 3.5 ? "2.5–3.5" : t.rr < 5 ? "3.5–5" : "≥5"],
  ["phí+funding / rủi ro", t => { const c = (t.fees || 0) + (t.fund || 0); return c < 0.1 ? "<0.10R" : c < 0.2 ? "0.10–0.20R" : "≥0.20R"; }],
  ["nguồn sweep", t => t.swSrc || "?"],
  ["kết cục", t => t.result],
  ["thời gian giữ", t => t.bars < 12 ? "<1h" : t.bars < 72 ? "1–6h" : t.bars < 288 ? "6–24h" : "≥24h"],
];
function breakdown(trades) {
  const L = [];
  for (const [name, f] of DIMS) {
    const g = {}; trades.forEach(t => { (g[f(t)] = g[f(t)] || []).push(t); });
    L.push("  " + name + ":"); Object.keys(g).sort().forEach(k => L.push("     " + k + ": " + agg(g[k])));
  }
  return L;
}
function split(trades, frac) { const s = trades.slice().sort((a, b) => a.t - b.t), k = Math.floor(s.length * (frac || 0.7)); return [s.slice(0, k), s.slice(k)]; }
/* tìm chỉ số nến M5 đầu tiên có t >= ms */
function lb(m5, ms) { let lo = 0, hi = m5.length; while (lo < hi) { const m = (lo + hi) >> 1; if (m5[m].t < ms) lo = m + 1; else hi = m; } return lo; }
function resim(M, cfg, tr, m5, v) {
  const d = tr.side === "LONG" ? 1 : -1, risk = Math.abs(tr.entry - tr.sl);
  const mult = v.rr ? v.rr : null, tp1 = mult ? tr.entry + d * mult * risk : tr.tp1, tp2 = v.splitAtR ? tr.tp1 : tp1;
  const c2 = Object.assign({}, cfg, { bt: Object.assign({}, cfg.bt, v.bt || {}) });
  const sig = { side: tr.side, entry_limit: tr.entry, stop_loss: tr.sl, tp1: v.splitAtR ? tr.entry + d * v.splitAtR * risk : tp1, tp2: tp2, expires_at_utc: new Date(tr.exp).toISOString(), ctx: { sweep: { ext: tr.ext } } };
  return M.simTrade(sig, m5, lb(m5, tr.t), c2, null);
}
const VARIANTS = [
  ["gốc (cùng thoát lệnh như bot)", {}],
  ["chốt toàn bộ tại 1.5R", { rr: 1.5 }],
  ["chốt toàn bộ tại 2R", { rr: 2 }],
  ["chốt toàn bộ tại 3R", { rr: 3 }],
  ["chốt ½ tại 1R, dời SL về hòa vốn, ½ còn lại tại TP gốc", { splitAtR: 1, bt: { tpMode: "split" } }],
  ["chốt ½ tại 1.5R, dời SL về hòa vốn, ½ còn lại tại TP gốc", { splitAtR: 1.5, bt: { tpMode: "split" } }],
  ["giữ tối đa 12 giờ (144 nến M5)", { bt: { maxHoldBars: 144 } }],
  ["giữ tối đa 6 giờ (72 nến M5)", { bt: { maxHoldBars: 72 } }],
];
function variants(M, cfg, sets, trades) {
  const by = {}; sets.forEach(s => by[s.symbol] = s);
  const ok = trades.filter(t => t.filled && t.exp && by[t.symbol]);
  const L = [], [dev, hold] = split(ok, 0.7), res = {};
  for (const [name, v] of VARIANTS) {
    const all = ok.map(t => ({ t: t.t, R: resim(M, cfg, t, by[t.symbol].m5, v).R }));
    res[name] = all;
  }
  const base = res[VARIANTS[0][0]], baseDev = base.filter(t => dev.some(d => d.t === t.t)), cut = dev.length ? dev[dev.length - 1].t : 0;
  for (const [name] of VARIANTS) {
    const a = res[name], d = a.filter(t => t.t <= cut), h = a.filter(t => t.t > cut);
    L.push("  " + name + "\n     tất cả: " + agg(a) + "\n     dev " + agg(d) + " | holdout " + agg(h));
  }
  return { lines: L, cut: cut, n: ok.length, base: base };
}
module.exports = { breakdown, variants, resim, split, lb, agg, VARIANTS };
