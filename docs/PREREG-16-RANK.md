# PREREG-16 — Xếp hạng động lượng / đảo chiều theo NGÀY giữa ~30 coin, long-short trung tính (viết 2026-12-28, TRƯỚC khi chạy)

## 16.1 Giả thuyết
Trong cùng một ngày, các coin tăng mạnh nhất vài ngày qua (động lượng) tiếp tục hơn các coin giảm mạnh nhất — hoặc ngược lại (đảo chiều) — đủ để danh mục mua nhóm đầu / bán khống nhóm cuối có lãi SAU phí. Giả thuyết đối lập (mặc định): không có chênh lệch ổn định; phí ăn hết. Khác các họ A–H: tín hiệu là SO SÁNH CHÉO giữa các coin (không phụ thuộc hướng thị trường chung), nến ngày, giữ 1–5 ngày.

## 16.2 Dữ liệu
Nến 1 ngày Binance USDT-M futures (data.binance.vision), 30 coin: BTC ETH BNB SOL XRP DOGE ADA AVAX LINK LTC DOT TRX ATOM NEAR UNI AAVE ETC BCH FIL XLM ALGO SAND MANA AXS VET ICP THETA FTM CRV SUSHI. Coin có <800 ngày dữ liệu bị bỏ. Khoảng 2021-12-01 → 2026-12-21, khởi động 60 ngày. Nửa đầu / nửa sau theo thời gian (điểm giữa).

## 16.3 Biến thể (24, chỉ để SÀNG ở nửa đầu)
- Điểm = lợi suất đóng cửa L ngày (c[d]/c[d−L] − 1), L ∈ {3, 7, 14, 30}. Dấu: M (động lượng: mua điểm cao) hoặc R (đảo chiều: mua điểm thấp). Giữ H ∈ {1, 2, 5} ngày. 4 × 2 × 3 = 24.
- Tín hiệu lúc đóng cửa ngày d (chỉ dùng dữ liệu ≤ d); vào ở MỞ CỬA ngày d+1; thoát ở mở cửa ngày d+1+H; kỳ kế tiếp cách H ngày.
- Mua k = max(3, floor(20% × n)) coin điểm cao nhất, bán khống k coin thấp nhất; trọng số ±0,5/k (trung tính đô la, tổng gộp 1x). Cần ≥12 coin có dữ liệu mỗi kỳ.

## 16.4 Phí
0,15% vòng khứ hồi trên mỗi đơn vị vòng quay (turnover × 0,075% mỗi chiều). Kỳ đầu mua vào toàn bộ. **Giới hạn đã biết: KHÔNG tính phí funding và trượt giá** (bán khống vị thế dài ngày thường bị/được funding; kết quả ĐẠT sẽ cần kiểm lại với funding trước khi tin).

## 16.5 Chọn và chấm điểm
Trong các biến thể có ≥100 kỳ nửa đầu, chọn đúng MỘT có Sharpe (sau phí, năm hóa) nửa đầu cao nhất. Chấm điểm CHỈ trên nửa sau. Hai mươi ba biến thể còn lại chỉ để tham khảo. N_trials tích lũy = 27 (26 + 1). CI bootstrap theo KHỐI 8 kỳ liên tiếp, 10.000 lần, seed 777, đuôi mỗi phía 0,05/27/2.

## 16.6 Tiêu chí ĐẠT (nửa sau)
Cận dưới CI của trung bình/kỳ > 0; trung bình của cả hai nửa của nửa sau > 0; Sharpe nửa sau ≥ 0,5.
Báo cáo mô tả thêm (không dùng chấm): chân mua vs chân bán khống, theo năm, sụt giảm tối đa, vòng quay.

## 16.7 Điều khoản
Chạy MỘT lần; không đổi tham số sau khi thấy kết quả. KHÔNG ĐẠT → đóng họ xếp hạng chéo theo ngày với các tham số này. ĐẠT → CHƯA phải kết luận có lời: bước tiếp là kiểm funding, độ sâu sổ lệnh của các coin nhỏ (bán khống), và forward test. Biến thể mới là lần thử mới.
