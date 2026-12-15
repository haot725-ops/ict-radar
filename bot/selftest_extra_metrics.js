"use strict";
const assert = require("assert"), X = require("./extra_metrics.js"), { buildNullArtifact } = require("./backtest_artifact.js"); let n = 0; const ok = (c, m) => { assert(c, m); n++; console.log("PASS: " + m); };
const D = 864e5, d0 = Date.UTC(2026, 0, 1), tr = (day, R) => ({ filled: true, R, endT: d0 + day * D + 3600e3 });
const trades = [tr(1, 2), tr(2, -1), tr(3, -1), tr(4, -1), tr(35, 3), tr(36, -1), tr(70, 1), { filled: false, R: 0, endT: d0 }];
const m = X.extraMetrics(trades, []);
ok(m.filled === 7 && m.months === 3, "chỉ tính lệnh khớp; 3 tháng UTC có lệnh");
ok(m.monthlyR["2026-01"] === -1 && m.monthlyR["2026-02"] === 2 && m.monthlyR["2026-03"] === 1, "R theo tháng đúng");
ok(m.positiveMonths === 2 && Math.abs(m.pctPositiveMonths - 2 / 3) < 1e-9, "% tháng dương = 2/3");
ok(m.maxDrawdownR === 3 && m.drawdownFrom === "2026-01-02" && m.drawdownTo === "2026-01-05", "drawdown tối đa 3R (đỉnh +2 → đáy −1) đúng ngày");
ok(m.btcCorrelationDaily === null, "không có BTC → tương quan null (không bịa)");
const d1 = []; for (let i = 0; i < 90; i++) d1.push({ t: d0 + i * D, c: 100 + i + (i % 2 ? 3 : 0) });
const sets = [{ symbol: "BTCUSDT", d1 }], day = (k, R) => tr(k, R), t2 = []; for (let k = 2; k < 40; k++) { const up = d1[k].c / d1[k - 1].c - 1; t2.push(day(k, up > 0.01 ? 1 : -1)); }
const m2 = X.extraMetrics(t2, sets); ok(m2.btcCorrDays > 30 && m2.btcCorrelationDaily > 0.9, "R/ngày cùng chiều BTC → tương quan ~+1 (" + m2.btcCorrelationDaily + ")");
ok(X.corr([1, 1, 1], [1, 2, 3]) === null && X.corr([1, 2, 3, 4], [4, 3, 2, 1]) === -1, "corr: hằng số → null; ngược chiều = −1");
ok(X.lines(m).length === 5 && X.lines(X.extraMetrics([], [])).length === 1, "dòng báo cáo đủ; rỗng không lỗi");
ok(buildNullArtifact({ trades, sets: [], extraMetrics: m }).extraMetrics.filled === 7 && buildNullArtifact({}).extraMetrics === null, "artifact JSON mang extraMetrics; thiếu → null");
console.log("\nextra_metrics: " + n + " kiểm tra OK");
