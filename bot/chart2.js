"use strict";
/* Biểu đồ kèo kiểu "Ice Glacier": nền sáng, nến tăng xanh navy, nến giảm xám xanh; vẽ SVG rồi đổi sang PNG.
   Ảnh 1 = M15 bối cảnh (sweep, POI H4, BOS/CHoCH/MSS, kịch bản). Ảnh 2 = M5 xác nhận (BOS/CHoCH/MSS, entry/SL/TP).
   Rasterize: ưu tiên @resvg/resvg-js (nếu đã cài), không có thì rsvg-convert (nếu có trên máy), không có nữa thì trả null
   để nơi gọi dùng lại bot/chart.js cũ (phông pixel). Không bao giờ ném lỗi ra ngoài. */
const fs = require("fs"), path = require("path"), cp = require("child_process");

const C = { bg: "#EAEFF1", card: "#F5F8F9", grid: "#D7DFE4", ink: "#12263A", mute: "#6B7A88", up: "#2E5A7D", dn: "#AEB9C2", dnWick: "#93A1AE",
  bos: "#5B7C99", choch: "#7B4FB5", sweep: "#C2831A", entry: "#12263A", sl: "#C2410C", tp: "#1F7A5C", poi: "#2E5A7D" };
/* bộ màu có sẵn; chọn bằng biến môi trường CHART_THEME hoặc opt.theme của drawCharts (mặc định "ice") */
const THEMES = {
  ice: null,
  midnight: { bg: "#0E1621", card: "#162231", grid: "#1E2C3D", ink: "#E6EDF5", mute: "#8798AB", up: "#2EC4A6", dn: "#E5566D", dnWick: "#E5566D", bos: "#6FA8DC", choch: "#B38CFF", sweep: "#F2B84B", entry: "#E6EDF5", sl: "#FF6B5B", tp: "#36D399", poi: "#2EC4A6" },
  paper: { bg: "#F3EEE4", card: "#FAF6EE", grid: "#E2D9C8", ink: "#2B2A28", mute: "#8A8171", up: "#2F6F5E", dn: "#C8795F", dnWick: "#B0664F", bos: "#7A6A4F", choch: "#8A4FA3", sweep: "#B7791F", entry: "#2B2A28", sl: "#B4372A", tp: "#2F6F5E", poi: "#2F6F5E" },
  graphite: { bg: "#15171A", card: "#1E2125", grid: "#2A2E33", ink: "#F1F2F4", mute: "#8E949B", up: "#F1F2F4", dn: "#5A6068", dnWick: "#7A8088", bos: "#9AA3AD", choch: "#C792EA", sweep: "#F0B429", entry: "#F1F2F4", sl: "#F26D5B", tp: "#5ED1A0", poi: "#9AA3AD" },
  neon: { bg: "#0A0D14", card: "#121724", grid: "#1A2133", ink: "#EAF2FF", mute: "#6F7C93", up: "#00E0A4", dn: "#FF3D71", dnWick: "#FF3D71", bos: "#4DA3FF", choch: "#C77DFF", sweep: "#FFD166", entry: "#EAF2FF", sl: "#FF3D71", tp: "#00E0A4", poi: "#4DA3FF" },
  classic: { bg: "#FFFFFF", card: "#F7F8FA", grid: "#EDEFF2", ink: "#131722", mute: "#787B86", up: "#089981", dn: "#F23645", dnWick: "#F23645", bos: "#5D6B98", choch: "#7E57C2", sweep: "#F5A623", entry: "#131722", sl: "#F23645", tp: "#089981", poi: "#2962FF" }
};
const ICE = Object.assign({}, C);
function setTheme(name) { Object.assign(C, ICE, THEMES[name] || {}); }
/* font: mỗi font có file tĩnh (Regular + đậm) trong bot/fonts; fw = hệ số bề rộng chữ để pill/ô không bị tràn */
const FONTS = {
  inter: { fr: "Inter, sans-serif", fb: "'Inter SemiBold', Inter, sans-serif", fw: 1, files: ["Inter-Regular.otf", "Inter-SemiBold.otf"], fam: "Inter" },
  vietnam: { fr: "'Be Vietnam Pro', sans-serif", fb: "'Be Vietnam Pro Bd', 'Be Vietnam Pro', sans-serif", fw: 1.07, files: ["BeVietnamPro-Regular.ttf", "BeVietnamPro-SemiBold.ttf"], fam: "Be Vietnam Pro" },
  manrope: { fr: "Manrope, sans-serif", fb: "'Manrope Bd', Manrope, sans-serif", fw: 1.03, files: ["Manrope-Regular.ttf", "Manrope-Bold.ttf"], fam: "Manrope" },
  jakarta: { fr: "'Plus Jakarta Sans', sans-serif", fb: "'Plus Jakarta Sans Bd', 'Plus Jakarta Sans', sans-serif", fw: 1.05, files: ["PlusJakartaSans-Regular.ttf", "PlusJakartaSans-Bold.ttf"], fam: "Plus Jakarta Sans" },
  grotesk: { fr: "'Space Grotesk', sans-serif", fb: "'Space Grotesk Bd', 'Space Grotesk', sans-serif", fw: 1.02, files: ["SpaceGrotesk-Regular.ttf", "SpaceGrotesk-Bold.ttf"], fam: "Space Grotesk" },
  mono: { fr: "'JetBrains Mono', monospace", fb: "'JetBrains Mono Bd', 'JetBrains Mono', monospace", fw: 1.12, files: ["JetBrainsMono-Regular.ttf", "JetBrainsMono-Bold.ttf"], fam: "JetBrains Mono" }
};
let FR = FONTS.inter.fr, FB = FONTS.inter.fb, FW = 1, FNT = "inter";
function setFont(name) { const f = FONTS[name] || FONTS.inter; FNT = FONTS[name] ? name : "inter"; FR = f.fr; FB = f.fb; FW = f.fw; }
const LAYOUTS = { classic: { hd: 96, ft: 112, pl: 0, pr: 0 }, side: { hd: 96, ft: 16, pl: 0, pr: 280 }, chain: { hd: 96, ft: 112, pl: 262, pr: 0 }, compact: { hd: 60, ft: 76, pl: 0, pr: 0 }, minimal: { hd: 60, ft: 36, pl: 0, pr: 0 }, chainc: { hd: 60, ft: 76, pl: 262, pr: 0 } };
const W = 1280, H = 760, ML = 28, MR = 28, AX = 96, HEAD = 96, FOOT = 112;

