#!/usr/bin/env node
/* Xuất sổ lệnh giấy (paper OOS) từ .cache/state.json ra ledger_export/ để tải về phân tích.
   Chỉ đọc; không ghi vào state, không gửi gì ra ngoài, không đụng secret. */
const fs = require("fs"), path = require("path");
const rec = require("./record");
const F = path.join(process.env.CACHE_DIR || ".cache", "state.json"), OUT = process.env.OUT_DIR || "ledger_export";
fs.mkdirSync(OUT, { recursive: true });
if (!fs.existsSync(F)) { console.log("Chưa có state.json trong cache (bot chưa chạy lần nào hoặc cache đã hết hạn)."); fs.writeFileSync(path.join(OUT, "README.txt"), "Không có state.json trong cache."); process.exit(0); }
const st = JSON.parse(fs.readFileSync(F, "utf8")), pick = k => st[k] ? { open: st[k].open || [], done: st[k].done || [] } : null;
const out = { exportedAt: new Date().toISOString(), paper: pick("paper"), track: pick("track"), pretouch: pick("pretouch") };
fs.writeFileSync(path.join(OUT, "ledger.json"), JSON.stringify(out, null, 1));
const cores = {}; ((out.paper && out.paper.done) || []).forEach(t => { const c = t.core || "không-có"; cores[c] = (cores[c] || 0) + 1; });
const lines = ["Sổ giấy: mở " + (out.paper ? out.paper.open.length : 0) + " · đã đóng " + (out.paper ? out.paper.done.length : 0), "Theo mã lõi: " + JSON.stringify(cores)];
try { if (out.paper && out.paper.done.length) rec.lines(out.paper.done).forEach(l => lines.push(l)); if (out.paper) lines.push("Mức sẵn sàng: " + JSON.stringify(rec.readiness(out.paper.done))); } catch (e) { lines.push("Báo cáo lỗi: " + e.message); }
fs.writeFileSync(path.join(OUT, "summary.txt"), lines.join("\n")); console.log(lines.join("\n"));
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, "### Sổ lệnh giấy\n```\n" + lines.join("\n") + "\n```\n");
