# PREREG mục 12 — D1…D5: phân kỳ RSI / CVD, có key level là swing khung lớn (BẢN NHÁP, chưa chấp nhận)
Mở rộng `docs/PREREG.md`. Khóa TRƯỚC khi viết/chạy mã backtest. Chưa xem kết quả nào. N_trials: 15 → 21 (6 biến thể).

## 12.1 Giả thuyết
Phân kỳ giữa giá và RSI báo động sớm; phân kỳ giữa giá và CVD (dòng tiền chủ động thật) xác nhận; vùng swing khung lớn tăng độ tin cậy; tránh đánh ngược khi xu hướng mạnh. Mục đích: xem kèo đảo chiều kiểu này có kỳ vọng dương sau phí không, và phần nào (RSI, CVD, key level, lọc xu hướng) thật sự đóng góp.

## 12.2 Dữ liệu
Nến 15m Binance USDT-M (data.binance.vision) có khối lượng taker-buy, 10 mã (BTC ETH SOL BNB XRP DOGE ADA AVAX LINK LTC), 2021-12-01 → 2026-12-21, khởi động 30 ngày. Nến H1 = gộp 4 nến 15m theo giờ UTC. Delta 15m = 2·taker_buy − khối lượng; CVD = tổng cộng dồn delta từ đầu chuỗi (chỉ so sánh hiệu giữa hai điểm).

## 12.3 Định nghĩa (khóa)
- **Pivot giá 15m:** đỉnh pivot ở nến p nếu high(p) lớn hơn high của 5 nến trước và 5 nến sau (đáy tương tự). Chỉ biết ở nến p+5 (đóng cửa), không dùng sớm hơn.
- **Cặp pivot:** hai đỉnh pivot liên tiếp (p1, p2) cùng loại với 8 ≤ p2−p1 ≤ 60 nến; tín hiệu sinh ở lúc p2 được xác nhận (đóng nến p2+5); vào ở giá mở nến p2+6.
- **Phân kỳ RSI (RSI14 Wilder, nến 15m):** SHORT: high(p2) > high(p1) và RSI(p2) ≤ RSI(p1) − 1; LONG: low(p2) < low(p1) và RSI(p2) ≥ RSI(p1) + 1.
- **Phân kỳ CVD:** SHORT: high(p2) > high(p1) và CVD(p2) < CVD(p1); LONG: low(p2) < low(p1) và CVD(p2) > CVD(p1).
- **Key level:** swing H1 (pivot 5 giờ mỗi bên trên nến H1). Chỉ có hiệu lực từ lúc nến H1 thứ pivot+5 đóng cửa; mất hiệu lực khi có nến H1 đóng cửa vượt qua nó (đóng trên đỉnh swing / dưới đáy swing). SHORT cần một đỉnh swing H1 đang hiệu lực với |high(p2) − mức| ≤ 0,3·ATR14(15m); LONG cần đáy swing H1 tương tự.
- **Lọc xu hướng:** ADX14 (Wilder) trên H1, giá trị của nến H1 đã đóng gần nhất tại lúc tín hiệu, phải < 25.

## 12.4 Biến thể (6 lần thử)
- D1: phân kỳ RSI. D2: phân kỳ CVD. D3a: RSI và CVD cùng phân kỳ trên CÙNG một cặp pivot (đồng thời).
- **D3b (đúng ý "RSI báo động trước, CVD kích hoạt sau"):** (1) *Armed:* cặp pivot (p1,p2) có phân kỳ RSI nhưng CVD CHƯA phân kỳ (CVD(p2) ≥ CVD(p1) với đỉnh; ≤ với đáy), tức dòng tiền vẫn đi theo giá → chưa báo kèo. (2) *Kích hoạt:* trong 60 nến sau p2, đỉnh pivot kế tiếp p3 thỏa high(p3) ≥ high(p2) − 0,3·ATR14 (đỉnh mới hoặc đỉnh kép) và CVD(p3) < CVD(p2) (phân kỳ CVD so với pivot liền trước) → tín hiệu ở lúc p3 xác nhận (p3+5), vào ở mở nến p3+6. Hết 60 nến chưa kích hoạt hoặc giá đã đóng cửa vượt high(p2) + 0,3·ATR thì hủy trạng thái armed. SL = cực trị pivot p3 ± 0,1·ATR14. LONG đối xứng.
- D4: D3b + key level (key level xét tại p3, so với high(p3)). **D5 (ứng viên chính): D4 + lọc xu hướng.**
- Không kiểm riêng giả thuyết "RSI trễ hơn CVD"; D3a so với D3b cho biết việc tách thứ tự có ích không.

