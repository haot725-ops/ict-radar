"use strict";
/* Nạp lõi phân tích từ index.html (nguồn logic duy nhất): <script id="core"> + <script id="mtf">.
   Chạy trong vm sandbox, không đụng DOM. Trả về { MTF, analyze, ny, ... } */
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const crypto = require("crypto");

function extract(html, id) {
  const m = new RegExp('<script id="' + id + '">([\\s\\S]*?)</script>').exec(html);
  if (!m) throw new Error("Không thấy <script id=\"" + id + "\"> trong index.html");
  return m[1];
}

/* Dấu vân tay lõi: SHA-256 của <script id="core"> + <script id="mtf"> (12 ký tự đầu). Đổi 1 ký tự logic → đổi mã. UI/CSS không ảnh hưởng. */
function coreHash(core, mtf) { return crypto.createHash("sha256").update(core + "\n\u0000\n" + mtf).digest("hex").slice(0, 12); }

function loadLib(file) {
  const html = fs.readFileSync(file || process.env.INDEX_HTML || path.join(__dirname, "..", "index.html"), "utf8");
  const sandbox = { console, Date, Math, JSON, Intl, Object, Array, String, Number, isFinite, parseInt, parseFloat };
  vm.createContext(sandbox);
  const coreSrc = extract(html, "core"), mtfSrc = extract(html, "mtf");
  vm.runInContext(coreSrc, sandbox, { filename: "core" });
  vm.runInContext(mtfSrc, sandbox, { filename: "mtf" });
  const m = /var VER = "([^"]+)"/.exec(html);
  sandbox.__HASH = coreHash(coreSrc, mtfSrc);
  sandbox.__VER = m ? m[1] : "?";
  return sandbox;
}
module.exports = { loadLib, extract, coreHash };
