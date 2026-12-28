# PREREG-17 — H2: quét thanh khoản H1 + TP H4, thêm 3 sửa theo góp ý người dùng (viết 2026-12-29, TRƯỚC khi chạy)

## 17.1 Giả thuyết
Họ H (PREREG-15) thua chủ yếu vì (a) mốc quét là một swing nhỏ trong khi râu cao/thấp hơn nằm ngay cạnh, (b) SL sát nến quét nên phí ăn nhiều R và dễ bị quét tiếp, (c) nến quét không dứt khoát. Sửa 3 điểm này làm kỳ vọng sau phí dương. Đối lập (mặc định): không có; quét thanh khoản không mang thông tin hướng đi (H cho thấy MFE khớp bước ngẫu nhiên).

## 17.2 Dữ liệu và khung
Giống PREREG-15: 10 mã, nến 1h Binance USDT-M, 2021-12-01 → 2026-12-21, nến H4 gộp từ H1, nửa đầu/nửa sau theo thời gian, tín hiệu, bias, mục tiêu H4 (swing H4 gần nhất, R:R ≥ 3), SL cơ sở = cực trị nến quét, rủi ro trong [0,3·ATR14(H1); 2·ATR14(H4)], một lệnh mở mỗi mã, phí 0,15% (maker 0,04% chỉ mô tả), cách thoát F (TP tại mục tiêu, tối đa 48 nến) và TR (trailing 1,5·ATR14(H4), tối đa 96 nến). Cố định k = 5, minRR = 3, không lọc bias.

## 17.3 Ba sửa (tham số của biến thể)
1. **Mốc (lvl)**: P = mọi swing H1 như H; T = chỉ nhận khi mức bị quét là râu cao nhất (đỉnh) / thấp nhất (đáy) trong 24 nến H1 trước nến quét, cho phép sai 0,1·ATR14(H1) (không còn râu nào cao/thấp hơn đáng kể ngay cạnh).
2. **Đệm SL (pad)**: SL = cực trị nến quét ∓ pad·ATR14(H1), pad ∈ {0,1; 0,5}.
3. **Nến quét rõ (q)**: N = không lọc; Q = nến quét có biên độ ≤ 3·ATR14, râu xuyên qua mốc ≥ 0,15·ATR14, và đóng cửa trong 40% phía có lợi của nến (Long: vị trí đóng ≥ 0,6; Short: ≤ 0,4).

## 17.4 Nhãn xu hướng (KHÔNG lọc)
Mỗi lệnh gắn nhãn: thuận xu hướng H4 khi (Long) close_H4 > SMA50_H4 và SMA50 dốc lên so với 6 nến H4 trước (Short ngược lại); ngược khi không thỏa. Chỉ báo cáo E(R) theo nhãn ở biến thể được chọn, để mô tả, không dùng chọn hay chấm.

## 17.5 Biến thể và cách chọn
2 (mốc) × 2 (pad) × 2 (q) × 2 (thoát) = 16 biến thể. Ở nửa đầu, với MỖI cách thoát chọn đúng một biến thể có E(R) cao nhất trong số có ≥150 lệnh. Chấm điểm CHỈ ở nửa sau. Hai kiểm định chính thức; N_trials tích lũy = 29 (26 + 1 của PREREG-16 + 2 của PREREG-17). CI cụm bootstrap (hướng|ngày UTC, 10.000 lần, seed 777), đuôi mỗi phía 0,05/29/2.
Lưu ý: bộ lọc q có thể rất ít lệnh (như bộ lọc nén ở PREREG-14); nếu biến thể Q không đủ 150 lệnh ở nửa đầu thì nó không được chọn, và bảng sàng ghi số lệnh để thấy điều đó.

## 17.6 Tiêu chí ĐẠT (từng biến thể được chọn, nửa sau)
≥60 cụm; cận dưới CI > 0; hai phần tư của nửa sau đều E(R) > 0; ≥10 mã và ≥60% mã có tổng R > 0; top-5 lệnh thắng ≤ 50% tổng R dương.

## 17.7 Điều khoản
Chạy MỘT lần. KHÔNG ĐẠT → đóng họ "quét thanh khoản H1 + TP H4" kể cả các sửa này; không đưa vào app. ĐẠT → CHƯA đưa vào app ngay: chạy forward test (sổ ghi kèo) trước, rồi mới cân nhắc thay kèo quét hiện có. Biến thể mới là lần thử mới. Trình xem `h_viewer.html` của bản này cũng gắn nhãn thuận/ngược xu hướng; dữ liệu mẫu giả (`--synthetic`) dùng tên coin "GIẢ1…" để không nhầm với kèo thật.