function fp(p) { const a = Math.abs(p); return a >= 1000 ? p.toFixed(1) : a >= 10 ? p.toFixed(2) : a >= 1 ? p.toFixed(3) : a >= 0.1 ? p.toFixed(4) : p.toFixed(6); }
const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const vnTime = ms => { const d = new Date(ms + 7 * 3600e3); return String(d.getUTCHours()).padStart(2, "0") + ":" + String(d.getUTCMinutes()).padStart(2, "0"); };
const vnDay = ms => { const d = new Date(ms + 7 * 3600e3); return String(d.getUTCDate()).padStart(2, "0") + "/" + String(d.getUTCMonth() + 1).padStart(2, "0"); };
const tw = (s, size, bold) => String(s).length * size * FW * (bold ? (size >= 20 ? 0.66 : 0.6) : 0.56);

function text(x, y, s, size, col, o) { o = o || {}; return '<text x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" font-family="' + (o.bold ? FB : FR) + '" font-size="' + size + '" fill="' + col + '"' + (o.anchor ? ' text-anchor="' + o.anchor + '"' : "") + (o.op ? ' opacity="' + o.op + '"' : "") + ">" + esc(s) + "</text>"; }
/* nhãn dạng viên thuốc; align: "l" (x là mép trái) | "r" (x là mép phải) | "c" */
/* chữ trên nền pill luôn đủ tương phản: nền sáng → chữ tối, nền tối → chữ sáng (chỉ đổi khi cặp màu truyền vào quá gần nhau) */
function lum(h) { const m = /^#([0-9a-f]{6})$/i.exec(h || ""); if (!m) return null; const v = parseInt(m[1], 16), ch = [v >> 16 & 255, v >> 8 & 255, v & 255].map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2]; }
function fixCol(fill, col) { const a = lum(fill), b = lum(col); if (a == null || b == null) return col; const hi = Math.max(a, b) + 0.05, lo = Math.min(a, b) + 0.05; if (hi / lo >= 3) return col; return a > 0.4 ? "#12161C" : "#FFFFFF"; }
function pill(x, y, s, fill, col, o) {
  o = o || {}; col = fixCol(fill, col); const size = o.size || 13, w = tw(s, size, true) + 16, h = size + 10, x0 = o.align === "r" ? x - w : o.align === "c" ? x - w / 2 : x;
  return '<rect x="' + x0.toFixed(1) + '" y="' + (y - h / 2).toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + h + '" rx="' + (h / 2) + '" fill="' + fill + '"' + (o.stroke ? ' stroke="' + o.stroke + '" stroke-width="1"' : "") + "/>" +
    text(x0 + w / 2, y + size * 0.36, s, size, col, { anchor: "middle", bold: true });
}
function line(x1, y1, x2, y2, col, w, dash, op) { return '<line x1="' + x1.toFixed(1) + '" y1="' + y1.toFixed(1) + '" x2="' + x2.toFixed(1) + '" y2="' + y2.toFixed(1) + '" stroke="' + col + '" stroke-width="' + w + '"' + (dash ? ' stroke-dasharray="' + dash + '"' : "") + (op ? ' opacity="' + op + '"' : "") + ' stroke-linecap="round"/>'; }

/* cấu trúc BOS/CHoCH/MSS từ lõi (nếu có M); trả mảng {kind,dir,i,from,p,q} trong hệ chỉ số của `bars` */
function analysis(M, bars, tfms, L) { try { const c = M.prep(bars.map(k => Object.assign({}, k))); return M.lean(c, tfms, L || 5); } catch (e) { return null; } }
function structEvents(M, bars, tfms, L) { const A = analysis(M, bars, tfms, L); return A ? (A.struct.ev || []).filter(e => !e.fail) : []; }
/* vùng còn hiệu lực trong cửa sổ: FVG / OB / IFVG / Breaker / Unicorn (lấy từ bộ phân tích của lõi) */
function zonesOf(A, start, N, price) {
  if (!A) return []; const out = [], nAll = start + N, add = (list, nm, endKey, kindOf) => (list || []).forEach(z => {
    const end = z[endKey]; if (end != null && end < nAll - 1) return; if (z.formed >= nAll) return;
    out.push({ name: kindOf ? kindOf(z) : nm, dir: z.dir, top: z.top, bottom: z.bottom, i0: Math.max(0, (z.i != null ? z.i : z.formed) - start), sc: z.sc || 1, mid: (z.top + z.bottom) / 2 });
  });
  add(A.fvgs, "FVG", "filled"); add(A.obs, "OB", "broken"); add(A.inv, "IFVG", "dead", z => z.kind === "BRK" ? "Breaker" : "IFVG"); add(A.uni, "Unicorn", "dead");
  out.forEach(z => { z.name = (z.dir === 1 ? "Bull " : "Bear ") + z.name; });
  return out.filter(z => z.i0 < N).sort((a, b) => Math.abs(a.mid - price) - Math.abs(b.mid - price)).slice(0, 5);
}

/* kind: "m15" | "m5"; opt: { M, nBars, tf } */
function svgSignal(sig, allBars, kind, opt) {
  opt = opt || {}; const ctx = sig.ctx || {}, isL = sig.side === "LONG", tfms = kind === "m15" ? 9e5 : 3e5, N = Math.min(opt.nBars || (kind === "m15" ? 96 : 100), allBars.length), start = allBars.length - N, bars = allBars.slice(start);
  const AN = opt.M ? analysis(opt.M, allBars, tfms, 5) : null, evAll = AN ? (AN.struct.ev || []).filter(e => !e.fail && e.i >= start + 2).map(e => Object.assign({}, e, { i: e.i - start, from: e.from - start })) : [];
  const ev = evAll.filter(e => e.q !== 0), zones = zonesOf(AN, start, N, bars[N - 1].c);
  const LY = LAYOUTS[opt.layout] ? opt.layout : "classic", G = LAYOUTS[LY], HD = G.hd, FT = G.ft, CL = ML + G.pl, CR = W - MR - AX - G.pr;
  const cw = CR - CL, top = HD + 14, bot = H - FT - 28, ph = bot - top, extra = 14, slot = cw / (N + extra), bw = Math.max(3, slot * 0.62);
  const X = i => CL + slot * (i + 0.5);
  const lv = [sig.entry_limit, sig.stop_loss, sig.tp1].filter(x => x > 0); if (kind === "m5" && sig.tp2 > 0) lv.push(sig.tp2);
  let lo = Math.min.apply(null, bars.map(b => b.l).concat(lv)), hi = Math.max.apply(null, bars.map(b => b.h).concat(lv));
  if (kind === "m15" && ctx.poi) { lo = Math.min(lo, ctx.poi.bottom); hi = Math.max(hi, ctx.poi.top); }
  if (ctx.sweep && kind === "m15") { lo = Math.min(lo, ctx.sweep.level, ctx.sweep.ext || ctx.sweep.level); hi = Math.max(hi, ctx.sweep.level, ctx.sweep.ext || ctx.sweep.level); }
  const pad = (hi - lo) * 0.07 || 1; lo -= pad; hi += pad; const Y = p => top + ph * (1 - (p - lo) / (hi - lo));
  const idxOf = t => Math.round((t - bars[0].t) / tfms), R = [];
  R.push('<rect width="' + W + '" height="' + H + '" fill="' + C.bg + '"/>');
  /* khung chart */
  R.push('<rect x="' + (CL - 8) + '" y="' + (HD - 4) + '" width="' + (CR + AX - CL + 16) + '" height="' + (bot - top + 46) + '" rx="18" fill="' + C.card + '"/>');
  const lvY = lv.map(Y); for (let k = 0; k <= 5; k++) { const p = lo + (hi - lo) * k / 5, y = Y(p); R.push(line(CL, y, CR, y, C.grid, 1, "2 5")); if (!lvY.some(v => Math.abs(v - y) < 15)) R.push(text(CR + 12, y + 4.5, fp(p), 13, C.mute)); }
  /* trục thời gian (giờ VN) */
  const step = kind === "m15" ? 12 : 12; let lastDay = "";
  bars.forEach((b, i) => { if (i % step !== 0 || i === 0) return; const d = vnDay(b.t); R.push(text(X(i), bot + 20, vnTime(b.t) + (d !== lastDay && lastDay !== "" ? " · " + d : ""), 12, C.mute, { anchor: "middle" })); lastDay = d; if (lastDay === "") lastDay = d; });
  /* vùng POI H4 (chỉ ở ảnh M15) */
  if (kind === "m15" && ctx.poi) { const y1 = Y(ctx.poi.top), y2 = Y(ctx.poi.bottom); R.push('<rect x="' + CL + '" y="' + y1.toFixed(1) + '" width="' + (CR - CL) + '" height="' + Math.max(3, y2 - y1).toFixed(1) + '" fill="' + C.poi + '" opacity="0.10"/>'); R.push(line(CL, y1, CR, y1, C.poi, 1, "", 0.35)); R.push(line(CL, y2, CR, y2, C.poi, 1, "", 0.35)); R.push(text(CL + 10, y1 + 17, "POI H4 · " + (ctx.poi.k || ""), 12.5, C.poi, { bold: true })); }
  /* FVG / OB / IFVG / Breaker / Unicorn: chữ nhật kéo từ lúc hình thành tới mép phải */
  zones.filter(z => z.mid > lo && z.mid < hi).forEach(z => { const y1 = Y(z.top), y2 = Y(z.bottom), x1 = X(z.i0), bull = z.dir === 1, col = bull ? C.up : "#6F7F8E", w = CR - x1, h = Math.max(3, y2 - y1);
    R.push('<rect x="' + x1.toFixed(1) + '" y="' + y1.toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + h.toFixed(1) + '" fill="' + col + '" opacity="' + (bull ? 0.16 : 0.14) + '"/>');
    R.push(line(x1, y1, CR, y1, col, 1, "", 0.45)); R.push(line(x1, y2, CR, y2, col, 1, "", 0.45)); R.push(text(x1 + 6, y1 + Math.min(14, h / 2 + 4), z.name, 11.5, col, { bold: true })); });
  /* vùng lãi/lỗ từ entry (ảnh M5) */
  const ex = X(N - 1);
  if (kind === "m5" && sig.entry_limit > 0) {
    if (sig.tp1 > 0) R.push('<rect x="' + ex.toFixed(1) + '" y="' + Math.min(Y(sig.entry_limit), Y(sig.tp1)).toFixed(1) + '" width="' + (CR - ex).toFixed(1) + '" height="' + Math.abs(Y(sig.tp1) - Y(sig.entry_limit)).toFixed(1) + '" fill="' + C.tp + '" opacity="0.12"/>');
    if (sig.stop_loss > 0) R.push('<rect x="' + ex.toFixed(1) + '" y="' + Math.min(Y(sig.entry_limit), Y(sig.stop_loss)).toFixed(1) + '" width="' + (CR - ex).toFixed(1) + '" height="' + Math.abs(Y(sig.stop_loss) - Y(sig.entry_limit)).toFixed(1) + '" fill="' + C.sl + '" opacity="0.10"/>');
  }
  /* nến */
  bars.forEach((b, i) => {
    const up = b.c >= b.o, fill = up ? C.up : C.dn, wick = up ? C.up : C.dnWick, x = X(i), y1 = Y(Math.max(b.o, b.c)), y2 = Y(Math.min(b.o, b.c));
    R.push(line(x, Y(b.h), x, Y(b.l), wick, 1.5)); R.push('<rect x="' + (x - bw / 2).toFixed(1) + '" y="' + y1.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(1.6, y2 - y1).toFixed(1) + '" rx="1" fill="' + fill + '"/>');
  });
  /* BOS / CHoCH / MSS từ cấu trúc của lõi */
  const shiftI = kind === "m15" && ctx.shift ? idxOf(ctx.shift.t) : -1, confI = kind === "m5" && ctx.confirm ? idxOf(ctx.confirm.t) : -1, marked = kind === "m15" ? shiftI : confI;
  ev.forEach(e => {
    if (e.from < -5 || e.i >= N) return; const isM = e.i === marked, col = isM || e.kind === "CHoCH" ? C.choch : C.bos, nm = isM ? "MSS" : e.kind, y = Y(e.p), x1 = X(Math.max(0, e.from)), x2 = X(e.i);
    R.push(line(x1, y, x2, y, col, isM ? 2 : 1.4, e.kind === "CHoCH" || isM ? "" : "6 4", isM ? 1 : 0.85));
    const above = e.dir === 1 ? false : true; R.push(pill((x1 + x2) / 2, y + (above ? -13 : 13), nm, isM ? col : C.card, isM ? "#FFFFFF" : col, { size: 11.5, align: "c", stroke: isM ? "" : col }));
  });
  if (marked >= 0 && marked < N && !ev.some(e => e.i === marked)) {
    const k = bars[marked], nm = kind === "m15" ? "MSS" : (ctx.confirm && ctx.confirm.kind) || "MSS", m = evAll.find(e => e.i === marked);
    let lvl, from;
    if (m) { lvl = m.p; from = Math.max(0, m.from); } else { /* suy ra: đỉnh (mua) / đáy (bán) của nhịp ngược ngay trước nến xác nhận */
      const s0 = Math.max(0, marked - 12); let j = marked - 1; from = s0; lvl = isL ? -Infinity : Infinity;
      for (let q = s0; q < marked; q++) { if (isL ? bars[q].h > lvl : bars[q].l < lvl) { lvl = isL ? bars[q].h : bars[q].l; from = q; } } if (!isFinite(lvl)) lvl = k.c;
    }
    R.push(line(X(from), Y(lvl), X(marked), Y(lvl), C.choch, 2)); R.push(pill((X(from) + X(marked)) / 2, Y(lvl) + (isL ? -13 : 13), nm, C.choch, "#FFFFFF", { size: 11.5, align: "c" }));
  }
  /* sweep */
  if (kind === "m15" && ctx.sweep) {
    const si = idxOf(ctx.sweep.t), y = Y(ctx.sweep.level), x1 = X(Math.max(0, si - 22)), x2 = X(Math.min(N - 1, si + 3)), nm = ctx.sweep.side === "BSL" || !isL ? "BSL" : "SSL";
    R.push(line(x1, y, x2, y, C.sweep, 1.6, "5 4")); R.push(pill(x1, y + (isL ? 16 : -16), "Quét " + nm + " · " + (ctx.sweep.src || "") + " " + fp(ctx.sweep.level), "#FFF4DF", C.sweep, { size: 12, align: "l", stroke: C.sweep }));
    if (si >= 0 && si < N) { const ex2 = ctx.sweep.ext || ctx.sweep.level; R.push('<circle cx="' + X(si).toFixed(1) + '" cy="' + Y(ex2).toFixed(1) + '" r="5.5" fill="' + C.card + '" stroke="' + C.sweep + '" stroke-width="2.2"/>'); }
  }
  /* kịch bản: quét → xác nhận → entry → TP1 */
  if (sig.entry_limit > 0 && sig.tp1 > 0) {
    const pts = []; if (kind === "m15" && ctx.sweep) { const si = idxOf(ctx.sweep.t); if (si >= 0 && si < N) pts.push([X(si), Y(ctx.sweep.ext || ctx.sweep.level)]); }
    if (marked >= 0 && marked < N && bars[marked]) pts.push([X(marked), Y(bars[marked].c)]); pts.push([ex, Y(sig.entry_limit)]);
    const ex2 = CR - 26; pts.push([ex2, Y(sig.tp1)]); const d = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" "), a = pts[pts.length - 1], b = pts[pts.length - 2], ang = Math.atan2(a[1] - b[1], a[0] - b[0]);
    R.push('<path d="' + d + '" fill="none" stroke="' + C.up + '" stroke-width="2.2" stroke-dasharray="3 6" stroke-linecap="round" stroke-linejoin="round" opacity="0.85"/>');
    R.push('<polygon points="' + [[0, 0], [-13, -6.5], [-13, 6.5]].map(q => (a[0] + q[0] * Math.cos(ang) - q[1] * Math.sin(ang)).toFixed(1) + "," + (a[1] + q[0] * Math.sin(ang) + q[1] * Math.cos(ang)).toFixed(1)).join(" ") + '" fill="' + C.up + '"/>');
  }
  /* mức giá: Entry / SL / TP */
  const lvl = (p, name, col, dash) => { if (!(p > 0)) return ""; const y = Y(p); return line(CL, y, CR, y, col, 1.6, dash, 0.9) + pill(CR + 6, y, name + " " + fp(p), col, "#FFFFFF", { size: 12.5 }); };
  R.push(lvl(sig.stop_loss, "SL", C.sl, "")); if (kind === "m5") R.push(lvl(sig.tp2, "TP2", C.tp, "3 5")); R.push(lvl(sig.tp1, "TP1", C.tp, "")); R.push(lvl(sig.entry_limit, "Entry", C.entry, "8 5"));
  /* tiêu đề + thông tin: tuỳ kiểu bố trí */
  const gradeCol = sig.grade === "A" ? "#B7791F" : C.mute, sideTxt = isL ? "MUA · LONG" : "BÁN · SHORT", tfTxt = kind === "m15" ? "M15 · Bối cảnh" : "M5 · Xác nhận", stTxt = sig.status === "POSSIBLY_FILLED" ? "Có thể đã khớp" : "Kèo chờ LIMIT", stCol = sig.status === "POSSIBLY_FILLED" ? C.sl : C.mute;
  const small = LY === "compact" || LY === "minimal" || LY === "chainc", ss = small ? 26 : 34, hy = small ? 38 : 52, py = small ? 30 : 42, ps = small ? 12.5 : 14;
  R.push(text(ML + 6, hy, sig.symbol, ss, C.ink, { bold: true })); const sx = ML + 6 + tw(sig.symbol, ss, true) + 16;
  R.push(pill(sx, py, sideTxt, isL ? C.up : "#6B7A88", "#FFFFFF", { size: ps })); const sw = tw(sideTxt, ps, true) + 16;
  R.push(pill(sx + sw + 10, py, "Hạng " + sig.grade + " · " + sig.quality_score + "/8", C.card, gradeCol, { size: ps, stroke: gradeCol }));
  if (small) R.push(text(W - MR - 6, 36, tfTxt + "  ·  " + stTxt, 15, C.ink, { bold: true, anchor: "end" }));
  else { R.push(text(W - MR - 6, 44, tfTxt, 18, C.ink, { bold: true, anchor: "end" })); R.push(text(W - MR - 6, 68, stTxt, 13, stCol, { anchor: "end" })); }
  const chips = [["ENTRY", fp(sig.entry_limit), C.entry], ["SL", fp(sig.stop_loss), C.sl], ["TP1", fp(sig.tp1), C.tp], ["TP2", sig.tp2 > 0 ? fp(sig.tp2) : "—", C.tp], ["R:R (TP1)", String(sig.rr_tp1), C.ink], ["HẾT HẠN", vnTime(Date.parse(sig.expires_at_utc)) + " VN", C.ink]];
  const d1 = ctx.d1 ? "D1 " + ctx.d1.bias + (ctx.d1.pct != null ? " (" + Math.round(ctx.d1.pct * 100) + "% range)" : "") : "", kz = ctx.kz ? "Killzone " + ctx.kz : "";
  const wrap = (s, n) => { const out = []; let cur = ""; String(s).split(" ").forEach(w => { if ((cur + " " + w).trim().length > n) { out.push(cur); cur = w; } else cur = (cur + " " + w).trim(); }); if (cur) out.push(cur); return out; };
  if (LY === "classic" || LY === "chain") {
    const cwid = (W - ML - MR - 5 * 12) / 6, fy = H - FT + 4;
    chips.forEach((c, i) => { const x = ML + i * (cwid + 12); R.push('<rect x="' + x.toFixed(1) + '" y="' + fy + '" width="' + cwid.toFixed(1) + '" height="64" rx="14" fill="' + C.card + '"/>'); R.push(text(x + 16, fy + 25, c[0], 12, C.mute, { bold: true })); R.push(text(x + 16, fy + 52, c[1], 22, c[2], { bold: true })); });
    R.push(text(ML + 6, H - 14, [d1, kz, "Huỷ nếu: " + (sig.invalidation || "")].filter(Boolean).join("   ·   ").slice(0, 150), 12.5, C.mute));
  } else if (LY === "compact" || LY === "chainc") {
    const cs = LY === "chainc" ? [chips[0], chips[1], chips[2], chips[4]] : chips, n = cs.length, cwid = (W - ML - MR - (n - 1) * 10) / n, fy = H - FT + 2;
    cs.forEach((c, i) => { const x = ML + i * (cwid + 10); R.push('<rect x="' + x.toFixed(1) + '" y="' + fy + '" width="' + cwid.toFixed(1) + '" height="38" rx="19" fill="' + C.card + '"/>'); R.push(text(x + 16, fy + 24.5, c[0], 11, C.mute, { bold: true })); R.push(text(x + cwid - 14, fy + 25, c[1], 16, c[2], { bold: true, anchor: "end" })); });
    R.push(text(ML + 6, H - 10, [LY === "chainc" ? "Hết hạn " + vnTime(Date.parse(sig.expires_at_utc)) + " VN" : "", LY === "chainc" && sig.tp2 > 0 ? "TP2 " + fp(sig.tp2) : "", d1, kz, "Huỷ nếu: " + (sig.invalidation || "")].filter(Boolean).join("   ·   ").slice(0, 160), 12, C.mute));
  } else if (LY === "minimal") {
    R.push(text(ML + 6, H - 12, ["R:R " + sig.rr_tp1, "hết hạn " + vnTime(Date.parse(sig.expires_at_utc)) + " VN", d1, kz, "Huỷ nếu: " + (sig.invalidation || "")].filter(Boolean).join("   ·   ").slice(0, 170), 12.5, C.mute));
  } else if (LY === "side") {
    const px = CR + AX + 22, pw = W - MR - px, py0 = HD - 4;
    chips.forEach((c, i) => { const y = py0 + i * 64; R.push('<rect x="' + px + '" y="' + y + '" width="' + pw + '" height="56" rx="14" fill="' + C.card + '"/>'); R.push(text(px + 16, y + 22, c[0], 12, C.mute, { bold: true })); R.push(text(px + pw - 16, y + 38, c[1], 22, c[2], { bold: true, anchor: "end" })); });
    let y = py0 + 6 * 64 + 14; [d1, kz].filter(Boolean).forEach(t => { R.push(text(px + 4, y, t, 13, C.ink)); y += 22; });
    y += 4; R.push(text(px + 4, y, "HUỶ NẾU", 11.5, C.mute, { bold: true })); y += 20; wrap(sig.invalidation || "", Math.floor(pw / (12.5 * 0.56 * FW))).slice(0, 4).forEach(t => { R.push(text(px + 4, y, t, 12.5, C.mute)); y += 18; });
  }
  if (LY === "chain" || LY === "chainc") {
    const px = ML, pw = G.pl - 14, py0 = HD - 4, ph0 = bot - top + 46, tick = (cx, cy) => '<circle cx="' + cx + '" cy="' + cy + '" r="11" fill="' + C.up + '"/><path d="M' + (cx - 5) + " " + cy + "l3.5 4 6.5 -8" + '" stroke="#FFFFFF" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>';
    R.push('<rect x="' + px + '" y="' + py0 + '" width="' + pw + '" height="' + ph0 + '" rx="18" fill="' + C.card + '"/>'); R.push(text(px + 20, py0 + 30, "CHUỖI ICT", 12, C.mute, { bold: true }));
    const steps = [["D1", "Thiên hướng", ctx.d1 ? ctx.d1.bias + (ctx.d1.pct != null ? " · " + Math.round(ctx.d1.pct * 100) + "% range" : "") : "—"], ["H4", "Vùng POI", ctx.poi ? ctx.poi.k + " " + fp(ctx.poi.bottom) + "–" + fp(ctx.poi.top) : "—"], ["M15", "Quét + dịch cấu trúc", (ctx.sweep ? (ctx.sweep.side || "") + " " + (ctx.sweep.src || "") : "") + (ctx.shift ? " → " + ctx.shift.kind : "")], ["M5", "Xác nhận vào lệnh", ctx.confirm ? ctx.confirm.kind + (ctx.entry && ctx.entry.zone ? " → " + ctx.entry.zone : "") : "—"]];
    const gap = Math.min(118, (ph0 - 120) / 3), y0 = py0 + 76;
    R.push(line(px + 31, y0, px + 31, y0 + gap * 3, C.grid, 2));
    steps.forEach((st, i) => { const y = y0 + i * gap; R.push(tick(px + 31, y)); R.push(text(px + 54, y - 2, st[0] + " · " + st[1], 12, C.mute, { bold: true })); wrap(st[2], Math.floor((pw - 66) / (14 * 0.56 * FW))).slice(0, 2).forEach((t, k) => R.push(text(px + 54, y + 19 + k * 18, t, 14, C.ink, { bold: true }))); });
    if (kz) R.push(text(px + 20, py0 + ph0 - 18, kz, 12.5, C.mute));
  }
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + " " + H + '">' + R.join("") + "</svg>";
}

