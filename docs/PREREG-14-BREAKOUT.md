# PREREG-14 — Breakout kênh Donchian + bộ lọc vùng nén, nến 15m (viết 2026-12-28, TRƯỚC khi chạy)

## 14.1 Giả thuyết
Phá vỡ đỉnh/đáy N nến sau một vùng nén (đi ngang hẹp) có kỳ vọng dương sau phí. Giả thuyết đối lập (mặc định): không có; phá vỡ giả và phí ăn hết lợi thế. Nguồn ý tưởng: video "Breakout Trading — The Logic Behind the Strategy" (P_t > max(P_{t-N}…P_{t-1}) → Mua; P_t < min(…) → Bán; vẽ minh họa sau vùng consolidation, tự ghi "illustrative, not backtested").

## 14.2 Dữ liệu
Giống PREREG-12/13: 10 mã, nến 15m Binance spot, 2021-12-01 → 2026-12-21, khởi động 30 ngày. Nửa đầu / nửa sau theo thời gian; nửa sau chia hai phần tư.

## 14.3 Biến thể (9, chỉ để SÀNG ở nửa đầu)
- N ∈ {20, 50, 100} nến. Long khi giá ĐÓNG CỬA nến i > đỉnh cao nhất của N nến TRƯỚC (i−N…i−1); Short khi đóng cửa < đáy thấp nhất của N nến trước.
- Bộ lọc nén q ∈ {không lọc, 3, 5}: chỉ nhận tín hiệu khi (đỉnh − đáy của N nến trước)/ATR14(nến i−1) < q.

## 14.4 Lệnh (giống PREREG-13)
Vào ở mở nến i+1. SL = cực trị 5 nến gần nhất (đến nến i) ± 0,1·ATR14, rủi ro phải trong [0,5; 3]·ATR14, TP 1,5R, tối đa 32 nến, cùng nến chạm cả SL và TP tính SL, một lệnh mở mỗi biến thể/mã, phí 0,15% vòng khứ hồi.

## 14.5 Chọn và chấm điểm
Trong các biến thể có ≥300 lệnh nửa đầu, chọn đúng MỘT biến thể có E(R) nửa đầu cao nhất. Chấm điểm CHỈ trên nửa sau. Kết quả nửa sau của 8 biến thể còn lại chỉ để tham khảo. N_trials tích lũy = 24 (21 trước + 2 của PREREG-13 + 1 của PREREG-14; tính 24 dù PREREG-13 chạy hay chưa, theo hướng thận trọng). CI cụm bootstrap (hướng|ngày UTC, 10.000 lần, seed 777), đuôi mỗi phía 0,05/24/2.

## 14.6 Tiêu chí ĐẠT (nửa sau)
≥60 cụm; cận dưới CI > 0; cả hai phần tư nửa sau E(R) > 0; ≥10 mã và ≥60% mã có tổng R > 0; top-5 lệnh thắng ≤ 50% tổng R dương.

## 14.7 Điều khoản
Chạy MỘT lần; không đổi tham số/thêm biến thể sau khi thấy kết quả. KHÔNG ĐẠT → đóng họ breakout kênh Donchian trên 15m. Biến thể mới là lần thử mới.

## 14.8 Bổ sung trước khi chạy (2026-12-28, chưa có kết quả nào)
Thêm chiều "cách thoát lệnh" vào lưới sàng, nên số biến thể sàng là **27 (9 × 3 cách thoát)** (chỉ để SÀNG ở nửa đầu; cách chọn, tiêu chí và N_trials không đổi):
- **F**: TP cố định 1,5R, tối đa 32 nến (như mô tả ở trên).
- **T2 / T3**: không TP; SL ban đầu như trên rồi DỜI THEO (chandelier): sau mỗi nến, dừng = cực trị có lợi nhất kể từ lúc vào ∓ 2·ATR14 (T2) hoặc 3·ATR14 (T3) (ATR tại nến tín hiệu); dừng chỉ dời theo hướng có lợi, cập nhật bằng nến đã đóng, kiểm tra từ nến kế tiếp (thận trọng). Nến mở cửa vượt dừng (gap) thì thoát ở giá mở cửa. Tối đa 96 nến (24 giờ), hết hạn đóng theo giá đóng cửa.
- Báo cáo thêm cho biến thể được chọn: số lệnh thắng, R thắng trung bình / trung vị / p90 / **xa nhất** (R sau phí), thời gian giữ lệnh trung bình; bảng sàng có cột R thắng TB và xa nhất (mô tả, không dùng để chọn lại).
