# PREREG-24 — D: họ ICT theo ĐÚNG định nghĩa trong tài liệu PDF, nến 15m (viết 2027-01-02, TRƯỚC khi chạy)

## 24.1 Vì sao làm
Đối chiếu tài liệu PDF với backtest A (PREREG-21) cho thấy A dùng định nghĩa xấp xỉ: "TBS" của A là râu quét + nến xác nhận (giống TWS), "IDM" của A khác IDM trong tài liệu, OTE và FVG bị test riêng, và không có BOS tiếp diễn, không có khung 7Hr. D test lại đúng các định nghĩa trong PDF. Kỳ vọng trước khi chạy: xác suất ĐẠT thấp (<10%), vì mọi họ tín hiệu giá thuần đã thử đều có E trước phí ≈ 0.

## 24.2 Dữ liệu
Như PREREG-21: 10 mã, nến 15m Binance USDT-M, 2021-12-01 → 2026-12-21, khởi động 30 ngày. SHORT = cùng logic LONG trên nến đối xứng. Giờ New York tính theo DST Mỹ (Chủ nhật thứ 2 tháng 3, 2:00 → Chủ nhật đầu tháng 11, 2:00).

## 24.3 Định nghĩa (khóa)
- **TBS thật:** tìm nến j (1–3 nến trước nến i) có THÂN đóng cửa dưới đáy thấp nhất của 20 nến trước j (đáy đó cách j ≥ 4 nến); nến i (xanh) đóng cửa quay lại trên mức đó; độ vượt (mức − đáy thấp nhất từ j tới i) ≥ 0,05·ATR. Tín hiệu tại đóng nến i, vào ở mở nến i+1. SL = đáy thấp nhất j..i − 0,1·ATR14. TP = +2R.
- **TWS:** nến i có low < đáy 20 nến trước (cách ≥ 4 nến), đóng cửa trên mức đó, độ vượt ≥ 0,05·ATR. Vào ở mở nến i+1; SL = low nến i − 0,1·ATR; TP +2R.
- **OTE∩FVG:** thiết lập quét + CHoCH của PREREG-21 (k=3). Chân sóng = từ low quét đến high cao nhất tới nến CHoCH. Vùng OTE = 61,8%–78,6% hồi từ đỉnh chân sóng. FVG = FVG bò gần nhất hình thành giữa nến quét và CHoCH. Chỉ vào khi OTE và FVG GIAO nhau; limit ở giữa vùng giao; SL = low quét − 0,1·ATR. Hai biến thể TP: +2R; hoặc TP = đỉnh chân sóng (yêu cầu R:R ≥ 2).
- **BOS tiếp diễn (không cần quét):** nến b đóng cửa vượt đỉnh swing đã xác nhận gần nhất (k=3, mỗi đỉnh swing chỉ dùng một lần) khi hai đáy swing gần nhất đang đi lên. Cú đẩy = từ đáy swing gần nhất tới b; OB = nến giảm gần nhất tại hoặc ≤ 3 nến trước đáy cú đẩy; FVG bò nằm trong cú đẩy sau OB, với mép dưới FVG nằm trong [đáy OB, đỉnh OB + 0,25·ATR]. Limit ở max(mép dưới FVG, đỉnh OB); SL = đáy OB − 0,1·ATR; TP +2R.
- **Khung 7Hr (giờ NY):** Á 18:00–01:00, Âu 01:00–08:00, Mỹ 08:00–15:00. Bỏ nhóm thiếu dữ liệu (Á/Âu < 6 giờ hoặc Mỹ < 2 giờ). **P2 (LONG):** Âu quét đáy Á, đóng cửa trên đáy Á và là nến xanh. **P4 (LONG):** Á giảm, Âu giảm và vượt đáy Á. Trong Mỹ, trước 12:00 NY, theo dõi đáy thấp nhất LL từ 08:00 (P4 còn yêu cầu LL < đáy Âu = Mỹ quét đáy Âu). **CISD:** nến đóng cửa trên giá mở của chuỗi nến giảm liên tiếp tạo LL (nếu nến tạo LL là nến tăng thì trên high của nó). Tín hiệu tại đóng nến CISD, vào ở mở nến sau; SL = LL − 0,1·ATR; TP +2R; tối đa một lệnh mỗi phiên Mỹ. **Bias ngày:** biến thể có hậu tố D chỉ vào khi nến ngày trước (mở Á → đóng Mỹ của nhóm trước) cùng chiều lệnh (tiếp diễn).

## 24.4 Lệnh
Kiểm lúc đặt lệnh: rủi ro ∈ [0,3; 5]·ATR14, R:R ≥ 2. Limit hiệu lực 24 nến, hủy nếu chạm TP trước khi khớp; khớp ở min(limit, giá mở); cùng nến khớp chạm SL → SL; không xét TP ở nến khớp. Thoát: SL (gap ở giá mở), TP, hoặc hết 192 nến ở giá đóng. Một lệnh mở mỗi mã mỗi biến thể. Phí 0,15% khứ hồi.

## 24.5 Biến thể (9) và chấm điểm
TBS thật; TWS; OTE∩FVG (TP 2R); OTE∩FVG (TP đỉnh chân sóng); BOS tiếp diễn; P2; P4; P2+bias ngày; P4+bias ngày. N_trials tích lũy = 65 + 9 = **74**. Chấm ở NỬA SAU dữ liệu, CI cụm bootstrap (hướng|ngày UTC, 10.000 lần, seed 777), đuôi mỗi phía 0,05/74/2.

## 24.6 Tiêu chí ĐẠT (từng biến thể)
≥100 cụm; cận dưới CI > 0; cả hai phần tư của nửa sau E(R) > 0; ≥10 mã và ≥60% mã có tổng R > 0; top-5 lệnh thắng ≤ 50% tổng R dương. Biến thể không đủ 100 cụm = KHÔNG ĐẠT (mẫu quá ít để kết luận).

## 24.7 Hạn chế đã biết (ghi trước)
Tín hiệu định nghĩa bằng máy; không kết luận được về người trade tay. OTE∩FVG dự kiến ít lệnh. Bỏ nhóm phiên thiếu dữ liệu dùng độ dài nhóm (ảnh hưởng chỉ ở biên dữ liệu). Bias ngày chỉ gồm "tiếp diễn". Dữ liệu Binance, không funding.

## 24.8 Điều khoản
Chạy MỘT lần. Không biến thể nào ĐẠT → họ ICT đóng cả ở định nghĩa đúng tài liệu; app giữ làm công cụ vẽ. Có biến thể ĐẠT → CHƯA vào kèo báo; chạy forward test (sổ giấy) trước. Mọi lần chạy lại hay sửa tham số sau khi thấy kết quả đều tính thêm vào N_trials.
