"use strict";
/* Chạy từ bot/: INDEX_HTML=../index.exp.html node selftest_d1_stats.js */
const assert = require("assert");
const { loadLib } = require("./load.js");
const { MTF } = loadLib();

assert(MTF.PROFILES && MTF.PROFILES.anchor_ny, "cần chọn index.exp.html có profile anchor_ny");
const day = 86400000, hour = 3600000, minute = 60000;
const now = 41 * day + 2 * hour;
const candle = (t, x) => ({ t, o: x, h: x + 1, l: x - 1, c: x, v: 1 });
/* Có đủ D1 UTC thô, nhưng M15 thưa: dựng ngày NY từ snapshot M15 hợp lệ không tạo được 3 ngày đầy đủ. */
const d1 = Array.from({ length: 48 }, (_, i) => candle(i * day, 100 + i * 0.1));
const h4 = Array.from({ length: 100 }, (_, i) => candle(now - (100 - i) * 4 * hour, 100 + i * 0.01));
const m15 = Array.from({ length: 200 }, (_, i) => candle(now - (200 - i) * 3 * hour, 100 + i * 0.01));
const m5 = Array.from({ length: 303 }, (_, i) => candle(now - (303 - i) * 5 * minute, 100 + i * 0.001));
const result = MTF.backtest([{ symbol: "TESTUSDT", d1, h4, m15, m5 }], MTF.PROFILES.anchor_ny);
assert.strictEqual(result.log.d1.unique, 1, "ghi nhận đúng một trạng thái D1 đã đóng");
assert.strictEqual(result.log.d1.reasons.DATA_INSUFFICIENT, 1, "D1 offset phải được tính từ snapshot M15 tương ứng");
assert.strictEqual(result.log.d1.bySymbol.TESTUSDT.reasons.DATA_INSUFFICIENT, 1, "reason phải được gán cho đúng mã");
console.log("PASS: anchor_ny D1 diagnostic dùng M15 snapshot đã đóng, không lấy UTC D1 proxy");
console.log("OK 1 FAIL 0");
