"use strict";
/* Nạp lõi phân tích từ index.html (nguồn logic duy nhất): <script id="core"> + <script id="mtf">.
   Chạy trong vm sandbox, không đụng DOM. Trả về { MTF, analyze, ny, ... } */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

function extract(html, id) {
  const m = new RegExp('<script id="' + id + '">([\\s\\S]*?)</script>').exec(html);
  if (!m) throw new Error("Không thấy <script id=\"" + id + "\"> trong index.html");
  return m[1];
}

function loadLib(file) {
  const html = fs.readFileSync(file || process.env.INDEX_HTML || path.join(__dirname, "..", "index.html"), "utf8");
  const sandbox = { console, Date, Math, JSON, Intl, Object, Array, String, Number, isFinite, parseInt, parseFloat };
  vm.createContext(sandbox);
  vm.runInContext(extract(html, "core"), sandbox, { filename: "core" });
  vm.runInContext(extract(html, "mtf"), sandbox, { filename: "mtf" });
  const m = /var VER = "([^"]+)"/.exec(html);
  sandbox.__VER = m ? m[1] : "?";
  return sandbox;
}
module.exports = { loadLib, extract };
