"use strict";
/* Chế độ khớp lệnh KHẮT KHE (BT_STRESS=1), nằm NGOÀI lõi: chỉ ghi đè cfg.bt của các hồ sơ. Không đổi logic tín hiệu (mã băm lõi giữ nguyên). */
const STRESS_BT = { makerFee: 0.0004, takerFee: 0.0012, tickDigits: 3 };
function applyStress(M, on) {
  if (!on || !M.PROFILES) return null;
  Object.keys(M.PROFILES).forEach(k => { const p = M.PROFILES[k] || {}; M.PROFILES[k] = Object.assign({}, p, { bt: Object.assign({}, p.bt || {}, STRESS_BT) }); });
  return STRESS_BT;
}
module.exports = { STRESS_BT, applyStress };
