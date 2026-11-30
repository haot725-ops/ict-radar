"use strict";
/* Sinh dữ liệu nến giả lập (random walk có chế độ xu hướng + râu quét) để kiểm thử, KHÔNG phải dữ liệu thật */
function rng(seed) { let s = seed >>> 0; return function () { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function gauss(r) { return Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r()); }
function makeM5(days, seed, p0, endMs) {
  const r = rng(seed), n = days * 288, t0 = (endMs || Date.UTC(2026, 10, 29, 0, 0, 0)) - n * 3e5, out = [];
  let p = p0 || 100, drift = 0, volr = 0.0016;
  for (let i = 0; i < n; i++) {
    if (i % 400 === 0) drift = (r() - 0.5) * 0.0006;
    if (i % 900 === 0) volr = 0.0010 + r() * 0.0016;
    const o = p, mv = drift + gauss(r) * volr, c = o * (1 + mv);
    let h = Math.max(o, c) * (1 + Math.abs(gauss(r)) * volr * 0.5), l = Math.min(o, c) * (1 - Math.abs(gauss(r)) * volr * 0.5);
    if (r() < 0.012) { if (r() < 0.5) l *= 1 - volr * (1 + r() * 2); else h *= 1 + volr * (1 + r() * 2); }   /* râu quét */
    out.push({ t: t0 + i * 3e5, o: o, h: h, l: l, c: c, v: 100 + r() * 400 + Math.abs(mv) * 2e5 }); p = c;
  }
  return out;
}
function agg(m5, ms) {
  const out = []; let cur = null;
  for (const k of m5) {
    const b = Math.floor(k.t / ms) * ms;
    if (!cur || cur.t !== b) { if (cur) out.push(cur); cur = { t: b, o: k.o, h: k.h, l: k.l, c: k.c, v: k.v }; }
    else { cur.h = Math.max(cur.h, k.h); cur.l = Math.min(cur.l, k.l); cur.c = k.c; cur.v += k.v; }
  }
  if (cur) out.push(cur); return out;
}
function makeSet(symbol, days, seed, p0, endMs) {
  const m5 = makeM5(days, seed, p0, endMs);
  return { symbol: symbol, m5: m5, m15: agg(m5, 9e5), h4: agg(m5, 144e5), d1: agg(m5, 864e5) };
}
module.exports = { makeSet, makeM5, agg, rng };
