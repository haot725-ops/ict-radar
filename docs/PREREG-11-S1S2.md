# PREREG mục 11 — S1/S2: quét thanh khoản → xác nhận cấu trúc → vào lệnh giới hạn khi giá hồi về vùng (nến 15m)
Tệp này mở rộng `docs/PREREG.md` (đặt cùng thư mục; có thể dán nguyên vào cuối PREREG.md). Khóa TRƯỚC khi chạy bất kỳ backtest nào của S1/S2. Chưa xem kết quả nào.

## 11.1 Lý do và giả thuyết
Các chiến lược "vào ngay khi quét" (E1/E2, H0/H1) đều âm sau phí. Phần chưa kiểm là cách vào của giới trader SMC: chờ quét → chờ cấu trúc đổi chiều (BOS/CHoCH) → vào LIMIT khi giá hồi về FVG/OB, SL sau cực trị nến quét, TP ở thanh khoản phía đối diện. Giả thuyết: vào ở giá hồi (RR tốt hơn, SL gọn) và có xác nhận thì kỳ vọng sau phí > 0. Hai biến thể (N_trials +2; cộng dồn: 13 → 15).

## 11.2 Dữ liệu và vũ trụ
Nến 15m Binance USDT-M từ data.binance.vision, 10 mã (BTC ETH SOL BNB XRP DOGE ADA AVAX LINK LTC), 2021-12-01 → 2026-12-21 (thêm 30 ngày khởi động). Nửa đầu/nửa sau = chia đôi theo thời gian.

## 11.3 Quy tắc (khóa)
- **Quét (s):** đúng hàm `sig` của E1 (PREREG mục 7/8): cực trị phá biên 20 nến trước ≥ 0,1·ATR14, đóng cửa lại phía trong, thân đúng chiều, đóng trong 30% đúng phía, độ dài nến ≤ 3·ATR14. Chiều lệnh = chiều đảo chiều (quét đáy → LONG).
- **Xác nhận:** trong 8 nến sau s (s+1…s+8), nến ĐẦU TIÊN có sự kiện cấu trúc **nội bộ** (BOS hoặc CHoCH, size 5, lọc theo swing size 50) cùng chiều — lấy nguyên từ `luxCalc` của `index.html` (lớp Lux; công cụ đọc hàm này từ chính tệp lúc chạy). Nếu trước đó giá đã chạm/vượt cực trị nến quét thì vô hiệu.
- **Vùng vào:** FVG cùng chiều của Lux có nến giữa ≥ s và hình thành ≤ nến xác nhận (lấy cái hình thành muộn nhất); nếu không có thì OB do chính sự kiện xác nhận tạo ra; không có cả hai thì bỏ. Vùng phải nằm phía hồi so với giá đóng nến xác nhận.
- **Vào:** LIMIT tại giữa vùng, khớp được từ nến sau nến xác nhận tới tối đa 16 nến; nến mở cửa đã vượt SL thì hủy; hết 16 nến chưa khớp thì hủy. Khớp ở giá giữa vùng (không tính giá tốt hơn khi gap).
- **SL:** cực trị nến quét ± 0,1·ATR14 (ATR tại nến xác nhận). Rủi ro trong [0,5; 3]·ATR14, ngoài thì bỏ. Nến khớp mà cũng chạm SL = thua (−1R). Không xét TP ở nến khớp.
- **S1 (CHÍNH):** TP = biên 20 nến trước nến quét ở phía đối diện (đỉnh nếu LONG). Chỉ vào nếu RR tới TP ≥ 1,5, ngược lại bỏ.
- **S2:** TP = 2R toàn phần, không lọc RR.
- **Quản lý:** tối đa 48 nến sau khi khớp rồi thoát ở giá đóng; cùng nến chạm SL và TP tính SL; mỗi mã một lệnh/lệnh chờ một lúc (thiết lập sinh ra trong lúc đang có lệnh hay lệnh chờ bị bỏ).
- **Phí (kịch bản A, quyết định):** 0,15% khứ hồi trên giá vào (toàn taker + trượt giá), tính vào R bằng 0,15%·vào/rủi ro. **Kịch bản B (chỉ tham khảo):** 0,04% nếu chạm TP (vào và TP đều maker), 0,10% nếu SL/hết giờ. Chỉ đạt ở B → kết luận "phụ thuộc cách thực thi", không phải ĐẠT.

## 11.4 Tiêu chí (chạy MỘT lần, mỗi biến thể xét riêng ở kịch bản A)
Cụm = chiều + ngày UTC, gộp mọi mã. ĐẠT khi đồng thời: ≥100 cụm; cận dưới CI bootstrap theo cụm của E(R) sau phí > 0 (hai phía mức 1 − 0,05/15, 10.000 lần, hạt giống 777); cả hai nửa thời gian E(R) > 0; ≥10 mã có lệnh và ≥60% số mã có tổng R dương; 5 lệnh lãi lớn nhất ≤ 50% tổng R dương. ĐẠT chỉ là "đáng giữ lại để kiểm tiếp" (kiểm tiếp trên dữ liệu mới/forward), không phải cho phép dùng tiền thật. KHÔNG ĐẠT thì chốt, không thử biến thể khác (kể cả đổi 8/16/48, size, phí) — mỗi đổi là một lần thử mới với mục riêng.

## 11.5 Thực thi
`tools/s1_backtest.js` (selftest 17 kiểm tra, có kiểm tra không nhìn trước tương lai của cấu trúc Lux); workflow `s1-backtest.yml` chạy tay một lần; ghi ngày chạy và N_trials = 15 vào sổ sau khi chạy. Hiển thị "kèo theo giai đoạn" trong app (nếu làm) chỉ là hiển thị, gắn nhãn chưa kiểm chứng cho tới khi có kết quả này.

## 11.6 Điều khoản chấp nhận
Chỉ có hiệu lực khi chủ repo ghi "ĐÃ CHẤP NHẬN" kèm ngày. Ngày chấp nhận: ____
ĐÃ CHẤP NHẬN NGÀY 26/12/2026
