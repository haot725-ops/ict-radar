"use strict";
/* Thu thập dữ liệu dòng tiền thật tiến tới (PREREG mục 10). Chỉ ĐỌC API công khai của OKX và Bitget, không cần khóa/secret.
   Mỗi lượt chạy ~ --secs giây: mỗi --interval giây hỏi thanh lý OKX (REST, 100 sự kiện gần nhất mỗi mã), đầu và cuối lượt chụp
   sổ lệnh, funding, OI, tỉ lệ long/short. Ghi các dòng JSON vào <out>/YYYY-MM-DD/HHMM_<id>.jsonl. Loại trùng làm khi phân tích.
   Dùng:  node tools/collect_flow.js [--secs 270] [--interval 20] [--out flowdata] [--coins BTC,ETH,...]
          node tools/collect_flow.js --selftest */
const fs = require("fs"), path = require("path");
const A = process.argv.slice(2), arg = (k, d) => { const i = A.indexOf("--" + k); return i < 0 ? d : (A[i + 1] && !A[i + 1].startsWith("--") ? A[i + 1] : true); };
const OKX = "https://www.okx.com", BG = "https://api.bitget.com", DEF_COINS = "BTC,ETH,SOL,BNB,XRP,DOGE,ADA,AVAX,LINK,LTC";
const num = x => { const v = parseFloat(x); return isFinite(v) ? v : null; };
function depthStats(book, ctVal) { /* book: {bids:[[px,sz,..]], asks:[..]}; trả tổng USD trong ±x% quanh giữa và 5 mức lớn nhất mỗi phía */
  const b = (book.bids || []).map(r => [+r[0], +r[1]]), a = (book.asks || []).map(r => [+r[0], +r[1]]); if (!b.length || !a.length) return null;
  const mid = (b[0][0] + a[0][0]) / 2, out = { mid: mid, bid: {}, ask: {}, topBid: [], topAsk: [] }, usd = r => r[0] * r[1] * ctVal;
  [0.25, 0.5, 1, 2].forEach(p => { out.bid[p] = Math.round(b.filter(r => r[0] >= mid * (1 - p / 100)).reduce((s, r) => s + usd(r), 0)); out.ask[p] = Math.round(a.filter(r => r[0] <= mid * (1 + p / 100)).reduce((s, r) => s + usd(r), 0)); });
  out.topBid = b.slice().sort((x, y) => usd(y) - usd(x)).slice(0, 5).map(r => [r[0], Math.round(usd(r))]); out.topAsk = a.slice().sort((x, y) => usd(y) - usd(x)).slice(0, 5).map(r => [r[0], Math.round(usd(r))]);
  out.levels = [b.length, a.length]; out.rng = [b[b.length - 1][0], a[a.length - 1][0]]; return out;   /* rng = giá bid thấp nhất, ask cao nhất có trong sổ: các mức ±% rộng hơn khoảng này bị cắt */
}
function makeCollector(deps) { /* deps: get(url) -> Promise<json|null>, now(), sleep(ms) */
  const lines = [], seen = {}, last = {}, ctv = {}; let polls = 0;
  const L = o => lines.push(JSON.stringify(o));
  async function ctVal(c) { if (ctv[c]) return ctv[c]; const j = await deps.get(OKX + "/api/v5/public/instruments?instType=SWAP&instId=" + c + "-USDT-SWAP"); const v = j && j.data && j.data[0] ? num(j.data[0].ctVal) * (num(j.data[0].ctMult) || 1) : null; if (v) ctv[c] = v; return v; }
  async function pollLiq(c) {
    const t = deps.now(), j = await deps.get(OKX + "/api/v5/public/liquidation-orders?instType=SWAP&uly=" + c + "-USDT&state=filled"); polls++;
    if (!j || j.code !== "0" || !j.data) { L({ k: "poll", t: t, s: c, ok: 0 }); return; }
    const cv = await ctVal(c), ev = []; j.data.forEach(d => (d.details || []).forEach(x => ev.push(x)));
    let nNew = 0, minTs = Infinity; ev.forEach(x => { const ts = +x.ts; if (ts < minTs) minTs = ts; });
    const prevMax = last[c] || 0, trunc = ev.length >= 100 && prevMax > 0 && minTs > prevMax ? 1 : 0;   /* 100 sự kiện mà cũ nhất vẫn mới hơn lần trước: có thể mất sự kiện ở giữa */
    ev.forEach(x => { const key = c + "|" + x.ts + "|" + x.bkPx + "|" + x.sz + "|" + x.posSide + "|" + x.side; if (seen[key]) return; seen[key] = 1; nNew++; const px = num(x.bkPx), sz = num(x.sz); L({ k: "liq", t: t, s: c, ts: +x.ts, posSide: x.posSide, side: x.side, px: px, sz: sz, usd: cv && px && sz ? Math.round(px * sz * cv) : null, bkLoss: num(x.bkLoss) }); if (+x.ts > (last[c] || 0)) last[c] = +x.ts; });
    L({ k: "poll", t: t, s: c, ok: 1, n: ev.length, nNew: nNew, trunc: trunc, lo: isFinite(minTs) ? minTs : null, hi: ev.length ? Math.max.apply(null, ev.map(x => +x.ts)) : null });
  }
  async function snap(c) {
    const t = deps.now(), id = c + "-USDT-SWAP", o = { k: "snap", t: t, s: c }, cv = await ctVal(c); o.ctVal = cv;
    let [bk, fr, oi, mk, ls, ov, bg] = await Promise.all([OKX + "/api/v5/market/books-full?instId=" + id + "&sz=5000", OKX + "/api/v5/public/funding-rate?instId=" + id, OKX + "/api/v5/public/open-interest?instType=SWAP&instId=" + id, OKX + "/api/v5/public/mark-price?instType=SWAP&instId=" + id,
      OKX + "/api/v5/rubik/stat/contracts/long-short-account-ratio?ccy=" + c + "&period=5m", OKX + "/api/v5/rubik/stat/contracts/open-interest-volume?ccy=" + c + "&period=5m", BG + "/api/v2/mix/market/ticker?symbol=" + c + "USDT&productType=USDT-FUTURES"].map(u => deps.get(u).catch(() => null)));
    if (!(bk && bk.data && bk.data[0] && bk.data[0].bids && bk.data[0].bids.length)) bk = await deps.get(OKX + "/api/v5/market/books?instId=" + id + "&sz=400").catch(() => null);   /* dự phòng nếu books-full lỗi */
    const d0 = j => j && j.data && j.data[0] ? j.data[0] : null;
    if (d0(bk) && cv) o.depth = depthStats(d0(bk), cv); if (d0(fr)) o.fund = { r: num(d0(fr).fundingRate), next: num(d0(fr).nextFundingRate), at: +d0(fr).fundingTime }; if (d0(oi)) o.oi = { c: num(d0(oi).oi), ccy: num(d0(oi).oiCcy), usd: num(d0(oi).oiUsd) }; if (d0(mk)) o.mark = num(d0(mk).markPx);
    if (ls && ls.data && ls.data[0]) o.ls = { ts: +ls.data[0][0], r: num(ls.data[0][1]) }; if (ov && ov.data && ov.data[0]) o.ov = { ts: +ov.data[0][0], oi: num(ov.data[0][1]), vol: num(ov.data[0][2]) };
    const b = d0(bg); if (b) o.bitget = { last: num(b.lastPr), mark: num(b.markPrice), fund: num(b.fundingRate), hold: num(b.holdingAmount) };
    L(o);
  }
  async function run(coins, secs, interval) {
    const t0 = deps.now(); await Promise.all(coins.map(snap)); let n = 0;
    while (deps.now() - t0 < secs * 1000) { for (const c of coins) { try { await pollLiq(c); } catch (e) { L({ k: "poll", t: deps.now(), s: c, ok: 0, err: String(e.message || e).slice(0, 80) }); } await deps.sleep(120); } n++; const rest = interval * 1000 * n - (deps.now() - t0); if (deps.now() - t0 + Math.max(0, rest) >= secs * 1000) break; if (rest > 0) await deps.sleep(rest); }
    await Promise.all(coins.map(snap)); return lines;
  }
  return { run: run, lines: lines, pollLiq: pollLiq, snap: snap };
}
function writeLines(lines, out, t0, id) { const d = new Date(t0), day = d.toISOString().slice(0, 10), hm = d.toISOString().slice(11, 16).replace(":", ""), dir = path.join(out, day); fs.mkdirSync(dir, { recursive: true }); const f = path.join(dir, hm + "_" + id + ".jsonl"); fs.writeFileSync(f, lines.join("\n") + "\n"); return f; }
function selftest() {
  let ok = 0; const as = (c, m) => { if (!c) throw new Error("FAIL " + m); ok++; console.log("PASS " + m); };
  const ds = depthStats({ bids: [[100, 10], [99.9, 5], [98, 20]], asks: [[100.2, 8], [100.4, 2], [103, 50]] }, 0.01);
  as(ds.rng[0] === 98 && ds.rng[1] === 103, "ghi khoảng giá bao phủ của sổ lệnh");
  as(ds && ds.mid === 100.1 && ds.bid[0.25] === Math.round(100 * 10 * .01 + 99.9 * 5 * .01) && ds.ask[0.5] === Math.round(100.2 * 8 * .01 + 100.4 * 2 * .01), "gộp sổ lệnh theo ±% đúng");
  as(ds.topBid[0][0] === 98 && ds.topAsk[0][0] === 103, "5 mức lớn nhất theo USD");
  let T = 1798000000000; const ev = n => ({ code: "0", data: [{ details: Array.from({ length: n.len }, (_, i) => ({ ts: String(n.t0 + i * 1000), bkPx: "50000", sz: "10", posSide: "long", side: "sell", bkLoss: "0" })) }] });
  let call = 0, pl = [];
  const deps = { now: () => T, sleep: async ms => { T += ms; }, get: async u => { if (/instruments/.test(u)) return { data: [{ ctVal: "0.01", ctMult: "1" }] }; if (/liquidation-orders/.test(u)) { call++; return pl[Math.min(call - 1, pl.length - 1)]; } if (/books/.test(u)) return { data: [{ bids: [["49999", "10"]], asks: [["50001", "10"]] }] }; if (/funding-rate/.test(u)) return { data: [{ fundingRate: "0.0001", nextFundingRate: "0.0002", fundingTime: "1798003200000" }] }; if (/open-interest\?/.test(u)) return { data: [{ oi: "1000", oiCcy: "10", oiUsd: "500000" }] }; if (/mark-price/.test(u)) return { data: [{ markPx: "50000" }] }; if (/long-short/.test(u)) return { data: [[String(T), "1.2"]] }; if (/open-interest-volume/.test(u)) return { data: [[String(T), "100", "50"]] }; if (/bitget/.test(u)) return { data: [{ lastPr: "50000", markPrice: "50001", fundingRate: "0.0001", holdingAmount: "1000" }] }; return null; } };
  /* lượt 1: 5 sự kiện; lượt 2: cùng 5 + 2 mới; lượt 3: 100 sự kiện mà cũ nhất mới hơn lần trước (bị cắt) */
  const t0 = T; pl = [ev({ len: 5, t0: t0 }), ev({ len: 7, t0: t0 }), ev({ len: 100, t0: t0 + 3600000 })];
  const col = makeCollector(deps); return col.run(["BTC"], 50, 20).then(lines => {
    const rows = lines.map(l => JSON.parse(l)), liq = rows.filter(r => r.k === "liq"), polls = rows.filter(r => r.k === "poll"), snaps = rows.filter(r => r.k === "snap");
    as(snaps.length === 2 && snaps[0].depth && snaps[0].fund.r === 0.0001 && snaps[0].oi.usd === 500000 && snaps[0].bitget.mark === 50001 && snaps[0].ls.r === 1.2, "ảnh chụp có đủ sổ lệnh, funding, OI, long/short, Bitget");
    as(liq.length === 5 + 2 + 100 && new Set(liq.map(r => r.ts)).size === liq.length, "loại trùng sự kiện giữa các lần hỏi (" + liq.length + ")");
    as(liq[0].usd === Math.round(50000 * 10 * 0.01), "quy ra USD bằng kích thước hợp đồng");
    as(polls[0].lo === t0 && polls[0].hi === t0 + 4000, "poll ghi mốc cũ/mới nhất để phát hiện hổng giữa các lượt");
    as(polls.length === 3 && polls[0].nNew === 5 && polls[1].nNew === 2 && polls[2].trunc === 1 && polls[1].trunc === 0, "cờ bị cắt chỉ bật khi 100 sự kiện không chạm lần trước");
    const dir = fs.mkdtempSync(path.join(require("os").tmpdir(), "cf_")), f = writeLines(lines, dir, 1798000000000, "x"); as(fs.readFileSync(f, "utf8").trim().split("\n").length === lines.length && /2026-.*_x\.jsonl$/.test(f), "ghi tệp theo ngày/giờ");
    console.log("\nselftest collect_flow: " + ok + " kiểm tra OK");
  });
}
async function main() {
  if (arg("selftest", false)) return selftest();
  const secs = +arg("secs", 270), itv = +arg("interval", 20), out = arg("out", "flowdata"), coins = String(arg("coins", DEF_COINS)).split(",").map(s => s.trim().toUpperCase()), t0 = Date.now();
  const get = async u => { const c = new AbortController(), to = setTimeout(() => c.abort(), 12000); try { const r = await fetch(u, { signal: c.signal, headers: { "user-agent": "collect-flow/1" } }); if (!r.ok) return null; return await r.json(); } catch (e) { return null; } finally { clearTimeout(to); } };
  const col = makeCollector({ get: get, now: () => Date.now(), sleep: ms => new Promise(r => setTimeout(r, ms)) }), lines = await col.run(coins, secs, itv);
  const f = writeLines(lines, out, t0, (process.env.GITHUB_RUN_ID || "local") + "_" + (process.env.GITHUB_RUN_ATTEMPT || 1)); const nl = lines.filter(l => /"k":"liq"/.test(l)).length, np = lines.filter(l => /"k":"poll"/.test(l)).length, bad = lines.filter(l => /"k":"poll"[^}]*"ok":0/.test(l)).length, tr = lines.filter(l => /"trunc":1/.test(l)).length;
  console.log("Đã ghi " + f + ": " + lines.length + " dòng · thanh lý " + nl + " · lần hỏi " + np + " (lỗi " + bad + ", bị cắt " + tr + ")");
}
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
module.exports = { makeCollector, depthStats };
