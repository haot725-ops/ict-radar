"use strict";
/* Bot quét ICT đa khung (D1 -> H4 -> M15 -> M5) chạy trên GitHub Actions.
   Logic KHÔNG viết lại: nạp <script id="core"> + <script id="mtf"> từ index.html (một nguồn duy nhất).
   Dùng:  node bot/scan.js [--dry] [--mock] [--symbols BTCUSDT,ETHUSDT]
   Env:   TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, ANTHROPIC_API_KEY (tuỳ chọn), AI_MODEL, CACHE_DIR, SCAN_NOW (kiểm thử) */
const fs = require("fs");
const path = require("path");
const { loadLib } = require("./load.js");
const { Bitget, Mock } = require("./data.js");
const { drawSignal } = require("./chart.js");
const chart2 = require("./chart2.js");
const dc = require("./discord.js");
const tg = require("./telegram.js");
const trk = require("./track.js");
const pt = require("./pretouch.js");
const rec = require("./record.js");

const argv = process.argv.slice(2), has = f => argv.includes(f), val = f => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : null; };
const DRY = has("--dry") || process.env.DRY_RUN === "1", MOCK = has("--mock") || process.env.SCAN_MOCK === "1";
const ROOT = path.join(__dirname, ".."), CACHE = process.env.CACHE_DIR || path.join(ROOT, ".cache");
const NOW = process.env.SCAN_NOW ? Date.parse(process.env.SCAN_NOW) : Date.now();
const S = loadLib(process.env.INDEX_HTML), M = S.MTF, cfg = M.mkCfg(), TF = M.TFMS;
const LIM = { d1: 200, h4: 300, m15: 400, m5: 600 };
const log = (...a) => console.log(...a);

function readJson(f, dflt) { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) { return dflt; } }
function loadEvents() {
  const f = [process.env.EVENTS_FILE, path.join(ROOT, "events.json"), path.join(__dirname, "events.json")].filter(Boolean).find(p => fs.existsSync(p));
  if (!f) return [];
  const j = readJson(f, []), a = Array.isArray(j) ? j : (j && j.events) || [];
  return a.filter(e => e && e.time && isFinite(Date.parse(e.time)));
}
async function pool(items, n, fn) { const out = []; let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; try { out[k] = await fn(items[k], k); } catch (e) { out[k] = { error: e }; } } })); return out; }
async function callAI(sig) {
  const key = process.env.ANTHROPIC_API_KEY; if (!key || DRY && !process.env.AI_IN_DRY) return M.aiMerge(sig, null);
  const ac = new AbortController(), to = setTimeout(() => ac.abort(), 20000);
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", signal: ac.signal, headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: process.env.AI_MODEL || "claude-haiku-5-5", max_tokens: 400, messages: [{ role: "user", content: M.aiPrompt(sig) }] }) });
    const j = await r.json(); return M.aiMerge(sig, (j.content && j.content[0] && j.content[0].text) || "");
  } catch (e) { return M.aiMerge(sig, null); } finally { clearTimeout(to); }
}

