# PREREG-19 — X: chênh lệch funding giữa ~30 coin, danh mục long-short trung tính, theo ngày (viết 2026-12-29, TRƯỚC khi chạy)

## 19.1 Giả thuyết
Hướng 3 của người dùng: tín hiệu KHÔNG dùng giá mà dùng dữ liệu vị thế phái sinh. Funding cao = phe long đông/trả giá đắt. Hai khả năng đối lập: (C) đám đông long sai, coin funding cao có lợi suất tương lai thấp hơn và người bán khống còn nhận funding ⇒ bán khống funding cao, mua funding thấp có lãi; (M) funding cao phản ánh động lượng, coin tiếp tục tăng ⇒ ngược lại. Giả thuyết đối lập (mặc định): không có chênh lệch ổn định sau phí. Các họ tín hiệu giá (A–H3, R) đều không có lợi thế trước phí.

## 19.2 Dữ liệu
30 coin như PREREG-16 (BTC … SUSHI). Nến 1 ngày và funding lịch sử Binance USDT-M từ data.binance.vision (`data/futures/um/monthly/fundingRate/<SYM>/…`, mỗi lần tất toán 8h; các tệp tháng, nên khoảng chạy kết thúc 2026-11-30). 2021-12-01 → 2026-11-30, khởi động 20 ngày. Coin có <700 ngày giá hoặc <1400 lần funding bị bỏ; cần ≥12 coin. Nửa đầu / nửa sau theo thời gian (điểm giữa).

## 19.3 Biến thể (18, chỉ để SÀNG ở nửa đầu)
- Điểm = funding trung bình mỗi ngày của L ngày gần nhất (tổng các lần tất toán ≤ 00:00 UTC ngày d+1 chia L), L ∈ {3, 7, 14}.
- Dấu: C = mua 20% coin có funding THẤP nhất, bán khống 20% coin funding CAO nhất; M = ngược lại. Số coin mỗi chân = max(3, floor(20% × n)). Giữ H ∈ {1, 3, 7} ngày. 3 × 2 × 3 = 18.
- Tín hiệu ở đóng cửa ngày d (chỉ dùng funding đã tất toán ≤ 00:00 ngày d+1); vào ở MỞ CỬA ngày d+1; thoát ở mở cửa ngày d+1+H; kỳ kế tiếp cách H ngày. Trọng số ±0,5/k (trung hòa đô la, tổng gộp 1x).

## 19.4 Lãi/lỗ và phí
- Lãi/lỗ kỳ = lợi suất giá (mở cửa → mở cửa) của danh mục + funding thực nhận/trả: mỗi vị thế long TRẢ tổng funding các lần tất toán trong (d+1, d+1+H], mỗi vị thế short NHẬN. Quy ước: lần tất toán 00:00 ở biên thoát được tính (đủ 3H lần mỗi kỳ), lần ở biên vào không tính; tổng các kỳ liên tiếp không bỏ sót hay trùng lần nào.
- Phí 0,15% khứ hồi trên vòng quay (vòng quay × 0,075% mỗi chiều); kỳ đầu mua vào toàn bộ.
- **Giới hạn đã biết:** không tính trượt giá, chênh lệch giá ký quỹ/margin, thanh lý, rủi ro sàn; funding thực tế của Bitget có thể khác Binance; funding 4h của một số coin được cộng đúng theo từng lần tất toán trong tệp.

## 19.5 Chọn và chấm điểm
Trong các biến thể có ≥100 kỳ ở nửa đầu, chọn đúng MỘT có Sharpe (sau phí, năm hóa) nửa đầu cao nhất. Chấm điểm CHỈ ở nửa sau. 17 biến thể còn lại chỉ để tham khảo. N_trials tích lũy = 32 (31 + 1). CI bootstrap theo KHỐI 8 kỳ liên tiếp, 10.000 lần, seed 777, đuôi mỗi phía 0,05/32/2.

## 19.6 Tiêu chí ĐẠT (nửa sau)
Cận dưới CI của trung bình/kỳ > 0; trung bình của cả hai nửa của nửa sau > 0; Sharpe nửa sau ≥ 0,5. Báo cáo mô tả thêm (không dùng chấm): phần giá và phần funding riêng, theo năm, sụt giảm tối đa, vòng quay.

## 19.7 Điều khoản
Chạy MỘT lần; không đổi tham số sau khi thấy kết quả. KHÔNG ĐẠT → đóng họ chênh lệch funding xếp hạng chéo này. ĐẠT → CHƯA phải kết luận có lời: bước tiếp là kiểm funding của Bitget, độ sâu sổ lệnh, và forward test (sổ giả lập). Họ dùng open interest, tỉ lệ long/short, thanh lý (tệp `metrics` hằng ngày) là họ khác, chưa thử, là lần thử mới. Nếu tệp funding không tải được hoặc khác định dạng, chương trình DỪNG và in lý do; sau khi sửa trình tải (không đổi luật) mới chạy chính thức.
