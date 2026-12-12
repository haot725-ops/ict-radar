"use strict";
const assert = require("assert");
const V = require("./visiondata.js");
assert.strictEqual(V.DEFAULT_FROM, "2021-07-01", "mặc định phải tải đủ warm-up từ 2021-07-01");
assert.strictEqual(V.DEFAULT_SIGNAL_FROM, "2022-01-01", "mặc định H0 chỉ tính từ 2022-01-01");
assert.strictEqual(V.sourceSymbol("PEPEUSDT"), "1000PEPEUSDT", "PEPE phải tải bằng tên hợp đồng Binance 1000PEPEUSDT");
assert.strictEqual(V.sourceSymbol("SHIBUSDT"), "1000SHIBUSDT", "SHIB phải tải bằng tên hợp đồng Binance 1000SHIBUSDT");
assert.strictEqual(V.sourceSymbol("BTCUSDT"), "BTCUSDT", "mã không alias phải giữ nguyên");
const oldPreset = process.env.VISION_SYMBOLS_PRESET, oldSymbols = process.env.VISION_SYMBOLS;
delete process.env.VISION_SYMBOLS; process.env.VISION_SYMBOLS_PRESET = "h0";
const h0Symbols = V.symbolsFromEnv();
assert.ok(!h0Symbols.includes("HYPEUSDT"), "preset h0 phải loại HYPEUSDT");
assert.ok(h0Symbols.includes("PEPEUSDT") && h0Symbols.includes("SHIBUSDT"), "preset h0 vẫn giữ symbol logic PEPE/SHIB");
if (oldPreset === undefined) delete process.env.VISION_SYMBOLS_PRESET; else process.env.VISION_SYMBOLS_PRESET = oldPreset;
if (oldSymbols === undefined) delete process.env.VISION_SYMBOLS; else process.env.VISION_SYMBOLS = oldSymbols;
const warmupFrom = V.dateOnly(V.DEFAULT_FROM), signalFrom = V.dateOnly(V.DEFAULT_SIGNAL_FROM);
assert.ok(V.expectedD1Bars(warmupFrom, signalFrom) >= 150, "warm-up D1 trước H0 phải có ít nhất 150 ngày");
assert.strictEqual(V.expectedD1Bars(warmupFrom, signalFrom), 184, "warm-up 2021-07-01 đến 2022-01-01 phải có 184 mốc D1 16:00 UTC");
const preSignal = Date.parse("2021-12-31T16:00:00.000Z"), atSignal = Date.parse("2022-01-01T16:00:00.000Z");
assert.strictEqual(V.signalEligible(preSignal, signalFrom), false, "lệnh trước signalFrom phải bị loại");
assert.strictEqual(V.signalEligible(atSignal, signalFrom), true, "lệnh tại signalFrom được tính");
const rows = [];
for (let i = 0; i < 48; i++) rows.push({ t: i * 300000, o: 100 + i, h: 101 + i, l: 99 + i, c: 100.5 + i, v: 10 });
assert.strictEqual(V.aggregate(rows, 900000).length, 16, "15m phải có 16 nến");
assert.strictEqual(V.aggregate(rows, 14400000).length, 1, "4h phải có 1 nến");
assert.strictEqual(V.aggregate(rows.slice(0, 47), 14400000).length, 0, "4h thiếu nến không được tổng hợp");

const dayStart = Date.parse("2022-01-01T16:00:00.000Z");
const dayRows = [];
for (let i = 0; i < 288; i++) dayRows.push({
  t: dayStart + i * 300000,
  o: i === 0 ? 101 : 100 + i,
  h: i === 123 ? 999 : 200 + i,
  l: i === 77 ? 1 : 50 + i,
  c: i === 287 ? 777 : 300 + i,
  v: i + 1
});
const d1 = V.aggregateD1(dayRows);
assert.strictEqual(d1.length, 1, "D1 đủ 288 nến 5m phải được tạo");
assert.strictEqual(d1[0].t, dayStart, "D1 phải mở lúc 16:00 UTC");
assert.strictEqual(d1[0].o, 101, "D1 open lấy từ nến đầu");
assert.strictEqual(d1[0].h, 999, "D1 high lấy max");
assert.strictEqual(d1[0].l, 1, "D1 low lấy min");
assert.strictEqual(d1[0].c, 777, "D1 close lấy từ nến cuối");
assert.strictEqual(d1[0].v, 288 * 289 / 2, "D1 volume cộng đủ 288 nến");
assert.strictEqual(V.aggregateD1(dayRows.slice(1)).length, 0, "thiếu một nến 5m thì bỏ D1");
const midnightRows = dayRows.map((r, i) => ({ ...r, t: Date.parse("2022-01-01T00:00:00.000Z") + i * 300000 }));
assert.strictEqual(V.aggregateD1(midnightRows).length, 0, "không tạo D1 theo mốc 00:00 UTC");

const csv = "open_time,open,high,low,close,volume,close_time\n0,100,101,99,100.5,10,299999\n300000,100.5,102,100,101.5,11,599999\n600000,101.5,103,101,102.5,12,899999\n";
assert.strictEqual(V.parseCsv(csv, "5m", 0, 900000).length, 3, "CSV parser");
assert.strictEqual(V.parseChecksum("abc"), null, "checksum lỗi phải bị từ chối");
assert.deepStrictEqual(V.parseChecksum("a".repeat(64) + "  BTCUSDT-5m-2022-01.zip"), { hash: "a".repeat(64), file: "BTCUSDT-5m-2022-01.zip" });
const g = V.gapStats(rows.slice(0, 47), 300000, 0, 48 * 300000);
assert.strictEqual(g.missing, 1); assert.strictEqual(g.missingPct, 1 / 48);
assert.strictEqual(V.expectedBars("5m", "2022-01"), 8928);
assert.deepStrictEqual(V.months(Date.parse("2022-01-02T00:00:00Z"), Date.parse("2022-02-28T23:59:59Z")), ["2022-01", "2022-02"]);
console.log("selftest_visiondata: all assertions passed");
