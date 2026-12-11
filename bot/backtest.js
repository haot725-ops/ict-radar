"use strict";
/* Backtest đa khung dài hạn trên runner (Node). Dùng đúng lõi MTF trong index.html.
   Env: BT_SYMBOLS (cách nhau bằng dấu phẩy; rỗng = top N theo volume), BT_TOP (mặc định 15), BT_DAYS (mặc định 60), BT_MOCK=1 để thử. */
const fs = require("fs");
const path = require("path");
const { loadLib } = require("./load.js");
const { Bitget, Mock } = require("./data.js");
const { buildNullArtifact } = require("./backtest_artifact.js");

const S = loadLib(), M = S.MTF;
/* BT_PROFILE: strict = luật hiện tại; loose = chỉ để THỬ (vùng cân bằng 45-55%, không cấm Premium/Discount, cấu trúc D1 thắng khi xung đột DOL) */
const PROFILE = (process.env.BT_PROFILE || "strict").toLowerCase();
const OVER = (M.PROFILES && M.PROFILES[PROFILE]) || null;
const COMPARE_NAMES = (process.env.BT_COMPARE || "").split(",").map(x => x.trim().toLowerCase()).filter(Boolean);
const REQUESTED_PROFILES = COMPARE_NAMES.length ? COMPARE_NAMES : [PROFILE];
const UNKNOWN_PROFILES = REQUESTED_PROFILES.filter(x => !M.PROFILES || !Object.prototype.hasOwnProperty.call(M.PROFILES, x));
if (UNKNOWN_PROFILES.length) {
  console.error("LỖI: hồ sơ không có trong file index đang chọn: " + UNKNOWN_PROFILES.join(", ") + ". Chọn đúng index_file (pdh/anchor cần index.exp.html) hoặc hồ sơ có sẵn: " + Object.keys(M.PROFILES || {}).join(", "));
  process.exit(2);
}
const cfg = M.mkCfg(OVER);
/* cổ phiếu/hàng hoá/ETF perp (không phải crypto thuần) — loại khi BT_CRYPTO_ONLY=1 */
const NON_CRYPTO = /^(SOXL|SOXS|NVDA|TSLA|AAPL|MSFT|AMZN|GOOG|GOOGL|META|AMD|INTC|MU|COIN|MSTR|HOOD|CRCL|PLTR|SKHYNIX|SNDK|KORU|SNXX|XAU|XAG|XPT|XPD|WTI|BRENT|NATGAS|COPPER|SPX|NDX|QQQ|SPY|TQQQ|SQQQ|EWY|EWJ|USO|GLD|SLV|IBM|ORCL|NFLX|BABA|BA|DIS|JPM|V|MA|WMT|COST|PEP|KO|XOM|CVX|LLY|UNH)(USDT|USD)$/;
/* BT_UNIVERSE=next35: bộ coin KIỂM CHỨNG — lấy top theo volume nhưng BỎ 35 cặp trong bot/symbols35.txt, ngưỡng volume hạ xuống BT_MINVOL (mặc định 5 triệu USDT). BTCUSDT vẫn được tải làm tham chiếu bias nhưng lệnh của BTC bị loại khỏi bảng so sánh. */
const UNIVERSE = (process.env.BT_UNIVERSE || "").toLowerCase();
/* BT_UNIVERSE=next35b: như next35 nhưng loại RWA bằng cờ isRwa của Bitget, chỉ nhận cặp có D1 >= DAYS+30 nến, điền tới BT_TOP cặp (ngưỡng volume BT_MINVOL, mặc định 1M).
   BT_UNIVERSE=clean: như next35b nhưng KHÔNG bỏ preset 35. BT_DAILY_UNIVERSE=1: chỉ giữ lệnh của cặp nằm trong danh sách quét của ngày đó (giống universePick của bot, xếp hạng trong số cặp đã tải). */
const CLEAN = UNIVERSE === "next35b" || UNIVERSE === "clean", DAILY = process.env.BT_DAILY_UNIVERSE === "1", BU = require("./btuniverse.js");
const NOBTC = UNIVERSE === "next35" || CLEAN;
const STABLE = /^(USDC|FDUSD|TUSD|USDE|DAI|USDD|PYUSD)USDT$/;
function preset35() { try { return fs.readFileSync(path.join(__dirname, "symbols35.txt"), "utf8").split(/\r?\n/).map(x => x.trim().toUpperCase()).filter(x => x && x[0] !== "#"); } catch (e) { return []; } }
const NOW = Date.now();
const CRYPTO = process.env.BT_CRYPTO_ONLY === "1", DAYS = Math.max(10, +process.env.BT_DAYS || 60), TOP = Math.max(1, +process.env.BT_TOP || 15);
const { signalEligible } = require("./visiondata.js");
const BT_SIGNAL_FROM = process.env.BT_SIGNAL_FROM ? Date.parse(process.env.BT_SIGNAL_FROM + "T00:00:00.000Z") : null;
if (process.env.BT_SIGNAL_FROM && !Number.isFinite(BT_SIGNAL_FROM)) { console.error("BT_SIGNAL_FROM phải có dạng YYYY-MM-DD"); process.exit(2); }
const log = s => console.log(s);
const out = [];

