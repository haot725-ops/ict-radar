"use strict";
/* Thành tích thật của sổ giấy / kèo đã gửi: chỉ THỐNG KÊ, không đổi công thức chấm hạng.
   Cho biết mỗi nhóm kèo (tổng, hạng, hướng, nguồn sweep) có bao nhiêu lệnh, winrate kèm khoảng tin cậy Wilson 95%, và tiến độ so với ngưỡng cần đạt trước khi cân nhắc tiền thật. */
const G = { minClosed: 50 };
function wilson(w, n) { if (!n) return [0, 1]; const z = 1.96, p = w / n, d = 1 + z * z / n, c = p + z * z / (2 * n), m = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)); return [Math.max(0, (c - m) / d), Math.min(1, (c + m) / d)]; }
function filled(done) { return (done || []).filter(x => x.result !== "UNFILLED"); }
function grp(fl) { const w = fl.filter(x => x.R > 0), sum = fl.reduce((s, x) => s + x.R, 0), ci = wilson(w.length, fl.length); return { n: fl.length, wins: w.length, win: fl.length ? w.length / fl.length : 0, lo: ci[0], hi: ci[1], sumR: +sum.toFixed(2), avgR: fl.length ? +(sum / fl.length).toFixed(2) : 0 }; }
function label(n) { return n < 30 ? "mẫu quá ít" : n < 100 ? "chỉ là gợi ý" : "đủ để cân nhắc"; }
function breakdown(done) {
  const fl = filled(done), by = (f) => { const o = {}; fl.forEach(x => { const k = f(x); if (k == null) return; (o[k] = o[k] || []).push(x); }); const r = {}; Object.keys(o).forEach(k => { r[k] = grp(o[k]); }); return r; };
  return { all: grp(fl), grade: by(x => x.grade), side: by(x => x.side), src: by(x => x.src),
    swing: by(x => x.src == null ? null : x.src === "swing" ? "swing" : "không-swing"), slb: by(x => x.riskPct == null ? null : x.riskPct < 1 ? "SL<1%" : "SL≥1%") };
}
/* ngưỡng cần đạt (đặt trước): đủ lệnh đóng; tổng R > 0; winrate >= mức hoà vốn theo RR thắng trung bình; vẫn dương khi bỏ 2 lệnh thắng lớn nhất */
function readiness(done) {
  const fl = filled(done), g = grp(fl), wins = fl.filter(x => x.R > 0).map(x => x.R).sort((a, b) => b - a), top2 = (wins[0] || 0) + (wins[1] || 0);
  const avgW = wins.length ? wins.reduce((s, x) => s + x, 0) / wins.length : 0, be = avgW > 0 ? 1 / (1 + avgW) : 1, noTop = +(g.sumR - top2).toFixed(2);
  const checks = [
    { k: "đủ " + G.minClosed + " lệnh đóng", ok: g.n >= G.minClosed, v: g.n + "/" + G.minClosed },
    { k: "tổng R > 0", ok: g.sumR > 0, v: g.sumR + "R" },
    { k: "winrate ≥ mức hoà vốn", ok: g.n > 0 && g.win >= be, v: (g.win * 100).toFixed(0) + "% vs " + (be * 100).toFixed(0) + "%" },
    { k: "vẫn dương khi bỏ 2 lệnh thắng lớn nhất", ok: g.n > 2 && noTop > 0, v: noTop + "R" }];
  return { n: g.n, checks: checks, ok: checks.every(c => c.ok), sumRNoTop2: noTop, breakeven: +be.toFixed(3) };
}
/* GIẢ THUYẾT ĐẶT TRƯỚC (07/12/2026, từ backtest 86 lệnh – chưa đủ tin, đây là phép thử tiến tới):
   H1: sweep nguồn swing kém hơn các nguồn còn lại (EQH/EQL/PDH/PDL);  H2: SL < 1% giá kém hơn SL ≥ 1%.
   Chỉ kết luận khi MỖI nhóm có ≥ 20 lệnh đóng. Ủng hộ = nhóm "tốt" có R trung bình > 0 và lớn hơn nhóm kia. KHÔNG tự đổi bot theo kết quả này. */
const HY_MIN = 20;
function hypo(done) {
  const b = breakdown(done), one = (g, good, bad, name) => {
    const a = g[good], c = g[bad], n1 = a ? a.n : 0, n2 = c ? c.n : 0;
    if (n1 < HY_MIN || n2 < HY_MIN) return { name: name, status: "chưa đủ", txt: name + ": chưa đủ mẫu (" + good + " " + n1 + "/" + HY_MIN + ", " + bad + " " + n2 + "/" + HY_MIN + ")" };
    const ok = a.avgR > 0 && a.avgR > c.avgR;
    return { name: name, status: ok ? "ủng hộ" : "không ủng hộ", txt: name + ": " + (ok ? "ỦNG HỘ" : "KHÔNG ỦNG HỘ") + " — " + good + " TB " + a.avgR + "R (" + n1 + ") vs " + bad + " TB " + c.avgR + "R (" + n2 + ")" };
  };
  return [one(b.swing, "không-swing", "swing", "H1 sweep không-swing tốt hơn swing"), one(b.slb, "SL≥1%", "SL<1%", "H2 SL từ 1% tốt hơn SL dưới 1%")];
}
const pc = x => (x * 100).toFixed(0) + "%";
function fmt(name, g) { return name + ": " + g.n + " lệnh · thắng " + pc(g.win) + " [" + pc(g.lo) + "–" + pc(g.hi) + "] · " + g.sumR + "R · TB " + g.avgR + "R (" + label(g.n) + ")"; }
function lines(done) {
  const b = breakdown(done), out = [fmt("TỔNG", b.all)];
  [["grade", "hạng"], ["side", "hướng"], ["src", "sweep"], ["swing", "nhóm"], ["slb", "khoảng cách"]].forEach(p => Object.keys(b[p[0]]).sort().forEach(k => { if (b[p[0]][k].n >= 3) out.push("  " + fmt(p[1] + " " + k, b[p[0]][k])); }));
  hypo(done).forEach(h => out.push("Giả thuyết đặt trước – " + h.txt));
  const r = readiness(done); out.push("Ngưỡng cân nhắc tiền thật: " + (r.ok ? "ĐẠT (vẫn nên bắt đầu vốn rất nhỏ)" : "CHƯA ĐẠT") + " — " + r.checks.map(c => (c.ok ? "✓ " : "✗ ") + c.k + " (" + c.v + ")").join("; "));
  return out;
}
module.exports = { wilson, grp, breakdown, readiness, hypo, lines, label, G };
