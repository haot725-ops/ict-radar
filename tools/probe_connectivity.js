"use strict";
/* Kiểm đường kết nối từ máy chạy (GitHub Actions) tới các nguồn dữ liệu dòng tiền: REST và WebSocket thanh lý.
   Chỉ ĐỌC dữ liệu công khai, không cần khóa/secret, không ghi gì ngoài kết quả. PREREG mục 10.1.
   Dùng:  node tools/probe_connectivity.js [--secs 90] [--out probe_result.json]     (cần Node ≥ 22 để có WebSocket sẵn)
          node tools/probe_connectivity.js --selftest */
const fs = require("fs");
const A = process.argv.slice(2), arg = (k, d) => { const i = A.indexOf("--" + k); return i < 0 ? d : (A[i + 1] && !A[i + 1].startsWith("--") ? A[i + 1] : true); };
const SECS = +arg("secs", 90), OUT = arg("out", "probe_result.json");
function classify(status, bodyOk, err) {
  if (err) return "MẠNG (" + String(err).slice(0, 80) + ")";
  if (status === 451 || status === 403) return "BỊ CHẶN (HTTP " + status + ", thường là chặn theo vùng)";
  if (status === 429 || status === 418) return "GIỚI HẠN TỐC ĐỘ (HTTP " + status + ")";
  if (status === 200 && bodyOk) return "OK";
  if (status === 200) return "LỖI DỮ LIỆU (200 nhưng nội dung lạ)";
  return "LỖI (HTTP " + status + ")";
}
function okxLiqDetail(j) { /* số sự kiện và khoảng thời gian REST thanh lý trả về */
  try { const ev = []; (j.data || []).forEach(d => (d.details || []).forEach(x => ev.push(+x.ts))); if (!ev.length) return "0 sự kiện"; const mn = Math.min.apply(null, ev), mx = Math.max.apply(null, ev); return ev.length + " sự kiện, từ " + new Date(mn).toISOString() + " đến " + new Date(mx).toISOString() + " (" + ((mx - mn) / 36e5).toFixed(1) + " giờ); mẫu: " + JSON.stringify(j.data[0].details[0]).slice(0, 160); } catch (e) { return "không phân tích được: " + e.message; }
}
function rubikDetail(j) { try { const a = j.data, t = a.map(x => +x[0]); return a.length + " dòng, từ " + new Date(Math.min.apply(null, t)).toISOString() + " đến " + new Date(Math.max.apply(null, t)).toISOString(); } catch (e) { return "không phân tích được"; } }
const REST = [
  ["Binance Futures ping", "https://fapi.binance.com/fapi/v1/ping", j => j && typeof j === "object"],
  ["Binance premiumIndex (mark/funding)", "https://fapi.binance.com/fapi/v1/premiumIndex?symbol=BTCUSDT", j => j && j.markPrice],
  ["Binance openInterest (hợp đồng)", "https://fapi.binance.com/fapi/v1/openInterest?symbol=BTCUSDT", j => j && j.openInterest],
  ["Binance depth 500 (sổ lệnh)", "https://fapi.binance.com/fapi/v1/depth?symbol=BTCUSDT&limit=500", j => j && Array.isArray(j.bids) && j.bids.length > 10],
  ["Binance openInterestHist 5m", "https://fapi.binance.com/futures/data/openInterestHist?symbol=BTCUSDT&period=5m&limit=5", j => Array.isArray(j) && j.length > 0],
  ["Binance top long/short vị thế 1h", "https://fapi.binance.com/futures/data/topLongShortPositionRatio?symbol=BTCUSDT&period=1h&limit=5", j => Array.isArray(j) && j.length > 0],
  ["Binance funding lịch sử", "https://fapi.binance.com/fapi/v1/fundingRate?symbol=BTCUSDT&limit=3", j => Array.isArray(j) && j.length > 0],
  ["Bybit tickers (OI, funding)", "https://api.bybit.com/v5/market/tickers?category=linear&symbol=BTCUSDT", j => j && j.retCode === 0],
  ["Bybit orderbook", "https://api.bybit.com/v5/market/orderbook?category=linear&symbol=BTCUSDT&limit=200", j => j && j.retCode === 0],
  ["OKX open interest", "https://www.okx.com/api/v5/public/open-interest?instType=SWAP&instId=BTC-USDT-SWAP", j => j && j.code === "0"],
  ["OKX liquidation (REST gần đây, BTC-USDT)", "https://www.okx.com/api/v5/public/liquidation-orders?instType=SWAP&uly=BTC-USDT&state=filled", j => j && j.code === "0", okxLiqDetail],
  ["OKX liquidation (REST, ETH-USDT)", "https://www.okx.com/api/v5/public/liquidation-orders?instType=SWAP&uly=ETH-USDT&state=filled", j => j && j.code === "0", okxLiqDetail],
  ["OKX sổ lệnh 400 mức", "https://www.okx.com/api/v5/market/books?instId=BTC-USDT-SWAP&sz=400", j => j && j.code === "0" && j.data && j.data[0] && j.data[0].bids.length > 10],
  ["OKX funding hiện tại", "https://www.okx.com/api/v5/public/funding-rate?instId=BTC-USDT-SWAP", j => j && j.code === "0"],
  ["OKX long/short tài khoản 5m", "https://www.okx.com/api/v5/rubik/stat/contracts/long-short-account-ratio?ccy=BTC&period=5m", j => j && j.code === "0" && j.data && j.data.length > 0, rubikDetail],
  ["OKX OI và khối lượng 5m (lịch sử)", "https://www.okx.com/api/v5/rubik/stat/contracts/open-interest-volume?ccy=BTC&period=5m", j => j && j.code === "0" && j.data && j.data.length > 0, rubikDetail],
  ["Bitget sổ lệnh", "https://api.bitget.com/api/v2/mix/market/merge-depth?symbol=BTCUSDT&productType=USDT-FUTURES&limit=50", j => j && j.code === "00000"],
  ["Bitget funding hiện tại", "https://api.bitget.com/api/v2/mix/market/current-fund-rate?symbol=BTCUSDT&productType=USDT-FUTURES", j => j && j.code === "00000"],
  ["Bitget ticker (bot đang dùng)", "https://api.bitget.com/api/v2/mix/market/ticker?symbol=BTCUSDT&productType=USDT-FUTURES", j => j && j.code === "00000"]
];
const WS = [
  { id: "Binance forceOrder (thanh lý, mọi mã)", url: "wss://fstream.binance.com/ws/!forceOrder@arr", sub: null, isData: m => /forceOrder/.test(m), liq: true },
  { id: "Binance aggTrade BTC (đối chứng: luồng có chảy không)", url: "wss://fstream.binance.com/ws/btcusdt@aggTrade", sub: null, isData: m => /aggTrade/.test(m), liq: false },
  { id: "Bybit allLiquidation BTC", url: "wss://stream.bybit.com/v5/public/linear", sub: { op: "subscribe", args: ["allLiquidation.BTCUSDT"] }, isData: m => /allLiquidation/.test(m) && /"data"/.test(m), liq: true },
  { id: "Bybit liquidation BTC (kênh cũ)", url: "wss://stream.bybit.com/v5/public/linear", sub: { op: "subscribe", args: ["liquidation.BTCUSDT"] }, isData: m => /"topic":"liquidation/.test(m) && /"data"/.test(m), liq: true },
  { id: "Bybit trade BTC (đối chứng)", url: "wss://stream.bybit.com/v5/public/linear", sub: { op: "subscribe", args: ["publicTrade.BTCUSDT"] }, isData: m => /publicTrade/.test(m) && /"data"/.test(m), liq: false },
  { id: "OKX liquidation-orders (SWAP)", url: "wss://ws.okx.com:8443/ws/v5/public", sub: { op: "subscribe", args: [{ channel: "liquidation-orders", instType: "SWAP" }] }, isData: m => /liquidation-orders/.test(m) && /"data"/.test(m), liq: true },
  { id: "OKX trades BTC (đối chứng)", url: "wss://ws.okx.com:8443/ws/v5/public", sub: { op: "subscribe", args: [{ channel: "trades", instId: "BTC-USDT-SWAP" }] }, isData: m => /"trades"/.test(m) && /"data"/.test(m), liq: false }
];
async function probeRest(r) {
  const t0 = Date.now(); let st = 0, ok = false, err = null, ex = "", detail = "";
  try { const c = new AbortController(), to = setTimeout(() => c.abort(), 15000), res = await fetch(r[1], { signal: c.signal, headers: { "user-agent": "probe/1" } }); st = res.status; const tx = await res.text(); clearTimeout(to); ex = tx.slice(0, 110).replace(/\s+/g, " "); try { const jj = JSON.parse(tx); ok = !!r[2](jj); if (ok && r[3]) detail = r[3](jj); } catch (e) { ok = false; } }
  catch (e) { err = (e.cause && e.cause.code) || e.message; }
  return { id: r[0], url: r[1], status: st, ms: Date.now() - t0, verdict: classify(st, ok, err), sample: ex, detail: detail };
}
function probeWs(w, secs) {
  return new Promise(res => {
    if (typeof WebSocket === "undefined") return res({ id: w.id, url: w.url, verdict: "KHÔNG CÓ WebSocket trong Node này (cần Node ≥ 22)", msgs: 0, dataMsgs: 0 });
    const t0 = Date.now(); let n = 0, d = 0, opened = false, first = "", firstData = "", closed = "", done = false, sock;
    const fin = () => { if (done) return; done = true; try { sock.close(); } catch (e) {} res({ id: w.id, url: w.url, opened: opened, msgs: n, dataMsgs: d, secs: Math.round((Date.now() - t0) / 1000), firstMsg: first.slice(0, 140), firstDataMsg: firstData.slice(0, 200), closed: closed,
      verdict: !opened ? "KHÔNG MỞ ĐƯỢC (" + (closed || "không rõ") + ")" : d > 0 ? "OK (nhận " + d + " tin dữ liệu trong " + Math.round((Date.now() - t0) / 1000) + "s)" : (w.liq ? "MỞ ĐƯỢC nhưng chưa thấy sự kiện thanh lý trong " + secs + "s (chưa kết luận, thanh lý có thể thưa)" : "MỞ ĐƯỢC nhưng KHÔNG có dữ liệu chảy") }); };
    try { sock = new WebSocket(w.url); } catch (e) { closed = String(e.message || e); return fin(); }
    const openTo = setTimeout(() => { if (!opened) { closed = closed || "quá 15 giây không mở"; fin(); } }, 15000);
    sock.onopen = () => { opened = true; clearTimeout(openTo); if (w.sub) sock.send(JSON.stringify(w.sub)); setTimeout(fin, secs * 1000); };
    sock.onmessage = ev => { const m = typeof ev.data === "string" ? ev.data : String(ev.data); n++; if (!first) first = m; if (w.isData(m)) { d++; if (!firstData) firstData = m; } };
    sock.onerror = ev => { closed = closed || (ev && ev.message) || "lỗi kết nối"; };
    sock.onclose = ev => { closed = closed || ("đóng, mã " + (ev && ev.code)); if (!opened) { clearTimeout(openTo); fin(); } };
  });
}
function selftest() {
  let ok = 0; const as = (c, m) => { if (!c) throw new Error("FAIL " + m); ok++; console.log("PASS " + m); };
  as(classify(200, true) === "OK", "200 hợp lệ = OK");
  as(/BỊ CHẶN/.test(classify(451, false)) && /BỊ CHẶN/.test(classify(403, false)), "451/403 = bị chặn");
  as(/GIỚI HẠN/.test(classify(429, false)), "429 = giới hạn tốc độ");
  as(/LỖI DỮ LIỆU/.test(classify(200, false)), "200 nhưng nội dung lạ");
  as(/MẠNG/.test(classify(0, false, "ECONNRESET")), "lỗi mạng");
  as(REST.every(r => typeof r[2] === "function") && WS.every(w => typeof w.isData === "function"), "bảng nguồn đầy đủ");
  as(WS[0].isData('{"e":"forceOrder","o":{}}') && !WS[0].isData('{"result":null}'), "nhận dạng tin thanh lý Binance");
  console.log("\nselftest probe: " + ok + " kiểm tra OK");
}
async function main() {
  if (arg("selftest", false)) return selftest();
  console.log("Node " + process.version + " · kiểm REST (" + REST.length + ") và WebSocket (" + WS.length + ", mỗi cái nghe " + SECS + " giây)…");
  const [rest, ws] = await Promise.all([Promise.all(REST.map(probeRest)), Promise.all(WS.map(w => probeWs(w, SECS)))]);
  const L = ["# Kết quả kiểm kết nối (" + new Date().toISOString() + ", " + process.version + ")", "", "## REST"]; rest.forEach(r => L.push("- " + r.id + ": **" + r.verdict + "** (" + r.ms + " ms)" + (r.verdict === "OK" ? (r.detail ? " · " + r.detail : "") : " · " + r.sample)));
  L.push("", "## WebSocket"); ws.forEach(w => L.push("- " + w.id + ": **" + w.verdict + "**" + (w.firstDataMsg ? " · mẫu: " + w.firstDataMsg.slice(0, 160) : (w.firstMsg ? " · tin đầu tiên (ack): " + w.firstMsg.slice(0, 160) : ""))));
  const bin = rest.filter(r => /^Binance/.test(r.id)), bl = bin.some(r => /BỊ CHẶN/.test(r.verdict));
  L.push("", "## Tóm tắt", "- Binance Futures REST: " + (bin.every(r => r.verdict === "OK") ? "thông hết" : bl ? "BỊ CHẶN theo vùng (dùng nguồn khác)" : "có mục lỗi, xem trên"),
    "- Thanh lý thời gian thực: " + (ws.filter(w => w.verdict.indexOf("OK") === 0 && /thanh lý|liquidation|allLiquidation/i.test(w.id)).map(w => w.id).join("; ") || "chưa có nguồn nào xác nhận (nếu chỉ thấy MỞ ĐƯỢC mà chưa có sự kiện thì chạy lại với số giây lớn hơn)"));
  const txt = L.join("\n"); console.log("\n" + txt); fs.writeFileSync(OUT, JSON.stringify({ when: new Date().toISOString(), node: process.version, rest: rest, ws: ws }, null, 1)); fs.writeFileSync(OUT.replace(/\.json$/, "") + ".md", txt);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, txt + "\n");
}
main().catch(e => { console.error(e); process.exit(1); });