function runBacktest(sets, over) {
  const res = M.backtest(sets, over, null);
  if (BT_SIGNAL_FROM === null) return res;
  const all = res.trades.length;
  res.trades = res.trades.filter(t => signalEligible(t.t, BT_SIGNAL_FROM));
  res.all = M.byGrade(res.trades, cfg.bt.minTrades);
  res.wf = M.walkForward(res.trades, cfg);
  res.signalCutoff = { fromUtc: new Date(BT_SIGNAL_FROM).toISOString(), removedTradesBeforeCutoff: all - res.trades.length };
  return res;
}

/* BT_GRID=1: thử nhạy cảm riêng cổng sweep/POI (cổ chai) trên cùng dữ liệu, giữ nguyên D1 theo BT_PROFILE.
   Mỗi biến thể chỉ đổi 1-2 tham số quanh luật hiện tại để thấy tham số nào thực sự mở được kèo mà không làm lệnh xấu đi. */
function grid(sets) {
  const merge = (a, b) => { const o = JSON.parse(JSON.stringify(a || {})); Object.keys(b).forEach(k => { o[k] = (typeof b[k] === "object" && b[k]) ? merge(o[k], b[k]) : b[k]; }); return o; };
  const V = [["gốc", {}], ["sweep trong 12 nến M15 (3h)", { chain: { nM15: 12 } }], ["sweep trong 24 nến M15 (6h)", { chain: { nM15: 24 } }],
    ["reclaim tối đa 6 nến", { sweep: { maxReclaim: 6 } }], ["reclaim 6 + sweep 12 nến", { sweep: { maxReclaim: 6 }, chain: { nM15: 12 } }],
    ["sweep sâu tới 3 ATR", { sweep: { maxAtr: 3 } }], ["POI rộng 1.0 ATR(H4)", { poi: { atrH4: 1.0 } }],
    ["gộp: reclaim 6 + sweep 12 + POI 1.0", { sweep: { maxReclaim: 6 }, chain: { nM15: 12 }, poi: { atrH4: 1.0 } }]];
  const rows = [];
  for (const [name, o] of V) {
    const t0 = Date.now(), over = merge(OVER, o), res = runBacktest(sets, over), all = res.all, fl = res.trades.filter(t => t.filled), w = fl.filter(t => t.R > 0), sum = fl.reduce((a, t) => a + t.R, 0);
    const top = Object.keys(res.log.reasons).sort((a, b) => res.log.reasons[b] - res.log.reasons[a]).slice(0, 3).map(k => k + " " + (res.log.reasons[k] / Math.max(1, res.log.steps) * 100).toFixed(0) + "%").join(", ");
    rows.push("  " + name + "\n     kèo " + res.trades.length + " · khớp " + fl.length + " · thắng " + w.length + " (" + (fl.length ? (w.length / fl.length * 100).toFixed(0) : 0) + "%) · tổng " + sum.toFixed(1) + "R · TB " + (fl.length ? (sum / fl.length).toFixed(2) : "0.00") + "R · " + ((Date.now() - t0) / 1000).toFixed(0) + "s\n     dừng nhiều nhất: " + top);
    console.log(rows[rows.length - 1]);
  }
  const txt = "THỬ NHẠY CẢM SWEEP/POI · profile " + PROFILE + (CRYPTO ? " · crypto thuần" : "") + " · " + sets.length + " cặp · " + DAYS + " ngày\n" + rows.join("\n") + "\n(Mẫu nhỏ: chỉ để xem biến thể nào mở được kèo, chưa phải bằng chứng có lãi.)";
  console.log("\n===== KẾT QUẢ THỬ NHẠY CẢM =====\n" + txt + "\n================================");
  if (process.env.GITHUB_STEP_SUMMARY) { try { fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, "## Thử nhạy cảm\n```\n" + txt + "\n```\n"); } catch (e) { } }
}

