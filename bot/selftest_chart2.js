"use strict";
/* kiểm thử ảnh mới + Discord (không gọi mạng thật): node bot/selftest_chart2.js */
const assert = require("assert"), { loadLib } = require("./load.js"), { makeSet } = require("./synth.js"), C2 = require("./chart2.js"), dc = require("./discord.js"), M = loadLib().MTF;
let n = 0; const t = (name, f) => { try { const r = f(); if (r && r.then) return r.then(() => { n++; console.log("ok  " + name); }); n++; console.log("ok  " + name); } catch (e) { console.log("FAIL " + name + ": " + e.message); process.exitCode = 1; } };
const end = Math.floor(Date.UTC(2026, 6, 1, 3) / 3e5) * 3e5, set = makeSet("XAGUSDT", 30, 2, 51, end), m5 = set.m5, m15 = set.m15.filter(k => k.t + 9e5 <= m5[m5.length - 1].t + 3e5), e = m5[m5.length - 1].c;
const sig = { symbol: "XAGUSDT", side: "LONG", grade: "B", quality_score: 5, rr_tp1: 3, status: "PENDING_LIMIT", expires_at_utc: "2026-07-01T05:00:00Z", entry_limit: e, stop_loss: e * 0.99, tp1: e * 1.03, tp2: e * 1.045, invalidation: "đóng M5 vượt SL", ctx: { d1: { bias: "BULL", pct: 0.4 }, kz: "London", poi: { k: "OB", top: e, bottom: e * 0.995 }, entry: { zone: "FVG" } } };
(async () => {
  for (const ly of Object.keys(C2.LAYOUTS)) for (const k of ["m15", "m5"]) t("svg " + ly + "/" + k, () => { C2.setTheme("ice"); C2.setFont("inter"); const s = C2.svgSignal(sig, k === "m15" ? m15 : m5, k, { layout: ly, M: M }); assert(s.startsWith("<svg") && s.endsWith("</svg>") && !/NaN|undefined/.test(s), "svg hỏng"); });
  for (const f of Object.keys(C2.FONTS)) t("font " + f, () => { C2.setFont(f); const s = C2.svgSignal(sig, m5, "m5", { layout: "chainc" }); assert(s.includes(C2.FONTS[f].fr) && !/NaN/.test(s)); C2.setFont("inter"); });
  t("layout mặc định = chainc, 4 ô số", () => { const s = C2.svgSignal(sig, m5, "m5", { layout: "chainc" }); assert(s.includes("CHUỖI ICT") && s.includes("R:R (TP1)") && !s.includes(">HẾT HẠN<")); });
  t("drawCharts không ném lỗi, trả mảng", () => { const o = C2.drawCharts(sig, { m15: m15, m5: m5 }, { M: M }); assert(Array.isArray(o)); o.forEach(x => assert(x.png.length > 5000 && x.png[1] === 0x50)); });
  t("drawCharts thiếu dữ liệu → []", () => assert.deepStrictEqual(C2.drawCharts(sig, { m15: [], m5: [] }, {}), []));
  t("discord.enabled", () => { assert(dc.enabled("https://discord.com/api/webhooks/123/abc-DEF_1")); assert(!dc.enabled("")); assert(!dc.enabled("https://evil.com/api/webhooks/1/a")); });
  await t("discord.send gọi 1 lần, có file+embed, che URL khi lỗi", async () => {
    let call; const url = "https://discord.com/api/webhooks/123/secrettoken";
    await dc.send(url, sig, "<b>A &amp; B</b>", [{ name: "m15", png: Buffer.from("x") }, { name: "m5", png: Buffer.from("y") }], async (u, o) => { call = { u, o }; return { ok: true, status: 204 }; });
    const pj = JSON.parse(call.o.body.get("payload_json")); assert(call.o.body.get("files[1]") && pj.embeds.length === 2 && pj.embeds[0].description === "A & B");
    let msg = ""; try { await dc.send(url, sig, "x", [], async () => { throw new Error("fail " + url); }); } catch (er) { msg = er.message; } assert(msg && !msg.includes("secrettoken"), "lộ URL");
    msg = ""; try { await dc.send(url, sig, "x", [], async () => ({ ok: false, status: 404 })); } catch (er) { msg = er.message; } assert(/404/.test(msg) && !msg.includes("secrettoken"));
  });
  console.log(n + " ok"); 
})();
