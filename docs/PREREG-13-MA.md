# PREREG-13 — Họ MA (EMA/SMA) trên nến 15m (viết 2026-12-28, TRƯỚC khi chạy)

## 13.1 Giả thuyết
Có tổ hợp MA (EMA/SMA, cắt nhau hoặc hồi về MA) cho kỳ vọng dương sau phí trên 15m. Giả thuyết đối lập (mặc định): không có, MA chỉ là bộ lọc hướng.

## 13.2 Dữ liệu
Giống PREREG-12: 10 mã (BTC, ETH, SOL, BNB, XRP, DOGE, ADA, AVAX, LINK, LTC), nến 15m Binance spot (data.binance.vision), 2021-12-01 → 2026-12-21, khởi động 30 ngày. Nửa đầu = nửa thời gian đầu (tm), nửa sau = nửa còn lại; nửa sau chia tiếp thành hai phần tư.

## 13.3 Biến thể (80, chỉ để SÀNG ở nửa đầu)
- Luật: **X** cắt nhau (MA nhanh cắt MA chậm; vào theo hướng cắt) · **P** hồi về MA (xu hướng: nhanh>chậm và chậm đang dốc lên so với 5 nến trước; nến chạm MA nhanh bằng bóng, đóng cửa lại phía xu hướng, nến cùng màu hướng lệnh, nến trước đóng cửa phía xu hướng; đối xứng cho Short).
- Loại MA (nhanh/chậm): EE, SS, ES (nhanh EMA, chậm SMA), SE.
- Cặp (nhanh/chậm): 9/21, 9/50, 20/50, 20/100, 50/200.
- Bộ lọc: N (không) · T (Long chỉ khi đóng cửa > SMA200 15m; Short chỉ khi < SMA200).
2 × 4 × 5 × 2 = 80.

## 13.4 Lệnh (giống D/S)
Tín hiệu ở nến đóng cửa i, vào ở mở nến i+1. SL = cực trị 5 nến gần nhất (đến nến i) ± 0,1·ATR14; rủi ro phải trong [0,5; 3]·ATR14. TP = 1,5R. Tối đa 32 nến, hết hạn thì đóng theo giá đóng cửa. Cùng nến chạm cả SL và TP → tính SL. Một lệnh mở tại một thời điểm cho mỗi biến thể/mã. Phí vòng khứ hồi 0,15% giá vào (≈ taker Bitget + trượt giá nhỏ).

## 13.5 Chọn và chấm điểm (chống chọn nhầm cặp may mắn)
1. Với mỗi luật (X, P), trong các biến thể có ≥300 lệnh ở nửa đầu, chọn đúng **một** biến thể có E(R) nửa đầu cao nhất.
2. Chấm điểm **chỉ** trên nửa sau của hai biến thể đã chọn. Kết quả nửa sau của 78 biến thể còn lại chỉ để tham khảo, không dùng để kết luận.
3. N_trials tích lũy = 21 + 2 = **23**. CI cụm bootstrap (cụm = hướng|ngày UTC xuyên mã, 10.000 lần, seed 777) với đuôi mỗi phía 0,05/23/2.

## 13.6 Tiêu chí ĐẠT (cho từng biến thể đã chọn, trên nửa sau)
≥60 cụm; cận dưới CI > 0; cả hai phần tư của nửa sau đều E(R) > 0; ≥10 mã có dữ liệu và ≥60% mã có tổng R > 0; top-5 lệnh thắng ≤ 50% tổng R dương. Thiếu một điều kiện = KHÔNG ĐẠT.

## 13.7 Điều khoản
Chạy MỘT lần. Không sửa tham số, không thêm biến thể sau khi thấy kết quả. Nếu KHÔNG ĐẠT: đóng họ MA như tín hiệu vào lệnh; có thể dùng MA như bộ lọc hướng hiển thị trên biểu đồ nhưng không coi là có lợi thế. Mọi biến thể mới là lần thử mới (tăng N_trials).

## 13.8 Bổ sung trước khi chạy (2026-12-28, chưa có kết quả nào)
Thêm chiều "cách thoát lệnh" vào lưới sàng, nên số biến thể sàng là **240 (80 × 3 cách thoát)** (chỉ để SÀNG ở nửa đầu; cách chọn, tiêu chí và N_trials không đổi):
- **F**: TP cố định 1,5R, tối đa 32 nến (như mô tả ở trên).
- **T2 / T3**: không TP; SL ban đầu như trên rồi DỜI THEO (chandelier): sau mỗi nến, dừng = cực trị có lợi nhất kể từ lúc vào ∓ 2·ATR14 (T2) hoặc 3·ATR14 (T3) (ATR tại nến tín hiệu); dừng chỉ dời theo hướng có lợi, cập nhật bằng nến đã đóng, kiểm tra từ nến kế tiếp (thận trọng). Nến mở cửa vượt dừng (gap) thì thoát ở giá mở cửa. Tối đa 96 nến (24 giờ), hết hạn đóng theo giá đóng cửa.
- Báo cáo thêm cho biến thể được chọn: số lệnh thắng, R thắng trung bình / trung vị / p90 / **xa nhất** (R sau phí), thời gian giữ lệnh trung bình; bảng sàng có cột R thắng TB và xa nhất (mô tả, không dùng để chọn lại).
