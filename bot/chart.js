"use strict";
/* Vẽ ảnh PNG biểu đồ nến M5 + Entry/SL/TP/POI/Sweep/AVWAP — thuần JS (zlib có sẵn của Node), không cần thư viện ngoài. */
const zlib = require("zlib");

/* font 5x7 (A-Z, 0-9, ký tự cơ bản) */
const G = {
  "0": ".###.|#...#|#..##|#.#.#|##..#|#...#|.###.", "1": "..#..|.##..|..#..|..#..|..#..|..#..|.###.", "2": ".###.|#...#|....#|...#.|..#..|.#...|#####", "3": ".###.|#...#|....#|..##.|....#|#...#|.###.",
  "4": "...#.|..##.|.#.#.|#..#.|#####|...#.|...#.", "5": "#####|#....|####.|....#|....#|#...#|.###.", "6": "..##.|.#...|#....|####.|#...#|#...#|.###.", "7": "#####|....#|...#.|..#..|.#...|.#...|.#...",
  "8": ".###.|#...#|#...#|.###.|#...#|#...#|.###.", "9": ".###.|#...#|#...#|.####|....#|...#.|.##..", ".": ".....|.....|.....|.....|.....|.##..|.##..", ":": ".....|.##..|.##..|.....|.##..|.##..|.....",
  "-": ".....|.....|.....|#####|.....|.....|.....", "%": "##..#|##..#|...#.|..#..|.#...|#..##|#..##", "/": "....#|....#|...#.|..#..|.#...|#....|#....", " ": ".....|.....|.....|.....|.....|.....|.....",
  "A": ".###.|#...#|#...#|#####|#...#|#...#|#...#", "B": "####.|#...#|#...#|####.|#...#|#...#|####.", "C": ".###.|#...#|#....|#....|#....|#...#|.###.", "D": "####.|#...#|#...#|#...#|#...#|#...#|####.",
  "E": "#####|#....|#....|####.|#....|#....|#####", "F": "#####|#....|#....|####.|#....|#....|#....", "G": ".###.|#...#|#....|#.###|#...#|#...#|.###.", "H": "#...#|#...#|#...#|#####|#...#|#...#|#...#",
  "I": ".###.|..#..|..#..|..#..|..#..|..#..|.###.", "J": "..###|...#.|...#.|...#.|...#.|#..#.|.##..", "K": "#...#|#..#.|#.#..|##...|#.#..|#..#.|#...#", "L": "#....|#....|#....|#....|#....|#....|#####",
  "M": "#...#|##.##|#.#.#|#.#.#|#...#|#...#|#...#", "N": "#...#|##..#|#.#.#|#..##|#...#|#...#|#...#", "O": ".###.|#...#|#...#|#...#|#...#|#...#|.###.", "P": "####.|#...#|#...#|####.|#....|#....|#....",
  "Q": ".###.|#...#|#...#|#...#|#.#.#|#..#.|.##.#", "R": "####.|#...#|#...#|####.|#.#..|#..#.|#...#", "S": ".####|#....|#....|.###.|....#|....#|####.", "T": "#####|..#..|..#..|..#..|..#..|..#..|..#..",
  "U": "#...#|#...#|#...#|#...#|#...#|#...#|.###.", "V": "#...#|#...#|#...#|#...#|#...#|.#.#.|..#..", "W": "#...#|#...#|#...#|#.#.#|#.#.#|##.##|#...#", "X": "#...#|#...#|.#.#.|..#..|.#.#.|#...#|#...#",
  "Y": "#...#|#...#|.#.#.|..#..|..#..|..#..|..#..", "Z": "#####|....#|...#.|..#..|.#...|#....|#####"
};
const GL = {}; Object.keys(G).forEach(k => { GL[k] = G[k].split("|"); });

