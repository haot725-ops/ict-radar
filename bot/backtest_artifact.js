"use strict";

const TF_MS = Object.freeze({ d1: 86400000, h4: 14400000, m15: 900000, m5: 300000 });

function isoOrNull(ms) {
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function summarizeTrades(trades) {
  const rows = Array.isArray(trades) ? trades : [];
  const filled = rows.filter(t => t && t.filled);
  const wins = filled.filter(t => Number.isFinite(t.R) && t.R > 0);
  const totalR = filled.reduce((sum, t) => sum + (Number.isFinite(t.R) ? t.R : 0), 0);
  const outcomes = {};
  for (const t of filled) {
    const key = t.result || "unknown";
    outcomes[key] = (outcomes[key] || 0) + 1;
  }
  return {
    signals: rows.length,
    filled: filled.length,
    wins: wins.length,
    winRate: filled.length ? wins.length / filled.length : null,
    totalR,
    avgR: filled.length ? totalR / filled.length : null,
    outcomes,
  };
}

function summarizeCoverage(sets) {
  const frames = Object.keys(TF_MS);
  return (Array.isArray(sets) ? sets : []).map(set => {
    const coverage = {};
    for (const frame of frames) {
      const step = TF_MS[frame];
      const candles = (Array.isArray(set[frame]) ? set[frame] : [])
        .filter(c => c && Number.isFinite(c.t))
        .slice()
        .sort((a, b) => a.t - b.t);
      let gapBars = 0;
      for (let i = 1; i < candles.length; i++) {
        gapBars += Math.max(0, Math.round((candles[i].t - candles[i - 1].t) / step) - 1);
      }
      const first = candles.length ? candles[0].t : null;
      const last = candles.length ? candles[candles.length - 1].t : null;
      coverage[frame] = {
        candles: candles.length,
        firstOpenMs: first,
        firstOpenUtc: isoOrNull(first),
        lastOpenMs: last,
        lastOpenUtc: isoOrNull(last),
        gapBars,
        spanDays: first == null ? 0 : (last + step - first) / 86400000,
      };
    }
    return { symbol: set.symbol, coverage };
  });
}

function jsonSafe(value) {
  const text = JSON.stringify(value, (_key, item) =>
    typeof item === "number" && !Number.isFinite(item) ? null : item
  );
  return text == null ? null : JSON.parse(text);
}

function buildNullArtifact(input) {
  const args = input || {};
  const trades = Array.isArray(args.trades) ? args.trades : [];
  const sets = Array.isArray(args.sets) ? args.sets : [];
  return {
    schemaVersion: 1,
    artifactType: "ict-radar-backtest-null-test",
    generatedAt: args.generatedAt || new Date().toISOString(),
    status: args.status || "complete",
    run: jsonSafe(args.run || {}),
    software: jsonSafe(args.software || {}),
    config: jsonSafe(args.config || {}),
    universe: {
      loadedPairCount: sets.length,
      loadedSymbols: sets.map(set => set.symbol),
      coverage: summarizeCoverage(sets),
    },
    summary: summarizeTrades(trades),
    extraMetrics: jsonSafe(args.extraMetrics || null),
    randomTests: jsonSafe(Array.isArray(args.randomTests) ? args.randomTests : []),
    trades: jsonSafe(trades),
  };
}

module.exports = { buildNullArtifact, summarizeTrades, summarizeCoverage };
