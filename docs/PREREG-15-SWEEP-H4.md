# PREREG-15 — Quét thanh khoản H1 + bias và TP theo đỉnh/đáy H4, giữ 1–2 ngày (viết 2026-12-28, TRƯỚC khi chạy)

## 15.1 Giả thuyết
Vào lệnh sau khi giá quét thanh khoản (đáy/đỉnh swing H1) và đóng cửa quay lại, theo hướng bias H4, với SL ngay sau cú quét và mục tiêu là đỉnh/đáy swing H4 gần nhất, có kỳ vọng dương sau phí. Đối lập (mặc định): không có. Phương pháp mô phỏng thói quen giao dịch của người dùng (SL sau thanh khoản gần nhất, TP đỉnh/đáy H4, R:R ~3).

## 15.2 Dữ liệu
10 mã (BTC, ETH, SOL, BNB, XRP, DOGE, ADA, AVAX, LINK, LTC), nến 1h Binance USDT-M futures (data.binance.vision), 2021-12-01 → 2026-12-21, khởi động 40 ngày. Nến H4 gộp từ H1 theo UTC, chỉ dùng nến H4 ĐÃ ĐÓNG tại thời điểm tín hiệu. Nửa đầu / nửa sau theo thời gian; nửa sau chia hai phần tư.

## 15.3 Tín hiệu (nến H1 thứ i, đóng cửa)
- Swing H1 (k nến mỗi bên, k ∈ {3, 5}): đáy/đỉnh đã xác nhận, chưa bị chạm, tuổi ≤ 48 nến.
- Long: low[i] < mức đáy swing VÀ close[i] > mức đó. Short đối xứng. (Chọn mức mới nhất thỏa điều kiện.)
- Bias (tham số): N = không lọc; S = H4 đã đóng: Long khi close_H4 > SMA50_H4 và SMA50_H4 dốc lên so với 6 nến H4 trước (Short ngược lại).

## 15.4 Lệnh
- Vào ở giá mở cửa nến i+1. SL = cực trị cú quét (low[i] cho Long / high[i] cho Short) ∓ 0,1·ATR14(H1).
- Rủi ro phải trong [0,3·ATR14(H1); 2·ATR14(H4)], ngoài khoảng đó bỏ lệnh.
- Mục tiêu T = đỉnh swing H4 (Long) / đáy swing H4 (Short) đã xác nhận (2 nến H4 mỗi bên) GẦN NHẤT phía trên/dưới giá vào trong 60 nến H4. Không có T → bỏ lệnh. Chỉ nhận lệnh khi R:R tới T ≥ minRR, minRR ∈ {2, 3}.
- Cách thoát: **F** = TP tại T, tối đa 48 nến H1 (2 ngày), hết giờ đóng theo giá đóng cửa; **TR** = không TP, SL dời theo (chandelier) cách cực trị có lợi nhất 1,5·ATR14(H4), tối đa 96 nến H1 (4 ngày). Cùng nến chạm SL và TP tính SL; gap qua dừng thì thoát ở giá mở cửa.
- Một lệnh mở mỗi mã tại một thời điểm. Chạy MỌI tín hiệu, không giới hạn số lệnh/ngày (báo thêm tần suất).
- Phí 0,15% giá vào vòng khứ hồi cho kết quả chính; phí maker 0,04% chỉ để mô tả.

## 15.5 Biến thể và cách chọn
16 biến thể = k {3,5} × bias {N,S} × minRR {2,3} × thoát {F,TR}. Ở nửa đầu, với MỖI cách thoát chọn đúng một biến thể có E(R) cao nhất trong số có ≥150 lệnh. Chấm điểm CHỈ ở nửa sau. Hai kiểm định chính thức → N_trials tích lũy = 26. CI cụm bootstrap (hướng|ngày UTC, 10.000 lần, seed 777), đuôi mỗi phía 0,05/26/2.

## 15.6 Tiêu chí ĐẠT (cho từng biến thể đã chọn, nửa sau)
≥60 cụm; cận dưới CI > 0; hai phần tư của nửa sau đều E(R) > 0; ≥10 mã và ≥60% mã có tổng R > 0; top-5 lệnh thắng ≤ 50% tổng R dương.

## 15.7 Báo cáo mô tả (không dùng để chọn lại)
Tần suất kèo (mỗi ngày, % ngày có ≥1/≥2 kèo), R:R tới T, rủi ro % giá, phí tính theo R, tỉ lệ TP/SL/trailing/hết giờ, kỳ vọng trước phí / phí taker / phí maker, độ đi xa tối đa của giá (MFE: ≥1R, ≥2R, ≥3R, ≥5R), thống kê lệnh thắng. Trình xem `h_viewer.html` chứa mẫu cố định (seed 777): 20 kèo đi xa nhất + mẫu ngẫu nhiên thắng/thua/hết giờ của mỗi biến thể được chọn, để nhìn vùng vào, SL, TP và giá chạy ra sao.

## 15.8 Điều khoản
Chạy MỘT lần. Không sửa tham số/thêm biến thể sau khi thấy kết quả. KHÔNG ĐẠT → đóng họ này; mọi biến thể mới là lần thử mới. (Ghi chú: PREREG-13/14 ghi "spot" nhưng dữ liệu thực tế là futures USDT-M của data.binance.vision, cùng nguồn với các tool trước.)
