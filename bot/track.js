"use strict";
/* Sổ theo dõi kết quả kèo thật (forward test). Mỗi kèo đã gửi Telegram được ghi vào state.track; mỗi lượt quét kiểm tra nến M5 mới
   để biết: khớp limit chưa, chạm SL hay TP1, hết hạn chưa. Quy ước giống backtest: SL trước TP nếu cùng một nến; thoát toàn bộ ở TP1.
   R tính sau phí (vào maker, thoát taker; funding bỏ qua). Không dùng ở chế độ DRY. */
const MAXDONE = 500;
const iso = ms => new Date(ms).toISOString().replace(/\.\d+Z$/, "Z");

/* key: "track" = kèo thật đã gửi Telegram; "paper" = kèo loose chỉ ghi sổ để thử (không gửi) */
function add(state, sig, now, key, coreHash) {
  key = key || "track"; state[key] = state[key] || { open: [], done: [] };
  const risk = Math.abs(sig.entry_limit - sig.stop_loss); if (!(risk > 0)) return;
  state[key].open.push({ id: sig.symbol + "|" + sig.side + "|" + now, symbol: sig.symbol, side: sig.side, grade: sig.grade, q: sig.quality_score,
    src: sig.ctx && sig.ctx.sweep ? sig.ctx.sweep.src || null : null, entry: sig.entry_limit, sl: sig.stop_loss, tp1: sig.tp1, rr: sig.rr_tp1, sent: now, expires: Date.parse(sig.expires_at_utc) || now + 3600000, status: "PENDING", fillT: null, core: coreHash || null });
}

/* xử lý 1 kèo với các nến M5 ĐÃ ĐÓNG; trả về kết quả nếu đã xong, ngược lại null (đã cập nhật t.status/fillT) */
function step(t, m5, cfg, now) {
  const B = cfg.bt, d = t.side === "LONG" ? 1 : -1, risk = Math.abs(t.entry - t.sl), ms = 3e5;
  const fee = px => (t.entry * B.makerFee + px * B.takerFee) / risk;
  const done = (res, px, at, note) => ({ id: t.id, symbol: t.symbol, side: t.side, grade: t.grade, q: t.q, result: res, R: res === "UNFILLED" ? 0 : +((d * (px - t.entry)) / risk - fee(px)).toFixed(2), sent: t.sent, fillT: t.fillT, end: at, note: note || "", src: t.src || null, rr: t.rr, core: t.core || null, riskPct: risk > 0 && t.entry > 0 ? +(risk / t.entry * 100).toFixed(2) : null });
  let bars = 0;
  for (let i = 0; i < m5.length; i++) {
    const k = m5[i]; if (k.t + ms <= t.sent) continue;
    if (t.status === "PENDING") {
      if (k.t >= t.expires) return done("UNFILLED", t.entry, k.t, "hết hạn chưa khớp");
      const hitSL = d === 1 ? k.l <= t.sl : k.h >= t.sl, fill = d === 1 ? k.l <= t.entry : k.h >= t.entry;
      if (fill) { t.status = "OPEN"; t.fillT = k.t; if (hitSL) return done("SL", t.sl, k.t, "khớp và chạm SL cùng nến"); }
      else if (hitSL) return done("UNFILLED", t.entry, k.t, "giá chạm SL trước khi khớp");
      else continue;
    }
    if (t.status === "OPEN") {
      if (k.t < t.fillT) continue;
      bars++;
      const hitSL = d === 1 ? k.l <= t.sl : k.h >= t.sl, hitTP = d === 1 ? k.h >= t.tp1 : k.l <= t.tp1;
      if (k.t > t.fillT || true) { if (hitSL) return done("SL", t.sl, k.t); if (hitTP) return done("TP1", t.tp1, k.t); }
      if (bars >= B.maxHoldBars) return done("TIMEOUT", k.c, k.t, "quá " + B.maxHoldBars + " nến M5");
    }
  }
  return null;
}

function stats(done) {
  const f = done.filter(x => x.result !== "UNFILLED"), w = f.filter(x => x.R > 0), sum = f.reduce((s, x) => s + x.R, 0);
  return { signals: done.length, filled: f.length, wins: w.length, winrate: f.length ? w.length / f.length : 0, sumR: +sum.toFixed(2), avgR: f.length ? +(sum / f.length).toFixed(2) : 0 };
}
function line(s) { return s.filled + " lệnh khớp / " + s.signals + " kèo · thắng " + s.wins + " (" + (s.winrate * 100).toFixed(0) + "%) · tổng " + s.sumR + "R · TB " + s.avgR + "R"; }

/* gọi mỗi lượt quét: lấy nến M5 cho các kèo đang mở, chốt kết quả, gửi Telegram (nếu có token) */
async function update(state, src, M, cfg, now, tg, token, chat, log, key) {
  key = key || "track"; const T = state[key]; if (!T || !T.open.length) return [];
  const out = [], keep = [], cache = {};
  for (const t of T.open) {
    let m5; try { m5 = cache[t.symbol] || (cache[t.symbol] = M.closed(await src.candles(t.symbol, "m5", 600), M.TFMS.m5, now)); } catch (e) { keep.push(t); log("Theo dõi: lỗi nến " + t.symbol + " " + e.message); continue; }
    const r = step(t, m5, cfg, now);
    if (r) { out.push(r); T.done.push(r); } else if (now > t.expires + 2 * 864e5) { /* bỏ kèo mất dữ liệu quá lâu */ } else keep.push(t);
  }
  T.open = keep; if (T.done.length > MAXDONE) T.done = T.done.slice(-MAXDONE);
  for (const r of out) {
    const s = stats(T.done), msg = "<b>Kết quả kèo " + tg.esc(r.symbol) + " · " + r.side + " · Hạng " + r.grade + "</b>\n" +
      (r.result === "TP1" ? "✅ Chạm TP1" : r.result === "SL" ? "❌ Chạm SL" : r.result === "UNFILLED" ? "⚪ Không khớp (" + tg.esc(r.note) + ")" : "⏱ " + tg.esc(r.result + " " + r.note)) + (r.result === "UNFILLED" ? "" : " · " + r.R + "R") +
      "\nLũy kế: " + line(s) + "\n<i>Tính sau phí, bỏ qua funding. Chỉ để theo dõi, không phải lời khuyên.</i>";
    log((key === "paper" ? "Theo dõi (giấy/loose): " : "Theo dõi: ") + r.symbol + " " + r.result + " " + r.R + "R · lũy kế " + line(s));
    if (key === "track" && token && chat) { try { await tg.sendMessage(token, chat, msg); } catch (e) { log("Gửi kết quả lỗi: " + e.message); } }
  }
  return out;
}
module.exports = { add, step, update, stats, line };
