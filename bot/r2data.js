"use strict";
/*
 * Đồng bộ cache backtest với Cloudflare R2 qua rclone.
 * Không chứa credential; workflow truyền credential qua environment variables.
 *
 * Upload: R2_REMOTE=r2:bucket/prefix node bot/r2data.js upload visiondata visiondata-manifest.json
 * Download: R2_REMOTE=r2:bucket/prefix node bot/r2data.js download .btdata visiondata-manifest.json BTCUSDT,ETHUSDT
 */
const fs = require("fs");
const path = require("path");
const cp = require("child_process");

function die(message) { throw new Error(message); }
function run(args) {
  console.log(`rclone ${args.map(x => /secret|key/i.test(x) ? "[redacted]" : x).join(" ")}`);
  cp.execFileSync("rclone", args, { stdio: "inherit" });
}
function remote() {
  const r = process.env.R2_REMOTE;
  if (!r || !/^r2:[^/]+\/.+/.test(r)) die("R2_REMOTE phải có dạng r2:bucket/prefix");
  return r.replace(/\/$/, "");
}
function symbols(value) {
  return String(value || "").split(",").map(x => x.trim().toUpperCase()).filter(Boolean);
}
function upload(dir, manifest) {
  if (!fs.existsSync(dir)) die(`Không có thư mục dữ liệu: ${dir}`);
  const r = remote();
  run(["copy", dir, `${r}/data`, "--include", "*.json.gz", "--checksum", "--transfers", process.env.R2_TRANSFERS || "4", "--checkers", "8"]);
  if (manifest && fs.existsSync(manifest)) run(["copyto", manifest, `${r}/manifest.json`, "--checksum"]);
  else if (manifest) die(`Không có manifest: ${manifest}`);
}
function download(dir, manifest, wanted) {
  fs.mkdirSync(dir, { recursive: true });
  const r = remote();
  run(["copyto", `${r}/manifest.json`, manifest, "--checksum"]);
  const syms = symbols(wanted);
  if (!syms.length) run(["copy", `${r}/data`, dir, "--include", "*.json.gz", "--checksum", "--transfers", process.env.R2_TRANSFERS || "4", "--checkers", "8"]);
  else for (const sym of syms) run(["copyto", `${r}/data/${sym}.json.gz`, path.join(dir, `${sym}.json.gz`), "--checksum"]);
}
function main() {
  const [cmd, a, b, c] = process.argv.slice(2);
  if (cmd === "upload") return upload(a || "visiondata", b || "visiondata-manifest.json");
  if (cmd === "download") return download(a || ".btdata", b || "visiondata-manifest.json", c || process.env.R2_SYMBOLS || "");
  die("Dùng: node bot/r2data.js upload <dir> <manifest> hoặc download <dir> <manifest> [SYMBOL1,SYMBOL2]");
}
if (require.main === module) { try { main(); } catch (e) { console.error("r2data lỗi:", e.message); process.exit(1); } }
module.exports = { symbols };
