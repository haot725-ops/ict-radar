"use strict";
/* Dấu vân tay lõi: ổn định, đổi khi logic đổi, không đổi khi chỉ đổi UI; được ghi vào sổ giấy. */
const assert = require("assert"), fs = require("fs"), os = require("os"), path = require("path");
const { loadLib, coreHash } = require("./load.js"), trk = require("./track.js"); let n = 0; const ok = (c, m) => { assert(c, m); n++; console.log("PASS: " + m); };
const idx = path.join(__dirname, "..", "index.html"), html = fs.readFileSync(idx, "utf8");
const a = loadLib(idx), b = loadLib(idx);
ok(/^[0-9a-f]{12}$/.test(a.__HASH), "mã băm 12 ký tự hex");
ok(a.__HASH === b.__HASH, "nạp 2 lần ra cùng mã (ổn định)");
const tmp = f => { const p = path.join(os.tmpdir(), "ch_" + process.pid + "_" + f + ".html"); return p; };
const p1 = tmp("ui"); fs.writeFileSync(p1, html.replace("</body>", "<!-- đổi UI --></body>")); ok(loadLib(p1).__HASH === a.__HASH, "đổi chú thích/UI ngoài core+mtf không đổi mã");
const p2 = tmp("mtf"); fs.writeFileSync(p2, html.replace(/(<script id="mtf">)/, "$1/* x */ ")); ok(loadLib(p2).__HASH !== a.__HASH, "đổi 1 ký tự trong mtf → mã đổi");
const p3 = tmp("core"); fs.writeFileSync(p3, html.replace(/(<script id="core">)/, "$1/* x */ ")); ok(loadLib(p3).__HASH !== a.__HASH, "đổi 1 ký tự trong core → mã đổi");
[p1, p2, p3].forEach(p => { try { fs.unlinkSync(p); } catch (e) {} });
ok(coreHash("ab", "c") !== coreHash("a", "bc"), "ranh giới core/mtf được tách (không nhập nhằng)");
const st = {}, sig = { symbol: "BTCUSDT", side: "LONG", grade: "B", quality_score: 5, entry_limit: 100, stop_loss: 99, tp1: 102, rr_tp1: 2, expires_at_utc: new Date(Date.now() + 36e5).toISOString(), ctx: {} };
trk.add(st, sig, 1000, "paper", a.__HASH);
ok(st.paper.open.length === 1 && st.paper.open[0].core === a.__HASH, "hàng sổ giấy mang mã lõi");
trk.add(st, sig, 2000, "paper"); ok(st.paper.open[1].core === null, "không truyền mã → null (tương thích ngược)");
console.log("\ncorehash: " + n + " kiểm tra OK");
