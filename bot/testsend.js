"use strict";
/* Gửi TIN THỬ (dữ liệu mẫu, không phải kèo thật) để kiểm tra ảnh + Telegram + Discord. Chạy: node bot/testsend.js */
const { loadLib } = require("./load.js"), { makeSet } = require("./synth.js"), C2 = require("./chart2.js"), tg = require("./telegram.js"), dc = require("./discord.js");
const M = loadLib().MTF, end = Math.floor(Date.UTC(2026, 6, 1, 3) / 3e5) * 3e5, set = makeSet("TESTUSDT", 30, 2, 51, end), m5 = set.m5, m15 = set.m15.filter(k => k.t + 9e5 <= m5[m5.length - 1].t + 3e5), e = m5[m5.length - 1].c;
const sig = { symbol: "TESTUSDT", side: "LONG", grade: "B", quality_score: 5, rr_tp1: 3, status: "PENDING_LIMIT", expires_at_utc: new Date(Date.now() + 3600e3).toISOString(), entry_limit: e, stop_loss: e * 0.99, tp1: e * 1.03, tp2: e * 1.045, invalidation: "(tin thử, không phải kèo thật)", ctx: { d1: { bias: "BULL", pct: 0.4 }, kz: "London", poi: { k: "OB", top: e, bottom: e * 0.995 }, entry: { zone: "FVG" } } };
(async () => {
  const log = s => console.log(s), imgs = C2.drawCharts(sig, { m15: m15, m5: m5 }, { M: M });
  log("Ảnh vẽ được: " + imgs.length + "/2 (0 nghĩa là resvg chưa cài hoặc lỗi font → bot thật sẽ dùng ảnh cũ)");
  const text = "🧪 <b>TIN THỬ</b> — dữ liệu mẫu, không phải kèo thật.\nẢnh + Discord hoạt động bình thường nếu ông thấy tin này.";
  const token = process.env.TELEGRAM_BOT_TOKEN, chat = process.env.TELEGRAM_CHAT_ID; let bad = 0;
  if (token && chat) { try { if (imgs.length === 2) { await tg.sendPhoto(token, chat, imgs[0].png, ""); await tg.sendPhoto(token, chat, imgs[1].png, text); } else await tg.sendMessage(token, chat, text + "\n(không vẽ được ảnh)"); log("Telegram: đã gửi"); } catch (er) { bad++; log("Telegram LỖI: " + er.message); } } else log("Telegram: bỏ qua (thiếu secret)");
  const url = process.env.DISCORD_WEBHOOK_URL;
  if (dc.enabled(url)) { try { await dc.send(url, sig, text, imgs); log("Discord: đã gửi"); } catch (er) { bad++; log("Discord LỖI: " + er.message); } } else log("Discord: bỏ qua (chưa có secret DISCORD_WEBHOOK_URL hoặc URL sai dạng)");
  if (bad) process.exit(1);
})();