/* BT_COMPARE="strict,loose,pdh,..." : chạy lần lượt nhiều hồ sơ (M.PROFILES) trên CÙNG dữ liệu, in bảng so sánh + tách theo pdhSweep */
/* phân bố nguồn mức thanh khoản bị quét ở M15 (swing / EQH / EQL / PDH / PDL / PWH / PWL), kèm số thắng */
/* vị trí POI H4 trong biên độ H4 lúc vào lệnh: "thuận" = mua ở nửa Discount / bán ở nửa Premium. Chỉ thống kê, dùng để so loose với loose_h4pd. */
function pdAlign(fl) {
  const ok = x => x.h4pos == null ? null : (x.side === "LONG" ? x.h4pos <= 0.5 : x.h4pos >= 0.5), g = (arr) => { const w = arr.filter(t => t.R > 0).length, r = arr.reduce((a, t) => a + t.R, 0); return arr.length + " lệnh · thắng " + w + " (" + (arr.length ? (w / arr.length * 100).toFixed(0) : 0) + "%) · " + r.toFixed(1) + "R"; };
  const a = fl.filter(x => ok(x) === true), b = fl.filter(x => ok(x) === false); return "thuận P/D H4: " + g(a) + " | nghịch: " + g(b);
}
function srcDist(fl) {
  const m = {}; fl.forEach(t => { const k = t.swSrc || "?"; (m[k] = m[k] || { n: 0, w: 0 }).n++; if (t.R > 0) m[k].w++; });
  const ks = Object.keys(m).sort((a, b) => m[b].n - m[a].n);
  return ks.length ? ks.map(k => k + " " + m[k].n + " (thắng " + m[k].w + ")").join(", ") : "không có";
}
function dailyApply(sets, trades) {
  if (!DAILY) return trades;
  const o = { minVol: +process.env.BT_DAILY_MINVOL || (CLEAN ? (+process.env.BT_MINVOL || 1e6) : cfg.universe.minVol), top: +process.env.BT_DAILY_TOP || Math.max(2, Math.ceil(sets.length / 2)) };
  const r = BU.filterTrades(sets, trades, o); log("  lọc danh sách quét theo ngày (volume ngày ≥ " + o.minVol / 1e6 + "M, top " + o.top + "/" + sets.length + " cặp đã tải): giữ " + r.kept.length + "/" + trades.length + " lệnh"); return r.kept;
}
function saveNullArtifact(sets, trades, randomTests, status, profile) {
  const symbols = (process.env.BT_SYMBOLS || "").split(",").map(x => x.trim().toUpperCase()).filter(Boolean);
  const payload = buildNullArtifact({
    generatedAt: new Date().toISOString(), status, sets, trades, randomTests,
    run: {
      provider: process.env.GITHUB_ACTIONS === "true" ? "github-actions" : "local",
      id: process.env.GITHUB_RUN_ID || null,
      number: process.env.GITHUB_RUN_NUMBER || null,
      attempt: process.env.GITHUB_RUN_ATTEMPT || null,
      sha: process.env.GITHUB_SHA || null,
      ref: process.env.GITHUB_REF || null,
      workflow: process.env.GITHUB_WORKFLOW || null,
    },
    software: { node: process.version, coreVersion: S.__VER },
    config: {
      profile,
      indexFile: process.env.INDEX_HTML || "index.html",
      days: DAYS,
      top: TOP,
      cryptoOnly: CRYPTO,
      symbols,
      symbolsPreset: process.env.BT_SYMBOLS_PRESET || null,
      universe: UNIVERSE || null,
      dailyUniverse: DAILY,
      dailyMinVol: +process.env.BT_DAILY_MINVOL || null,
      dailyTop: +process.env.BT_DAILY_TOP || null,
      grid: process.env.BT_GRID === "1",
      compareProfiles: COMPARE_NAMES,
      nullMin: +process.env.BT_NULL_MIN || 10,
      refreshData: process.env.BT_REFRESH_DATA || null,
      dataMode: process.env.BT_MOCK === "1" ? "mock" : (process.env.BT_DATA_DIR ? "directory-or-cache" : "network-loader"),
      dataDir: process.env.BT_DATA_DIR || null,
      signalFromUtc: BT_SIGNAL_FROM === null ? null : new Date(BT_SIGNAL_FROM).toISOString(),
    },
  });
  try {
    fs.writeFileSync("backtest-null.json", JSON.stringify(payload, null, 2) + "\n");
    log("Đã ghi artifact máy đọc được: backtest-null.json");
  } catch (e) {
    console.error("Không ghi được backtest-null.json: " + e.message);
  }
}
function compare(sets) {
  const names = COMPARE_NAMES, rows = [], out = [];
  const agg = fl => { const w = fl.filter(t => t.R > 0), sum = fl.reduce((a, t) => a + t.R, 0); return fl.length + " lệnh · thắng " + w.length + " (" + (fl.length ? (w.length / fl.length * 100).toFixed(0) : 0) + "%) · " + sum.toFixed(1) + "R · TB " + (fl.length ? (sum / fl.length).toFixed(2) : "0.00") + "R"; };
  for (const name of names) {
    if (!(name in M.PROFILES)) { rows.push("  " + name + ": KHÔNG CÓ hồ sơ này trong index (dùng đúng file index.exp.html?)"); continue; }
    const t0 = Date.now(), res = runBacktest(sets, M.PROFILES[name]); res.trades = dailyApply(sets, NOBTC ? res.trades.filter(t => !/^BTC/.test(t.symbol)) : res.trades); const fl = res.trades.filter(t => t.filled);
    const top = Object.keys(res.log.reasons).sort((a, b) => res.log.reasons[b] - res.log.reasons[a]).slice(0, 4).map(k => k + " " + (res.log.reasons[k] / Math.max(1, res.log.steps) * 100).toFixed(0) + "%").join(", ");
    const d1 = res.log.d1, d1ok = d1.reasons.OK || 0;
    rows.push("  " + name + "\n     lượt " + res.log.steps + " · kèo " + res.trades.length + " · khớp " + fl.length + " (" + (res.trades.length ? (fl.length / res.trades.length * 100).toFixed(0) : 0) + "%) · " + agg(fl) + "\n     sweep trúng PDH/PDL: " + agg(fl.filter(t => t.pdhSweep)) + " | không trúng: " + agg(fl.filter(t => !t.pdhSweep)) +
      "\n     mức D1 bị quét là swing: " + agg(fl.filter(t => t.lvSwing === true)) + " | không phải swing: " + agg(fl.filter(t => t.lvSwing === false)) +
      "\n     nguồn sweep M15 (lệnh khớp): " + srcDist(fl) +
      "\n     vị trí POI H4 (lệnh khớp): " + pdAlign(fl) +
      "\n     D1 qua cổng: " + d1ok + "/" + d1.unique + " nến D1 · dừng nhiều nhất: " + top + " · " + ((Date.now() - t0) / 1000).toFixed(0) + "s");
    console.log(rows[rows.length - 1]); out.push({ profile: name, trades: res.trades });
  }
  const txt = "SO SÁNH HỒ SƠ BIAS" + (UNIVERSE === "next35" ? " · BỘ KIỂM CHỨNG next35 (lệnh BTC đã loại)" : CLEAN ? " · BỘ " + UNIVERSE + " (RWA đã loại, lệnh BTC đã loại)" : "") + (DAILY ? " · DANH SÁCH QUÉT THEO NGÀY" : "") + " · " + sets.length + " cặp · " + DAYS + " ngày · index " + S.__VER + "\n" + rows.join("\n") + "\n(Mẫu nhỏ nếu khớp < 100: chỉ là gợi ý. Hồ sơ nào mở nhiều kèo hơn chưa có nghĩa là có lãi hơn.)";
  console.log("\n===== KẾT QUẢ SO SÁNH HỒ SƠ =====\n" + txt + "\n=================================");
  try { fs.writeFileSync("backtest-compare.json", JSON.stringify(out)); } catch (e) { }
  if (process.env.GITHUB_STEP_SUMMARY) { try { fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, "## So sánh hồ sơ bias\n```\n" + txt + "\n```\n"); } catch (e) { } }
}

