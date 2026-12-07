"use strict";

const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const {
  MANIFEST_NAME,
  listCacheFiles,
  snapshotCache,
  finalizeProvenance,
} = require("./backtest_provenance.js");

let passed = 0;
function ok(condition, message) {
  assert(condition, message);
  passed++;
  console.log("PASS: " + message);
}
function put(file, content) {
  fs.writeFileSync(file, content);
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), "ict-radar-provenance-"));
try {
  const cacheDir = path.join(root, "cache");
  const artifactPath = path.join(root, "backtest-null.json");
  fs.mkdirSync(cacheDir, { recursive: true });

  ok(!/\.json(?:\.gz)?$/i.test(MANIFEST_NAME), "manifest có hậu tố không bị nhận nhầm là file dữ liệu cặp");

  const beforeFresh = snapshotCache(cacheDir);
  put(path.join(cacheDir, "NEWUSDT.json.gz"), "fresh-pair-data");
  put(artifactPath, JSON.stringify({
    artifactType: "ict-radar-backtest-null-test",
    generatedAt: "2026-12-07T10:00:00.000Z",
    universe: { loadedSymbols: ["NEWUSDT"] },
    summary: { filled: 7, totalR: 1.25 },
    trades: [{ symbol: "NEWUSDT", R: 1.25 }],
  }));

  const freshResult = finalizeProvenance({
    cacheDir,
    snapshot: beforeFresh,
    artifactPath,
    loadedSymbols: ["NEWUSDT"],
    startedAtUtc: "2026-12-07T09:00:00.000Z",
    finishedAtUtc: "2026-12-07T09:10:00.000Z",
    runtime: { mock: false, dataDir: null, refreshData: true, cacheRestoreOutcome: "skipped", runId: "test-1" },
  });
  const freshPair = freshResult.dataProvenance.loadedPairs[0];
  ok(freshPair.sourceProvider === "Bitget USDT-M history-candles API", "file mới được gán nguồn theo loader Bitget mặc định khi không mock/directory");
  ok(freshPair.sourceLocator === "https://api.bitget.com/api/v2/mix/market/history-candles", "ghi đúng locator của endpoint Bitget history-candles");
  ok(freshPair.fileStateThisRun === "created_or_modified_during_run", "phân biệt file cache được tạo hoặc ghi lại trong lần chạy");
  ok(freshPair.cacheWriteObservedAtUtc && freshPair.filesystemMtimeUtc, "lưu thời điểm mtime quan sát nhưng không gọi đó là thời điểm response API");
  ok(freshResult.artifactUpdated, "artifact null-test được bổ sung dataProvenance");

  const writtenArtifact = JSON.parse(fs.readFileSync(artifactPath, "utf8"));
  ok(writtenArtifact.summary.filled === 7 && writtenArtifact.trades[0].R === 1.25, "giữ nguyên summary và trade rows khi thêm provenance");
  ok(writtenArtifact.dataProvenance.loadedPairs[0].symbol === "NEWUSDT", "artifact gắn lineage đúng mã đã nạp");

  const beforeReuse = snapshotCache(cacheDir);
  const reuseResult = finalizeProvenance({
    cacheDir,
    snapshot: beforeReuse,
    loadedSymbols: ["NEWUSDT"],
    finishedAtUtc: "2026-12-07T10:00:00.000Z",
    runtime: { mock: false, dataDir: ".btdata", refreshData: false, cacheRestoreOutcome: "success", cacheRestoreExactKeyHit: false, runId: "test-2" },
  });
  const reusedPair = reuseResult.dataProvenance.loadedPairs[0];
  ok(reusedPair.sourceProvider === freshPair.sourceProvider, "giữ nguồn Bitget đã được ghi trong manifest qua lần tái sử dụng cache");
  ok(reusedPair.sourceLocator === freshPair.sourceLocator, "giữ source locator khi tái sử dụng manifest");
  ok(reusedPair.cacheWriteObservedAtUtc === freshPair.cacheWriteObservedAtUtc, "không thay timestamp ghi cache gốc khi file chỉ được dùng lại");
  ok(reusedPair.fileStateThisRun === "unchanged_with_manifest", "đánh dấu cache có manifest nhưng không thay đổi trong lần chạy hiện tại");
  ok(Object.keys(listCacheFiles(cacheDir)).join(",") === "NEWUSDT", "manifest mới không đi vào danh sách cache pair data của loader");
  ok(reuseResult.dataProvenance.actionsCacheRestore.exactKeyHit === false, "lưu rõ restore không phải exact-key hit");

  const legacyDir = path.join(root, "legacy");
  fs.mkdirSync(legacyDir, { recursive: true });
  put(path.join(legacyDir, "OLDUSDT.json.gz"), "legacy-pair-data");
  const beforeLegacy = snapshotCache(legacyDir);
  const legacyResult = finalizeProvenance({
    cacheDir: legacyDir,
    snapshot: beforeLegacy,
    loadedSymbols: ["OLDUSDT"],
    finishedAtUtc: "2026-12-07T11:00:00.000Z",
    runtime: { mock: false, dataDir: ".btdata", refreshData: false },
  });
  const legacyPair = legacyResult.dataProvenance.loadedPairs[0];
  ok(legacyPair.sourceProvider === null && legacyPair.sourceStatus === "unknown_legacy_cache", "cache legacy không có manifest giữ nguồn và thời điểm thu thập là unknown");
  ok(legacyPair.fileStateThisRun === "unchanged_legacy_cache", "phân biệt cache cũ chưa có lineage với cache đã được ghi nhận");
  ok(legacyResult.dataProvenance.interpretation.some(x => x.includes("not the exact time")), "artifact nêu rõ mtime không phải timestamp API chính xác");

  const mockResult = finalizeProvenance({
    cacheDir: legacyDir,
    snapshot: snapshotCache(legacyDir),
    loadedSymbols: ["OLDUSDT"],
    finishedAtUtc: "2026-12-07T12:00:00.000Z",
    runtime: { mock: true, dataDir: null },
  });
  ok(mockResult.dataProvenance.loadedPairs[0].sourceProvider === "synthetic mock", "không gán Bitget cho chế độ mock");

  console.log("OK " + passed + " FAIL 0");
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
