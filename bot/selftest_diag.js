"use strict";
/* Chạy từ bot/: INDEX_HTML=../index.exp.html node selftest_diag.js */
const assert = require("assert"), { loadLib } = require("./load.js"), { makeSet } = require("./synth.js"), D = require("./diag.js");
const S = loadLib(), M = S.MTF; let n = 0; const ok = (c, m) => { assert(c, m); n++; console.log("PASS: " + m); };
const sets = [3, 4, 5, 6, 7, 8, 9, 10].map(sd => makeSet("T" + sd + "USDT", 120, sd, 50 + sd * 7, Math.floor(Date.UTC(2026, 6, 1) / 3e5) * 3e5));
const cfg = M.mkCfg(M.PROFILES.loose), res = M.backtest(sets, M.PROFILES.loose, null), fl = res.trades.filter(t => t.filled);
ok(fl.length >= 1 && fl.every(t => t.exp && t.ext != null && t.tp2 != null), "lệnh khớp có đủ ext/exp/tp2 để mô phỏng lại (" + fl.length + " lệnh)");
const by = {}; sets.forEach(s => by[s.symbol] = s);
ok(fl.every(t => Math.abs(D.resim(M, cfg, t, by[t.symbol].m5, {}).R - t.R) < 1e-9), "mô phỏng lại KHÔNG đổi gì ⇒ ra đúng R gốc từng lệnh");
const nl = M.btNull(sets, M.PROFILES.loose, { per: 25, seed: 3, geoms: [{ riskPct: 0.8, rr: 2 }, { riskPct: 1.5, rr: 3 }], mode: "rand" });
ok(nl.length > 50 && nl.every(t => Math.abs(D.resim(M, cfg, t, by[t.symbol].m5, {}).R - t.R) < 1e-9), "đúng R gốc trên " + nl.length + " lệnh ngẫu nhiên (long+short, đủ loại kết cục)");
const v2 = D.variants(M, cfg, sets, nl); ok(v2.n === nl.length && v2.lines[0].indexOf("gốc") >= 0, "bảng biến thể chạy được trên mẫu lớn");
const v = D.variants(M, cfg, sets, res.trades);
ok(v.lines.length === D.VARIANTS.length && v.n === fl.length, "bảng biến thể đủ " + D.VARIANTS.length + " dòng");
const b = D.breakdown(nl); ok(b.some(l => /hướng/.test(l)) && b.some(l => /phiên/.test(l)) && b.length > 20, "bảng tách theo nhiều chiều");
const [dv, ho] = D.split(nl, 0.7); ok(dv.length + ho.length === nl.length && (!ho.length || dv[dv.length - 1].t <= ho[0].t), "chia dev/holdout theo thời gian, không trộn");
const day = 864e5, T0 = Date.UTC(2025, 0, 1), mkT = (i, src, risk, R) => ({ filled: true, t: T0 + i * 5 * day, swSrc: src, riskPct: risk, R: R });
const synth = []; for (let i = 0; i < 30; i++) { synth.push(mkT(i, "EQH", 1.5, i % 2 ? 1.5 : -1)); synth.push(mkT(i, "swing", 0.6, i % 2 ? -1 : -0.5)); }
const sg = D.segTest(synth, T0 + 20 * 5 * day); ok(sg.length >= 6 && sg.some(l => /ĐOẠN CŨ/.test(l)) && sg.some(l => /ỦNG HỘ/.test(l)), "segTest: chia đoạn cũ/mới và kết luận khi đủ mẫu");
const few = D.segTest(synth.slice(0, 6), T0 + 100 * day); ok(few.some(l => /chưa đủ mẫu/.test(l)), "segTest: ít lệnh → 'chưa đủ mẫu', không kết luận");
const gs = [{ symbol: "OKUSDT", m5: [{ t: 0 }, { t: 3e5 }, { t: 6e5 }] }, { symbol: "HOLEUSDT", m5: [{ t: 0 }, { t: 3e5 * 50 }] }];
ok(/HOLEUSDT/.test(D.gapWarn(gs)) && !/OKUSDT/.test(D.gapWarn(gs)), "gapWarn: cảnh báo đúng cặp thiếu nhiều nến");
console.log("OK " + n + " FAIL 0");
