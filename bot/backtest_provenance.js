"use strict";

const fs = require("fs");
const path = require("path");

// Deliberately not .json/.json.gz: backtest.js treats those suffixes as pair data.
const MANIFEST_NAME = "_cache_provenance.manifest";
const MANIFEST_SCHEMA = 1;
const PAIR_FILE_RE = /\.json(?:\.gz)?$/i;

function iso(ms) {
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, "utf8")); }
  catch (_) { return fallback; }
}

function listCacheFiles(cacheDir) {
  let names = [];
  try { names = fs.readdirSync(cacheDir); } catch (_) { return {}; }
  const files = {};
  for (const name of names) {
    if (!PAIR_FILE_RE.test(name) || name.startsWith("_")) continue;
    const symbol = name.replace(PAIR_FILE_RE, "").toUpperCase();
    try {
      const stat = fs.statSync(path.join(cacheDir, name));
      if (!stat.isFile()) continue;
      files[symbol] = {
        file: name,
        sizeBytes: stat.size,
        mtimeMs: stat.mtimeMs,
        filesystemMtimeUtc: iso(stat.mtimeMs),
      };
    } catch (_) { /* File may have been replaced while listing. */ }
  }
  return files;
}

function readManifest(cacheDir) {
  const raw = readJson(path.join(cacheDir, MANIFEST_NAME), null);
  if (!raw || raw.schemaVersion !== MANIFEST_SCHEMA || !raw.entries || typeof raw.entries !== "object") {
    return { schemaVersion: MANIFEST_SCHEMA, updatedAtUtc: null, entries: {} };
  }
  return raw;
}

function snapshotCache(cacheDir) {
  const dir = String(cacheDir || ".btdata");
  const manifest = readManifest(dir);
  return {
    schemaVersion: MANIFEST_SCHEMA,
    capturedAtUtc: new Date().toISOString(),
    cacheDir: dir,
    files: listCacheFiles(dir),
    manifest,
  };
}

function fileChanged(before, after) {
  return !before || before.sizeBytes !== after.sizeBytes || before.mtimeMs !== after.mtimeMs;
}

function accessMode(options, beforeCount) {
  if (options.mock) return "mock_data";
  if (options.dataDir) return "directory_input";
  return beforeCount ? "pair_cache_resume_or_mixed_history_fetch" : "history_fetch";
}

function provenanceForPair(symbol, before, after, prior, options, finishedAtUtc) {
  if (!after) {
    return {
      symbol,
      cacheFile: null,
      sourceProvider: null,
      sourceLocator: null,
      sourceStatus: "not_present_in_save_directory",
      fileStateThisRun: "not_present_after_run",
      cacheWriteObservedAtUtc: null,
      filesystemMtimeUtc: null,
      cacheFileSizeBytes: null,
    };
  }

  const changed = fileChanged(before, after);
  let sourceProvider = null;
  let sourceLocator = null;
  let sourceStatus = "unknown_legacy_cache";
  let cacheWriteObservedAtUtc = null;
  let sourceConfidence = "unknown";

  if (options.mock && changed) {
    sourceProvider = "synthetic mock";
    sourceStatus = "mock_file_written_this_run";
    sourceConfidence = "observed_mock_mode";
    cacheWriteObservedAtUtc = after.filesystemMtimeUtc;
  } else if (changed && !options.dataDir) {
    // With no BT_DATA_DIR, backtest.js uses the Bitget loader unless BT_MOCK=1.
    sourceProvider = "Bitget USDT-M history-candles API";
    sourceLocator = "https://api.bitget.com/api/v2/mix/market/history-candles";
    sourceStatus = "new_or_rewritten_by_default_backtest_loader";
    sourceConfidence = "attributed_to_current_non_mock_loader";
    cacheWriteObservedAtUtc = after.filesystemMtimeUtc;
  } else if (prior && prior.sourceProvider) {
    sourceProvider = prior.sourceProvider;
    sourceLocator = prior.sourceLocator || null;
    sourceStatus = "carried_forward_from_cache_manifest";
    sourceConfidence = prior.sourceConfidence || "prior_manifest";
    cacheWriteObservedAtUtc = prior.cacheWriteObservedAtUtc || null;
  }

  return {
    symbol,
    cacheFile: after.file,
    sourceProvider,
    sourceLocator,
    sourceStatus,
    sourceConfidence,
    fileStateThisRun: changed ? "created_or_modified_during_run" : (prior ? "unchanged_with_manifest" : "unchanged_legacy_cache"),
    cacheWriteObservedAtUtc,
    filesystemMtimeUtc: after.filesystemMtimeUtc,
    cacheFileSizeBytes: after.sizeBytes,
    lastObservedUsedAtUtc: finishedAtUtc || null,
  };
}

