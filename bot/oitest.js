"use strict";
/* Test nguồn Open Interest từ IP của GitHub runner. Chỉ ĐỌC dữ liệu công khai, không gửi Telegram, không ghi state.
   Cách chạy: node bot/oitest.js [BTCUSDT,ETHUSDT]   (hoặc workflow "OI Test" trên tab Actions) */
const fs = require("fs");
const path = require("path");
const SYMS = (process.argv[2] || process.env.OI_SYMBOLS || "BTCUSDT,ETHUSDT").split(",").map(s => s.trim().toUpperCase()).filter(Boolean);
let OIC = { win: 6, zHist: 288, minPts: 60 };
try { const { loadLib } = require("./load.js"); const c = loadLib().MTF.CFG.oi; OIC = { win: c.win, zHist: c.zHist, minPts: c.minPts }; } catch (e) { }

async function get(url) {
  const t0 = Date.now(), ac = new AbortController(), to = setTimeout(() => ac.abort(), 12000);
  try {
    const r = await fetch(url, { signal: ac.signal, headers: { "User-Agent": "ict-radar-oitest", "Accept": "application/json" } });
    const txt = await r.text(); let j = null; try { j = JSON.parse(txt); } catch (e) { }
    return { status: r.status, ok: r.ok, j: j, body: txt.slice(0, 140).replace(/\s+/g, " "), ms: Date.now() - t0 };
  } catch (e) { return { status: 0, ok: false, j: null, body: (e.name === "AbortError" ? "timeout 12s" : e.message + (e.cause && e.cause.code ? " (" + e.cause.code + ")" : "") || String(e)).slice(0, 140), ms: Date.now() - t0 }; }
  finally { clearTimeout(to); }
}
const dashed = s => s.replace(/USDT$/, "") + "-USDT-SWAP", under = s => s.replace(/USDT$/, "") + "_USDT";

/* mỗi nguồn trả về { res, series:[{t,oi}] tăng dần } ; series rỗng nếu chỉ là ảnh chụp hiện tại */
const SOURCES = [
  { id: "Bitget snapshot", hist: false, run: async s => { const r = await get("https://api.bitget.com/api/v2/mix/market/open-interest?symbol=" + s + "&productType=USDT-FUTURES"); const l = r.j && r.j.data && r.j.data.openInterestList; const v = l && l[0] ? +l[0].size : null; return { r, snap: v != null ? { t: +(r.j.data.ts || Date.now()), oi: v } : null, series: [] }; } },
  { id: "Bitget ticker (đang dùng)", hist: false, run: async s => { const r = await get("https://api.bitget.com/api/v2/mix/market/ticker?symbol=" + s + "&productType=USDT-FUTURES"); const d = r.j && r.j.data && r.j.data[0]; return { r, snap: d && +d.holdingAmount > 0 ? { t: +d.ts || Date.now(), oi: +d.holdingAmount } : null, series: [] }; } },
  ...["5m", "15m"].map(p => ({ id: "Binance hist " + p, hist: true, run: async s => { const r = await get("https://fapi.binance.com/futures/data/openInterestHist?symbol=" + s + "&period=" + p + "&limit=500"); const a = Array.isArray(r.j) ? r.j : []; return { r, series: a.map(x => ({ t: +x.timestamp, oi: +x.sumOpenInterest })).sort((x, y) => x.t - y.t) }; } })),
  { id: "Binance snapshot", hist: false, run: async s => { const r = await get("https://fapi.binance.com/fapi/v1/openInterest?symbol=" + s); return { r, snap: r.j && r.j.openInterest ? { t: +r.j.time, oi: +r.j.openInterest } : null, series: [] }; } },
  { id: "Bybit hist 5min", hist: true, run: async s => { const r = await get("https://api.bybit.com/v5/market/open-interest?category=linear&symbol=" + s + "&intervalTime=5min&limit=200"); const a = r.j && r.j.result && r.j.result.list || []; return { r, series: a.map(x => ({ t: +x.timestamp, oi: +x.openInterest })).sort((x, y) => x.t - y.t) }; } },
  { id: "OKX hist 5m (3 trang)", hist: true, run: async s => {
      let all = [], end = "", r0 = null;
      for (let p = 0; p < 3; p++) {
        const r = await get("https://www.okx.com/api/v5/rubik/stat/contracts/open-interest-history?instId=" + dashed(s) + "&period=5m&limit=100" + (end ? "&end=" + end : "")); if (!r0) r0 = r;
        const a = r.j && Array.isArray(r.j.data) ? r.j.data : []; if (!a.length) { if (p) r0.body += " | trang " + (p + 1) + ": " + r.body; break; }
        const f = a.filter(x => !all.length || +x[0] < all[0].t).map(x => ({ t: +x[0], oi: +x[2] })).sort((x, y) => x.t - y.t); if (!f.length) break;
        all = f.concat(all); end = String(f[0].t); if (a.length < 100) break; await new Promise(z => setTimeout(z, 450));
      }
      return { r: r0, series: all };
    } },
  { id: "Gate hist 5m", hist: true, run: async s => { const r = await get("https://api.gateio.ws/api/v4/futures/usdt/contract_stats?contract=" + under(s) + "&interval=5m&limit=300"); const a = Array.isArray(r.j) ? r.j : []; return { r, series: a.map(x => ({ t: +x.time * 1000, oi: +x.open_interest })).sort((x, y) => x.t - y.t) }; } }
];

