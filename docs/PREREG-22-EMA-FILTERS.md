# PREREG-22 — B: EMA9/EMA21 + yếu tố phụ, nến 15m (viết 2027-01-01, TRƯỚC khi chạy)

## 22.1 Giả thuyết
Cắt EMA9/21 thuần đã thử (lọc thêm chỉ +0,03R trước phí, PREREG-20 đi kèm). Người dùng hỏi cần yếu tố phụ nào để củng cố. Ứng viên theo logic: (T) cùng xu hướng khung H1; (C) loại thị trường đi ngang bằng ADX; (V) dòng tiền CVD cùng chiều; và đổi điểm vào từ "lúc cắt" sang "nhịp hồi về EMA21" (ít vào đuổi hơn). Kỳ vọng trước khi chạy: thấp (<10%).

## 22.2 Dữ liệu
Như PREREG-21 (10 mã, 15m, 2021-12-01 → 2026-12-21). SHORT = nến đối xứng.

## 22.3 Định nghĩa (khóa)
- **Cắt lên:** EMA9 > EMA21 ở nến i và EMA9 ≤ EMA21 ở nến i−1 (EMA khởi tạo SMA). Tín hiệu ở đóng nến i, vào ở mở nến i+1.
- **Nhịp hồi (P):** trong 30 nến sau cắt, khi EMA9 còn trên EMA21, nến ĐẦU TIÊN có low ≤ EMA21 và đóng trên EMA21; mỗi lần cắt tối đa 1 lệnh; EMA9 cắt xuống lại thì hủy.
- **T:** H1 (nến H1 đã đóng tại thời điểm tín hiệu) EMA21 > EMA55. **C:** ADX14 (15m) ≥ 20. **V:** CVD(i) > CVD(i−8).

## 22.4 Lệnh
SL = thấp nhất 8 nến gần nhất − 0,1·ATR14; rủi ro trong [0,5; 3]·ATR14 (ngoài thì bỏ). Thoát **T**: trailing chandelier 3·ATR14 từ high sau vào, tối đa 96 nến; thoát **F**: TP 2R, tối đa 32 nến. Cùng nến SL và TP → SL; gap qua SL → giá mở. Một lệnh mở mỗi mã mỗi biến thể. Phí 0,15% khứ hồi.

## 22.5 Biến thể (12) và chấm điểm
Vào {cắt, hồi} × lọc {không, T, T+C, T+C+V} × thoát trailing = 8; cộng thoát TP 2R cho {cắt, hồi} × {T+C, T+C+V} = 4. Tất cả 12 chấm ở NỬA SAU (không chọn lọc); nửa đầu chỉ tham khảo. N_trials tích lũy = **57**; CI cụm bootstrap như PREREG-21.

## 22.6 Tiêu chí ĐẠT
Như PREREG-21.6.

## 22.7 Điều khoản
Chạy MỘT lần. Không biến thể nào ĐẠT → kết luận "EMA9/21 kể cả có yếu tố phụ không có bằng chứng lợi thế"; đường EMA trong app giữ để nhìn biểu đồ. Có ĐẠT → chỉ forward test (sổ giấy), chưa vào kèo. Sửa/chạy lại tính thêm vào N_trials.
