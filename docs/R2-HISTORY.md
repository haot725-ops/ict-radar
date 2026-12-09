# Lưu dữ liệu backtest trên Cloudflare R2

Repo giữ code và workflow trên GitHub; dữ liệu Binance Vision được nén thành từng file `<SYMBOL>.json.gz` và lưu trong R2. Loader dùng nến futures 5m, dựng H4/M15 và D1 theo ranh giới 16:00 UTC; ngày D1 thiếu đủ 288 nến 5m liên tiếp sẽ bị loại.

## GitHub Secrets cần tạo

Trong `Settings → Secrets and variables → Actions`, tạo bốn repository secrets: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, và `R2_BUCKET`. Access key nên chỉ có quyền Object Read & Write trên đúng bucket dữ liệu, không dùng API token toàn tài khoản. Không đưa các giá trị này vào code, issue, log hoặc commit.

## Chạy mở rộng dữ liệu

Mở workflow **Binance Vision History to R2**, chọn ngày bắt đầu/kết thúc và danh sách khoảng 8–9 mã mỗi lần. Ví dụ:

```text
BTCUSDT,ETHUSDT,SOLUSDT,BNBUSDT,XRPUSDT,DOGEUSDT,ADAUSDT,AVAXUSDT
```

Workflow sẽ tải archive tháng từ Binance Vision, kiểm tra checksum, dựng dữ liệu đa khung, kiểm tra manifest và upload lên `ict-radar/vision/data/` trong R2. Manifest nằm ở `ict-radar/vision/manifest.json`. Nếu chưa cấu hình đủ Secrets, workflow vẫn tạo artifact 14 ngày để kiểm tra nhưng không upload R2.

Không nên tải toàn bộ 35 mã nhiều năm trong một lần. Chia 4–5 batch sẽ giảm rủi ro timeout và rate limit. Trước khi mở rộng hết giai đoạn, nên chạy một batch nhỏ 2 mã trong 1–2 tháng để kiểm tra kích thước nén thực tế và mức sử dụng free tier 10 GB-tháng của R2.

## Gắn dữ liệu vào backtest

Các file R2 có đúng định dạng mà `bot/backtest.js` đã hỗ trợ qua `BT_DATA_DIR`: mỗi mã là một file gzip chứa `d1`, `h4`, `m15`, `m5`. Vì vậy không cần sửa runner. Sau khi tải các file cần dùng về thư mục `.btdata`, chạy backtest với `BT_DATA_DIR=.btdata`. Việc tự động tải R2 vào workflow backtest hiện được giữ thành bước riêng để không thay đổi `backtest.yml` đang dùng và không ảnh hưởng cache GitHub hiện tại.

R2 không phải lưu trữ miễn phí vô hạn. Khi tổng dữ liệu vượt 10 GB-tháng hoặc vượt quota request, có thể phát sinh phí; cần kiểm tra Usage/Costs trước khi mở rộng tiếp.
