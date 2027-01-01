# PREREG-23 — C: SL rộng theo ATR + chốt 3 mốc 1R / 2R / 3R, khung H1 (viết 2027-01-01, TRƯỚC khi chạy)

## 23.1 Giả thuyết (theo yêu cầu người dùng)
Người dùng muốn SL xa hơn (phí nhỏ theo R) và chốt ở ba mốc 1R, 2R, 3R với 1R = 100% ký quỹ (đòn bẩy ngụ ý = giá vào / khoảng SL). Câu hỏi: khi phí chỉ còn ~0,05–0,1R, có tín hiệu nào dương sau phí không? Kỳ vọng trước khi chạy: thấp. Giá đi gần ngẫu nhiên nên kỳ vọng trước phí ≈ 0 với mọi hình dạng SL/TP; SL rộng chỉ làm kết quả tiến về ≈ −0,05R thay vì −0,3R. Bài này kiểm điều đó trên dữ liệu thật.

## 23.2 Dữ liệu
10 mã (BTC ETH SOL BNB XRP DOGE ADA AVAX LINK LTC), nến 1h Binance USDT-M, 2021-12-01 → 2026-12-21, khởi động 60 ngày. SHORT = nến đối xứng.

## 23.3 Tín hiệu (2, đã dùng ở bài trước, không chỉnh)
- **S:** quét thanh khoản H1: nến i có low thấp hơn đáy swing H1 (pivot 5 nến mỗi bên, xác nhận sau 5 nến, tuổi ≤ 48 nến, chưa bị chọc) và đóng cửa trên mức bị chọc.
- **E:** EMA9 cắt lên EMA21 (H1) và tại nến tín hiệu, nến H4 đã đóng gần nhất đóng cửa trên SMA50(H4).
Vào ở mở cửa nến i+1.

## 23.4 Lệnh
SL = giá vào − m·ATR14(H1), m ∈ {2, 3}. R = khoảng SL. Ba mốc TP = +1R, +2R, +3R, mỗi mốc chốt 1/3 vị thế. Sau TP1: **B** dời SL về giá vào; **N** giữ SL gốc. Cùng nến chạm stop và TP → stop. Gap qua stop thoát ở giá mở. Tối đa 120 nến H1; hết giờ thoát phần còn lại ở giá đóng cửa (lệnh hết giờ KHÔNG bị loại). Một lệnh mở mỗi mã mỗi biến thể. Phí 0,15% khứ hồi trên toàn vị thế (maker 0,04% chỉ mô tả). Không tính funding (ghi nhận là hạn chế).

## 23.5 Biến thể và chấm điểm
2 tín hiệu × 2 giá trị m × 2 (B/N) = **8 biến thể**. Không chọn lọc: cả 8 chấm ở NỬA SAU dữ liệu. N_trials tích lũy = 57 + 8 = **65**; CI cụm bootstrap (hướng|ngày UTC, 10.000 lần, seed 777), đuôi mỗi phía 0,05/65/2.

## 23.6 Tiêu chí ĐẠT
≥100 cụm; cận dưới CI > 0; cả hai phần tư của nửa sau E(R) > 0; ≥10 mã và ≥60% mã có tổng R > 0; top-5 lệnh thắng ≤ 50% tổng R dương.

## 23.7 Báo cáo mô tả
E trước phí / maker, phí theo R, tỉ lệ thoát, MFE. Đòn bẩy ngụ ý = giá vào / khoảng SL (TB khoảng 25–60x). Lưu ý thực tế: ở đòn bẩy đó, thanh lý (phần duy trì ký quỹ ~0,5% giá trị lệnh) xảy ra TRƯỚC khi chạm SL "100% ký quỹ"; backtest KHÔNG mô phỏng thanh lý.

## 23.8 Điều khoản
Chạy MỘT lần. Không biến thể nào ĐẠT → kết luận SL rộng + chốt 1R/2R/3R không biến các tín hiệu này thành có lợi thế. Có ĐẠT → chỉ sổ giấy (forward), chưa tiền thật. Chỉnh/chạy lại tính vào N_trials.
