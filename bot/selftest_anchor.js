"use strict";
/* Kiểm thử sổ mức D1 + anchor (bản thử index.exp.html). Chạy: INDEX_HTML=index.exp.html node bot/selftest_anchor.js */
const assert = require("assert"); const { loadLib } = require("./load.js");
const M = loadLib().MTF; let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log("PASS:", m); };
ok(typeof M.d1Ledger === "function" && typeof M.anchorBias === "function", "bản thử có d1Ledger và anchorBias");
const D = 864e5, T0 = Date.UTC(2026, 0, 5), day = (i, o, h, l, c) => ({ t: T0 + i * D, o, h, l, c, v: 1 });
const cfg = o => M.mkCfg(o || { d1: { mode: "anchor" } }), A0 = { pd: { pct: 0.5 } };
/* 1. trạng thái open / swept / broken */
let dl = [day(0, 95, 100, 90, 96), day(1, 96, 98, 92, 97), day(2, 97, 101, 95, 99), day(3, 99, 104, 98, 103)];
let led = M.d1Ledger(dl, cfg(), 3); const hi = p => led.H.find(x => x.p === p);
ok(hi(100).state === "swept" && hi(100).sweptAt === 2 && hi(101).state === "open", "râu vượt nhưng đóng lại = swept; chưa ai chạm = open (tính tới nến 2)");
led = M.d1Ledger(dl, cfg(), 4);
ok(hi(100).state === "broken" && hi(100).brokenAt === 3 && hi(98).state === "broken" && hi(101).state === "broken", "nến đóng cửa vượt qua = broken");
/* 2. isSwing */
const sw = [day(0, 1, 5, 1, 2), day(1, 2, 6, 2, 3), day(2, 3, 9, 3, 4), day(3, 4, 6, 3, 4), day(4, 4, 5, 3, 4), day(5, 4, 5, 3, 4)];
led = M.d1Ledger(sw, cfg({ d1: { mode: "anchor", swingK: 2 } }), 6);
ok(led.H.find(x => x.i === 2).isSwing === true && led.H.find(x => x.i === 3).isSwing === false && led.H.find(x => x.i === 5).isSwing === false, "isSwing: đỉnh cao hơn 2 nến mỗi bên = true; nến cuối chưa đủ nến bên phải = false");
ok(led.H.length === 6 && led.L.length === 6, "không loại mức không-swing, mọi nến đều có mức");
/* 3. ví dụ của người dùng: nến 1 giảm, nến 2 phá PDL nến 1, nến 3 hồi chưa chạm PDH nến 1, nến 4 quét đỉnh nến 3 và đóng giảm */
const ex = [day(0, 100, 105, 98, 102), day(1, 110, 112, 100, 101), day(2, 101, 103, 92, 94), day(3, 94, 108, 93, 106), day(4, 106, 110, 102, 104)];
let r = M.anchorBias(ex, A0, cfg());
ok(r.code === "OK" && r.dir === -1 && r.level === 108, "nến 4 quét đỉnh nến 3 (108) rồi đóng dưới -> bias giảm");
ok(r.anchorHigh === 112, "anchor_high vẫn là PDH của nến 1 (112), không đổi sang đỉnh nến 3/4");
ok(r.anchorLow === 93 && r.target === 93, "mục tiêu = mức low còn open gần giá nhất (đáy nến 3 = 93); đáy nến 1 và nến 0 đã bị phá nên không dùng");
const lg = M.ledgerClean(M.d1Ledger(ex, cfg(), 5), 104, cfg());
ok(lg.L.some(x => x.p === 92 && x.state === "open") && !lg.L.some(x => x.p === 100 || x.p === 98), "đáy nến 2 (92) vẫn open trong sổ; đáy nến 0/1 (98, 100) đã broken nên bị dọn");
/* 4. chấp nhận giá, hai phía, không có gì */
r = M.anchorBias([day(0, 100, 105, 95, 100), day(1, 100, 110, 96, 104), day(2, 104, 115, 103, 114)], A0, cfg());
ok(r.code === "OK" && r.dir === 1 && r.level === 110, "đóng cửa trên mức high còn open (110) -> tiếp diễn tăng");
r = M.anchorBias([day(0, 100, 105, 95, 100), day(1, 100, 110, 96, 104), day(2, 104, 115, 103, 114)], A0, cfg({ d1: { mode: "anchor", pdhAccept: false } }));
ok(r.code === "D1_BIAS_NEUTRAL_OR_CONFLICT", "tắt pdhAccept: đóng vượt hẳn thì trung tính");
r = M.anchorBias([day(0, 100, 110, 90, 100), day(1, 100, 105, 95, 100), day(2, 100, 112, 88, 100)], A0, cfg());
ok(r.dir === 0 && r.code === "D1_BIAS_NEUTRAL_OR_CONFLICT", "quét cả high lẫn low rồi đóng lại -> trung tính");
r = M.anchorBias([day(0, 100, 110, 90, 100), day(1, 100, 105, 95, 100), day(2, 100, 104, 96, 100)], A0, cfg());
ok(r.dir === 0, "nến nằm trong các mức cũ -> trung tính");
r = M.anchorBias([day(0, 1, 2, 1, 1), day(1, 1, 2, 1, 1)], A0, cfg());
ok(r.code === "DATA_INSUFFICIENT", "thiếu nến -> DATA_INSUFFICIENT");
/* 5. chỉ xét swing */
r = M.anchorBias(ex, A0, cfg({ d1: { mode: "anchor", anchorSwingOnly: true } }));
ok(r.dir === 0, "anchorSwingOnly: đỉnh nến 3 chưa phải swing xác nhận nên không tính là sweep");
/* 6. dọn sổ */
const many = []; for (let i = 0; i < 40; i++) many.push(day(i, 100, 101 + (i % 7), 99 - (i % 5), 100));
const cl = M.ledgerClean(M.d1Ledger(many, cfg(), 40), 100, cfg());
ok(cl.H.length <= 12 && cl.L.length <= 12 && cl.H.every(x => x.age <= 30 && x.state !== "broken"), "tối đa 12 mức mỗi phía, bỏ mức broken và quá 30 nến");
const big = M.ledgerClean(M.d1Ledger(ex, cfg(), 5), 104, cfg());
ok(big.anchorHigh && big.H.indexOf(big.anchorHigh) >= 0, "mức anchor luôn nằm trong sổ sau khi dọn");
/* 7. mặc định và dispatcher */
ok(M.mkCfg().d1.mode === "struct" && M.PROFILES.anchor.d1.mode === "anchor", "mặc định vẫn là struct; có hồ sơ anchor");
const dd = M.mkCfg({ d1: { mode: "anchor" } }); ok(M.d1Bias(ex, A0, dd).mode === "anchor", "d1Bias điều phối sang anchorBias khi mode = anchor");
console.log("OK", n, "FAIL 0");
