"use strict";
/* Chạy từ bot/: node selftest_retry.js — kiểm tra thử lại khi Bitget trả 429 (chỉ khi slow=true) và hành vi mặc định không đổi */
process.env.BT_RETRY_BASE_MS = "1";
const assert = require("assert");
const { jget } = require("./data.js");
let calls = 0, mode = "twice429";
global.fetch = async () => {
  calls++;
  if (mode === "twice429" && calls <= 2) return { status: 429, json: async () => ({}) };
  if (mode === "always429") return { status: 429, json: async () => ({}) };
  return { status: 200, json: async () => ({ code: "00000", data: [1] }) };
};
(async () => {
  let ok = 0;
  const t = (name, c) => { assert(c, name); ok++; console.log("PASS: " + name); };
  calls = 0; mode = "twice429";
  let j = await jget("https://api.bitget.com/x", 8, true);
  t("slow: 429 hai lần rồi thành công → trả dữ liệu, gọi 3 lần", j.data[0] === 1 && calls === 3);
  calls = 0; mode = "always429";
  let err = null; try { await jget("https://api.bitget.com/x", 8, true); } catch (e) { err = e; }
  t("slow: 429 mãi mãi → thử đúng 8 lần rồi báo lỗi HTTP 429", err && /HTTP 429/.test(err.message) && calls === 8);
  calls = 0; mode = "always429"; err = null;
  try { await jget("https://api.bitget.com/x"); } catch (e) { err = e; }
  t("mặc định (bot quét thật): vẫn đúng 3 lần như cũ", err && /HTTP 429/.test(err.message) && calls === 3);
  console.log("OK " + ok + " FAIL 0");
})().catch(e => { console.error("FAIL: " + e.message); process.exit(1); });
