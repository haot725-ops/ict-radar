"use strict";
/* Nguồn dữ liệu: Bitget USDT-M futures (live) hoặc giả lập (--mock). Cache nến D1/H4 theo nến đóng. */
const fs = require("fs");
const path = require("path");
const TFMS = { d1: 864e5, h4: 144e5, m15: 9e5, m5: 3e5 };
const GRAN = { d1: "1D", h4: "4H", m15: "15m", m5: "5m" };
const BG = "https://api.bitget.com";
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* slow=true (chỉ dùng khi tải lịch sử cho backtest): gặp 429/403/5xx thì đợi lùi dần 1s,2s,4s... tối đa 20s rồi thử lại; mặc định (bot quét thật) giữ nguyên hành vi cũ */
async function jget(url, tries, slow) {
  let err;
  const base = +process.env.BT_RETRY_BASE_MS || 1000;
  for (let k = 0; k < (tries || 3); k++) {
    try {
      const ac = new AbortController(), to = setTimeout(() => ac.abort(), 15000);
      const r = await fetch(url, { signal: ac.signal, headers: { "User-Agent": "ict-radar-bot" } }); clearTimeout(to);
      if (r.status === 429 || r.status === 403 || r.status >= 500) { err = new Error("HTTP " + r.status + " " + url.replace(BG, "")); await sleep(slow ? Math.min(20000, base * Math.pow(2, k)) : 600 * (k + 1)); continue; }
      const j = await r.json();
      if (j.code && j.code !== "00000" && j.code !== "0") throw Object.assign(new Error(j.msg || j.code), { api: 1 });
      return j;
    } catch (e) { err = e; if (e.api) throw e; await sleep(500 * (k + 1)); }
  }
  throw err;
}
const rows = a => (a || []).map(k => ({ t: +k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5] })).sort((x, y) => x.t - y.t);

class Bitget {
  constructor(cacheDir, nowMs) { this.dir = cacheDir; this.now = nowMs; this.reqs = 0; this.hits = 0; fs.mkdirSync(path.join(cacheDir, "candles"), { recursive: true }); }
  async tickers() {
    const j = await jget(BG + "/api/v2/mix/market/tickers?productType=USDT-FUTURES"); this.reqs++;
    return (j.data || []).map(x => ({ symbol: x.symbol, last: +x.lastPr, bid: +x.bidPr, ask: +x.askPr, quoteVolume: +(x.usdtVolume || x.quoteVolume), change24h: (+x.change24h || 0) * 100, oi: +x.holdingAmount, fundingRate: +x.fundingRate }));
  }
  /* metadata hợp đồng: cờ isRwa=YES là cổ phiếu/hàng hoá/kim loại token hoá (không phải crypto thuần). Lỗi thì ném ra, KHÔNG đoán. */
  async contracts() {
    const j = await jget(BG + "/api/v2/mix/market/contracts?productType=USDT-FUTURES"); this.reqs++;
    if (!j || !Array.isArray(j.data) || !j.data.length) throw new Error("API contracts không trả dữ liệu");
    const o = {}; j.data.forEach(x => { o[x.symbol] = { isRwa: String(x.isRwa || "").toUpperCase() === "YES", type: x.symbolType || "" }; }); return o;
  }
  async oiSeries(sym, validate) { this.reqs++; return okxOI(sym, 3, validate); }
  /* lịch sử dài (backtest): lùi dần bằng endTime, 200 nến/lần (giới hạn của history-candles) */
  async history(sym, tf, count) {
    const ms = TFMS[tf]; let all = [], end = Math.floor(this.now / ms) * ms; const seen = new Set();
    while (all.length < count) {
      const j = await jget(BG + "/api/v2/mix/market/history-candles?symbol=" + sym + "&productType=USDT-FUTURES&granularity=" + GRAN[tf] + "&endTime=" + end + "&limit=200", 8, true); this.reqs++;
      const r = rows(j.data).filter(k => !seen.has(k.t)); if (!r.length) break;
      r.forEach(k => seen.add(k.t)); all = r.concat(all); end = r[0].t - 1;
      if (r.length < 5) break; await sleep(90);
    }
    return all.filter(k => k.t + ms <= this.now).slice(-count);
  }
  async candles(sym, tf, limit) {
    const ms = TFMS[tf], f = path.join(this.dir, "candles", sym + "_" + tf + ".json"), big = tf === "d1" || tf === "h4";
    if (big) {  /* khung lớn chỉ đổi khi có nến mới đóng */
      try {
        const c = JSON.parse(fs.readFileSync(f, "utf8")), last = c.rows[c.rows.length - 1];
        if (last && c.rows.length >= limit * 0.9 && this.now < last.t + 2 * ms) { this.hits++; return c.rows; }
      } catch (e) { }
    }
    const j = await jget(BG + "/api/v2/mix/market/candles?symbol=" + sym + "&productType=USDT-FUTURES&granularity=" + GRAN[tf] + "&limit=" + Math.min(limit, 1000)); this.reqs++;
    let r = rows(j.data);
    if (big) { r = r.filter(k => k.t + ms <= this.now); try { fs.writeFileSync(f, JSON.stringify({ rows: r })); } catch (e) { } }
    return r;
  }
}

