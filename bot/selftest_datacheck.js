'use strict';

const assert = require('node:assert/strict');
const { analyzeCandles, compareClosings, monthRange, parseCsv, parseVisionCandles } = require('./datacheck');

const startTime = Date.UTC(2024, 0, 1);
const endTime = startTime + 4 * 5 * 60 * 1000;
const candles = [
  [startTime, '10', '11', '9', '10'],
  [startTime + 5 * 60 * 1000, '10', '11', '9', '11'],
  [startTime + 10 * 60 * 1000, '11', '12', '10', '12'],
  [startTime + 15 * 60 * 1000, '12', '13', '11', '13'],
];
const range = { startTime, endTime, interval: '5m', expectedCount: 4 };

const continuous = analyzeCandles(candles, range);
assert.equal(continuous.retrievedCount, 4, 'all consecutive bars are counted');
assert.equal(continuous.missingBarCount, 0);
assert.deepEqual(continuous.internalGaps, []);
assert.equal(continuous.hasMissingCandles, false);

const missingOne = analyzeCandles([candles[0], candles[1], candles[3]], range);
assert.equal(missingOne.retrievedCount, 3);
assert.equal(missingOne.missingBarCount, 1);
assert.equal(missingOne.internalGaps.length, 1);
assert.equal(missingOne.internalGaps[0].missingBars, 1);
assert.equal(missingOne.internalGaps[0].startUtc, new Date(startTime + 10 * 60 * 1000).toISOString());
assert.equal(missingOne.hasMissingCandles, true);

const duplicateRemoved = analyzeCandles([...candles, candles[1]], range);
assert.equal(duplicateRemoved.retrievedCount, 4, 'duplicate timestamps are removed');
assert.equal(duplicateRemoved.missingBarCount, 0);

const shifted = candles.map((candle, index) => [candle[0], '', '', '', String(10 + index + 0.01)]);
const comparison = compareClosings(candles, shifted);
assert.equal(comparison.overlapCount, 4);
assert.ok(comparison.averageAbsolutePercentageDifference > 0);
assert.ok(comparison.maxAbsolutePercentageDifference >= comparison.averageAbsolutePercentageDifference);
assert.equal(compareClosings(candles, []).overlapCount, 0);

const parsed = parseCsv('open_time,open,high,low,close,close_time\r\n1704067200000,10,11,9,10.5,1704067499999\r\n');
assert.deepEqual(parsed.headers, ['open_time', 'open', 'high', 'low', 'close', 'close_time']);
assert.equal(parsed.rows.length, 1);
assert.equal(parsed.rows[0].open_time, '1704067200000');
assert.equal(parsed.rows[0].close, '10.5');

const headerless = parseCsv('1704067200000,10,11,9,10.5,1704067499999\n1704067500000,10.5,12,10,11.5,1704067799999\n');
assert.equal(headerless.rows.length, 2, 'headerless archives keep their first candle');
assert.equal(headerless.rows[0].column_0, '1704067200000');
assert.equal(headerless.rows[0].column_4, '10.5');
const visionCandles = parseVisionCandles(headerless.rows);
assert.deepEqual(visionCandles, [
  { openTime: '1704067200000', close: '10.5' },
  { openTime: '1704067500000', close: '11.5' },
]);
assert.equal(compareClosings(visionCandles, visionCandles).overlapCount, 2, 'Vision candle objects keep close values for comparison');

const month = monthRange('2024-11', '5m');
assert.equal(month.expectedCount, 30 * 288);
assert.equal(month.startUtc, '2024-11-01T00:00:00.000Z');
assert.equal(month.endUtc, '2024-12-01T00:00:00.000Z');

console.log('selftest_datacheck: all assertions passed');
