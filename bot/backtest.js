"use strict";
/* Backtest đa khung dài hạn trên runner (Node). Dùng đúng lõi MTF trong index.html.
   Env: BT_SYMBOLS (cách nhau bằng dấu phẩy; rỗng = top N theo volume), BT_TOP (mặc định 15), BT_DAYS (mặc định 60), BT_MOCK=1 để thử. */
const fs = require("fs");
const path = require("path");
const { loadLib } = require("./load.js");
const { Bitget, Mock } = require("./data.js");

const S = loadLib(), M = S.MTF, cfg = M.mkCfg();
const NOW = Date.now();
const DAYS = Math.max(10, +process.env.BT_DAYS || 60), TOP = Math.max(1, +process.env.BT_TOP || 15);
const log = s => console.log(s);
const out = [];

(async function main() {
  const MOCK = process.env.BT_MOCK === "1";
  const src = MOCK ? new Mock(NOW, JSON.parse(process.env.MOCK_SPEC || "{}")) : new Bitget(process.env.CACHE_DIR || ".cache", NOW);
  const tickers = await src.tickers(), tmap = {}; tickers.forEach(t => { tmap[t.symbol] = t; });
  let syms = (process.env.BT_SYMBOLS || "").split(",").map(x => x.trim().toUpperCase()).filter(Boolean);
  if (!syms.length) syms = tickers.filter(t => /USDT$/.test(t.symbol) && t.quoteVolume >= cfg.universe.minVol).sort((a, b) => b.quoteVolume - a.quoteVolume).slice(0, TOP).map(t => t.symbol);
  if (!syms.includes("BTCUSDT") && tmap.BTCUSDT) syms.unshift("BTCUSDT");
  syms.sort((a, b) => (a === "BTCUSDT" ? -1 : b === "BTCUSDT" ? 1 : 0));
  log("Backtest " + S.__VER + " · " + DAYS + " ngày · " + syms.length + " cặp: " + syms.join(", "));
  const W = cfg.bt.window, need = { d1: DAYS + W.d1, h4: DAYS * 6 + W.h4, m15: DAYS * 96 + W.m15, m5: DAYS * 288 + W.m5 };
  const sets = [];
  for (const sym of syms) {
    try {
      const set = { symbol: sym };
      for (const tf of ["d1", "h4", "m15", "m5"]) set[tf] = await src.history(sym, tf, need[tf]);
      if (set.m5.length < 1000 || set.d1.length < 60) { log("  bỏ " + sym + ": thiếu dữ liệu (m5 " + set.m5.length + ", d1 " + set.d1.length + ")"); continue; }
      sets.push(set); log("  " + sym + ": m5 " + set.m5.length + " · m15 " + set.m15.length + " · h4 " + set.h4.length + " · d1 " + set.d1.length);
    } catch (e) { log("  bỏ " + sym + ": " + e.message); }
  }
  if (!sets.length) { log("Không có dữ liệu để backtest."); process.exit(1); }
  const t0 = Date.now();
  const res = M.backtest(sets, null, null);
  const rep = M.btReport(res);
  const per = {}; res.trades.forEach(t => { const p = per[t.symbol] = per[t.symbol] || { n: 0, r: 0 }; p.n++; p.r += (t.R || 0); });
  const lines = [rep, "", "Theo cặp (số kèo / tổng R):"].concat(Object.keys(per).sort((a, b) => per[b].n - per[a].n).map(k => "  " + k + ": " + per[k].n + " / " + per[k].r.toFixed(2)));
  lines.push("", "Dữ liệu: " + sets.length + " cặp · " + DAYS + " ngày · tính toán " + ((Date.now() - t0) / 1000).toFixed(0) + "s" + (MOCK ? " · MOCK (dữ liệu giả)" : ""));
  const txt = lines.join("\n");
  console.log("\n===== KẾT QUẢ BACKTEST =====\n" + txt + "\n============================");
  try { fs.writeFileSync("backtest-trades.json", JSON.stringify(res.trades)); } catch (e) { }
  if (process.env.GITHUB_STEP_SUMMARY) { try { fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, "## Backtest đa khung\n```\n" + txt + "\n```\n"); } catch (e) { } }
})().catch(e => { console.error(e); process.exit(1); });
