"use strict";
/* Chạy từ bot/: node selftest_pretouch.js (dùng index.html chính, không cần index.exp.html) */
const assert = require("assert");
const PT = require("./pretouch.js");
let ok = 0; const t = (n, c) => { assert(c, n); ok++; console.log("PASS: " + n); };
const H = 36e5, now = 1e12;

/* ---- ledger: add / dedup / update / link / stats (không cần dữ liệu thị trường) ---- */
const mk = (o) => Object.assign({ id: "X|LONG|OB|100|110", sym: "X", side: "LONG", t: now, zone: { k: "OB", top: 110, bottom: 100, sc: 3 }, kinds: ["OB"], price: 115, distAtr: 0.5, atr4: 10, inv: 97.5, exp: now + 24 * H, touched: false }, o || {});
const cand = (t, l, h, c) => ({ t: t, o: c, h: h, l: l, c: c, v: 1 });
let s = {};
t("add lần đầu ghi được", PT.add(s, mk()) === true && s.pretouch.open.length === 1);
t("add trùng id đang mở bị bỏ", PT.add(s, mk()) === false && s.pretouch.open.length === 1);

/* chạm POI rồi hết hạn → TOUCHED_NO_SIGNAL */
let m = { X: [cand(now, 108, 120, 112), cand(now + 9e5, 106, 113, 108)] };
PT.update(s, now + 3 * 9e5, m);
t("chạm POI (low ≤ top) nhưng chưa hết hạn: vẫn mở và touched = true", s.pretouch.open.length === 1 && s.pretouch.open[0].touched === true);
PT.update(s, now + 25 * H, m);
t("hết hạn sau khi chạm → TOUCHED_NO_SIGNAL", s.pretouch.open.length === 0 && s.pretouch.done[0].st === "TOUCHED_NO_SIGNAL");

/* không bao giờ tới POI → NOT_REACHED */
s = {}; PT.add(s, mk()); PT.update(s, now + 25 * H, { X: [cand(now, 112, 118, 115), cand(now + 9e5, 111, 117, 114)] });
t("hết hạn mà không chạm → NOT_REACHED", s.pretouch.done[0].st === "NOT_REACHED");

/* đóng nến dưới mép vô hiệu (LONG) → INVALID, kể cả khi chưa chạm */
s = {}; PT.add(s, mk()); PT.update(s, now + 5 * 9e5, { X: [cand(now, 96, 114, 96.5)] });
t("LONG: đóng nến dưới vùng vô hiệu → INVALID", s.pretouch.done[0].st === "INVALID");

/* SHORT đối xứng */
s = {}; PT.add(s, mk({ id: "Y|SHORT|OB|100|110", sym: "Y", side: "SHORT", inv: 112.5, zone: { k: "OB", top: 110, bottom: 100, sc: 3 }, price: 95 }));
PT.update(s, now + 3 * 9e5, { Y: [cand(now, 90, 101, 99)] });
t("SHORT: high ≥ bottom → chạm POI", s.pretouch.open[0].touched === true);
PT.update(s, now + 5 * 9e5, { Y: [cand(now, 90, 101, 99), cand(now + 9e5, 100, 115, 113)] });
t("SHORT: đóng trên vùng vô hiệu → INVALID", s.pretouch.done[0].st === "INVALID");

/* nến chưa đóng không được tính; nến trước lúc tạo không được tính */
s = {}; PT.add(s, mk());
PT.update(s, now + 10 * 6e4, { X: [cand(now - 9e5, 90, 99, 92), cand(now, 100, 120, 110)] });
t("nến chưa đóng / nến cũ trước lúc tạo bị bỏ qua", s.pretouch.open.length === 1 && s.pretouch.open[0].touched === false);

/* link: sổ giấy ghi kèo thật cho cùng cặp + hướng → TRIGGERED */
s = {}; PT.add(s, mk()); PT.add(s, mk({ id: "X|SHORT|OB|1|2", side: "SHORT" }));
t("link chốt TRIGGERED đúng cặp + hướng, giữ nguyên hướng khác", PT.link(s, "X", "LONG", now + H) === 1 && s.pretouch.done[0].st === "TRIGGERED" && s.pretouch.open.length === 1);
t("vừa kết thúc thì không ghi lại cùng id trong hạn", PT.add(s, mk({ t: now + 2 * H })) === false);

/* stats */
s = { pretouch: { open: [], done: [{ st: "TRIGGERED" }, { st: "TOUCHED_NO_SIGNAL" }, { st: "NOT_REACHED" }, { st: "INVALID" }] } };
const st = PT.stats(s.pretouch.done);
t("stats: n=4, ra kèo 25%, trong số chạm POI thì 50%", st.n === 4 && st.convRate === 0.25 && st.convOfTouched === 0.5);
t("stats rỗng không lỗi", PT.stats([]).convRate === null && /chưa có/.test(PT.line(PT.stats([]))));

/* ---- detect với core thật (index.html) ---- */
const { loadLib } = require("./load.js"), S = loadLib(), M = S.MTF, cfg = M.mkCfg(), TF = M.TFMS;
const { makeSet } = require("./synth.js");
const set = makeSet("TESTUSDT", 200, 7, 100, Math.floor(Date.now() / 3e5) * 3e5), nowMs = Date.now();
const last = set.m5.filter(k => k.t + 3e5 <= nowMs).pop();
let nZones = 0, found = 0;
["LONG", "SHORT"].forEach(side => {
  const e = PT.detect(M, cfg, { sym: "TESTUSDT", side: side, now: nowMs, h4: set.h4, tfH4: TF.h4, price: last.c });
  if (e) { found++; assert(e.zone && e.distAtr >= 0 && e.distAtr <= PT.P.atrH4 + 1e-9 && e.inv && e.exp > e.t, "trường hợp lệ"); }
});
t("detect chạy trên dữ liệu synth, không lỗi; nếu có điểm thì khoảng cách ≤ 1 ATR H4", found >= 0);
t("detect: hướng NONE hoặc giá không hợp lệ trả null", PT.detect(M, cfg, { sym: "T", side: "NONE", now: nowMs, h4: set.h4, tfH4: TF.h4, price: 100 }) === null && PT.detect(M, cfg, { sym: "T", side: "LONG", now: nowMs, h4: set.h4, tfH4: TF.h4, price: 0 }) === null);
console.log("OK " + ok + " FAIL 0");