const FONT_DIR = path.join(__dirname, "fonts");
function rasterize(svg) {
  try { const { Resvg } = require("@resvg/resvg-js"), FD = FONTS[FNT], files = FD.files.map(f => path.join(FONT_DIR, f)).filter(f => fs.existsSync(f));
    const r = new Resvg(svg, { fitTo: { mode: "width", value: W }, font: { fontFiles: files, loadSystemFonts: !files.length, defaultFontFamily: FD.fam } }); return Buffer.from(r.render().asPng());
  } catch (e) { /* thử rsvg-convert */ }
  try { return cp.execFileSync("rsvg-convert", ["-f", "png", "-w", String(W)], { input: svg, maxBuffer: 20 * 1024 * 1024, timeout: 20000 }); } catch (e) { return null; }
}
/* trả về [{ name, png }]; mảng rỗng nghĩa là không vẽ được → dùng chart.js cũ */
function drawCharts(sig, data, opt) {
  try {
    const out = []; opt = opt || {}; setTheme(opt.theme || process.env.CHART_THEME || "ice"); setFont(opt.font || process.env.CHART_FONT || "inter"); const lay = opt.layout || process.env.CHART_LAYOUT || "chainc";
    if (data.m15 && data.m15.length > 30) { const png = rasterize(svgSignal(sig, data.m15, "m15", { M: opt.M, layout: lay })); if (png) out.push({ name: "m15", png: png }); }
    if (data.m5 && data.m5.length > 30) { const png = rasterize(svgSignal(sig, data.m5, "m5", { M: opt.M, layout: lay })); if (png) out.push({ name: "m5", png: png }); }
    return out;
  } catch (e) { return []; }
}
module.exports = { THEMES, FONTS, LAYOUTS, setTheme, setFont, svgSignal, drawCharts, rasterize, structEvents, analysis, zonesOf };