function parseOptionalBoolean(value) {
  if (value === true || value === "true" || value === "1") return true;
  if (value === false || value === "false" || value === "0") return false;
  return null;
}

function finalizeProvenance(options) {
  const opts = options || {};
  const cacheDir = String(opts.cacheDir || ".btdata");
  const snapshot = opts.snapshot || { files: {}, manifest: { entries: {} } };
  const beforeFiles = snapshot.files || {};
  const priorManifest = snapshot.manifest || { entries: {} };
  const priorEntries = priorManifest.entries || {};
  const afterFiles = listCacheFiles(cacheDir);
  const finishedAtUtc = opts.finishedAtUtc || new Date().toISOString();
  const loadedSymbols = Array.isArray(opts.loadedSymbols) ? opts.loadedSymbols.map(x => String(x).toUpperCase()) : [];
  const allSymbols = Array.from(new Set([...Object.keys(afterFiles), ...loadedSymbols]));
  const runtime = opts.runtime || {};
  const normalizedRuntime = {
    mock: runtime.mock === true,
    dataDir: runtime.dataDir || null,
    refreshData: runtime.refreshData === true,
    cacheRestoreOutcome: runtime.cacheRestoreOutcome || "not_reported",
    cacheRestoreExactKeyHit: parseOptionalBoolean(runtime.cacheRestoreExactKeyHit),
    runId: runtime.runId || null,
  };

  const entries = {};
  for (const symbol of allSymbols) {
    const entry = provenanceForPair(symbol, beforeFiles[symbol], afterFiles[symbol], priorEntries[symbol], normalizedRuntime, finishedAtUtc);
    entries[symbol] = entry;
  }
  const manifest = {
    schemaVersion: MANIFEST_SCHEMA,
    updatedAtUtc: finishedAtUtc,
    cacheDir,
    entries,
  };
  fs.mkdirSync(cacheDir, { recursive: true });
  fs.writeFileSync(path.join(cacheDir, MANIFEST_NAME), JSON.stringify(manifest, null, 2) + "\n");

  const loadedPairs = loadedSymbols.map(symbol => {
    const pair = entries[symbol] || provenanceForPair(symbol, null, null, null, normalizedRuntime, finishedAtUtc);
    return normalizedRuntime.mock ? {
      ...pair,
      sourceProvider: "synthetic mock",
      sourceLocator: null,
      sourceStatus: "mock_data_used_for_run",
      sourceConfidence: "observed_mock_mode",
    } : pair;
  });
  const providerCounts = {};
  for (const pair of loadedPairs) {
    const key = pair.sourceProvider || "unknown";
    providerCounts[key] = (providerCounts[key] || 0) + 1;
  }
  const changedCount = Object.keys(afterFiles).filter(symbol => fileChanged(beforeFiles[symbol], afterFiles[symbol])).length;
  const dataProvenance = {
    schemaVersion: 1,
    dataAccessMode: accessMode(normalizedRuntime, Object.keys(beforeFiles).length),
    inputDirectory: normalizedRuntime.dataDir,
    cacheDirectory: cacheDir,
    refreshRequested: normalizedRuntime.refreshData,
    actionsCacheRestore: {
      outcome: normalizedRuntime.cacheRestoreOutcome,
      exactKeyHit: normalizedRuntime.cacheRestoreExactKeyHit,
      pairFilesPresentBeforeRun: Object.keys(beforeFiles).length,
    },
    runStartedAtUtc: opts.startedAtUtc || null,
    runFinishedAtUtc: finishedAtUtc,
    pairFilesBeforeRun: Object.keys(beforeFiles).length,
    pairFilesAfterRun: Object.keys(afterFiles).length,
    pairFilesCreatedOrModifiedDuringRun: changedCount,
    providerCounts,
    loadedPairs,
    interpretation: [
      "`cacheWriteObservedAtUtc` is based on the saved file's filesystem mtime after the run; it is not the exact time of the API response.",
      "A reused legacy cache file without a prior provenance manifest has unknown original provider and acquisition time; filesystem mtime alone is not treated as fetch time.",
      "For a new or rewritten non-mock pair file with no BT_DATA_DIR, provider attribution follows this repository's default Bitget backtest loader. Unchanged cache entries retain prior manifest provenance or remain unknown.",
      "Artifact generatedAt is the artifact-generation time and is not a market-data acquisition timestamp.",
    ],
  };

  let artifactUpdated = false;
  const artifactPath = opts.artifactPath;
  if (artifactPath && fs.existsSync(artifactPath)) {
    const artifact = readJson(artifactPath, null);
    if (artifact && typeof artifact === "object") {
      artifact.dataProvenance = dataProvenance;
      fs.writeFileSync(artifactPath, JSON.stringify(artifact, null, 2) + "\n");
      artifactUpdated = true;
    }
  }
  return { artifactUpdated, dataProvenance, manifest };
}

