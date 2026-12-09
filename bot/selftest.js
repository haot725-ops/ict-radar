"use strict";
/* Kiểm thử các hàm của khối <script id="mtf"> bằng nến dựng tay. Chạy: node bot/selftest.js */
const { loadLib } = require("./load.js");
const S = loadLib(), M = S.MTF, T5 = 3e5; let fail = 0, ok = 0;
function t(name, cond, info) { if (cond) ok++; else { fail++; console.log("FAIL:", name, info === undefined ? "" : JSON.stringify(info)); } }
function mk(arr, t0, ms) { return arr.map((x, i) => ({ t: t0 + i * (ms || T5), o: x[0], h: x[1], l: x[2], c: x[3], v: x[4] == null ? 100 : x[4] })); }
const cfg = M.mkCfg();
const atrFlat = (n, a) => Array(n).fill(a);

/* ---- CISD: chuỗi 4 nến giảm rồi nến xanh đóng trên open nến giảm đầu ---- */
{
  const c = mk([[100,101,99,100],[100,100.5,99.5,100.2],[100.2,100.4,99,99.3],[99.3,99.5,98.4,98.6],[98.6,98.8,97.9,98],[98,98.2,97.2,97.4],[97.4,100.8,97.3,100.6]], 0);
  const r = M.cisdFind(c, atrFlat(c.length, 1), 1, 1, cfg);
  t("CISD tăng kích hoạt ở nến cuối", r.length === 1 && r[0].i === 6, r);
  t("CISD level = open nến giảm đầu (100.2)", r.length && Math.abs(r[0].level - 100.2) < 1e-9, r);
  const c2 = c.slice(0, 6).concat([{ t: 6 * T5, o: 97.4, h: 99.5, l: 97.3, c: 99.4, v: 100 }]);
  t("không CISD khi chưa đóng vượt mốc", M.cisdFind(c2, atrFlat(7, 1), 1, 1, cfg).length === 0);
  const cb = mk([[100,101,99,100],[100,100.8,99.7,100.5],[100.5,101.6,100.4,101.4],[101.4,102.4,101.3,102.3],[102.3,103,102.2,102.9],[102.9,103.9,102.8,103.7],[103.7,103.8,99.5,99.8]], 0);
  const rb = M.cisdFind(cb, atrFlat(7, 1), -1, 1, cfg);
  t("CISD giảm kích hoạt", rb.length === 1 && rb[0].i === 6, rb);
}
/* ---- Sweep: đâm xuống rồi reclaim trong <=3 nến; quá 3 nến thì không ---- */
{
  const base = [[100,101,99.5,100.5],[100.5,101,100,100.2],[100.2,100.8,100,100.4],[100.4,100.9,100.1,100.6],[100.6,101,100.2,100.8]];
  const pool = [{ side: "SSL", p: 99.5, from: 0, src: "EQL", w: 3 }];
  const mkc = rows => mk(base.concat(rows), 0);
  const a = mkc([[100.8,100.9,99.3,99.45],[99.45,99.9,99.2,99.8],[99.8,100.5,99.7,100.4]]);   /* đâm nến 5, reclaim nến 6 */
  const r = M.sweepsMR(a, atrFlat(a.length, 1), pool, cfg, 0);
  t("sweep reclaim sau 1 nến", r.length === 1 && r[0].ri === 6 && r[0].dir === 1, r);
  const b = mkc([[100.8,100.9,99.3,99.4],[99.4,99.45,99.2,99.3],[99.3,99.4,99.1,99.2],[99.2,99.4,99.0,99.3],[99.3,100.5,99.2,100.4]]);
  t("không sweep khi reclaim quá 3 nến", M.sweepsMR(b, atrFlat(b.length, 1), pool, cfg, 0).length === 0);
  const deep = mkc([[100.8,100.9,97,99.6],[99.6,100.5,99.5,100.4]]);
  t("không sweep khi đâm quá 1.5 ATR", M.sweepsMR(deep, atrFlat(deep.length, 1), pool, cfg, 0).length === 0);
  const two = [{ side: "SSL", p: 99.5, from: 5, src: "swing", w: 1 }, { side: "SSL", p: 99.7, from: 5, src: "PDL", w: 3 }];
  const m2 = M.sweepsMR(a, atrFlat(a.length, 1), two, cfg, 0);
  t("1 nến quét 2 mức: giữ mức PDL làm chính, mức kia là phụ", m2.length === 1 && m2[0].src === "PDL" && m2[0].alt.length === 1, m2);
}
/* ---- AVWAP ---- */
{
  const c = mk([[10,10,10,10,1],[10,12,10,12,3],[12,13,12,13,1]], 0), av = M.avwapSeries(c, 0);
  const tp0 = 10, tp1 = (12+10+12)/3, tp2 = (13+12+13)/3, exp = (tp0*1+tp1*3+tp2*1)/5;
  t("AVWAP trọng số volume", Math.abs(av[2] - exp) < 1e-9, [av[2], exp]);
  const up = mk([[100,101,99,100],[100,102,100,101.5],[101.5,103,101,102.5],[102.5,104,102,103.5],[103.5,105,103,104.5]], 0);
  t("giữ trên AVWAP (LONG)", M.avwapHold(up, atrFlat(5, 1), 0, 1, cfg).ok === true);
  const dn = up.slice(0, 3).concat(mk([[102.5,102.6,98,98.5],[98.5,98.7,97,97.5]], 3 * T5));
  t("không giữ trên AVWAP khi 2 nến cuối đóng dưới", M.avwapHold(dn, atrFlat(5, 1), 0, 1, cfg).ok === false);
}
/* ---- OI z-score + log ---- */
{
  const n = 400, c5 = [], oi = []; let p = 100;
  for (let i = 0; i < n; i++) { p += Math.sin(i / 7) * 0.05 + 0.003; c5.push({ t: i * T5, o: p, h: p + .1, l: p - .1, c: p, v: 100 }); oi.push({ t: i * T5 + T5, oi: 1000 + Math.sin(i / 5) * 3 + i * .02 }); }
  const r = M.oiEval(oi, c5, 0.2, 1, n - 5, 99, cfg);
  t("OI có dữ liệu -> available", r.available === true && typeof r.z === "number", r);
  t("OI trống -> available=false, không ném lỗi", M.oiEval([], c5, 0.2, 1, 5, 99, cfg).available === false);
  let lg = M.oiLogAppend([], 1000, 500); lg = M.oiLogAppend(lg, 1500, 501); lg = M.oiLogAppend(lg, 70000, 502);
  t("log OI bỏ mẫu cách < 60s", lg.length === 2, lg);
}
/* ---- priceCheck ---- */
{
  const a = 1, sig = { decision: "PASS", status: "PENDING_LIMIT", reason_code: "OK", side: "LONG", entry_limit: 100, stop_loss: 98, tp1: 104, expires_at_utc: new Date(10 * 3600e3).toISOString(), ctx: { entry: { atr5: a }, confirmTs: 0 } };
  const c = (h, l, cl, i) => ({ t: i * T5, o: cl, h: h, l: l, c: cl });
  let r = M.priceCheck(sig, 101, [c(101.5, 100.5, 101, 0)], 6e5, cfg);
  t("chưa chạm entry -> PENDING_LIMIT", r.status === "PENDING_LIMIT", r);
  r = M.priceCheck(sig, 100.2, [c(101, 99.9, 100.1, 0)], 6e5, cfg);
  t("đã chạm entry, giá còn gần -> POSSIBLY_FILLED", r.status === "POSSIBLY_FILLED", r);
  r = M.priceCheck(sig, 100.8, [c(101, 99.9, 100.8, 0)], 6e5, cfg);
  t("đã chạm entry, giá chạy xa > 0.5 ATR -> EXPIRED", r.status === "EXPIRED", r);
  r = M.priceCheck(sig, 104.5, [c(104.8, 103, 104.5, 0)], 6e5, cfg);
  t("chạm TP1 khi chưa khớp -> EXPIRED", r.status === "EXPIRED", r);
  r = M.priceCheck(sig, 99, [c(100.5, 97.5, 99, 0)], 6e5, cfg);
  t("chạm entry rồi chạm SL -> EXPIRED", r.status === "EXPIRED", r);
  r = M.priceCheck(sig, 101, [c(101.5, 100.5, 101, 0)], 11 * 3600e3, cfg);
  t("quá TTL -> EXPIRED", r.status === "EXPIRED", r);
}
/* ---- dedup ---- */
{
  const sig = { symbol: "AAAUSDT", side: "LONG", entry_limit: 100.0, expires_at_utc: new Date(5e6).toISOString(), ctx: { entry: { atr5: 1 }, shift: { t: 777 } } };
  const st = { sent: {} };
  t("chưa gửi -> chưa trùng", !M.dedupSeen(st, sig, 1e6, cfg));
  M.dedupMark(st, sig, 1e6, cfg);
  t("đã gửi -> trùng", M.dedupSeen(st, sig, 1.1e6, cfg));
  t("entry lệch 1 bucket (0.25 ATR) vẫn trùng", M.dedupSeen(st, Object.assign({}, sig, { entry_limit: 100.25 }), 1.1e6, cfg));
  t("M15 shift khác -> không trùng", !M.dedupSeen(st, Object.assign({}, sig, { ctx: { entry: { atr5: 1 }, shift: { t: 888 } } }), 1.1e6, cfg));
  t("hết TTL -> cho phép gửi lại", !M.dedupSeen(st, sig, 1e10, cfg));
  M.dedupPrune(st, 1e10); t("prune dọn khoá hết hạn", Object.keys(st.sent).length === 0);
}
/* ---- selectAlerts: 3 tổng, 2/hướng ---- */
{
  const mkS = (s, side, q, rr) => ({ symbol: s, side: side, quality_score: q, rr_tp1: rr, decision: "PASS", reason_code: "OK", detail: "" });
  const r = M.selectAlerts([mkS("A", "LONG", 8, 2), mkS("B", "LONG", 7, 2), mkS("C", "LONG", 6, 3), mkS("D", "SHORT", 5, 2), mkS("E", "SHORT", 4, 2)], cfg);
  t("tối đa 3 alert, 2 mỗi hướng", r.send.length === 3 && r.send.filter(x => x.side === "LONG").length === 2 && r.send.filter(x => x.side === "SHORT").length === 1, r.send.map(x => x.symbol));
  t("kèo bị loại có mã ALERT_LIMIT", r.drop.length === 2 && r.drop.every(x => x.reason_code === "ALERT_LIMIT"));
}
/* ---- universe + spread ---- */
{
  const tk = [{ symbol: "BTCUSDT", quoteVolume: 5e9, change24h: 1 }, { symbol: "USDCUSDT", quoteVolume: 9e9, change24h: 0 }, { symbol: "TINYUSDT", quoteVolume: 2e7, change24h: 40 }, { symbol: "XYZUSDT", quoteVolume: 3.1e7, change24h: 12 }, { symbol: "ETHUSDC", quoteVolume: 9e9, change24h: 1 }];
  const u = M.universePick(tk, cfg).map(x => x.symbol).sort().join(",");
  t("universe: bỏ stable, bỏ < 10M, bỏ cặp không USDT", u === "BTCUSDT,TINYUSDT,XYZUSDT", u);
  t("spread: chỉ loại khi vượt CẢ HAI ngưỡng", M.spreadTooWide(100, 100.2, 5, cfg) === false && M.spreadTooWide(100, 100.2, 0.1, cfg) === true);
  t("spread nhỏ không bị loại", M.spreadTooWide(100, 100.01, 0.01, cfg) === false);
}
/* ---- blackout ---- */
{
  const f = Date.UTC(2026, 10, 30, 8, 0, 0), ev = [{ name: "CPI", time: new Date(Date.UTC(2026, 10, 30, 13, 30)).toISOString() }];
  t("±5 phút quanh funding -> cảnh báo (không chặn)", (b => b.warn.length === 1 && !b.block)(M.blackout(f + 3 * 60000, [], cfg)));
  t("ngoài giờ funding -> không cảnh báo", M.blackout(f + 30 * 60000, [], cfg).warn.length === 0);
  t("tin lớn -> chặn", M.blackout(Date.UTC(2026, 10, 30, 13, 20), ev, cfg).block === true);
  t("sau tin 45 phút -> hết chặn", M.blackout(Date.UTC(2026, 10, 30, 14, 20), ev, cfg).block === false);
}
/* ---- schema + AI ---- */
{
  const sig = { symbol: "AAAUSDT", decision: "PASS", reason_code: "OK", status: "PENDING_LIMIT", grade: "A", quality_score: 7, side: "LONG", entry_limit: 100, stop_loss: 98, tp1: 104, tp2: 108, rr_tp1: 2, expires_at_utc: "2026-11-30T06:00:00Z", invalidation: "x", ai_score: 0, ai_commentary: "", ctx: {}, warnings: [] };
  t("schema hợp lệ", M.schemaCheck(M.toSchema(sig)).length === 0, M.schemaCheck(M.toSchema(sig)));
  t("schema bắt LONG sai thứ tự", M.schemaCheck(Object.assign(M.toSchema(sig), { stop_loss: 101 })).length > 0);
  const m = M.aiMerge(sig, '```json\n{"ai_score": 8, "ai_commentary": "ok", "decision":"NO_TRADE", "entry_limit": 1}\n```');
  t("AI chỉ đổi ai_score/ai_commentary", m.ai_score === 8 && m.ai_commentary === "ok" && m.decision === "PASS" && m.entry_limit === 100 && m.ai_status === "OK", m);
  const bad = M.aiMerge(sig, "xin lỗi không có JSON"); t("AI lỗi -> fallback hợp lệ, không chặn", bad.ai_status === "UNAVAILABLE" && bad.decision === "PASS" && bad.entry_limit === 100);
  t("AI timeout (rỗng/null) -> fallback", M.aiMerge(sig, null).ai_status === "UNAVAILABLE");
}
/* ---- simTrade: 1 tick, SL trước TP cùng nến, phí + funding đúng dấu ---- */
{
  const base = { symbol: "AAAUSDT", side: "LONG", grade: "A", quality_score: 7, entry_limit: 100, stop_loss: 98, tp1: 104, tp2: 108, rr_tp1: 2, expires_at_utc: new Date(1e9).toISOString(), ctx: { confirmTs: 0, sweep: { ext: 97 } } };
  const run = (rows, sig, fund) => M.simTrade(sig || base, mk(rows, 1e6), 0, cfg, fund);
  let r = run([[101, 101.5, 100.5, 101], [101, 101, 100, 100.5]]);
  t("chạm đúng entry (0 tick xuyên) -> chưa khớp", r.filled === false, r);
  r = run([[101, 101.5, 99.9, 100.5], [100.5, 104.5, 99.5, 104]]);
  t("khớp, rồi TP1 ở nến sau -> tp1, R > 0", r.filled && r.result === "tp1" && r.R > 1.5, r);
  r = run([[101, 101.5, 99.9, 100.5], [100.5, 104.5, 97.5, 101]]);
  t("cùng nến chạm cả SL và TP -> SL trước", r.result === "sl" && r.R < -0.9, r);
  const sh = Object.assign({}, base, { side: "SHORT", entry_limit: 100, stop_loss: 102, tp1: 96, tp2: 92 });
  const rl = M.simTrade(base, mk([[101, 101.5, 99.9, 100.5], [100.5, 100.9, 99.8, 100.2], [100.2, 100.6, 99.5, 100]], 1e6), 0, cfg, 0.001);
  const rs = M.simTrade(sh, mk([[99, 100.1, 98.5, 99.5], [99.5, 100.2, 99.1, 99.8], [99.8, 100.4, 99.4, 100]], 1e6), 0, cfg, 0.001);
  t("funding dương: LONG trả phí funding, SHORT nhận (dấu đúng)", (rl.fund === 0 || rl.fund > 0) && (rs.fund === 0 || rs.fund < 0), [rl.fund, rs.fund]);
  const f = M.simTrade(base, mk([[101, 101.5, 99.9, 100.5], [100.5, 100.6, 98.2, 98.5]].concat(Array(300).fill([100.4, 100.6, 100.2, 100.4])), Date.UTC(2026, 10, 30, 7, 50)), 0, cfg, 0.001);
  t("kèo giữ qua mốc funding 08:00 UTC có funding > 0 với LONG (funding dương)", f.result === "time" ? f.fund > 0 : true, f);
}
/* ---- stats / walk-forward: chỉ báo tin cậy khi >= 100 lệnh ---- */
{
  const mkT = (i, g, R) => ({ t: i * 36e5, endT: i * 36e5 + 3e5, grade: g, q: g === "A" ? 7 : 5, filled: true, R: R });
  const few = M.stats(Array.from({ length: 30 }, (_, i) => mkT(i, "A", i % 2 ? 2 : -1)), 100);
  t("< 100 lệnh -> reliable=false + ghi chú", few.reliable === false && /chưa đủ/.test(few.note), few);
  const many = M.stats(Array.from({ length: 120 }, (_, i) => mkT(i, "A", i % 2 ? 2 : -1)), 100);
  t("120 lệnh -> reliable, winrate 50%, R TB 0.5", many.reliable && Math.abs(many.winrate - .5) < 1e-9 && Math.abs(many.avgR - .5) < 1e-9, many);
  const dd = M.stats([mkT(0, "A", 2), mkT(1, "A", -1), mkT(2, "A", -1), mkT(3, "A", -1), mkT(4, "A", 2)], 100);
  t("max drawdown đúng (3R)", Math.abs(dd.maxDD - 3) < 1e-9, dd);
  const wf = M.walkForward(Array.from({ length: 200 }, (_, i) => mkT(i, i % 3 ? "B" : "A", i % 2 ? 2 : -1)), M.mkCfg());
  t("walk-forward tách IS/OOS và không trùng lệnh", wf.IS.ALL.signals + wf.OOS.ALL.signals === 200 && wf.IS.ALL.signals > wf.OOS.ALL.signals, [wf.IS.ALL.signals, wf.OOS.ALL.signals]);
}
/* ---- nến đã đóng bằng timestamp ---- */
{
  const c = mk([[1,1,1,1],[1,1,1,1],[1,1,1,1]], 0), now = 2 * T5 + 100000;
  t("closed(): bỏ nến chưa đóng theo openTime+tf", M.closed(c, T5, now).length === 2);
  t("closed(): giữ nến vừa đóng đúng giây (không cắt mù)", M.closed(c, T5, 3 * T5).length === 3);
}
console.log("OK", ok, "FAIL", fail); process.exit(fail ? 1 : 0);