function analyze(series) {
  const n = series.length, o = { n: n, spacing: null, hours: null, last: null, age: null, z: null, dpct: null };
  if (!n) return o;
  const sp = []; for (let i = 1; i < n; i++) sp.push((series[i].t - series[i - 1].t) / 60000);
  sp.sort((a, b) => a - b); o.spacing = sp.length ? Math.round(sp[sp.length >> 1]) : null;
  o.hours = +((series[n - 1].t - series[0].t) / 3600000).toFixed(1); o.last = series[n - 1].oi; o.age = Math.round((Date.now() - series[n - 1].t) / 60000);
  const k = Math.max(1, Math.round(OIC.win * 5 / (o.spacing || 5))), d = [];
  for (let i = k; i < n; i++) if (series[i - k].oi > 0) d.push((series[i].oi / series[i - k].oi - 1) * 100);
  const h = d.slice(-OIC.zHist);
  if (h.length >= 20) { const m = h.reduce((a, b) => a + b, 0) / h.length, sd = Math.sqrt(h.reduce((a, b) => a + (b - m) * (b - m), 0) / h.length); o.dpct = +h[h.length - 1].toFixed(3); o.z = sd > 0 ? +((h[h.length - 1] - m) / sd).toFixed(2) : 0; }
  return o;
}

(async () => {
  const lines = [], rows = [];
  let geo = "?"; try { const r = await get("https://ipinfo.io/json"); if (r.j) geo = [r.j.country, r.j.region, r.j.org].filter(Boolean).join(" / "); } catch (e) { }
  for (const sym of SYMS) {
    for (const S of SOURCES) {
      let out; try { out = await S.run(sym); } catch (e) { out = { r: { status: 0, ok: false, body: String(e.message || e).slice(0, 100), ms: 0 }, series: [] }; }
      const a = analyze(out.series), r = out.r;
      let state = "FAIL", note = "";
      if (!r.ok) note = "HTTP " + r.status + " " + r.body;
      else if (S.hist) { state = a.n >= OIC.win + OIC.minPts ? "OK" : (a.n ? "ÍT" : "TRỐNG"); note = a.n ? "" : r.body; }
      else { state = out.snap ? "SNAP" : "TRỐNG"; if (!out.snap) note = r.body; }
      const usable = S.hist && state === "OK" && a.spacing != null && a.spacing <= 15 && a.age != null && a.age <= 20;
      rows.push({ sym, id: S.id, state, usable, a, snap: out.snap || null, status: r.status, ms: r.ms });
      let l = "[" + state + (usable ? "*" : "") + "] " + sym + " · " + S.id + " · HTTP " + r.status + " · " + r.ms + "ms";
      if (S.hist) l += " · " + a.n + " điểm" + (a.n ? " · bước " + a.spacing + "p · phủ " + a.hours + "h · mới nhất " + +a.last.toPrecision(8) + " (" + a.age + "p trước)" + (a.z != null ? " · ΔOI%(" + OIC.win + "×5p)=" + a.dpct + " z=" + a.z : "") : "");
      else if (out.snap) l += " · OI hiện tại " + out.snap.oi;
      if (note) l += " · " + note;
      lines.push(l);
    }
  }
  const good = rows.filter(r => r.usable), pref = ["Binance hist 5m", "Bybit hist 5min", "OKX hist 5m (3 trang)", "Gate hist 5m", "Binance hist 15m"];
  let best = null; for (const id of pref) { const g = good.find(r => r.id === id); if (g) { best = g; break; } }
  const snapOK = rows.some(r => r.id === "Bitget ticker (đang dùng)" && r.state === "SNAP");
  const verdict = best ? "ĐỀ XUẤT: dùng " + best.id + " để nạp sẵn lịch sử OI (" + best.a.n + " điểm, bước " + best.a.spacing + " phút), sau đó vẫn cộng thêm ảnh chụp Bitget mỗi lần quét."
    : snapOK ? "ĐỀ XUẤT: không có nguồn lịch sử dùng được từ IP này; giữ log live từ ticker Bitget (cần khoảng " + Math.ceil((OIC.win + OIC.minPts) * 5 / 60) + " giờ chạy liên tục mới đủ điểm tính z-score)."
    : "ĐỀ XUẤT: cả Bitget lẫn nguồn dự phòng đều lỗi từ IP này — gửi lại log để tui chọn hướng khác.";
  const block = ["===== KẾT QUẢ TEST OI =====", "Thời điểm: " + new Date().toISOString() + " · IP runner: " + geo + " · z-score: cửa sổ " + OIC.win + " nến M5, lịch sử " + OIC.zHist + " điểm, tối thiểu " + OIC.minPts, ...lines, "(* = đủ điều kiện nạp lịch sử: ≥" + (OIC.win + OIC.minPts) + " điểm, bước ≤15p, dữ liệu mới ≤20p)", verdict, "===== HẾT ====="].join("\n");
  console.log(block);
  if (process.env.GITHUB_STEP_SUMMARY) { try { fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, "```\n" + block + "\n```\n"); } catch (e) { } }
})();