function hex(c) { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
class Img {
  constructor(w, h, bg) { this.w = w; this.h = h; this.d = Buffer.alloc(w * h * 3); const b = hex(bg); for (let i = 0; i < w * h; i++) { this.d[i * 3] = b[0]; this.d[i * 3 + 1] = b[1]; this.d[i * 3 + 2] = b[2]; } }
  px(x, y, c, a) { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= this.w || y >= this.h) return; const o = (y * this.w + x) * 3, k = a == null ? 1 : a; this.d[o] = this.d[o] * (1 - k) + c[0] * k; this.d[o + 1] = this.d[o + 1] * (1 - k) + c[1] * k; this.d[o + 2] = this.d[o + 2] * (1 - k) + c[2] * k; }
  rect(x, y, w, h, col, a) { const c = hex(col), x0 = Math.round(x), y0 = Math.round(y), x1 = Math.round(x + w), y1 = Math.round(y + h); for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) this.px(i, j, c, a); }
  hline(x0, x1, y, col, a, dash) { const c = hex(col); for (let x = Math.round(x0); x <= Math.round(x1); x++) { if (dash && Math.floor(x / dash) % 2) continue; this.px(x, y, c, a); } }
  vline(x, y0, y1, col, a, dash) { const c = hex(col); for (let y = Math.round(y0); y <= Math.round(y1); y++) { if (dash && Math.floor(y / dash) % 2) continue; this.px(x, y, c, a); } }
  line(x0, y0, x1, y1, col, a) { const c = hex(col), n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))) || 1; for (let i = 0; i <= n; i++) this.px(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, c, a); }
  text(s, x, y, col, sc, bgCol) {
    sc = sc || 2; s = String(s).toUpperCase(); const wpx = s.length * 6 * sc;
    if (bgCol) this.rect(x - 2, y - 2, wpx + 3, 7 * sc + 4, bgCol, 0.92);
    const c = hex(col); let cx = x;
    for (const ch of s) { const g = GL[ch] || GL[" "]; for (let r = 0; r < 7; r++) for (let q = 0; q < 5; q++) if (g[r][q] === "#") for (let a = 0; a < sc; a++) for (let b = 0; b < sc; b++) this.px(cx + q * sc + a, y + r * sc + b, c, 1); cx += 6 * sc; }
    return wpx;
  }
  png() {
    const w = this.w, h = this.h, raw = Buffer.alloc((w * 3 + 1) * h);
    for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; this.d.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3); }
    const crcT = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
    const crc = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
    const chunk = (t, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(t), data]), cr = Buffer.alloc(4); cr.writeUInt32BE(crc(td)); return Buffer.concat([len, td, cr]); };
    const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ih), chunk("IDAT", zlib.deflateSync(raw, { level: 6 })), chunk("IEND", Buffer.alloc(0))]);
  }
}

function fmt(p) { const a = Math.abs(p); return a >= 1000 ? p.toFixed(1) : a >= 10 ? p.toFixed(2) : a >= 1 ? p.toFixed(3) : a >= 0.1 ? p.toFixed(4) : p.toFixed(6); }

