"use strict";

const assert = require("assert");
const { buildNullArtifact } = require("./backtest_artifact.js");
let passed = 0;
const ok = (condition, message) => {
  assert(condition, message);
  passed++;
  console.log("PASS: " + message);
};

const artifact = buildNullArtifact({
  generatedAt: "2026-12-07T10:00:00.000Z",
  status: "complete",
  run: { id: "123", commit: "abc123" },
  software: { node: "v22.0.0", coreVersion: "test-core" },
  config: { profile: "loose", days: 90, indexFile: "index.exp.html" },
  sets: [{
    symbol: "TESTUSDT",
    d1: [{ t: 0 }, { t: 2 * 86400000 }],
    h4: [],
    m15: [{ t: 0 }, { t: 900000 }],
    m5: [{ t: 0 }],
  }],
  randomTests: [{ mode: "rand", poolSize: 100, simulations: 3000, upperTailR: 0.12 }],
  trades: [
    { symbol: "TESTUSDT", filled: true, result: "tp1", R: 1.5, fees: 0.04, fund: 0.01, mfe: 1.8, mae: -0.3, t: 1000 },
    { symbol: "TESTUSDT", filled: true, result: "sl", R: -1.1, fees: 0.08, fund: 0.01, mfe: 0.2, mae: -1.0, t: 2000 },
    { symbol: "TESTUSDT", filled: false, result: "unfilled", R: 0, t: 3000 },
  ],
});

ok(artifact.schemaVersion === 1 && artifact.artifactType === "ict-radar-backtest-null-test", "artifact có schema/type ổn định");
ok(artifact.run.id === "123" && artifact.config.indexFile === "index.exp.html", "lưu run metadata và cấu hình lõi");
ok(artifact.universe.loadedPairCount === 1 && artifact.universe.loadedSymbols[0] === "TESTUSDT", "lưu đúng universe đã tải");
ok(artifact.universe.coverage[0].coverage.d1.gapBars === 1, "coverage tính đúng nến thiếu giữa các mốc");
ok(artifact.summary.signals === 3 && artifact.summary.filled === 2, "summary tách số tín hiệu và số khớp");
ok(artifact.summary.wins === 1 && artifact.summary.winRate === 0.5, "summary tính đúng số thắng và win rate");
ok(Math.abs(artifact.summary.totalR - 0.4) < 1e-12 && Math.abs(artifact.summary.avgR - 0.2) < 1e-12, "summary tính R từ lệnh khớp");
ok(artifact.trades[0].fees === 0.04 && artifact.trades[0].fund === 0.01 && artifact.trades[0].mfe === 1.8 && artifact.trades[0].mae === -0.3, "giữ phí, funding, MFE/MAE trong trade rows");
ok(artifact.randomTests[0].simulations === 3000, "giữ cấu hình và kết quả null-test dạng máy đọc được");

console.log("OK " + passed + " FAIL 0");
