"use strict";
/* Chạy từ bot/: node selftest_btuniverse.js */
const assert = require("assert"), U = require("./btuniverse.js"); let n = 0; const ok = (c, m) => { assert(c, m); n++; console.log("PASS: " + m); };
const D = 864e5, T0 = Date.UTC(2026, 0, 10, 16);
const mkD1 = (o, c, v) => [0, 1, 2].map(i => ({ t: T0 + i * D, o: o, c: c, h: Math.max(o, c), l: Math.min(o, c), v: v }));
/* giá 1, v = volume base → vol USDT ≈ v*c */
const sets = [{ symbol: "BIGUSDT", d1: mkD1(1, 1.01, 5e7) }, { symbol: "MIDUSDT", d1: mkD1(1, 1.02, 4e7) }, { symbol: "MOVERUSDT", d1: mkD1(1, 1.3, 3.5e7) }, { symbol: "TINYUSDT", d1: mkD1(1, 1.5, 1e5) }, { symbol: "USDCUSDT", d1: mkD1(1, 1, 9e9) }];
const t = T0 + 2 * D + 36e5; /* D1 ngày 3 chưa đóng → dùng D1 ngày 2 */
const p = U.pickAt(sets, t, { minVol: 3e7, top: 2 });
ok(p.has("BIGUSDT") && p.has("MOVERUSDT") && p.size === 2, "top 2: nửa theo volume (BIG) + nửa theo biến động (MOVER)");
ok(!p.has("TINYUSDT") && !p.has("USDCUSDT"), "volume nhỏ và stablecoin bị loại");
ok(U.pickAt(sets, t, { minVol: 3e7, top: 10 }).size === 3, "top lớn: vẫn chỉ gồm cặp đủ volume (BIG, MID, MOVER)");
ok(U.lastClosed(sets[0].d1, T0 + D - 1) === -1 && U.lastClosed(sets[0].d1, T0 + D) === 0, "nến D1 chưa đóng không được dùng (không nhìn trước tương lai)");
ok(U.pickAt(sets, T0 + 1000, { minVol: 0, top: 5 }).size === 0, "chưa có nến D1 nào đóng → danh sách rỗng");
const trades = [{ symbol: "BIGUSDT", t: t }, { symbol: "TINYUSDT", t: t }, { symbol: "MOVERUSDT", t: t }];
const r = U.filterTrades(sets, trades, { minVol: 3e7, top: 2 });
ok(r.kept.length === 2 && r.dropped === 1 && !r.kept.some(x => x.symbol === "TINYUSDT"), "filterTrades giữ đúng lệnh trong danh sách ngày, đếm số bị loại");
console.log("OK " + n + " FAIL 0");