(async function main() {
  const t0 = Date.now(); fs.mkdirSync(CACHE, { recursive: true });
  const stateF = path.join(CACHE, "state.json"), state = readJson(stateF, {}); state.sent = state.sent || {}; state.oi = state.oi || {};
  const src = MOCK ? new Mock(NOW, JSON.parse(process.env.MOCK_SPEC || "{}")) : new Bitget(CACHE, NOW);
  const events = loadEvents(), reasons = {}, bump = c => { reasons[c] = (reasons[c] || 0) + 1; };
  log("ICT scan · lõi " + S.__VER + " · " + new Date(NOW).toISOString() + (DRY ? " · DRY" : "") + (MOCK ? " · MOCK" : "") + " · sự kiện " + events.length);

  /* 1. Universe */
  const tickers = await src.tickers(), tmap = {}; tickers.forEach(t => { tmap[t.symbol] = t; });
  const symArg = val("--symbols") || (process.env.SCAN_SYMBOLS || "").trim();
  let picks = symArg ? symArg.split(",").map(x => x.trim().toUpperCase()).map(x => tmap[x]).filter(Boolean) : M.universePick(tickers, cfg);
  if (!picks.length) { log("Universe rỗng (volume < " + cfg.universe.minVol / 1e6 + "M USDT hoặc API lỗi)."); }
  const syms = picks.map(t => t.symbol); if (!syms.includes("BTCUSDT") && tmap.BTCUSDT) syms.unshift("BTCUSDT");
  syms.sort((a, b) => (a === "BTCUSDT" ? -1 : b === "BTCUSDT" ? 1 : 0));
  log("Universe: " + syms.length + " cặp");
  try { /* chỉ để GHI LOG, không đổi danh sách quét: liệt kê cặp và đánh dấu cặp RWA (cổ phiếu/hàng hoá token hoá) */
    const ct = await src.contracts(), rw = syms.filter(x => ct[x] && ct[x].isRwa);
    log("Danh sách quét: " + syms.join(",")); log("Trong đó RWA (không phải crypto thuần): " + (rw.length ? rw.length + " cặp — " + rw.join(",") : "không có"));
  } catch (e) { log("Không lấy được metadata RWA: " + e.message); }

  /* 2. Log OI live của Bitget (mỗi lần quét): chỉ để đối chiếu/backtest sau này và làm dự phòng, KHÔNG nối với OI của sàn khác */
  syms.forEach(s => { const t = tmap[s]; if (t && t.oi > 0) state.oi[s] = M.oiLogAppend(state.oi[s], NOW, t.oi, 700); });
  Object.keys(state.oi).forEach(s => { const l = state.oi[s]; if (!l.length || NOW - l[l.length - 1].t > 3 * 864e5) delete state.oi[s]; });

  /* 3. Phễu: D1 trước (dừng sớm), rồi H4/M15/M5 chỉ cho cặp qua D1 */
  const ev = new Map(), mcache = {};
  async function scanOne(sym, btcBias) {
    const d1raw = await src.candles(sym, "d1", LIM.d1), d1 = M.prep(M.closed(d1raw, TF.d1, NOW));
    if (d1.length >= cfg.universe.minD1) {
      const A1 = M.lean(d1, TF.d1, cfg.swing.d1), B1 = M.d1Bias(d1, A1, cfg);
      if (B1.code !== "OK") { const s = { symbol: sym, decision: "NO_TRADE", reason_code: B1.code, ctx: { d1: { bias: B1.bias } }, stage: "d1" }; return s; }
    }
    const [h4, m15, m5] = await Promise.all([src.candles(sym, "h4", LIM.h4), src.candles(sym, "m15", LIM.m15), src.candles(sym, "m5", LIM.m5)]);
    const m5Closed = M.prep(M.closed(m5, TF.m5, NOW));
    const t = tmap[sym] || {};
    const inp = { symbol: sym, nowMs: NOW, d1: d1raw, h4: h4, m15: m15, m5: m5, bid: t.bid, ask: t.ask, oi: null, events: events, btcBias: btcBias, cache: mcache };
    let sig = M.evaluate(inp, cfg);
    /* OI chỉ lấy cho cặp đã qua mọi cổng cứng (tiết kiệm request): lịch sử 5p từ OKX, không có thì dùng log live của Bitget */
    if (sig.stage === "pass" || sig.stage === "grade") {
      let oi = null, src2 = "", okxReason = "NO_SOURCE", bitgetReason = "NO_LOG";
      try {
        const candidate = src.oiSeries ? await src.oiSeries(sym, arr => { const v = M.oiValidate(arr, m5Closed, cfg); okxReason = v.reason; return v.valid; }) : null;
        const v = M.oiValidate(candidate, m5Closed, cfg); okxReason = v.reason;
        if (v.valid) { oi = candidate; src2 = "OKX"; }
      } catch (e) { okxReason = "FETCH_ERROR: " + (e && e.message || "unknown"); }
      if (!oi && state.oi[sym]) {
        const v = M.oiValidate(state.oi[sym], m5Closed, cfg); bitgetReason = v.reason;
        if (v.valid) { oi = state.oi[sym]; src2 = "Bitget log live"; }
      }
      if (oi) { inp.oi = oi; sig = M.evaluate(inp, cfg); sig.warnings = (sig.warnings || []).concat("OI: " + src2 + " (" + oi.length + " điểm)"); }
      else { bump("OI_UNAVAILABLE"); log("OI_UNAVAILABLE " + sym + " · OKX=" + okxReason + " · Bitget=" + bitgetReason); }
    }
    sig._m5 = m5Closed; sig._m15 = M.closed(m15, TF.m15, NOW); return sig;
  }
  const results = [];
  let btcBias = null;
  if (syms[0] === "BTCUSDT") { const b = await scanOne("BTCUSDT", null).catch(e => ({ error: e })); if (b.error) log("BTC lỗi: " + b.error.message); else { results.push(b); btcBias = b.ctx && b.ctx.d1 ? b.ctx.d1.bias : null; } }
  log("Bias BTC D1: " + (btcBias || "không rõ"));
  const rest = await pool(syms.filter(s => s !== "BTCUSDT"), 4, s => scanOne(s, btcBias));
  rest.forEach((r, i) => { if (r && r.error) { bump("FETCH_ERROR"); log("Lỗi " + r.error.message); } else if (r) results.push(r); });

  /* 3b. Sổ theo dõi kết quả các kèo đã gửi (forward test) */
  try { await trk.update(state, src, M, cfg, NOW, tg, DRY ? null : process.env.TELEGRAM_BOT_TOKEN, DRY ? null : process.env.TELEGRAM_CHAT_ID, log); } catch (e) { log("Theo dõi lỗi: " + e.message); }

  /* 4. Kiểm tra giá hiện tại, chống trùng, giới hạn alert */
  let cands = [];
  results.filter(r => r.decision === "PASS").forEach(sig => {
    const px = (tmap[sig.symbol] || {}).last, chk = M.priceCheck(sig, px, sig._m5, NOW, cfg);
    if (chk.status === "EXPIRED") { sig.decision = "NO_TRADE"; sig.reason_code = "EXPIRED"; sig.status = "EXPIRED"; sig.detail = chk.note; return; }
    sig.status = chk.status; if (chk.note) sig.warnings.push(chk.note);
    if (M.dedupSeen(state, sig, NOW, cfg)) { sig.decision = "NO_TRADE"; sig.reason_code = "DEDUP"; return; }
    cands.push(sig);
  });
  const sel = M.selectAlerts(cands, cfg); results.forEach(r => bump(r.reason_code));
  log("Kết quả: " + JSON.stringify(reasons));
  log("Đạt cổng + qua kiểm tra giá/trùng: " + cands.length + " · gửi: " + sel.send.length);

  /* 4b. Sổ "giấy": hồ sơ loose chỉ GHI NHẬN kèo để theo dõi kết quả, KHÔNG bao giờ gửi Telegram (PAPER_LOOSE=0 để tắt) */
  let paperNew = 0, ptNew = 0;
  if (process.env.PAPER_LOOSE !== "0") {
    try {
      const lcfg = M.mkCfg(M.PROFILES.loose); lcfg.score.minGrade = "C";
      await trk.update(state, src, M, lcfg, NOW, tg, null, null, log, "paper");
      /* PRE-TOUCH (chỉ sổ giấy, PRETOUCH=0 để tắt): cập nhật các mục đang mở bằng nến M15 đã đóng */
      const PTON = process.env.PRETOUCH !== "0";
      if (PTON) { try { const L = state.pretouch; if (L && L.open.length) { const ss = [...new Set(L.open.map(o => o.sym))], mm = {}; await pool(ss, 4, async s => { mm[s] = await src.candles(s, "m15", LIM.m15); }); pt.update(state, NOW, mm); } } catch (e) { log("PRE-TOUCH update lỗi: " + e.message); } }
      const pst = { sent: state.psent || {} };
      const lbias = async sym => { const d1 = M.prep(M.closed(await src.candles(sym, "d1", LIM.d1), TF.d1, NOW)); if (d1.length < lcfg.universe.minD1) return null; const B = M.d1Bias(d1, M.lean(d1, TF.d1, lcfg.swing.d1), lcfg); return { ok: B.code === "OK", bias: B.bias }; };
      const bb = syms.includes("BTCUSDT") ? await lbias("BTCUSDT").catch(() => null) : null, lbtc = bb ? bb.bias : null;
      const paperOne = async sym => {
        const lb = await lbias(sym); if (!lb || !lb.ok) return null;
        const [d1, h4, m15, m5] = await Promise.all([src.candles(sym, "d1", LIM.d1), src.candles(sym, "h4", LIM.h4), src.candles(sym, "m15", LIM.m15), src.candles(sym, "m5", LIM.m5)]);
        const t = tmap[sym] || {}, sg = M.evaluate({ symbol: sym, nowMs: NOW, d1: d1, h4: h4, m15: m15, m5: m5, bid: t.bid, ask: t.ask, oi: null, events: events, btcBias: sym === "BTCUSDT" ? null : lbtc, cache: {} }, lcfg);
        if (PTON && sg.decision !== "PASS" && sg.reason_code === "NO_SWEEP") { try { const px = t.last || (m5.length ? m5[m5.length - 1].c : 0); const e = pt.detect(M, lcfg, { sym: sym, side: sg.side, now: NOW, h4: h4, tfH4: TF.h4, price: px }); if (e && pt.add(state, e)) ptNew++; } catch (e) { bump("PRETOUCH_ERROR"); } }
        if (sg.decision !== "PASS") return null;
        const chk = M.priceCheck(sg, t.last, M.prep(M.closed(m5, TF.m5, NOW)), NOW, lcfg); if (chk.status === "EXPIRED") return null;
        if (M.dedupSeen(pst, sg, NOW, lcfg)) return null;
        /* một mã + một hướng chỉ có MỘT lệnh giấy đang mở (giống backtest). Khi quét dày, entry xê dịch nhẹ làm khoá dedup đổi bucket nên cùng một kèo bị ghi lặp nhiều lần */
        if (state.paper && state.paper.open.some(o => o.symbol === sg.symbol && o.side === sg.side)) { bump("PAPER_DUP_OPEN"); return null; }
        M.dedupMark(pst, sg, NOW, lcfg); trk.add(state, sg, NOW, "paper", S.__HASH); if (PTON) { try { pt.link(state, sg.symbol, sg.side, NOW); } catch (e) {} } return sg;
      };
      const pr = await pool(syms, 4, s => paperOne(s)); pr.forEach(r => { if (r && !r.error) { paperNew++; log("Sổ giấy (loose): ghi " + r.symbol + " " + r.side + " hạng " + r.grade); } else if (r && r.error) { bump("PAPER_ERROR"); log("PAPER_ERROR: " + String(r.error && r.error.message || r.error).slice(0, 160)); } });
      M.dedupPrune(pst, NOW); state.psent = pst.sent;
    } catch (e) { log("Sổ giấy lỗi: " + e.message); }
  }

  /* 5. AI chấm + Telegram */
  const token = process.env.TELEGRAM_BOT_TOKEN, chat = process.env.TELEGRAM_CHAT_ID, sent = [];
  for (const raw of sel.send) {
    const sig = await callAI(raw), errs = M.schemaCheck(M.toSchema(sig));
    if (errs.length) { log("Bỏ " + sig.symbol + ": schema sai " + errs.join("; ")); continue; }
    const text = tg.formatAlert(sig) + "\n\n<code>lõi " + S.__VER + " · " + S.__HASH + "</code>", png = drawSignal(sig, sig._m5, { avwap: M.avwapSeries(sig._m5, Math.max(0, sig._m5.findIndex(k => k.t >= (sig.ctx.sweep ? sig.ctx.sweep.t : 0)))) });
    /* ảnh mới 2 khung (M15 bối cảnh + M5 xác nhận); CHART=0 hoặc vẽ lỗi → dùng ảnh cũ */
    let imgs = []; if (process.env.CHART !== "0") { try { imgs = chart2.drawCharts(sig, { m15: sig._m15, m5: sig._m5 }, { M: M }); } catch (e) { imgs = []; } }
    if (DRY || !token || !chat) {
      const f = path.join(CACHE, "alert_" + sig.symbol + ".png"); fs.writeFileSync(f, png); imgs.forEach(im => fs.writeFileSync(path.join(CACHE, "alert_" + sig.symbol + "_" + im.name + ".png"), im.png));
      log("\n--- [" + (DRY ? "DRY" : "THIẾU TOKEN") + "] " + sig.symbol + " (ảnh: " + f + ") ---\n" + text.replace(/<[^>]+>/g, "") + "\n"); sent.push(sig); continue;
    }
    try {
      const cap = "<b>" + tg.esc(sig.symbol) + " · " + sig.side + " · Hạng " + sig.grade + "</b>";
      if (imgs.length === 2) { await tg.sendPhoto(token, chat, imgs[0].png, ""); await tg.sendPhoto(token, chat, imgs[1].png, text.length <= 1000 ? text : cap); if (text.length > 1000) await tg.sendMessage(token, chat, text); }
      else if (text.length <= 1000) await tg.sendPhoto(token, chat, png, text);
      else { await tg.sendPhoto(token, chat, png, cap); await tg.sendMessage(token, chat, text); }
      M.dedupMark(state, sig, NOW, cfg); trk.add(state, sig, NOW, null, S.__HASH); sent.push(sig); log("Đã gửi Telegram: " + sig.symbol);
      /* Discord (thêm, không bắt buộc): lỗi chỉ ghi log, không ảnh hưởng Telegram */
      if (dc.enabled(process.env.DISCORD_WEBHOOK_URL)) { try { await dc.send(process.env.DISCORD_WEBHOOK_URL, sig, text, imgs.length ? imgs : [{ name: "setup", png: png }]); log("Đã gửi Discord: " + sig.symbol); } catch (e) { log("Gửi Discord lỗi (" + sig.symbol + "): " + e.message); } }
    } catch (e) { log("Gửi Telegram lỗi (" + sig.symbol + "): " + e.message + " — sẽ thử lại lần quét sau"); }
  }
  M.dedupPrune(state, NOW);
  state.lastRun = NOW; fs.writeFileSync(stateF, JSON.stringify(state));
  if (state.track) { const st = trk.stats(state.track.done); log("Sổ kèo: đang mở " + state.track.open.length + " · " + trk.line(st)); }
  if (state.paper) { const st = trk.stats(state.paper.done); log("Sổ giấy (loose): đang mở " + state.paper.open.length + " · mới " + paperNew + " · " + trk.line(st)); }
  try { if (state.paper && state.paper.done.length) { log("THÀNH TÍCH sổ giấy (khoảng tin cậy Wilson 95%):"); rec.lines(state.paper.done).forEach(l => log("  " + l)); } if (state.track && state.track.done.length) { log("THÀNH TÍCH kèo đã gửi:"); rec.lines(state.track.done).forEach(l => log("  " + l)); } } catch (e) { log("Báo cáo thành tích lỗi: " + e.message); }
  if (state.pretouch) log("PRE-TOUCH: đang mở " + state.pretouch.open.length + " · mới " + ptNew + " · " + pt.line(pt.stats(state.pretouch.done)));
  const summary = { readiness: state.paper ? rec.readiness(state.paper.done) : null, pretouch: state.pretouch ? Object.assign({ open: state.pretouch.open.length, newThisRun: ptNew }, pt.stats(state.pretouch.done)) : null, paper: state.paper ? Object.assign({ open: state.paper.open.length, newThisRun: paperNew }, trk.stats(state.paper.done)) : null, at: new Date(NOW).toISOString(), ver: S.__VER, universe: syms.length, reasons: reasons, sent: sent.map(s => ({ symbol: s.symbol, side: s.side, grade: s.grade, q: s.quality_score, entry: s.entry_limit, status: s.status })), requests: src.reqs, cacheHits: src.hits, ms: Date.now() - t0 };
  fs.writeFileSync(path.join(CACHE, "last-scan.json"), JSON.stringify(summary, null, 1));
  if (process.env.GITHUB_STEP_SUMMARY) { try { fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, "### ICT scan\n```json\n" + JSON.stringify(summary, null, 1) + "\n```\n"); } catch (e) { } }
  log("Xong trong " + (Date.now() - t0) + "ms · request " + src.reqs + " · cache " + src.hits);
})().catch(e => { console.error("LỖI:", e && e.stack || e); process.exit(1); });
