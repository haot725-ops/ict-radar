"use strict";
const assert = require("assert"), R = require("./record.js"); let n = 0; const ok = (c, m) => { assert(c, m); n++; console.log("PASS: " + m); };
const mk = (res, r, extra) => Object.assign({ result: res, R: r, grade: "B", side: "LONG", src: "swing" }, extra || {});
let w = R.wilson(5, 10); ok(w[0] > 0.23 && w[0] < 0.25 && w[1] > 0.75 && w[1] < 0.77, "Wilson 5/10 ≈ [0.24, 0.76]");
ok(R.wilson(0, 0)[0] === 0 && R.wilson(0, 0)[1] === 1, "Wilson 0 mẫu = [0,1] (không biết gì)");
ok(R.wilson(3, 3)[1] <= 1 && R.wilson(3, 3)[0] < 0.5, "3/3 thắng vẫn chưa đáng tin (cận dưới < 50%)");
const done = [mk("tp1", 2), mk("sl", -1), mk("sl", -1, { side: "SHORT", src: "EQH" }), mk("UNFILLED", 0), mk("tp1", 3, { grade: "A", src: "PDL" })];
const b = R.breakdown(done);
ok(b.all.n === 4 && b.all.wins === 2 && b.all.sumR === 3, "UNFILLED không tính vào lệnh khớp; tổng R đúng");
ok(b.grade.A.n === 1 && b.grade.B.n === 3 && b.side.SHORT.n === 1 && b.src.EQH.n === 1, "tách đúng theo hạng, hướng, nguồn sweep");
ok(R.label(5) === "mẫu quá ít" && R.label(50) === "chỉ là gợi ý" && R.label(100) === "đủ để cân nhắc", "nhãn độ tin cậy theo cỡ mẫu");
let r = R.readiness(done); ok(r.ok === false && r.checks[0].ok === false, "ít lệnh → CHƯA ĐẠT");
/* 60 lệnh: 30 thắng +2R, 30 thua -1R → +30R; bỏ 2 thắng lớn nhất vẫn dương */
const many = []; for (let i = 0; i < 30; i++) { many.push(mk("tp1", 2)); many.push(mk("sl", -1)); }
r = R.readiness(many); ok(r.ok === true && r.checks.length === 4, "mẫu đủ, lãi đều → ĐẠT cả 4 điều kiện");
/* phụ thuộc 2 lệnh may: 58 lệnh -0.3R, 2 lệnh +10R */
const lucky = []; for (let i = 0; i < 58; i++) lucky.push(mk("sl", -0.3)); lucky.push(mk("tp1", 10)); lucky.push(mk("tp1", 10));
r = R.readiness(lucky); ok(r.checks[1].ok === true && r.checks[3].ok === false && r.ok === false, "lãi nhờ 2 lệnh may → bị chặn ở điều kiện 'bỏ 2 lệnh thắng lớn nhất'");
ok(R.lines(many).length >= 3 && /ĐẠT/.test(R.lines(many).slice(-1)[0]) && /CHƯA/.test(R.lines(done).slice(-1)[0]), "dòng báo cáo có kết luận ngưỡng");
/* giả thuyết đặt trước */
const hy = []; for (let i = 0; i < 25; i++) { hy.push(mk("tp1", 1.5, { src: "EQH", riskPct: 1.4 })); hy.push(mk("sl", -1, { src: "EQL", riskPct: 1.2 })); hy.push(mk("sl", -1, { src: "swing", riskPct: 0.6 })); hy.push(mk("tp1", 0.2, { src: "swing", riskPct: 0.7 })); }
const h1 = R.hypo(hy); ok(h1.length === 2 && h1[0].status === "ủng hộ" && h1[1].status === "ủng hộ", "đủ 20 lệnh/nhóm và nhóm tốt hơn → ỦNG HỘ cả hai giả thuyết");
const h2 = R.hypo(done); ok(h2[0].status === "chưa đủ" && h2[1].status === "chưa đủ", "ít lệnh → 'chưa đủ', không kết luận");
const rev = []; for (let i = 0; i < 25; i++) { rev.push(mk("sl", -1, { src: "EQH", riskPct: 1.4 })); rev.push(mk("tp1", 2, { src: "swing", riskPct: 0.6 })); }
ok(R.hypo(rev)[0].status === "không ủng hộ", "nhóm không-swing kém hơn → KHÔNG ỦNG HỘ (bot không tự thiên vị giả thuyết)");
ok(R.lines(hy).some(l => /Giả thuyết đặt trước/.test(l)), "dòng báo cáo có phần giả thuyết");
ok(R.breakdown([mk("sl", -1, { src: null }), mk("sl", -1)]).swing.swing.n === 1, "kèo cũ thiếu src/riskPct không bị tính nhầm");
console.log("OK " + n + " FAIL 0");