/* OI lịch sử 5 phút từ OKX (Binance chặn IP Mỹ 451, Bybit chặn 403 — đã kiểm chứng từ runner). Mỗi cặp dùng MỘT nguồn duy nhất,
   không nối với OI của sàn khác (khác sàn thì khác mức OI, nối vào sẽ tạo bước nhảy giả trong ΔOI%). Trả null nếu không có. */
const OKX = "https://www.okx.com";
const MIN_VALID_OI_POINTS = 46; /* win=6 + minPts=40 */
async function okxOI(sym, pages, validate) {
  const base = sym.replace(/USDT$/, ""), bases = [base]; if (/^(1000|1M)/.test(base)) bases.push(base.replace(/^(1000|1M)/, ""));
  for (const b of bases) {
    const inst = b + "-USDT-SWAP"; let all = [], end = "";
    for (let p = 0; p < (pages || 3); p++) {
      let j; try { j = await jget(OKX + "/api/v5/rubik/stat/contracts/open-interest-history?instId=" + inst + "&period=5m&limit=100" + (end ? "&end=" + end : ""), 2); } catch (e) { break; }
      const d = j && j.code === "0" && Array.isArray(j.data) ? j.data : [];
      if (!d.length) break;
      const fresh = d.filter(x => !all.length || +x[0] < all[0].t).map(x => ({ t: +x[0], oi: +x[2] })).filter(x => x.oi > 0).sort((x, y) => x.t - y.t);
      if (!fresh.length) break;
      all = fresh.concat(all); end = String(fresh[0].t);
      if (d.length < 100) break;
      await sleep(450);
    }
    if (all.length >= MIN_VALID_OI_POINTS) {
      let valid = false;
      if (typeof validate === "function") { try { valid = !!validate(all); } catch (e) { valid = false; } }
      if (valid) return all;
    }
  }
  return null;
}

/* giả lập: dùng cùng giao diện, dữ liệu từ bot/synth.js (chỉ để kiểm thử, không phải giá thật) */
class Mock {
  constructor(nowMs, spec) { this.now = nowMs; this.reqs = 0; this.hits = 0; this.sets = {}; this.spec = spec; }
  _set(sym) {
    if (!this.sets[sym]) { const { makeSet } = require("./synth.js"), s = this.spec[sym]; this.sets[sym] = makeSet(sym, s.days || 240, s.seed, s.p0, s.end || Math.floor(this.now / 3e5) * 3e5); }
    return this.sets[sym];
  }
  async tickers() {
    return Object.keys(this.spec).map((sym, i) => { const m5 = this._set(sym).m5.filter(k => k.t < this.now), p = m5[m5.length - 1].c; return { symbol: sym, last: p, bid: p * 0.9999, ask: p * 1.0001, quoteVolume: 5e8 - i * 1e7, change24h: (i % 2 ? 1 : -1) * (2 + i), oi: 1e6 + i * 1000, fundingRate: 0.0001 }; });
  }
  async candles(sym, tf, limit) { return this._set(sym)[tf].filter(k => k.t < this.now).slice(-limit); }
  async history(sym, tf, count) { return this.candles(sym, tf, count); }
  async contracts() { return {}; }
}
module.exports = { Bitget, Mock, TFMS, jget };
