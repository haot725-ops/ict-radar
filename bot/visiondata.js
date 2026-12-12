"use strict";
/*
 * Tải Binance Vision monthly 5m klines và xuất đúng định dạng BT_DATA_DIR.
 * Không sửa runner backtest: mỗi mã là <SYMBOL>.json.gz với d1/h4/m15/m5.
 * D1 được dựng từ đúng 288 nến 5m liên tiếp, mở lúc 16:00 UTC.
 * Khoảng thời gian: VISION_FROM và VISION_TO là ngày UTC, inclusive.
 */
const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");
const cp = require("child_process");

const ROOT = "https://data.binance.vision/data/futures/um/monthly/klines";
const TFMS = { "5m": 300000, "15m": 900000, "4h": 14400000 };
const DAY_MS = 86400000;
const DAY_START_UTC = 16 * 3600000;
const DEFAULT_FROM = "2021-07-01";
const DEFAULT_SIGNAL_FROM = "2022-01-01";
const DEFAULT_TO = "2024-10-31";
const SOURCE_SYMBOL_ALIASES = Object.freeze({ PEPEUSDT: "1000PEPEUSDT", SHIBUSDT: "1000SHIBUSDT" });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const iso = t => new Date(t).toISOString();
function sourceSymbol(symbol) { return SOURCE_SYMBOL_ALIASES[String(symbol || "").toUpperCase()] || String(symbol || "").toUpperCase(); }

function dateOnly(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ""))) throw new Error("Ngày phải có dạng YYYY-MM-DD: " + s);
  const t = Date.parse(s + "T00:00:00.000Z");
  if (!Number.isFinite(t)) throw new Error("Ngày không hợp lệ: " + s);
  return t;
}
function monthKey(t) { return new Date(t).toISOString().slice(0, 7); }
function monthStart(k) { return Date.parse(k + "-01T00:00:00.000Z"); }
function nextMonth(t) { const d = new Date(t); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1); }
function months(from, to) { const out = []; for (let t = monthStart(monthKey(from)); t <= to; t = nextMonth(t)) out.push(monthKey(t)); return out; }
function monthEnd(k) { return nextMonth(monthStart(k)); }
function expectedBars(tf, k) { return Math.round((monthEnd(k) - monthStart(k)) / TFMS[tf]); }
function sha256(buf) { return crypto.createHash("sha256").update(buf).digest("hex"); }
function parseChecksum(s) { const m = String(s).trim().match(/^([a-f0-9]{64})\s+\*?(.+?)\s*$/i); return m ? { hash: m[1].toLowerCase(), file: path.basename(m[2]) } : null; }