## 12.5 Lệnh
Vào ở giá mở nến (pivot tín hiệu)+6 (taker). SL = cực trị của pivot tín hiệu (p2 với D1/D2/D3a, p3 với D3b/D4/D5) ± 0,1·ATR14 (high với SHORT, low với LONG); rủi ro trong [0,5; 3]·ATR14(15m), ngoài thì bỏ. TP = 1,5R toàn phần; cùng nến chạm cả SL và TP tính SL; tối đa 32 nến rồi thoát ở giá đóng; mỗi mã một lệnh một lúc (mỗi biến thể độc lập). Phí + trượt giá 0,15% khứ hồi tính trên giá vào (kịch bản duy nhất; phí thực tế Bitget taker 0,06% mỗi chiều).

## 12.6 Tiêu chí (chạy MỘT lần)
Cụm = chiều + ngày UTC gộp mọi mã. Một biến thể ĐẠT khi đồng thời: ≥100 cụm; cận dưới CI bootstrap theo cụm của E(R) sau phí > 0 (hai phía mức 1 − 0,05/21, 10.000 lần, hạt giống cố định); cả hai nửa thời gian E(R) > 0; ≥10 mã và ≥60% số mã có tổng R dương; 5 lệnh lãi lớn nhất ≤ 50% tổng R dương. ĐẠT chỉ là "đáng kiểm tiếp trên dữ liệu mới", không cho phép dùng tiền thật. KHÔNG ĐẠT thì chốt; không đổi pivot 5/8/60, ngưỡng 0,3 ATR, ADX 25, TP 1,5R hay khung — mỗi đổi là một lần thử mới.
Cách đọc ablation: D1/D2 so với D3 cho biết ghép thêm chỉ báo có ích không; D3a→D3b cho biết thứ tự có ích không; D3b→D4 cho biết key level có ích không; D4→D5 cho biết lọc xu hướng có ích không (chỉ mô tả, không dùng để chọn lại biến thể).

## 12.7 Điều khoản chấp nhận
Chỉ có hiệu lực khi chủ repo ghi "ĐÃ CHẤP NHẬN" kèm ngày. Ngày chấp nhận: ____
ĐÃ CHẤP NHẬN NGÀY 27/12/2026
## 12.8 Làm rõ trước khi chạy (viết khi soạn mã, chưa có kết quả nào)
Hai chỗ 12.4 chưa đủ rõ, chốt như sau (không đổi ý nghĩa):
- **Đỉnh mới trong D3b** chỉ gồm cao hơn đỉnh p2 tối đa 0,3·ATR14: trạng thái armed bị hủy nếu có nến 15m ĐÓNG CỬA vượt (cực trị p2 + 0,3·ATR14 tại lúc p2 xác nhận) trong khoảng từ p2 tới lúc p3 xác nhận. Điều kiện kích hoạt: cực trị(p3) cao hơn (cực trị(p2) − 0,3·ATR14 tại p3 xác nhận) (SHORT).
- **Ứng viên kích hoạt** là MỌI pivot cùng loại xuất hiện trong 60 nến sau p2 (không chỉ pivot kế tiếp), mỗi cái so CVD với CVD(p2) của lần armed; kích hoạt xong thì xóa armed. Cặp pivot mới có phân kỳ RSI mà CVD chưa phân kỳ thì ghi đè armed cũ.
- Tín hiệu hết hiệu lực nếu rủi ro ngoài [0,5; 3]·ATR14. Pivot cùng nến không tạo hai tín hiệu cho một biến thể. ADX tính trên nến H1 gộp từ 4 nến 15m đủ bộ, giá trị của nến H1 đóng gần nhất tại lúc tín hiệu.
- 
