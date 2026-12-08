'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const SYMBOLS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'XRPUSDT', 'LTCUSDT'];
const MONTHS = ['2022-03', '2023-07', '2024-11'];
const INTERVALS = ['5m', '1d'];
const REQUEST_TIMEOUT_MS = 10000;
const WORKER_COUNT = 4;
const BITGET_MIN_SPACING_MS = 100;
let nextBitgetRequestAt = 0;

function parseCsv(text) {
  const input = String(text).replace(/^\uFEFF/, '');
  const records = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (quoted) {
      if (ch === '"' && input[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        quoted = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field.replace(/\r$/, ''));
      if (row.some((value) => value !== '')) records.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length) {
    row.push(field.replace(/\r$/, ''));
    if (row.some((value) => value !== '')) records.push(row);
  }
  if (!records.length) return { headers: [], rows: [] };
  const firstRow = records[0].map((value) => value.trim());
  const hasHeader = !/^\d+$/.test(firstRow[0] || '');
  const headers = hasHeader ? firstRow : firstRow.map((_, index) => `column_${index}`);
  const dataRows = hasHeader ? records.slice(1) : records;
  return {
    headers,
    rows: dataRows.map((values) => Object.fromEntries(
      headers.map((header, index) => [header, values[index] ?? '']),
    )),
  };
}

function parseVisionCandles(rows) {
  return (rows || []).map((row) => ({
    openTime: row.open_time ?? row['open time'] ?? Object.values(row)[0],
    close: row.close ?? Object.values(row)[4],
  }));
}

function monthRange(month, interval) {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error(`Invalid month: ${month}`);
  const [year, monthNumber] = month.split('-').map(Number);
  if (monthNumber < 1 || monthNumber > 12) throw new Error(`Invalid month: ${month}`);
  if (!['5m', '1d'].includes(interval)) throw new Error(`Invalid interval: ${interval}`);
  const startTime = Date.UTC(year, monthNumber - 1, 1);
  const endTime = Date.UTC(year, monthNumber, 1);
  const barMs = interval === '5m' ? 5 * 60 * 1000 : 24 * 60 * 60 * 1000;
  return {
    month,
    startTime,
    endTime,
    startUtc: new Date(startTime).toISOString(),
    endUtc: new Date(endTime).toISOString(),
    barMs,
    expectedCount: (endTime - startTime) / barMs,
  };
}

function candleFields(candle) {
  if (Array.isArray(candle)) return { time: Number(candle[0]), close: Number(candle[4]) };
  if (candle && typeof candle === 'object') {
    const time = Number(candle.openTime ?? candle.open_time ?? candle.timestamp ?? candle.time ?? candle[0]);
    const close = Number(candle.close ?? candle[4]);
    return { time, close };
  }
  return { time: NaN, close: NaN };
}

function analyzeCandles(candles, options = {}) {
  const { startTime, endTime, interval, expectedCount: suppliedExpected } = options;
  const barMs = options.barMs ?? (interval === '5m' ? 300000 : interval === '1d' ? 86400000 : null);
  if (!Number.isFinite(startTime) || !Number.isFinite(endTime) || !Number.isFinite(barMs) || barMs <= 0) {
    throw new Error('analyzeCandles requires numeric startTime/endTime and a supported interval or barMs');
  }
  const expectedCount = Number.isFinite(suppliedExpected) ? suppliedExpected : (endTime - startTime) / barMs;
  const byTime = new Map();
  for (const candle of candles || []) {
    const { time, close } = candleFields(candle);
    if (Number.isFinite(time) && time >= startTime && time < endTime && time % barMs === 0) {
      if (!byTime.has(time)) byTime.set(time, { time, close });
    }
  }
  const times = [...byTime.keys()].sort((a, b) => a - b);
  const missing = [];
  const present = new Set(times);
  for (let timestamp = startTime; timestamp < endTime; timestamp += barMs) {
    if (!present.has(timestamp)) missing.push(timestamp);
  }
  const internalMissing = missing.filter((timestamp) => times.length && timestamp > times[0] && timestamp < times[times.length - 1]);
  const internalGaps = [];
  for (const timestamp of internalMissing) {
    const last = internalGaps[internalGaps.length - 1];
    if (last && last.endTime + barMs === timestamp) {
      last.endTime = timestamp;
      last.missingBars += 1;
    } else {
      internalGaps.push({ startTime: timestamp, endTime: timestamp, missingBars: 1 });
    }
  }
  const available = times.length > 0;
  const count = times.length;
  const start = count ? times[0] : null;
  const end = count ? times[count - 1] : null;
  return {
    retrievedCount: count,
    expectedCount,
    startUtc: start === null ? null : new Date(start).toISOString(),
    endUtc: end === null ? null : new Date(end).toISOString(),
    missingBarCount: available ? Math.max(0, expectedCount - count) : null,
    internalGaps: internalGaps.map((gap) => ({
      startUtc: new Date(gap.startTime).toISOString(),
      endUtc: new Date(gap.endTime).toISOString(),
      missingBars: gap.missingBars,
    })),
    hasMissingCandles: available ? count < expectedCount : null,
    candles: times.map((time) => byTime.get(time)),
  };
}

function compareClosings(leftCandles, rightCandles) {
  const leftByTime = new Map();
  for (const candle of leftCandles || []) {
    const { time, close } = candleFields(candle);
    if (Number.isFinite(time) && Number.isFinite(close)) leftByTime.set(time, close);
  }
  const differences = [];
  for (const candle of rightCandles || []) {
    const { time, close } = candleFields(candle);
    if (!Number.isFinite(time) || !Number.isFinite(close) || !leftByTime.has(time)) continue;
    const base = close;
    const leftClose = leftByTime.get(time);
    if (base === 0) continue;
    differences.push({ time, absolutePercentageDifference: Math.abs(leftClose - close) / Math.abs(base) * 100 });
  }
  const count = differences.length;
  return {
    overlapCount: count,
    averageAbsolutePercentageDifference: count
      ? differences.reduce((sum, item) => sum + item.absolutePercentageDifference, 0) / count
      : null,
    maxAbsolutePercentageDifference: count
      ? Math.max(...differences.map((item) => item.absolutePercentageDifference))
      : null,
  };
}

function endpointFor(sourceName, symbol, interval, month) {
  if (sourceName === 'binance-vision') {
    return `https://data.binance.vision/data/futures/um/monthly/klines/${symbol}/${interval}/${symbol}-${interval}-${month}.zip`;
  }
  if (sourceName === 'binance-usdm-rest') return 'https://fapi.binance.com/fapi/v1/klines';
  if (sourceName === 'bitget-mix-history') return 'https://api.bitget.com/api/v2/mix/market/history-candles';
  return null;
}

function toRecord(sourceName, symbol, interval, month, range, status = {}) {
  const analysis = status.analysis || analyzeCandles([], {
    startTime: range.startTime,
    endTime: range.endTime,
    barMs: range.barMs,
    expectedCount: range.expectedCount,
  });
  return {
    sourceName,
    endpoint: endpointFor(sourceName, symbol, interval, month),
    symbol,
    timeframe: interval,
    month,
    availability: status.availability || 'unavailable',
    httpStatus: status.httpStatus ?? null,
    apiCode: status.apiCode ?? null,
    apiMessage: status.apiMessage ?? null,
    retrievedCount: analysis.retrievedCount,
    expectedCount: analysis.expectedCount,
    startUtc: analysis.startUtc,
    endUtc: analysis.endUtc,
    rangeStartUtc: range.startUtc,
    rangeEndUtc: range.endUtc,
    missingBarCount: analysis.missingBarCount,
    internalGaps: analysis.internalGaps,
    hasMissingCandles: (status.availability || 'unavailable') === 'available' ? analysis.hasMissingCandles : null,
    comparison: null,
    error: status.error || null,
    _candles: analysis.candles,
  };
}

async function fetchWithTimeout(url) {
  return fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
}

function parseApiBody(text) {
  try { return JSON.parse(text); } catch { return null; }
}

function apiFailureMessage(body, fallback) {
  if (body && typeof body === 'object') return body.msg ?? body.message ?? fallback;
  return fallback;
}

function sampleRange(monthInfo, interval) {
  if (interval === '1d') return { ...monthInfo };
  const startTime = monthInfo.startTime + 14 * 86400000;
  const endTime = startTime + 86400000;
  return {
    ...monthInfo,
    startTime,
    endTime,
    startUtc: new Date(startTime).toISOString(),
    endUtc: new Date(endTime).toISOString(),
    expectedCount: (endTime - startTime) / monthInfo.barMs,
  };
}

async function loadVision(symbol, interval, month, monthInfo) {
  const sourceName = 'binance-vision';
  const range = { ...monthInfo };
  const url = `https://data.binance.vision/data/futures/um/monthly/klines/${symbol}/${interval}/${symbol}-${interval}-${month}.zip`;
  let httpStatus = null;
  let apiMessage = null;
  let error = null;
  let candles = [];
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ict-datacheck-'));
  try {
    const response = await fetchWithTimeout(url);
    httpStatus = response.status;
    if (!response.ok) {
      const text = await response.text();
      const body = parseApiBody(text);
      apiMessage = apiFailureMessage(body, text.slice(0, 300) || response.statusText);
      return toRecord(sourceName, symbol, interval, month, range, {
        availability: response.status === 404 ? 'empty' : 'unavailable', httpStatus,
        apiCode: body?.code ?? null, apiMessage, error: `HTTP ${response.status}`,
      });
    }
    const archivePath = path.join(tempDir, 'klines.zip');
    fs.writeFileSync(archivePath, Buffer.from(await response.arrayBuffer()));
    execFileSync('unzip', ['-oq', archivePath, '-d', tempDir], { stdio: 'pipe' });
    const csvPath = fs.readdirSync(tempDir).find((name) => name.toLowerCase().endsWith('.csv'));
    if (!csvPath) throw new Error('ZIP contains no CSV file');
    const parsed = parseCsv(fs.readFileSync(path.join(tempDir, csvPath), 'utf8'));
    candles = parseVisionCandles(parsed.rows);
    const analysis = analyzeCandles(candles, {
      startTime: range.startTime, endTime: range.endTime, barMs: range.barMs, expectedCount: range.expectedCount,
    });
    return toRecord(sourceName, symbol, interval, month, range, {
      availability: analysis.retrievedCount ? 'available' : 'empty', httpStatus,
      apiCode: null, apiMessage: analysis.retrievedCount ? 'OK' : 'ZIP had no usable candles', analysis,
    });
  } catch (err) {
    error = err?.message || String(err);
    return toRecord(sourceName, symbol, interval, month, range, {
      availability: 'unavailable', httpStatus, apiCode: null, apiMessage: error, error,
    });
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

async function loadBinanceRest(symbol, interval, month, range) {
  const sourceName = 'binance-usdm-rest';
  const binanceInterval = interval === '1d' ? '1d' : '5m';
  const url = new URL('https://fapi.binance.com/fapi/v1/klines');
  url.search = new URLSearchParams({
    symbol,
    interval: binanceInterval,
    startTime: String(range.startTime),
    endTime: String(range.endTime - 1),
    limit: '1500',
  }).toString();
  let httpStatus = null;
  try {
    const response = await fetchWithTimeout(url);
    httpStatus = response.status;
    const text = await response.text();
    const body = parseApiBody(text);
    if (!response.ok || !Array.isArray(body)) {
      const message = apiFailureMessage(body, text.slice(0, 300) || response.statusText || 'Unexpected API response');
      return toRecord(sourceName, symbol, interval, range.month, range, {
        availability: response.status === 200 ? 'unavailable' : response.status === 404 ? 'empty' : 'unavailable',
        httpStatus, apiCode: body?.code ?? null, apiMessage: message,
        error: response.ok ? 'Unexpected API response format' : `HTTP ${response.status}`,
      });
    }
    const analysis = analyzeCandles(body, {
      startTime: range.startTime, endTime: range.endTime, barMs: range.barMs, expectedCount: range.expectedCount,
    });
    return toRecord(sourceName, symbol, interval, range.month, range, {
      availability: analysis.retrievedCount ? 'available' : 'empty', httpStatus,
      apiCode: null, apiMessage: analysis.retrievedCount ? 'OK' : 'Empty response', analysis,
    });
  } catch (err) {
    const message = err?.message || String(err);
    return toRecord(sourceName, symbol, interval, range.month, range, {
      availability: 'unavailable', httpStatus, apiCode: null, apiMessage: message, error: message,
    });
  }
}

async function waitForBitgetSlot() {
  const now = Date.now();
  const requestAt = Math.max(now, nextBitgetRequestAt);
  nextBitgetRequestAt = requestAt + BITGET_MIN_SPACING_MS;
  const delay = requestAt - now;
  if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
}

async function loadBitget(symbol, interval, month, range) {
  const sourceName = 'bitget-mix-history';
  const granularity = interval === '1d' ? '1D' : '5m';
  const all = new Map();
  let httpStatus = null;
  let apiCode = null;
  let apiMessage = null;
  let error = null;
  let failed = false;
  let endTime = range.endTime - 1;
  let previousOldest = Infinity;
  const maxPages = Math.ceil(range.expectedCount / 200) + 4;
  try {
    for (let page = 0; page < maxPages; page += 1) {
      await waitForBitgetSlot();
      const url = new URL('https://api.bitget.com/api/v2/mix/market/history-candles');
      url.search = new URLSearchParams({
        symbol,
        productType: 'USDT-FUTURES',
        granularity,
        endTime: String(endTime),
        limit: '200',
      }).toString();
      const response = await fetchWithTimeout(url);
      httpStatus = response.status;
      const text = await response.text();
      const body = parseApiBody(text);
      apiCode = body?.code ?? null;
      apiMessage = body?.msg ?? body?.message ?? (response.ok ? null : text.slice(0, 300) || response.statusText);
      if (!response.ok || !body || (body.code != null && String(body.code) !== '00000')) {
        failed = true;
        error = `HTTP/API failure${response.ok ? '' : ` ${response.status}`}${apiCode == null ? '' : ` code ${apiCode}`}`;
        break;
      }
      const data = Array.isArray(body.data) ? body.data : [];
      if (!data.length) break;
      let oldest = Infinity;
      for (const row of data) {
        const time = Number(Array.isArray(row) ? row[0] : row.ts ?? row.timestamp ?? row.openTime);
        if (!Number.isFinite(time)) continue;
        oldest = Math.min(oldest, time);
        if (time >= range.startTime && time < range.endTime && !all.has(time)) all.set(time, row);
      }
      if (!Number.isFinite(oldest) || oldest <= range.startTime || oldest >= previousOldest) break;
      previousOldest = oldest;
      endTime = oldest - 1;
    }
  } catch (err) {
    failed = true;
    error = err?.message || String(err);
    apiMessage = error;
  }
  const analysis = analyzeCandles([...all.values()], {
    startTime: range.startTime, endTime: range.endTime, barMs: range.barMs, expectedCount: range.expectedCount,
  });
  return toRecord(sourceName, symbol, interval, month, range, {
    availability: failed ? 'unavailable' : analysis.retrievedCount ? 'available' : 'empty',
    httpStatus, apiCode, apiMessage: apiMessage ?? (analysis.retrievedCount ? 'OK' : 'Empty response'),
    error, analysis,
  });
}

function compactRecord(record) {
  const { _candles, ...visible } = record;
  return visible;
}

async function checkItem(symbol, interval, month) {
  const monthInfo = monthRange(month, interval);
  const range = sampleRange(monthInfo, interval);
  // Three item workers run concurrently, and each item performs one source call at a time.
  const vision = await loadVision(symbol, interval, month, monthInfo);
  const rest = await loadBinanceRest(symbol, interval, month, range);
  const bitget = await loadBitget(symbol, interval, month, range);
  for (const record of [vision, rest]) {
    const overlapCandles = record._candles.filter((candle) => candle.time >= range.startTime && candle.time < range.endTime);
    record.comparison = {
      rangeStartUtc: range.startUtc,
      rangeEndUtc: range.endUtc,
      ...compareClosings(overlapCandles, bitget._candles),
    };
  }
  const sources = [vision, rest, bitget].map(compactRecord);
  const item = { symbol, timeframe: interval, month, sources };
  for (const source of sources) {
    console.log(`SOURCE ${symbol} ${interval} ${month} ${source.sourceName} ${source.availability} ${source.retrievedCount}/${source.expectedCount} http=${source.httpStatus ?? '-'} api=${source.apiCode ?? '-'}`);
  }
  const totals = sources.map((source) => `${source.sourceName}:${source.retrievedCount}/${source.expectedCount}`).join(' ');
  console.log(`ITEM ${symbol} ${interval} ${month} ${totals}`);
  return item;
}

async function run() {
  const specs = [];
  for (const symbol of SYMBOLS) for (const interval of INTERVALS) for (const month of MONTHS) specs.push({ symbol, interval, month });
  const results = new Array(specs.length);
  let cursor = 0;
  async function worker() {
    while (true) {
      const index = cursor;
      cursor += 1;
      if (index >= specs.length) return;
      const { symbol, interval, month } = specs[index];
      try {
        results[index] = await checkItem(symbol, interval, month);
      } catch (err) {
        const message = err?.message || String(err);
        const monthInfo = monthRange(month, interval);
        const range = sampleRange(monthInfo, interval);
        const sources = ['binance-vision', 'binance-usdm-rest', 'bitget-mix-history'].map((sourceName) => compactRecord(
          toRecord(sourceName, symbol, interval, month, range, { availability: 'unavailable', error: message, apiMessage: message }),
        ));
        results[index] = { symbol, timeframe: interval, month, sources };
        console.error(`ITEM_ERROR ${symbol} ${interval} ${month} ${message}`);
      }
    }
  }
  await Promise.all(Array.from({ length: WORKER_COUNT }, () => worker()));

  const sourceTotals = {};
  for (const item of results) {
    for (const source of item.sources) {
      const total = sourceTotals[source.sourceName] ||= {
        items: 0, available: 0, empty: 0, unavailable: 0, retrievedCount: 0,
        expectedCount: 0, missingBarCount: 0, itemsWithMissingCandles: 0,
      };
      total.items += 1;
      total[source.availability] += 1;
      total.retrievedCount += source.retrievedCount;
      total.expectedCount += source.expectedCount;
      total.missingBarCount += source.missingBarCount ?? 0;
      if (source.hasMissingCandles) total.itemsWithMissingCandles += 1;
    }
  }
  const output = {
    generatedAt: new Date().toISOString(),
    mode: 'read-only availability check; no backtest cache written',
    symbols: SYMBOLS,
    months: MONTHS,
    intervals: INTERVALS,
    sourceTotals,
    items: results,
  };
  const outputPath = path.resolve(process.env.DATACHECK_OUT || path.join('artifacts', 'datacheck-results.json'));
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, `${JSON.stringify(output, null, 2)}\n`);
  console.log(`SUMMARY ${JSON.stringify(sourceTotals)}`);
  console.log(`JSON ${outputPath}`);
}

if (require.main === module) {
  run().catch((err) => {
    // The per-item workers handle expected failures; this is a last-resort guard.
    console.error(`FATAL ${err?.stack || err}`);
    const fallbackPath = path.resolve(process.env.DATACHECK_OUT || path.join('artifacts', 'datacheck-results.json'));
    try {
      fs.mkdirSync(path.dirname(fallbackPath), { recursive: true });
      fs.writeFileSync(fallbackPath, `${JSON.stringify({ generatedAt: new Date().toISOString(), fatalError: err?.message || String(err), items: [] }, null, 2)}\n`);
    } catch (writeError) {
      console.error(`Could not write fallback JSON: ${writeError?.message || writeError}`);
    }
    process.exitCode = 1;
  });
}

module.exports = { analyzeCandles, compareClosings, monthRange, parseCsv, parseVisionCandles };
