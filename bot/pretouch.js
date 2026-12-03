"use strict";
/* PRE-TOUCH (sổ giấy, KHÔNG gửi Telegram): ghi lại những lần D1 đã có hướng + H4 có POI cùng hướng + giá đang tiến sát POI nhưng M15 chưa có sweep (reason NO_SWEEP).
   Mục đích: đo xem "giá sát POI" thật sự dẫn tới kèo bao nhiêu lần (chạm POI rồi có tín hiệu / chạm mà không có / vô hiệu / hết hạn). Chỉ thống kê, không đổi luật vào lệnh. */
const P = { atrH4: 1.0, expireH: 24, invAtr: 0.25, doneMax: 300, openMax: 60 };
const M15 = 9e5;

/* a = { sym, side: "LONG"|"SHORT", now, h4 (nến thô), tfH4, price }. Trả null nếu không có điểm PRE-TOUCH. */
function detect(M, cfg, a) {
  const dir = a.side === "LONG" ? 1 : a.side === "SHORT" ? -1 : 0; if (!dir || !(a.price > 0)) return null;
  const h4 = M.prep(M.closed(a.h4 || [], a.tfH4, a.now)); if (h4.length < cfg.universe.minH4) return null;
  const A = M.lean(h4, a.tfH4, cfg.swing.h4), atr = A.atr[h4.length - 1]; if (!(atr > 0)) return null;
  const zones = M.poiZones(h4, A, dir, cfg); if (!zones.length) return null;
  let best = null;
  zones.forEach(z => {
    const broken = dir === 1 ? a.price < z.bottom - P.invAtr * atr : a.price > z.top + P.invAtr * atr; if (broken) return;
    const dist = dir === 1 ? Math.max(0, a.price - z.top) : Math.max(0, z.bottom - a.price);
    if (dist > P.atrH4 * atr) return;
    if (!best || dist < best.dist || (dist === best.dist && z.sc > best.z.sc)) best = { z: z, dist: dist };
  });
  if (!best) return null;
  const z = best.z, kinds = zones.filter(o => Math.min(o.top, z.top) - Math.max(o.bottom, z.bottom) > 0).map(o => o.k).filter((k, i, r) => r.indexOf(k) === i);
  return { id: a.sym + "|" + a.side + "|" + z.k + "|" + z.bottom + "|" + z.top, sym: a.sym, side: a.side, t: a.now, zone: { k: z.k, top: z.top, bottom: z.bottom, sc: z.sc }, kinds: kinds,
    price: a.price, distAtr: +(best.dist / atr).toFixed(2), atr4: atr, inv: dir === 1 ? z.bottom - P.invAtr * atr : z.top + P.invAtr * atr, exp: a.now + P.expireH * 36e5, touched: false };
}

function ledger(state) { state.pretouch = state.pretouch || { open: [], done: [] }; return state.pretouch; }

function add(state, e) {
  const L = ledger(state);
  if (L.open.some(o => o.id === e.id)) return false;
  if (L.done.some(o => o.id === e.id && e.t - o.endT < P.expireH * 36e5)) return false;   /* vừa kết thúc, chưa ghi lại */
  if (L.open.length >= P.openMax) return false;
  L.open.push(e); return true;
}

function close(L, o, st, endT) { o.st = st; o.endT = endT; L.done.push(o); if (L.done.length > P.doneMax) L.done = L.done.slice(-P.doneMax); }

/* M15 đã đóng lần lượt từ lúc tạo: vô hiệu (đóng nến vượt mép POI ngược hướng) hoặc chạm POI; hết hạn thì chốt kết quả */
function update(state, now, m15For) {
  const L = ledger(state), keep = [];
  L.open.forEach(o => {
    const cs = (m15For[o.sym] || []).filter(c => c.t >= o.t && c.t + M15 <= now); let ended = false;
    for (const c of cs) {
      if (o.side === "LONG" ? c.c < o.inv : c.c > o.inv) { close(L, o, "INVALID", c.t); ended = true; break; }
      if (!o.touched && (o.side === "LONG" ? c.l <= o.zone.top : c.h >= o.zone.bottom)) { o.touched = true; o.touchT = c.t; }
    }
    if (ended) return;
    if (now >= o.exp) { close(L, o, o.touched ? "TOUCHED_NO_SIGNAL" : "NOT_REACHED", o.exp); return; }
    keep.push(o);
  });
  L.open = keep;
}

/* khi sổ giấy ghi một kèo thật cho cùng cặp + hướng → các PRE-TOUCH đang mở của cặp đó được chốt TRIGGERED */
function link(state, sym, side, now) {
  const L = ledger(state), keep = []; let n = 0;
  L.open.forEach(o => { if (o.sym === sym && o.side === side) { o.touched = true; close(L, o, "TRIGGERED", now); n++; } else keep.push(o); });
  L.open = keep; return n;
}

function stats(done) {
  const c = { TRIGGERED: 0, TOUCHED_NO_SIGNAL: 0, NOT_REACHED: 0, INVALID: 0 }; (done || []).forEach(o => { if (c[o.st] != null) c[o.st]++; });
  const n = (done || []).length, touched = c.TRIGGERED + c.TOUCHED_NO_SIGNAL;
  return { n: n, triggered: c.TRIGGERED, touchedNoSignal: c.TOUCHED_NO_SIGNAL, notReached: c.NOT_REACHED, invalid: c.INVALID, convRate: n ? +(c.TRIGGERED / n).toFixed(3) : null, convOfTouched: touched ? +(c.TRIGGERED / touched).toFixed(3) : null };
}

function line(st) {
  if (!st.n) return "chưa có PRE-TOUCH nào kết thúc";
  return st.n + " đã kết thúc · ra kèo " + st.triggered + " (" + (st.convRate * 100).toFixed(0) + "%) · chạm POI mà không ra kèo " + st.touchedNoSignal + " · chưa tới POI " + st.notReached + " · vô hiệu " + st.invalid;
}

module.exports = { detect, add, update, link, stats, line, P };
