# PREREG-18 — H3: quét thanh khoản H1 → chờ nến xác nhận (kiểu CISD) rồi mới vào (viết 2026-12-29, TRƯỚC khi chạy)

## 18.1 Giả thuyết
Phần lớn kèo thua của H/H2 là vào ngay ở nến quét đầu tiên trong khi giá còn quét sâu hơn, hoặc giá phá vỡ đi tiếp. Chờ một nến xác nhận đóng cửa vượt mốc tham chiếu, rồi vào ở mốc tham chiếu (hoặc ngay sau nến xác nhận), với SL sau râu cực trị của cả hai nến, làm kỳ vọng sau phí dương. Đối lập (mặc định): không có; H/H2 cho thấy quét thanh khoản không mang thông tin hướng đi, nến xác nhận chỉ làm kèo ít đi và vào giá xấu hơn. Nguồn: ý tưởng và ảnh kèo thật do người dùng cung cấp (2026-12-29).

## 18.2 Dữ liệu và khung
Giống PREREG-15/17: 10 mã, nến 1h Binance USDT-M, 2021-12-01 → 2026-12-21, H4 gộp từ H1, nửa đầu/nửa sau theo thời gian. Nến quét S, mốc thanh khoản (swing H1 k=5, tuổi ≤ 48), mục tiêu H4 gần nhất, R:R ≥ 3, rủi ro trong [0,3·ATR14(H1); 2·ATR14(H4)], một lệnh mở mỗi mã, phí 0,15% (maker 0,04% chỉ mô tả), tối đa 48 nến sau khi vào. Không lọc bias; xu hướng H4 chỉ gắn nhãn (như PREREG-17).

## 18.3 Quy tắc kèo (Long; Short đối xứng)
1. S: nến chọc qua mốc và đóng cửa quay lại trên mốc (như PREREG-15).
2. Nến xác nhận C = nến ngay sau S: phải ĐÓNG CỬA trên mốc tham chiếu ref VÀ trên mốc thanh khoản; nếu không → không có kèo.
3. ref ∈ { O = giá mở cửa của S; L = mốc thanh khoản; C = CISD: giá mở cửa của nến đầu tiên trong chuỗi nến giảm liên tiếp (tối đa 8 nến) kết thúc ở S (nếu S là nến giảm) hoặc ở nến trước S; không có chuỗi → không có kèo }.
4. Cách vào ent ∈ { LIM = lệnh giới hạn tại ref, khớp ở nến đầu tiên (trong 6 nến từ nến thứ hai sau S) có low ≤ ref, giá khớp = min(ref, mở cửa nến đó); MKT = giá mở cửa của nến ngay sau C }. Không khớp trong 6 nến → bỏ.
5. SL = min(low S, low C) − 0,5·ATR14(H1 tại S). TP = đỉnh H4 gần nhất, R:R ≥ 3. Nến khớp lệnh được mô phỏng đầy đủ (SL ưu tiên nếu cùng nến chạm SL và TP).
6. Lọc sideway chop ∈ {tắt, bật}: bật = trong 7 nến (5 nến trước S, S, C) có ≥2 lần đóng cửa dưới mốc VÀ ≥2 lần đóng cửa trên mốc → bỏ.
7. Thoát ex ∈ { F = TP cố định; B = như F nhưng khi giá đã đi ≥ +1R thì dời SL về giá vào (hòa vốn), có hiệu lực từ nến kế tiếp }.

## 18.4 Biến thể và cách chọn
3 (ref) × 2 (ent) × 2 (chop) × 2 (ex) = 24 biến thể. Ở nửa đầu, với MỖI cách thoát (F, B) chọn đúng một biến thể có E(R) cao nhất trong số có ≥150 lệnh. Chấm điểm CHỈ ở nửa sau. Hai kiểm định chính thức; N_trials tích lũy = 31 (29 + 2). CI cụm bootstrap (hướng|ngày UTC, 10.000 lần, seed 777), đuôi mỗi phía 0,05/31/2.

## 18.5 Tiêu chí ĐẠT (từng biến thể được chọn, nửa sau)
≥60 cụm; cận dưới CI > 0; hai phần tư của nửa sau đều E(R) > 0; ≥10 mã và ≥60% mã có tổng R > 0; top-5 lệnh thắng ≤ 50% tổng R dương.

## 18.6 Báo cáo mô tả (không dùng chọn lại)
Phễu (nến quét → có nến xác nhận → bỏ do sideway / không khớp limit / rủi ro ngoài khoảng / không có mục tiêu / R:R<3 → lệnh), tần suất kèo, E trước phí / taker / maker, nhãn xu hướng, thống kê lệnh thắng, MFE. Trình xem `h3_viewer.html` có đường mốc xác nhận (tím).

## 18.7 Điều khoản
Chạy MỘT lần. KHÔNG ĐẠT → đóng họ "quét thanh khoản H1 + TP H4" kể cả có nến xác nhận. ĐẠT → CHƯA đưa vào app: chạy forward test trước. Họ "đánh thuận xu hướng khi giá phá cực trị" là họ khác, chưa thử, là lần thử mới.
