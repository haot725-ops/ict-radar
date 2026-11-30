"use strict";
/* Telegram: sendPhoto (PNG) + sendMessage. Token/chat id lấy từ biến môi trường (GitHub Secrets). */
const BASE = process.env.TELEGRAM_API || "https://api.telegram.org";
const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
async function api(token, method, body, isForm) {
  const ac = new AbortController(), to = setTimeout(() => ac.abort(), 20000);
  try {
    const r = await fetch(BASE + "/bot" + token + "/" + method, { method: "POST", body: isForm ? body : JSON.stringify(body), headers: isForm ? undefined : { "Content-Type": "application/json" }, signal: ac.signal });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw new Error("Telegram " + method + " " + r.status + " " + (j.description || ""));
    return j;
  } finally { clearTimeout(to); }
}
async function sendMessage(token, chat, html) { return api(token, "sendMessage", { chat_id: chat, text: html, parse_mode: "HTML", disable_web_page_preview: true }); }
async function sendPhoto(token, chat, png, captionHtml) {
  const fd = new FormData(); fd.append("chat_id", String(chat)); fd.append("parse_mode", "HTML"); if (captionHtml) fd.append("caption", captionHtml);
  fd.append("photo", new Blob([png], { type: "image/png" }), "setup.png"); return api(token, "sendPhoto", fd, true);
}
const vn = iso => { const d = new Date(Date.parse(iso) + 7 * 3600e3); return String(d.getUTCHours()).padStart(2, "0") + ":" + String(d.getUTCMinutes()).padStart(2, "0"); };
function fp(p) { const a = Math.abs(p); return a >= 1000 ? p.toFixed(1) : a >= 10 ? p.toFixed(2) : a >= 1 ? p.toFixed(3) : a >= 0.1 ? p.toFixed(4) : p.toFixed(6); }

/* nội dung cảnh báo (tiếng Việt). Mọi con số do code chốt; AI chỉ thêm điểm + nhận xét. */
function formatAlert(s) {
  const c = s.ctx || {}, L = s.side === "LONG", pts = c.points || {}, nm = { fvgOb: "FVG trùng OB", keySweep: "Sweep mức quan trọng", avwap: "AVWAP", oi: "OI", killzone: "Killzone", btc: "Bias BTC", rr3: "RR ≥ 3", misc: "Hợp lưu phụ" };
  const got = Object.keys(pts).filter(k => pts[k] > 0).map(k => nm[k]), pen = Object.keys(pts).filter(k => pts[k] < 0).map(k => nm[k] + " (" + pts[k] + ")");
  const st = s.status === "POSSIBLY_FILLED" ? "⚠️ <b>CÓ THỂ ĐÃ KHỚP</b> (giá đã chạm/đi qua entry)" : "⏳ Kèo chờ LIMIT";
  const L1 = [
    (L ? "🟢" : "🔴") + " <b>" + esc(s.symbol) + " · " + (L ? "LONG" : "SHORT") + " · Hạng " + s.grade + " (" + s.quality_score + "/8)</b>", st, "",
    "Entry limit: <code>" + fp(s.entry_limit) + "</code> (" + esc((c.entry && c.entry.zone) || "") + " M5)",
    "SL: <code>" + fp(s.stop_loss) + "</code>", "TP1: <code>" + fp(s.tp1) + "</code> · TP2: <code>" + fp(s.tp2) + "</code>", "R:R (TP1): <b>" + s.rr_tp1 + "</b>",
    "Hết hạn: <b>" + vn(s.expires_at_utc) + "</b> (giờ VN)", "",
    "D1: " + esc(c.d1 ? c.d1.bias : "") + (c.d1 && c.d1.pct != null ? " (vị trí range " + Math.round(c.d1.pct * 100) + "%)" : ""),
    c.poi ? "POI H4: " + esc(c.poi.k) + " " + fp(c.poi.bottom) + "–" + fp(c.poi.top) : "",
    c.sweep ? "Sweep M15: " + esc(c.sweep.src) + " " + fp(c.sweep.level) + " → " + esc((c.shift && c.shift.kind) || "") + " M15 → " + esc((c.confirm && c.confirm.kind) || "") + " M5" : "",
    c.avwap && c.avwap.value ? "AVWAP M5: " + fp(c.avwap.value) + (c.avwap.ok ? " ✓ giữ vững" : " ✗") : "",
    c.oi ? "OI: " + (c.oi.available ? esc(c.oi.scenario) + " (z=" + c.oi.z + ")" : "không có dữ liệu") : "",
    c.kz ? "Killzone: " + esc(c.kz) : "",
    got.length ? "Điểm cộng: " + esc(got.join(", ")) : "", pen.length ? "Điểm trừ: " + esc(pen.join(", ")) : "",
    (s.warnings || []).length ? "⚠️ " + esc(s.warnings.join("; ")) : "", "",
    "❌ Huỷ nếu: " + esc(s.invalidation),
    s.ai_status === "OK" ? "\n🤖 AI " + s.ai_score + "/10: " + esc(s.ai_commentary) : "",
    "", "<b>Tầng 2 (30 giây trước khi đặt):</b> Liquidation Heatmap (cụm thanh lý phía TP chưa quét, phía SL không dày) và Footprint tại entry (hấp thụ / kẹt lệnh)."
  ];
  return L1.filter((x, i) => x !== "" || (i > 0 && L1[i - 1] !== "")).join("\n");
}
module.exports = { sendMessage, sendPhoto, formatAlert, esc };