function parseCsv(text, tf, from, to) {
  const step = TFMS[tf], rows = [], lines = String(text).trim().split(/\r?\n/);
  for (let i = 1; i < lines.length; i++) {
    const f = lines[i].split(","); if (f.length < 6) continue;
    const t = Number(f[0]), o = Number(f[1]), h = Number(f[2]), l = Number(f[3]), c = Number(f[4]), v = Number(f[5]);
    if (![t, o, h, l, c, v].every(Number.isFinite) || t < from || t >= to) continue;
    if (t % step !== 0 || h < l || o <= 0 || c <= 0) continue;
    rows.push({ t, o, h, l, c, v });
  }
  rows.sort((a, b) => a.t - b.t);
  const seen = new Set(), out = [];
  for (const r of rows) if (!seen.has(r.t)) { seen.add(r.t); out.push(r); }
  return out;
}
function aggregate(rows, step) {
  const groups = new Map();
  for (const r of rows) {
    const t = Math.floor(r.t / step) * step;
    let g = groups.get(t); if (!g) groups.set(t, g = { t, o: r.o, h: r.h, l: r.l, c: r.c, v: 0, n: 0, last: r.t });
    g.h = Math.max(g.h, r.h); g.l = Math.min(g.l, r.l); g.c = r.c; g.v += r.v; g.n++; g.last = r.t;
  }
  return [...groups.values()].filter(g => g.n === step / TFMS["5m"] && g.last === g.t + step - TFMS["5m"]).sort((a, b) => a.t - b.t).map(({ n, last, ...r }) => r);
}
function d1Start(t) { return Math.floor((t - DAY_START_UTC) / DAY_MS) * DAY_MS + DAY_START_UTC; }
function aggregateD1(rows) {
  const groups = new Map();
  for (const r of rows) {
    const t = d1Start(r.t);
    let g = groups.get(t); if (!g) groups.set(t, g = { t, o: r.o, h: r.h, l: r.l, c: r.c, v: 0, n: 0, last: r.t, times: new Set() });
    g.h = Math.max(g.h, r.h); g.l = Math.min(g.l, r.l); g.c = r.c; g.v += r.v; g.n++; g.last = r.t;
    g.times.add(r.t);
  }
  return [...groups.values()]
    .filter(g => g.n === 288 && g.times.size === 288 && g.last === g.t + DAY_MS - TFMS["5m"])
    .sort((a, b) => a.t - b.t)
    .map(({ n, last, times, ...r }) => r);
}
function expectedD1Bars(start, end) {
  let t = d1Start(start); if (t < start) t += DAY_MS;
  let n = 0; for (; t < end; t += DAY_MS) n++;
  return n;
}
function signalEligible(openTime, signalFrom) { return Number.isFinite(openTime) && Number.isFinite(signalFrom) && openTime >= signalFrom; }
function gapStats(rows, step, start, end) {
  const expected = Math.max(0, Math.floor((end - start) / step));
  const set = new Set(rows.map(r => r.t)); let missing = 0, internal = 0;
  for (let t = start; t < end; t += step) if (!set.has(t)) { missing++; if (t > (rows[0]?.t || end) && t < (rows[rows.length - 1]?.t || start)) internal++; }
  return { expected, actual: rows.length, missing, missingPct: expected ? missing / expected : 0, internalGaps: internal };
}
async function get(url) {
  const r = await fetch(url, { headers: { "User-Agent": "ict-radar-visiondata/1.0" } });
  if (!r.ok) { const e = new Error("HTTP " + r.status + " " + url); e.status = r.status; throw e; }
  return Buffer.from(await r.arrayBuffer());
}
async function fetchMonth(symbol, tf, month, tmpDir, manifest, bounds, requestedSymbol = symbol) {
  const zipName = `${symbol}-${tf}-${month}.zip`, base = `${ROOT}/${symbol}/${tf}/${zipName}`;
  const rec = { symbol: requestedSymbol, sourceSymbol: symbol, timeframe: tf, month, zipUrl: base, checksumUrl: base + ".CHECKSUM", status: "missing", httpStatus: null, checksum: null, rows: 0, expected: expectedBars(tf, month), error: null };
  try {
    const [zip, check] = await Promise.all([get(base), get(base + ".CHECKSUM")]);
    rec.httpStatus = 200; rec.checksum = sha256(zip);
    const expected = parseChecksum(check.toString("utf8"));
    if (!expected) throw new Error("CHECKSUM không đọc được");
    if (expected.hash !== rec.checksum) throw new Error(`checksum mismatch: expected ${expected.hash}, got ${rec.checksum}`);
    const zipPath = path.join(tmpDir, zipName);
    fs.writeFileSync(zipPath, zip);
    const csv = cp.execFileSync("unzip", ["-p", zipPath], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    const start = Math.max(bounds.from, monthStart(month));
    const end = Math.min(bounds.to, monthEnd(month));
    const rows = parseCsv(csv, tf, start, end);
    rec.status = "available"; rec.rows = rows.length; rec.coverage = gapStats(rows, TFMS[tf], start, end);
    return { rec, rows };
  } catch (e) {
    rec.error = String(e.message || e); rec.status = e.status === 404 ? "missing" : "error";
    return { rec, rows: [] };
  }
}
function writePair(out, symbol, pair) {
  fs.mkdirSync(out, { recursive: true });
  const file = path.join(out, symbol + ".json.gz"), tmp = file + ".tmp";
  const zlib = require("zlib");
  fs.writeFileSync(tmp, zlib.gzipSync(JSON.stringify({ d1: pair.d1, h4: pair.h4, m15: pair.m15, m5: pair.m5 }), { level: 9 }));
  fs.renameSync(tmp, file);
}
function symbolsFromEnv() {
  if (process.env.VISION_SYMBOLS) return process.env.VISION_SYMBOLS.split(",").map(x => x.trim().toUpperCase()).filter(Boolean);
  const preset = process.env.VISION_SYMBOLS_PRESET || "35";
  const symbols = fs.readFileSync(path.join(__dirname, "symbols35.txt"), "utf8").split(/\s+/).filter(Boolean).map(x => x.toUpperCase());
  if (preset === "35") return symbols;
  if (preset === "h0") return symbols.filter(x => x !== "HYPEUSDT");
  throw new Error("VISION_SYMBOLS_PRESET chỉ hỗ trợ 35, h0 hoặc dùng VISION_SYMBOLS");
}
async function run() {
  const from = dateOnly(process.env.VISION_FROM || DEFAULT_FROM), signalFrom = dateOnly(process.env.VISION_SIGNAL_FROM || DEFAULT_SIGNAL_FROM), to = dateOnly(process.env.VISION_TO || DEFAULT_TO) + DAY_MS;
  if (to <= from) throw new Error("VISION_TO phải không sớm hơn VISION_FROM");
  if (signalFrom < from) throw new Error("VISION_SIGNAL_FROM không được sớm hơn VISION_FROM");
  const bounds = { from, to }, syms = symbolsFromEnv(), ms = months(from, to - 1), out = process.env.VISION_OUT || ".visiondata", tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ict-vision-"));
  fs.mkdirSync(out, { recursive: true });
  const manifest = { schema: 3, generatedAtUtc: new Date().toISOString(), source: "Binance Vision futures UM monthly 5m klines", d1Rule: "16:00 UTC; exactly 288 consecutive 5m bars; incomplete days dropped", fromUtc: iso(from), warmupFromUtc: iso(from), signalFromUtc: iso(signalFrom), toExclusiveUtc: iso(to), signalRule: "loader retains warm-up bars before signalFromUtc; backtest must count trades/results only at or after signalFromUtc", symbols: syms, months: ms, output: out, files: [], pairs: [], warnings: [] };
  let queue = syms.flatMap(symbol => ms.map(month => ({ symbol, sourceSymbol: sourceSymbol(symbol), tf: "5m", month })));
  const workers = Math.max(1, Math.min(6, Number(process.env.VISION_WORKERS || 3))), results = new Map(); let done = 0;
  async function worker() { while (queue.length) { const q = queue.shift(); const r = await fetchMonth(q.sourceSymbol, q.tf, q.month, tmp, manifest, bounds, q.symbol); manifest.files.push(r.rec); const key = q.symbol + "/" + q.tf; if (!results.has(key)) results.set(key, []); results.get(key).push(...r.rows); done++; if (done % 20 === 0) console.log(`Đã xử lý ${done}/${syms.length * ms.length} file 5m`); await sleep(20); } }
  await Promise.all(Array.from({ length: workers }, worker));
  for (const symbol of syms) {
    const m5 = (results.get(symbol + "/5m") || []).sort((a, b) => a.t - b.t), d1 = aggregateD1(m5);
    const pair = { d1, m5, m15: aggregate(m5, TFMS["15m"]), h4: aggregate(m5, TFMS["4h"]) };
    const counts = { d1: d1.length, m5: m5.length, m15: pair.m15.length, h4: pair.h4.length };
    const warnings = [];
    const m5Gap = gapStats(m5, TFMS["5m"], from, to);
    if (m5Gap.missingPct > 0.01) warnings.push(`${symbol}/m5: thiếu ${(m5Gap.missingPct * 100).toFixed(2)}% (${m5Gap.missing}/${m5Gap.expected})`);
    const expectedD1 = expectedD1Bars(from, to), d1Missing = Math.max(0, expectedD1 - d1.length);
    if (expectedD1 && d1Missing / expectedD1 > 0.01) warnings.push(`${symbol}/d1(16:00 UTC): bỏ ${d1Missing}/${expectedD1} ngày do thiếu nến 5m liên tiếp`);
    if (!m5.length || !d1.length) warnings.push(`${symbol}: thiếu dữ liệu 5m hoặc D1 hợp lệ, không ghi pair`); else { writePair(out, symbol, pair); manifest.files.push({ output: symbol + ".json.gz", sha256: sha256(fs.readFileSync(path.join(out, symbol + ".json.gz"))), counts }); }
    manifest.pairs.push({ symbol, counts, firstObservedUtc: m5.length ? iso(m5[0].t) : null, lastObservedUtc: m5.length ? iso(m5[m5.length - 1].t) : null, warnings }); manifest.warnings.push(...warnings);
  }
  const manifestPath = out.replace(/[\\/]$/, "") + "-manifest.json";
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
  const missing = manifest.files.filter(x => x.status === "missing" || x.status === "error");
  console.log(`Hoàn tất: ${manifest.pairs.filter(x => x.counts.m5).length}/${syms.length} cặp, ${missing.length} file nguồn thiếu/lỗi.`);
  if (manifest.warnings.length) console.log("CẢNH BÁO:\n- " + manifest.warnings.join("\n- "));
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Binance Vision 5m → D1\n\n- Nguồn: Binance Vision futures UM monthly 5m\n- D1: ranh giới 16:00 UTC, đủ 288 nến liên tiếp; ngày thiếu bị bỏ\n- Warm-up: ${iso(from)}\n- Chỉ tính lệnh/kết quả từ: ${iso(signalFrom)}\n- Khoảng dữ liệu: ${iso(from)} → ${iso(to)}\n- Cặp: ${syms.length}\n- File nguồn thiếu/lỗi: ${missing.length}\n- Cảnh báo thiếu nến >1%: ${manifest.warnings.length}\n\n${manifest.warnings.slice(0, 100).map(x => `- ${x}`).join("\n")}\n`);
  return manifest;
}
if (require.main === module) run().catch(e => { console.error("visiondata lỗi:", e.stack || e); process.exit(1); });
module.exports = { parseCsv, aggregate, aggregateD1, expectedD1Bars, expectedBars, gapStats, signalEligible, parseChecksum, dateOnly, months, d1Start, sourceSymbol, SOURCE_SYMBOL_ALIASES, symbolsFromEnv, DAY_START_UTC, DEFAULT_FROM, DEFAULT_SIGNAL_FROM, DEFAULT_TO };
