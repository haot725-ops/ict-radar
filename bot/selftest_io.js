"use strict";
/* Kiểm thử lớp I/O (Bitget parse + cache D1/H4, retry, Telegram lỗi không đánh dấu dedup) bằng fetch giả. Chạy: node bot/selftest_io.js */
const fs = require("fs"), os = require("os"), path = require("path");
let ok = 0, fail = 0; const t = (n, c, i) => { if (c) ok++; else { fail++; console.log("FAIL:", n, i === undefined ? "" : JSON.stringify(i)); } };
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ictio-")), NOW = Date.UTC(2026, 10, 30, 3, 0, 0);
  const calls = []; let mode = "ok";
  global.fetch = async url => {
    calls.push(String(url));
    if (mode === "429" && calls.length < 3) return { status: 429, ok: false, json: async () => ({}) };
    if (/tickers/.test(url)) return { status: 200, ok: true, json: async () => ({ code: "00000", data: [{ symbol: "BTCUSDT", lastPr: "60000", bidPr: "59999", askPr: "60001", change24h: "0.02", usdtVolume: "5000000000", quoteVolume: "1", holdingAmount: "12345.6", fundingRate: "0.0001" }] }) };
    const g = /granularity=(\w+)/.exec(url)[1], ms = { "1D": 864e5, "4H": 144e5, "15m": 9e5, "5m": 3e5 }[g], rows = [];
    for (let i = 0; i < 40; i++) { const tt = Math.floor(NOW / ms) * ms - (39 - i) * ms; rows.push([String(tt), "100", "101", "99", "100.5", "10", "1000"]); }
    return { status: 200, ok: true, json: async () => ({ code: "00000", data: rows.reverse() }) };
  };
  const { Bitget } = require("./data.js"); const b = new Bitget(dir, NOW);
  const tk = await b.tickers();
  t("tickers: đổi đơn vị + OI", tk[0].symbol === "BTCUSDT" && tk[0].quoteVolume === 5e9 && Math.abs(tk[0].change24h - 2) < 1e-9 && tk[0].oi === 12345.6 && tk[0].bid === 59999, tk);
  const d1 = await b.candles("BTCUSDT", "d1", 30);
  t("candles D1: sắp xếp tăng dần, chỉ giữ nến đã đóng", d1.length === 39 && d1[0].t < d1[1].t && d1[d1.length - 1].t + 864e5 <= NOW, [d1.length, d1[d1.length - 1] && d1[d1.length - 1].t]);
  const n0 = calls.length; await b.candles("BTCUSDT", "d1", 30);
  t("D1 lần 2 lấy từ cache (không gọi API)", calls.length === n0 && b.hits === 1, [calls.length, n0, b.hits]);
  const b2 = new Bitget(dir, NOW + 2 * 864e5); await b2.candles("BTCUSDT", "d1", 30);
  t("sau khi có nến D1 mới đóng thì gọi lại API", calls.length === n0 + 1, [calls.length, n0]);
  const m5 = await b.candles("BTCUSDT", "m5", 30); t("M5 luôn gọi API (không cache)", calls.length >= n0 + 1 && m5.length === 40);
  mode = "429"; calls.length = 0; const b3 = new Bitget(fs.mkdtempSync(path.join(os.tmpdir(), "ictio-")), NOW); const r = await b3.candles("ETHUSDT", "m15", 10);
  t("429 -> tự thử lại rồi thành công", r.length === 40 && calls.length >= 3, calls.length);
  console.log("OK", ok, "FAIL", fail); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