/* BT_NULL=1 : so kèo THẬT (hồ sơ BT_PROFILE, mặc định loose) với vào lệnh NGẪU NHIÊN cùng thoát lệnh/phí. Hỏi: kết quả thật có hơn xúc xắc không? */
function nullTest(sets) {
  const name = process.env.BT_PROFILE || "loose";
  if (!(name in M.PROFILES)) { console.log("Không có hồ sơ " + name); process.exit(1); }
  const res = runBacktest(sets, M.PROFILES[name]);
  const scopedTrades = dailyApply(sets, NOBTC ? res.trades.filter(t => !/^BTC/.test(t.symbol)) : res.trades);
  const real = scopedTrades.filter(t => t.filled), randomTests = [];
  const N = real.length, sum = a => a.reduce((x, t) => x + t.R, 0), win = a => a.length ? a.filter(t => t.R > 0).length / a.length : 0;
  const geoms = real.map(t => ({ riskPct: t.riskPct, rr: t.rr })).filter(g => g.riskPct > 0 && g.rr > 0);
  const lines = ["KIỂM TRA ĐỐI CHỨNG (vào lệnh ngẫu nhiên) · hồ sơ " + name + " · " + sets.length + " cặp", "Kèo thật: " + N + " lệnh khớp · thắng " + (win(real) * 100).toFixed(0) + "% · " + sum(real).toFixed(1) + "R · TB " + (N ? sum(real) / N : 0).toFixed(3) + "R"];
  const DG = require("./diag.js"); let diagTxt = "";
  if (N >= Math.min(5, +process.env.BT_NULL_MIN || 5)) {
    try {
      const cfg = M.mkCfg(M.PROFILES[name]), dl = ["", "CHẨN ĐOÁN KÈO THẬT (" + N + " lệnh) – tách theo chiều:"].concat(DG.breakdown(real));
      const vr = DG.variants(M, cfg, sets, real);
      dl.push("", "THỬ CÁCH THOÁT LỆNH KHÁC trên đúng " + vr.n + " lệnh thật (vào lệnh y nguyên; dev = 70% đầu theo thời gian, holdout = 30% cuối; chỉ tin nếu CẢ HAI tốt hơn 'gốc'):", ...vr.lines);
      dl.push("", "PHÉP THỬ ĐẶT TRƯỚC TRÊN ĐOẠN DỮ LIỆU CHƯA TỪNG NHÌN (BT_SPLIT_DATE=YYYY-MM-DD để đổi mốc; chạy days=730 thì đoạn CŨ là năm trước):", ...DG.segTest(real, process.env.BT_SPLIT_DATE ? Date.parse(process.env.BT_SPLIT_DATE) : 0), "", DG.gapWarn(sets));
      diagTxt = dl.join("\n");
    } catch (e) { diagTxt = "\n(chẩn đoán lỗi: " + e.message + ")"; }
  }
  if (N < (+process.env.BT_NULL_MIN || 10) || !geoms.length) {
    lines.push("Quá ít lệnh thật để so sánh."); console.log(lines.join("\n"));
    saveNullArtifact(sets, scopedTrades, randomTests, "insufficient_sample", name);
    return;
  }
  const per = Math.max(10, Math.ceil(6000 / Math.max(1, sets.length)));
  const bootstrapSeed = 12345;
  const rng = (() => { let a = bootstrapSeed; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();
  const out = [];
  for (const mode of ["rand", "d1"]) {
    const poolSeed = mode === "rand" ? 7 : 11;
    const pool = M.btNull(sets, M.PROFILES[name], { per, seed: poolSeed, geoms, mode, skipBtc: NOBTC });
    if (pool.length < N * 3) {
      randomTests.push({ mode, poolSize: pool.length, sampleSize: N, candidateSeed: poolSeed, skipped: true, skipReason: "pool below 3x real sample" });
      lines.push("  [" + mode + "] pool chỉ " + pool.length + " lệnh khớp (cần ≥ " + N * 3 + ") – bỏ qua"); continue;
    }
    const B = 3000, sums = [], wins = []; let geS = 0, geW = 0;
    for (let b = 0; b < B; b++) { let s = 0, w = 0; for (let k = 0; k < N; k++) { const t = pool[Math.floor(rng() * pool.length)]; s += t.R; if (t.R > 0) w++; } sums.push(s); wins.push(w / N); if (s >= sum(real)) geS++; if (w / N >= win(real)) geW++; }
    sums.sort((a, b) => a - b); const q = p => sums[Math.min(B - 1, Math.floor(p * B))];
    const q05 = q(0.05), q50 = q(0.5), q95 = q(0.95);
    randomTests.push({
      mode,
      poolSize: pool.length,
      poolWinRate: win(pool),
      poolAvgR: sum(pool) / pool.length,
      sampleSize: N,
      simulations: B,
      samplingWithReplacement: true,
      candidateSeed: poolSeed,
      bootstrapSeed,
      observedTotalR: sum(real),
      observedWinRate: win(real),
      sampleTotalR: { q05, median: q50, q95 },
      probabilityTotalRAtLeastObserved: geS / B,
      probabilityWinRateAtLeastObserved: geW / B,
    });
    lines.push("  [" + (mode === "rand" ? "hướng ngẫu nhiên" : "hướng theo bias D1") + "] pool " + pool.length + " lệnh · thắng " + (win(pool) * 100).toFixed(0) + "% · TB " + (sum(pool) / pool.length).toFixed(3) + "R · mẫu " + N + " lệnh: tổng R trung vị " + q50.toFixed(1) + " (khoảng 5–95%: " + q05.toFixed(1) + " … " + q95.toFixed(1) + ")");
    lines.push("     xác suất ngẫu nhiên ≥ kèo thật: tổng R " + (geS / B * 100).toFixed(1) + "% · winrate " + (geW / B * 100).toFixed(1) + "%  (≤5% = thật hơn xúc xắc rõ; 5–25% = hơi hơn; >25% = chưa phân biệt được với may rủi)");
  }
  lines.push("Lưu ý: baseline vào lệnh tại giá đóng nến M5 với SL/RR lấy từ kèo thật nên so cùng 'khung rủi ro'; kèo thật vào ở vùng POI. Mẫu nhỏ ⇒ chỉ là gợi ý.");
  const txt = lines.join("\n") + diagTxt; console.log("\n===== KẾT QUẢ ĐỐI CHỨNG =====\n" + txt + "\n=============================");
  try { fs.writeFileSync("backtest-null.txt", txt); } catch (e) { }
  saveNullArtifact(sets, scopedTrades, randomTests, "complete", name);
  if (process.env.GITHUB_STEP_SUMMARY) { try { fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, "## Đối chứng ngẫu nhiên\n```\n" + txt + "\n```\n"); } catch (e) { } }
}

/* BT_DATA_DIR: nạp dữ liệu có sẵn thay vì tải từ Bitget. Mỗi cặp một file <SYMBOL>.json = { "d1": [...], "h4": [...], "m15": [...], "m5": [...] }, nến {t,o,h,l,c,v}, t = mili-giây mở nến, sắp xếp tăng dần */
const zlib = require("zlib");
function listData(dir) { try { return fs.readdirSync(dir).filter(f => /\.json(\.gz)?$/i.test(f)); } catch (e) { return []; } }
function loadDir(dir) {
  return listData(dir).map(f => { let buf = fs.readFileSync(path.join(dir, f)); if (/\.gz$/i.test(f)) buf = zlib.gunzipSync(buf); const j = JSON.parse(buf.toString("utf8")); return { symbol: f.replace(/\.json(\.gz)?$/i, "").toUpperCase(), d1: j.d1, h4: j.h4, m15: j.m15, m5: j.m5 }; });
}
function saveDir(dir, sets) { fs.mkdirSync(dir, { recursive: true }); sets.forEach(x => fs.writeFileSync(path.join(dir, x.symbol + ".json.gz"), zlib.gzipSync(JSON.stringify({ d1: x.d1, h4: x.h4, m15: x.m15, m5: x.m5 })))); }
/* lưu/nạp TỪNG CẶP ngay khi tải xong: lỡ job chết giữa chừng (hết RAM, hết giờ) thì lần sau tải tiếp, không mất hàng giờ tải */
function savePair(dir, x) { fs.mkdirSync(dir, { recursive: true }); const f = path.join(dir, x.symbol + ".json.gz"), tmp = f + ".tmp"; fs.writeFileSync(tmp, zlib.gzipSync(JSON.stringify({ d1: x.d1, h4: x.h4, m15: x.m15, m5: x.m5 }))); fs.renameSync(tmp, f); }
function loadPair(dir, sym) { const f = path.join(dir, sym + ".json.gz"); if (!fs.existsSync(f)) return null; try { const j = JSON.parse(zlib.gunzipSync(fs.readFileSync(f)).toString("utf8")); return j.m5 && j.m5.length >= 1000 ? { symbol: sym, d1: j.d1, h4: j.h4, m15: j.m15, m5: j.m5 } : null; } catch (e) { return null; } }
const TF_MS = { d1: 86400000, h4: 14400000, m15: 900000, m5: 300000 };
function coverageReport(sets) {
  const lines = ["| Cặp | Khung | Nến | Nến đầu (UTC) | Nến cuối (UTC) | Gap | Phủ đủ BT_DAYS? |", "|---|---:|---:|---|---|---:|:---:|"];
  const warnings = [];
  sets.forEach(s => Object.keys(TF_MS).forEach(tf => {
    const a = (s[tf] || []).slice().sort((x, y) => x.t - y.t), step = TF_MS[tf];
    let gaps = 0;
    for (let i = 1; i < a.length; i++) gaps += Math.max(0, Math.round((a[i].t - a[i - 1].t) / step) - 1);
    const spanDays = a.length ? (a[a.length - 1].t + step - a[0].t) / 86400000 : 0;
    const enough = a.length > 0 && spanDays >= DAYS;
    const fmt = t => t == null ? "—" : new Date(t).toISOString();
    lines.push(`| ${s.symbol} | ${tf} | ${a.length} | ${fmt(a[0] && a[0].t)} | ${fmt(a[a.length - 1] && a[a.length - 1].t)} | ${gaps} | ${enough ? "Có" : "KHÔNG"} |`);
    if (!enough) warnings.push(`${s.symbol}/${tf}: span ${spanDays.toFixed(1)} ngày < BT_DAYS=${DAYS}`);
  }));
  const header = `COVERAGE · ${sets.length} cặp × 4 khung · yêu cầu ${DAYS} ngày`;
  console.log("\n" + header + "\n" + lines.join("\n"));
  if (warnings.length) console.log("CẢNH BÁO: dữ liệu chưa phủ đủ BT_DAYS:\n  " + warnings.join("\n  "));
  else console.log("Coverage OK: mọi cặp/khung đều phủ đủ BT_DAYS=" + DAYS + ".");
  if (process.env.GITHUB_STEP_SUMMARY) {
    try { fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Coverage dữ liệu\n\n${header}\n\n${lines.join("\n")}\n\n${warnings.length ? "### Cảnh báo\n" + warnings.map(x => `- ${x}`).join("\n") : `Coverage OK: mọi cặp/khung phủ đủ ${DAYS} ngày.`}\n\n`); }
    catch (e) { console.error("Không ghi được coverage vào GITHUB_STEP_SUMMARY: " + e.message); }
  }
}

(async function main() {
  const MOCK = process.env.BT_MOCK === "1";
  let sets = [];
  if (process.env.BT_DATA_DIR && listData(process.env.BT_DATA_DIR).length) {
    sets = loadDir(process.env.BT_DATA_DIR); log("Backtest " + S.__VER + " · profile " + PROFILE + " · nạp " + sets.length + " cặp từ bộ nhớ đệm/thư mục " + process.env.BT_DATA_DIR + " (không tải lại)");
  } else {
    const src = MOCK ? new Mock(NOW, JSON.parse(process.env.MOCK_SPEC || "{}")) : new Bitget(process.env.CACHE_DIR || ".cache", NOW);
    const tickers = await src.tickers(), tmap = {}; tickers.forEach(t => { tmap[t.symbol] = t; });
    let syms = (process.env.BT_SYMBOLS || "").split(",").map(x => x.trim().toUpperCase()).filter(Boolean);
    if (!syms.length) {
      const nx = UNIVERSE === "next35" || UNIVERSE === "next35b", excl = nx ? new Set(preset35()) : null, minVol = CLEAN ? (+process.env.BT_MINVOL || 1e6) : nx ? (+process.env.BT_MINVOL || 5e6) : cfg.universe.minVol;
      let rwa = null; if (CLEAN) { try { rwa = await src.contracts(); } catch (e) { console.error("LỖI: không lấy được metadata hợp đồng để loại RWA (" + e.message + "). Dừng để không chạy trên bộ lẫn cổ phiếu/hàng hoá."); process.exit(2); } if (!MOCK && !Object.keys(rwa).length) { console.error("LỖI: metadata hợp đồng rỗng."); process.exit(2); } }
      syms = tickers.filter(t => /USDT$/.test(t.symbol) && t.quoteVolume >= minVol && !(CRYPTO && NON_CRYPTO.test(t.symbol)) && !(nx && (excl.has(t.symbol) || STABLE.test(t.symbol))) && !(CLEAN && (STABLE.test(t.symbol) || (rwa[t.symbol] && rwa[t.symbol].isRwa)))).sort((a, b) => b.quoteVolume - a.quoteVolume).slice(0, CLEAN ? TOP * 2 + 1 : TOP).map(t => t.symbol);
      if (nx) log("Bộ KIỂM CHỨNG next35: bỏ " + excl.size + " cặp của preset 35, ngưỡng volume " + (minVol / 1e6) + "M USDT, lấy được " + syms.length + " cặp (BTCUSDT chỉ làm tham chiếu)");
    }
    if (!syms.includes("BTCUSDT") && tmap.BTCUSDT) syms.unshift("BTCUSDT");
    syms.sort((a, b) => (a === "BTCUSDT" ? -1 : b === "BTCUSDT" ? 1 : 0));
    log("Backtest " + S.__VER + " · profile " + PROFILE + (CRYPTO ? " · crypto thuần" : "") + " · " + DAYS + " ngày · " + syms.length + " cặp: " + syms.join(", "));
    const W = cfg.bt.window, need = { d1: DAYS + W.d1, h4: DAYS * 6 + W.h4, m15: DAYS * 96 + W.m15, m5: DAYS * 288 + W.m5 };
    const got = {}; let qi = 0, resumed = 0; const SAVE = process.env.BT_SAVE_DIR || "";
    if (SAVE) { try { fs.mkdirSync(SAVE, { recursive: true }); fs.writeFileSync(path.join(SAVE, "_partial"), String(Date.now())); } catch (e) { log("Không tạo được thư mục lưu: " + e.message); } }
    /* tải song song 2 cặp (đặt BT_WORKERS để đổi; trước đây 3 bị Bitget trả 429) (Bitget cho ~20 request/giây/IP; mỗi cặp tự nghỉ 90ms giữa các trang) */
    await Promise.all(Array.from({ length: MOCK ? 1 : Math.max(1, +process.env.BT_WORKERS || 2) }, async () => {
      while (qi < syms.length && !(CLEAN && Object.keys(got).filter(x => x !== "BTCUSDT").length >= TOP)) {
        const sym = syms[qi++];
        try {
          const prev = SAVE ? loadPair(SAVE, sym) : null;
          if (prev) { got[sym] = prev; resumed++; log("  " + sym + ": dùng lại dữ liệu đã tải (tiếp tục từ lần chạy trước)"); continue; }
          const set = { symbol: sym };
          if (CLEAN && sym !== "BTCUSDT") { /* kiểm D1 trước: không đủ lịch sử thì bỏ, khỏi tải 3 khung còn lại */
            set.d1 = await src.history(sym, "d1", need.d1);
            if (set.d1.length < DAYS + 30) { log("  bỏ " + sym + ": D1 chỉ " + set.d1.length + " nến (< " + (DAYS + 30) + ")"); continue; }
          }
          for (const tf of ["d1", "h4", "m15", "m5"]) if (!(tf === "d1" && set.d1)) set[tf] = await src.history(sym, tf, need[tf]);
          if (set.m5.length < 1000 || set.d1.length < 60) { log("  bỏ " + sym + ": thiếu dữ liệu (m5 " + set.m5.length + ", d1 " + set.d1.length + ")"); continue; }
          got[sym] = set; if (SAVE) { try { savePair(SAVE, set); } catch (e) { log("  lưu " + sym + " lỗi: " + e.message); } } log("  " + sym + ": m5 " + set.m5.length + " · m15 " + set.m15.length + " · h4 " + set.h4.length + " · d1 " + set.d1.length);
        } catch (e) { log("  bỏ " + sym + ": " + e.message); }
      }
    }));
    sets = syms.filter(x => got[x]).map(x => got[x]);
    if (CLEAN) { let n = 0; sets = sets.filter(x => x.symbol === "BTCUSDT" || ++n <= TOP); log("Bộ " + UNIVERSE + ": " + (sets.length - (got.BTCUSDT ? 1 : 0)) + " cặp crypto sạch (đủ D1, không RWA)" + (n < TOP ? " — THIẾU so với yêu cầu " + TOP + ", hạ BT_MINVOL hoặc tăng BT_TOP để có thêm" : "")); }
    if (SAVE) { try { fs.unlinkSync(path.join(SAVE, "_partial")); } catch (e) { } log("Đã lưu " + sets.length + " cặp vào " + SAVE + (resumed ? " (" + resumed + " cặp dùng lại từ lần chạy trước)" : "") + " để lần sau không phải tải lại"); }
  }
  if (!sets.length) { log("Không có dữ liệu để backtest."); process.exit(1); }
  coverageReport(sets);
  if (process.env.BT_GRID === "1") return grid(sets);
  if (process.env.BT_NULL === "1") return nullTest(sets);
  if (process.env.BT_COMPARE) return compare(sets);
  const t0 = Date.now();
  const res = runBacktest(sets, OVER); if (NOBTC || DAILY) { if (NOBTC) res.trades = res.trades.filter(t => !/^BTC/.test(t.symbol)); res.trades = dailyApply(sets, res.trades); res.all = M.byGrade(res.trades, cfg.bt.minTrades); res.wf = M.walkForward(res.trades, cfg); }
  const rep = M.btReport(res);
  const per = {}; res.trades.forEach(t => { const p = per[t.symbol] = per[t.symbol] || { n: 0, r: 0 }; p.n++; p.r += (t.R || 0); });
  const lines = [rep, "", "Theo cặp (số kèo / tổng R):"].concat(Object.keys(per).sort((a, b) => per[b].n - per[a].n).map(k => "  " + k + ": " + per[k].n + " / " + per[k].r.toFixed(2)));
  lines.push("", "Profile: " + PROFILE + (CRYPTO ? " · crypto thuần" : "") + " | Dữ liệu: " + sets.length + " cặp · " + DAYS + " ngày · tính toán " + ((Date.now() - t0) / 1000).toFixed(0) + "s" + (MOCK ? " · MOCK (dữ liệu giả)" : ""));
  const txt = lines.join("\n");
  console.log("\n===== KẾT QUẢ BACKTEST =====\n" + txt + "\n============================");
  try { fs.writeFileSync("backtest-trades.json", JSON.stringify(res.trades)); } catch (e) { }
  if (process.env.GITHUB_STEP_SUMMARY) {
    try {
      const perSummary = Object.keys(per).sort((a, b) => per[b].n - per[a].n).map(k => `| ${k} | ${per[k].n} | ${per[k].r.toFixed(2)}R |`);
      fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, "## Backtest đa khung\n```\n" + txt + "\n```\n\n## Theo cặp\n| Cặp | Số kèo | Tổng R |\n|---|---:|---:|\n" + perSummary.join("\n") + "\n");
    } catch (e) { console.error("Không ghi được báo cáo vào GITHUB_STEP_SUMMARY: " + e.message); }
  }
})().catch(e => { console.error(e); process.exit(1); });