/* sig: tín hiệu từ MTF.evaluate; m5: nến M5 đã đóng; av: mảng AVWAP (tuỳ chọn, cùng độ dài m5) */
function drawSignal(sig, m5, opt) {
  opt = opt || {}; const W = 960, H = 540, PL = 12, PR = 150, PT = 44, PB = 26, N = Math.min(110, m5.length), extra = 18;
  const bars = m5.slice(-N), ctx = sig.ctx || {}, img = new Img(W, H, "#0b0d12");
  const levels = [sig.entry_limit, sig.stop_loss, sig.tp1, sig.tp2].filter(x => x > 0);
  let lo = Math.min.apply(null, bars.map(b => b.l).concat(levels)), hi = Math.max.apply(null, bars.map(b => b.h).concat(levels));
  if (ctx.poi) { lo = Math.min(lo, ctx.poi.bottom); hi = Math.max(hi, ctx.poi.top); }
  const pad = (hi - lo) * 0.06; lo -= pad; hi += pad;
  const pw = W - PL - PR, ph = H - PT - PB, slot = pw / (N + extra), bw = Math.max(2, Math.floor(slot * 0.68));
  const X = i => PL + slot * (i + 0.5), Y = p => PT + ph * (1 - (p - lo) / (hi - lo));
  for (let k = 0; k <= 6; k++) { const p = lo + (hi - lo) * k / 6, y = Y(p); img.hline(PL, W - PR, Math.round(y), "#ffffff", 0.06); img.text(fmt(p), W - PR + 6, Math.round(y) - 7, "#8a8f9c", 2); }
  const t0 = bars[0].t, idx = t => (t - t0) / 3e5;
  if (ctx.poi) { img.rect(PL, Y(ctx.poi.top), pw, Math.max(2, Y(ctx.poi.bottom) - Y(ctx.poi.top)), "#6f93a8", 0.14); img.text("POI H4 " + ctx.poi.k, PL + 6, Math.round(Y(ctx.poi.top)) + 4, "#9db8c8", 2); }
  const isL = sig.side === "LONG", entryX = X(N - 1);
  if (sig.tp1 > 0 && sig.entry_limit > 0) { img.rect(entryX, Math.min(Y(sig.entry_limit), Y(sig.tp1)), W - PR - entryX, Math.abs(Y(sig.tp1) - Y(sig.entry_limit)), "#089981", 0.16); img.rect(entryX, Math.min(Y(sig.entry_limit), Y(sig.stop_loss)), W - PR - entryX, Math.abs(Y(sig.stop_loss) - Y(sig.entry_limit)), "#F23645", 0.16); }
  bars.forEach((b, i) => {
    const up = b.c >= b.o, col = up ? "#089981" : "#F23645", x = Math.round(X(i)), yo = Y(b.o), yc = Y(b.c), top = Math.min(yo, yc), hgt = Math.max(1, Math.abs(yc - yo));
    img.vline(x, Math.round(Y(b.h)), Math.round(Y(b.l)), col, 1);
    img.rect(x - Math.floor(bw / 2), top, bw, hgt, col, 1);
  });
  /* sweep */
  if (ctx.sweep) { const y = Math.round(Y(ctx.sweep.level)); img.hline(PL, W - PR, y, "#e0b454", 0.9, 6); img.text("SWEEP " + (ctx.sweep.src || ""), W - PR - 150, y - 16, "#e0b454", 2); const si = idx(ctx.sweep.t); if (si >= -3) img.text("S", Math.round(X(Math.max(0, si * 3 / 3))), Math.round(Y(ctx.sweep.ext)) + (isL ? 8 : -22), "#e0b454", 2); }
  /* mốc thời gian M15 shift / M5 confirm */
  [[ctx.shift, "SHIFT", "#9d7bff"], [ctx.confirm, "CONF", "#4fc3f7"]].forEach(a => { if (!a[0]) return; const i = idx(a[0].t + (a[1] === "SHIFT" ? 9e5 : 3e5)) - 1; if (i < 0 || i >= N) return; const x = Math.round(X(i)); img.vline(x, PT, H - PB, a[2], 0.45, 5); img.text(a[1], x + 3, PT + (a[1] === "CONF" ? 22 : 2), a[2], 2); });
  /* AVWAP */
  if (opt.avwap) { let px = null, py = null; bars.forEach((b, i) => { const v = opt.avwap[m5.length - N + i]; if (v == null) { px = null; return; } const x = X(i), y = Y(v); if (px !== null) img.line(px, py, x, y, "#4fc3f7", 0.9); px = x; py = y; }); }
  /* Entry/SL/TP */
  const L = (p, col, name, dash) => { if (!(p > 0)) return; const y = Math.round(Y(p)); img.hline(PL, W - PR, y, col, 0.95, dash); img.text(name + " " + fmt(p), W - PR + 4, y - 7, "#0b0d12", 2, col); };
  L(sig.tp2, "#2bbf9e", "TP2", 4); L(sig.tp1, "#089981", "TP1"); L(sig.entry_limit, "#e8e8e8", "ENTRY", 7); L(sig.stop_loss, "#F23645", "SL");
  const gc = sig.grade === "A" ? "#e0b454" : "#8fb4c8";
  img.text(sig.symbol + " " + sig.side + " M5", PL + 4, 10, "#ffffff", 3);
  img.text("HANG " + sig.grade + " " + sig.quality_score + "/8   RR " + sig.rr_tp1, PL + 4 + (sig.symbol.length + sig.side.length + 6) * 18 + 14, 14, gc, 2);
  img.text(sig.status === "POSSIBLY_FILLED" ? "CO THE DA KHOP" : "LIMIT CHO", W - PR - 170, 14, sig.status === "POSSIBLY_FILLED" ? "#ffb74d" : "#9fd8c6", 2);
  img.text("HET HAN " + String(sig.expires_at_utc).slice(11, 16) + " UTC", PL + 4, H - 18, "#8a8f9c", 2);
  return img.png();
}
module.exports = { drawSignal, Img, fmt };
