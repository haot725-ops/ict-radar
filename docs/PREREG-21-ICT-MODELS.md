# PREREG-21 — A: mô hình vào lệnh ICT / TBS / CRT, nến 15m, có/không vùng POI H4 (viết 2027-01-01, TRƯỚC khi chạy)

## 21.1 Giả thuyết
Tài liệu người dùng gửi (TBS, CRT, 4 mô hình ICT) nói lợi thế đến từ việc ghép: quét thanh khoản + CHoCH + vào ở FVG/OTE, đặc biệt khi quét xảy ra trong vùng POI khung lớn. H3 (PREREG-18) đã thử "nến xác nhận" và âm. Phần CHƯA thử: (1) yêu cầu vùng POI H4, (2) vào bằng lệnh giới hạn ở FVG/OTE thay vì theo thị trường, (3) quét đáy bằng nhau (EQL), (4) CRT khung H1. Đây là thử nghiệm đó. Kỳ vọng trước khi chạy: xác suất ĐẠT thấp (<10%), vì mọi họ tín hiệu giá thuần đã thử đều không có lợi thế trước phí.

## 21.2 Dữ liệu
Như PREREG-20: 10 mã (BTC ETH SOL BNB XRP DOGE ADA AVAX LINK LTC), nến 15m Binance USDT-M, 2021-12-01 → 2026-12-21, khởi động 30 ngày. SHORT = chạy đúng logic LONG trên nến đối xứng.

## 21.3 Định nghĩa (khóa; k = 3 nến mỗi bên cho pivot, xác nhận sau 3 nến đóng)
- **Quét (sweep):** nến i có low thấp hơn một đáy swing đã xác nhận, chưa bị chọc, không quá 80 nến tuổi, và ĐÓNG CỬA trên mốc đó (mốc = cao nhất trong các đáy bị chọc). Nến quét kế tiếp thay thiết lập cũ.
- **CHoCH:** trong 20 nến sau nến quét, nến đầu tiên ĐÓNG CỬA trên đỉnh swing đã xác nhận gần nhất trước/tại nến quét. Nếu trước đó có nến tạo low thấp hơn low nến quét → hủy.
- **POI H4:** FVG bò H4 (high nến 1 < low nến 3) đã hình thành xong, chưa có nến H4 nào đóng dưới đáy vùng, tuổi ≤ 30 nến H4; low nến quét nằm trong [đáy vùng − 0,5·ATR15, đỉnh vùng]. Chỉ dùng nến H4 đã đóng trước nến quét.
- **FVG vào lệnh:** FVG bò gần nhất hình thành giữa nến quét và nến CHoCH; giá limit = giữa vùng. **IDM:** trong nhịp đó có đáy nhỏ (1 nến mỗi bên) bị quét lại mà không thủng low nến quét; chỉ khi có IDM mới vào FVG. **OTE:** limit ở 70,5% chân sóng (từ low quét đến high cao nhất tới nến CHoCH). **BOX:** nến quét chọc ≥2 đáy bằng nhau (chênh ≤ 0,15·ATR); vào thị trường ở mở nến sau CHoCH.
- **TBS:** nến i có low < đáy thấp nhất 20 nến trước và đóng cửa trên mức đó; nến i+1 đóng trên high nến i; vào ở mở nến i+2. **CRT:** nến H1 thứ hai có low < low nến H1 thứ nhất nhưng đóng trên low đó; vào ở mở nến 15m đầu tiên sau khi H1 đóng.

## 21.4 Lệnh
SL = low nến quét − 0,1·ATR14 (CRT: low nến H1 thứ hai). TP = high cao nhất 48 nến 15m trước nến quét (CRT: high nến H1 thứ nhất). Bắt buộc R:R ≥ 2 và rủi ro trong [0,3; 5]·ATR14, kiểm tại lúc đặt lệnh (giá limit hoặc giá mở); không đạt → bỏ. Lệnh limit hiệu lực 24 nến, hủy nếu giá chạm TP trước khi khớp; khớp ở min(limit, giá mở); nếu cùng nến khớp lại chạm SL thì tính SL; không xét TP ở chính nến khớp. Thoát: SL (có gap thì ở giá mở), TP, hoặc hết 192 nến ở giá đóng. Một lệnh mở mỗi mã mỗi biến thể. Phí 0,15% khứ hồi (maker 0,04% chỉ mô tả).

## 21.5 Biến thể (11) và chấm điểm
FVG×{POI, không}, IDM×POI, OTE×{POI, không}, BOX×{POI, không}, TBS×{không, POI}, CRT×{không, POI}. KHÔNG chọn lọc: cả 11 đều chấm ở NỬA SAU dữ liệu (nửa đầu chỉ in để tham khảo). N_trials tích lũy = 34 + 11 + 12 (PREREG-22) = **57**. CI cụm bootstrap (hướng|ngày UTC, 10.000 lần, seed 777), đuôi mỗi phía 0,05/57/2.

## 21.6 Tiêu chí ĐẠT (từng biến thể)
≥100 cụm; cận dưới CI > 0; cả hai phần tư của nửa sau E(R) > 0; ≥10 mã và ≥60% mã có tổng R > 0; top-5 lệnh thắng ≤ 50% tổng R dương.

## 21.7 Báo cáo mô tả
E trước phí / sau phí maker, phí theo R, tỉ lệ thoát, độ đi xa MFE, thống kê lệnh thắng. Không dùng để chọn lại.

## 21.8 Điều khoản
Chạy MỘT lần. Không biến thể nào ĐẠT → đóng họ ICT/TBS/CRT làm tín hiệu tự động (app giữ như công cụ vẽ/nhìn). Có biến thể ĐẠT → CHƯA vào kèo báo: chạy forward test (sổ giấy) trước. Mọi lần chạy lại hay sửa tham số sau khi thấy kết quả đều tính thêm vào N_trials.
