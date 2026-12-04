"use strict";
/* Chạy từ bot/: INDEX_HTML=../index.exp.html node selftest_h4pd.js — kiểm cổng P/D của POI trên H4 (bước 2, mặc định tắt) */
const assert = require("assert"), { loadLib } = require("./load.js"), { makeSet } = require("./synth.js");
const S = loadLib(), M = S.MTF; let n = 0; const ok = (c, m) => { assert(c, m); n++; console.log("PASS: " + m); };
ok(typeof M.h4pdPos === "function" && M.PROFILES.loose_h4pd && M.PROFILES.strict_h4pd, "có h4pdPos và hồ sơ loose_h4pd / strict_h4pd (đúng file index.exp.html)");
ok(M.mkCfg().h4pd.on === false && M.mkCfg(M.PROFILES.loose_h4pd).h4pd.on === true && M.mkCfg(M.PROFILES.loose_h4pd).d1.pdVeto === false, "mặc định TẮT; hồ sơ bật đúng và giữ nguyên cấu hình loose");
const mk = (h, l) => ({ h: h, l: l });
const arr = []; for (let i = 0; i < 10; i++) arr.push(mk(i === 4 ? 200 : 150, i === 7 ? 100 : 120));
let r = M.h4pdPos(arr, 110, 100, 60); ok(r.hi === 200 && r.lo === 100 && Math.abs(r.pos - 0.05) < 1e-9, "POI sát đáy biên độ → pos 0,05 (Discount)");
r = M.h4pdPos(arr, 200, 190, 60); ok(Math.abs(r.pos - 0.95) < 1e-9, "POI sát đỉnh → pos 0,95 (Premium)");
r = M.h4pdPos(arr.concat([mk(1000, 1)]), 150, 150, 1); ok(r.hi === 1000 && r.lo === 1 , "chỉ xét `lookback` nến gần nhất");
ok(M.h4pdPos([mk(5, 5), mk(5, 5)], 5, 5, 60).pos === 0.5, "biên độ bằng 0 → 0,5 (không chia cho 0)");
/* chạy backtest synth: bật cổng thì mọi lệnh đều thuận P/D; tắt cổng thì kết quả không đổi so với loose */
const sets = [3, 4, 5, 6, 7].map(sd => makeSet("T" + sd + "USDT", 90, sd, 50 + sd * 7, Math.floor(Date.UTC(2026, 6, 1) / 3e5) * 3e5));
const a = M.backtest(sets, M.PROFILES.loose, null), b = M.backtest(sets, M.PROFILES.loose_h4pd, null);
const aligned = t => t.h4pos == null ? true : (t.side === "LONG" ? t.h4pos <= 0.5 : t.h4pos >= 0.5);
ok(b.trades.every(aligned), "loose_h4pd: mọi lệnh đều thuận P/D H4 (" + b.trades.length + " lệnh)");
ok(a.trades.some(t => !aligned(t)) && b.trades.length < a.trades.length && (b.log.reasons.H4_PD_VETO || 0) > 0, "dữ liệu synth có lệnh nghịch P/D: loose " + a.trades.length + " lệnh → loose_h4pd " + b.trades.length + " lệnh, có lý do H4_PD_VETO");
const off = M.backtest(sets, { d1: M.PROFILES.loose.d1, h4pd: { on: false } }, null);
ok(JSON.stringify(off.trades.map(t => [t.symbol, t.side, t.t, t.R])) === JSON.stringify(a.trades.map(t => [t.symbol, t.side, t.t, t.R])), "h4pd.on=false cho kết quả y hệt loose (không lệch hành vi cũ)");
ok(a.trades.every(t => t.h4pos === null || (t.h4pos >= 0 && t.h4pos <= 1)), "lệnh loose có ghi h4pos trong [0,1] để thống kê");
console.log("OK " + n + " FAIL 0");