function readTimeFile(file) {
  try { return fs.readFileSync(file, "utf8").trim() || null; }
  catch (_) { return null; }
}

function cli(argv) {
  const [command, ...args] = argv;
  if (command === "snapshot") {
    const [cacheDir, outputPath] = args;
    if (!cacheDir || !outputPath) throw new Error("Usage: snapshot <cacheDir> <snapshotPath>");
    fs.writeFileSync(outputPath, JSON.stringify(snapshotCache(cacheDir), null, 2) + "\n");
    console.log("Captured cache metadata before backtest.");
    return;
  }
  if (command === "finalize") {
    const [artifactPath, cacheDir, snapshotPath, startedPath, finishedPath] = args;
    if (!cacheDir || !snapshotPath || !startedPath || !finishedPath) throw new Error("Usage: finalize <artifactPath|-> <cacheDir> <snapshotPath> <startedAtFile> <finishedAtFile>");
    const snapshot = readJson(snapshotPath, { files: {}, manifest: { entries: {} } });
    const runtime = {
      mock: process.env.BT_MOCK === "1",
      dataDir: process.env.BT_DATA_DIR || null,
      refreshData: process.env.BT_REFRESH_DATA === "1",
      cacheRestoreOutcome: process.env.BT_CACHE_RESTORE_OUTCOME || "not_reported",
      cacheRestoreExactKeyHit: process.env.BT_CACHE_RESTORE_HIT || null,
      runId: process.env.GITHUB_RUN_ID || null,
    };
    const result = finalizeProvenance({
      cacheDir,
      snapshot,
      artifactPath: artifactPath === "-" ? null : artifactPath,
      loadedSymbols: (() => {
        const artifact = artifactPath === "-" ? null : readJson(artifactPath, null);
        return artifact && artifact.universe ? artifact.universe.loadedSymbols || [] : [];
      })(),
      startedAtUtc: readTimeFile(startedPath),
      finishedAtUtc: readTimeFile(finishedPath),
      runtime,
    });
    console.log("Saved cache provenance manifest; artifact " + (result.artifactUpdated ? "updated." : "not present, skipped."));
    return;
  }
  throw new Error("Usage: node bot/backtest_provenance.js <snapshot|finalize> ...");
}

if (require.main === module) {
  try { cli(process.argv.slice(2)); }
  catch (e) {
    // Provenance enrichment must not turn a successful backtest into a failed run.
    console.warn("::warning::Backtest provenance enrichment skipped: " + e.message);
  }
}

module.exports = { MANIFEST_NAME, listCacheFiles, snapshotCache, finalizeProvenance };
