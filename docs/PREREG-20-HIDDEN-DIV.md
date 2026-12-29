# PREREG-20 — D2: phân kỳ ẨN RSI / CVD (+ lọc EMA9/21), nến 15m (viết 2026-12-29, TRƯỚC khi chạy)

## 20.1 Giả thuyết
Phân kỳ thường (D1–D5, PREREG-12) là tín hiệu đảo chiều và không có lợi thế. Người dùng quan sát một ca thật (BTC 15m): giá đỉnh thấp hơn nhưng CVD đỉnh cao hơn (phân kỳ ẨN giảm), đồng thời EMA9 cắt xuống EMA21, rồi giá giảm mạnh. Giả thuyết: phân kỳ ẩn là tín hiệu TIẾP DIỄN xu hướng và có kỳ vọng dương sau phí, nhất là khi EMA9/21 cùng hướng. Đối lập (mặc định): không có; MA cắt (PREREG-13) và phân kỳ thường đều không có lợi thế, ca quan sát là chọn lọc.

## 20.2 Dữ liệu
Như PREREG-12: 10 mã (BTC ETH SOL BNB XRP DOGE ADA AVAX LINK LTC), nến 15m Binance USDT-M có taker-buy, 2021-12-01 → 2026-12-21, khởi động 30 ngày. CVD = tổng cộng dồn (2·taker_buy − khối lượng). RSI14 Wilder. Pivot 5 nến mỗi bên; cặp pivot liên tiếp cùng loại cách nhau 8–60 nến. Nửa đầu / nửa sau theo thời gian; nửa sau chia hai phần tư.

## 20.3 Tín hiệu (khóa)
Cặp pivot (p1, p2) liên tiếp, xác nhận ở p2+5 (đóng cửa), vào ở mở nến kế tiếp:
- **SHORT (đỉnh):** giá high(p2) < high(p1) (đỉnh thấp hơn) VÀ chỉ báo ở p2 cao hơn p1: RSI(p2) ≥ RSI(p1) + 1 (R), CVD(p2) > CVD(p1) (C), hoặc cả hai (B).
- **LONG (đáy):** low(p2) > low(p1) (đáy cao hơn) VÀ chỉ báo ở p2 thấp hơn p1 (RSI ≤ −1, CVD <).
- **Lọc EMA (E):** tại nến xác nhận, SHORT cần EMA9 < EMA21, LONG cần EMA9 > EMA21 (EMA khởi tạo bằng SMA, làm mịn chuẩn). N = không lọc.
- Tín hiệu {R, C, B} × lọc {N, E} = 6.

## 20.4 Lệnh
SL = cực trị pivot p2 ± 0,1·ATR14; rủi ro trong [0,5; 3]·ATR14, ngoài thì bỏ. Một lệnh mở mỗi mã mỗi biến thể. Phí 0,15% khứ hồi (maker 0,04% chỉ mô tả). Cách thoát (2): **F** = TP 1,5R, tối đa 32 nến, cùng nến chạm SL và TP tính SL, hết giờ thoát ở giá đóng; **T** = không TP, dừng dời theo (chandelier) cách cực trị có lợi nhất 3·ATR14 (ATR tại nến tín hiệu), cập nhật bằng nến đã đóng, gap thoát ở giá mở cửa, tối đa 96 nến.

## 20.5 Biến thể và cách chọn
6 × 2 = 12 biến thể. Ở nửa đầu, với MỖI cách thoát chọn đúng một biến thể có E(R) cao nhất trong số có ≥300 lệnh. Chấm điểm CHỈ ở nửa sau. Hai kiểm định chính thức; N_trials tích lũy = 34 (32 + 2). CI cụm bootstrap (hướng|ngày UTC, 10.000 lần, seed 777), đuôi mỗi phía 0,05/34/2.

## 20.6 Tiêu chí ĐẠT (từng biến thể được chọn, nửa sau)
≥100 cụm; cận dưới CI > 0; cả hai phần tư của nửa sau E(R) > 0; ≥10 mã và ≥60% mã có tổng R > 0; top-5 lệnh thắng ≤ 50% tổng R dương.

## 20.7 Báo cáo mô tả (không dùng chọn lại)
E trước phí / taker / maker, phí tính theo R, tỉ lệ thoát (TP/SL/trailing/hết giờ), độ đi xa MFE, thống kê lệnh thắng.

## 20.8 Điều khoản
Chạy MỘT lần. KHÔNG ĐẠT → đóng họ phân kỳ (thường và ẩn) làm tín hiệu vào lệnh; dấu phân kỳ ẩn và dấu cắt EMA trong app giữ như công cụ nhìn biểu đồ, không phải kèo. ĐẠT → CHƯA đưa vào kèo báo: chạy forward test trước. Biến thể mới là lần thử mới.
