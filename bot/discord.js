"use strict";
/* Discord webhook (gửi THÊM, không thay Telegram). URL lấy từ biến môi trường DISCORD_WEBHOOK_URL (GitHub Secret), tuyệt đối không ghi vào code/log. */
const plain = h => String(h || "").replace(/<[^>]+>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
function enabled(url) { return /^https:\/\/(discord(app)?\.com)\/api\/webhooks\/\d+\/[\w-]+/.test(url || ""); }
/* images: [{ name, png }]; trả về true nếu gửi được, ném lỗi (đã che URL) nếu thất bại */
async function send(url, sig, textHtml, images, fetchFn) {
  const f = fetchFn || fetch, fd = new FormData(), L = sig.side === "LONG";
  const body = plain(textHtml).slice(0, 3900), embeds = (images || []).slice(0, 2).map((im, i) => { const e = { image: { url: "attachment://" + im.name + ".png" }, color: L ? 0x2E5A7D : 0x6B7A88 }; if (i === 0) { e.title = sig.symbol + " · " + (L ? "MUA · LONG" : "BÁN · SHORT") + " · Hạng " + sig.grade; e.description = body; } return e; });
  if (!embeds.length) embeds.push({ title: sig.symbol + " · " + sig.side + " · Hạng " + sig.grade, description: body });
  fd.append("payload_json", JSON.stringify({ username: "ICT Radar", embeds: embeds, allowed_mentions: { parse: [] } }));
  (images || []).slice(0, 2).forEach((im, i) => fd.append("files[" + i + "]", new Blob([im.png], { type: "image/png" }), im.name + ".png"));
  const ac = new AbortController(), to = setTimeout(() => ac.abort(), 20000);
  try {
    const r = await f(url + (url.includes("?") ? "&" : "?") + "wait=false", { method: "POST", body: fd, signal: ac.signal });
    if (!r.ok) throw new Error("Discord webhook HTTP " + r.status);
    return true;
  } catch (e) { throw new Error(String(e && e.message || e).replace(/https?:\/\/\S+/g, "[url]")); } finally { clearTimeout(to); }
}
module.exports = { send, enabled, plain };
