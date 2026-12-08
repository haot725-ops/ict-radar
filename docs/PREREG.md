# Pre-registration: kiểm tra chiến lược ICT Radar

**Phiên bản 1.0 — đăng ký 2026-12-08.** Các định nghĩa và ngưỡng dưới đây được đóng băng tại ngày đăng ký. Không điều chỉnh chúng theo kết quả của những giai đoạn đã xem.

## Thiết lập đóng băng

Dùng nguyên cấu hình `loose = {d1:{eqLo:.45,eqHi:.55,pdVeto:false,structWins:true}}`, logic exit gốc đang có trong bot, phí maker 0.02%, phí taker 0.06%, funding 0.01% và `maxHoldBars = 288`. Khóa lõi chiến lược tại commit `006ac67c00ef48ce3bec333ded4f71190b964885`; mọi sửa đổi logic trước khi chạy nhiều năm đều cần phiên bản prereg mới. Không đổi tham số, exit, chi phí hay thời gian giữ lệnh đã đăng ký. Ghi nhận sai lệch vận hành, không thay chúng bằng thiết lập mới.

## Universe và dữ liệu lịch sử

Universe cố định gồm đúng 35 cặp từ `bot/symbols35.txt`:

- BTCUSDT, ETHUSDT, SOLUSDT, XRPUSDT, HYPEUSDT
- PEPEUSDT, NEARUSDT, ENAUSDT, DOGEUSDT, ADAUSDT
- SUIUSDT, BNBUSDT, WLDUSDT, UNIUSDT, BCHUSDT
- ARBUSDT, LINKUSDT, TAOUSDT, LTCUSDT, ONDOUSDT
- SHIBUSDT, AAVEUSDT, AVAXUSDT, XLMUSDT, APTUSDT
- RENDERUSDT, INJUSDT, HBARUSDT, FETUSDT, TRXUSDT
- ATOMUSDT, DOTUSDT, OPUSDT, JUPUSDT, CRVUSDT

Với từng mã trong danh sách khóa, chỉ tính từ listing chính thức và sau khi đủ warm-up dữ liệu; không tạo nến/giao dịch trước đó. Nếu bị delist, giữ mã đến thời điểm delist, không thay bằng mã khác; vị thế còn mở phải đóng tại mức giá cuối hợp lệ, ghi rõ đây là xử lý delisting. Mã niêm yết muộn chỉ đủ điều kiện từ ngày listing cộng warm-up. Mã delist ngoài danh sách 35 không tự ý thêm vào primary run; chỉ đưa vào sensitivity run nếu trước khi tải dữ liệu đã đóng băng được manifest gồm mọi USDT perpetual từng hoạt động trong kỳ, kể cả delisted, theo lịch listing/delisting chính thức. Lưu manifest và checksum. Nếu không có manifest đầy đủ thì survivorship bias còn nguyên; chỉ kết luận cho bộ 35 mã, không khái quát toàn thị trường.

Dữ liệu lịch sử từ lần hợp lệ đầu tiên của từng cặp đến hết 2026-12-07 là **dev/exploratory**, không phải blind holdout. Run #23 (2024–2026) và run #21 (365 ngày 2025–2026) đã được phân tích. PR #3 hiện đang mở; provenance đề xuất tại đó có thể ghi nguồn, snapshot và thời điểm fetch, nhưng không xác nhận rằng người dùng chưa xem dữ liệu. Trạng thái con người đã xem các ngày khác không được chứng minh. Vì vậy không gọi bất kỳ giai đoạn lịch sử nào là “chưa từng nhìn”. Ngày 2022–2024, nếu có trong dữ liệu, cũng chỉ được xếp exploratory/dev.

**Split cố định:** dev là toàn bộ lịch sử hợp lệ đến hết 2026-12-07. Holdout là paper OOS prospective bắt đầu 2026-12-09 00:00 UTC; ngày đăng ký 2026-12-08 không thuộc holdout. Các quan sát paper phát sinh sau mốc này có thể được gọi unseen. Dữ liệu lịch sử chỉ được gọi unseen nếu test set được khóa/quarantine và quyền truy cập được xác nhận; nếu không, báo cáo descriptive, không tuyên bố blind. Không dùng kết quả holdout để thay đổi thiết lập hay ngưỡng.

## Tiêu chí PASS/FAIL

Đếm **fills** là giao dịch đã khớp; đếm **closed** là giao dịch đã đóng. Net R của mỗi giao dịch phải trừ phí và funding. PASS chỉ khi đồng thời thỏa tất cả điều kiện sau ở dev và paper OOS; thiếu số lượng mẫu tối thiểu thì kết quả là **inconclusive**, không PASS.

- Dev có ít nhất 100 fills; paper OOS có ít nhất 50 giao dịch đã đóng.
- Net R tổng dương ở cả dev và paper OOS.
- Win là giao dịch có net R dương; giao dịch hòa vốn tính là không thắng. Break-even win rate trên payoff ròng là `mean(loss magnitude) / (mean(win) + mean(loss magnitude))`. Tính Wilson 95% lower bound cho win rate và 95th percentile của break-even rate từ 5.000 block-bootstrap mẫu 7 ngày đồng bộ giữa các symbol (seed `20261208`). PASS chỉ khi Wilson lower bound ≥ 95th percentile break-even; nếu phân bố payoff không đủ để tính thì inconclusive.
- Net R vẫn dương sau khi lần lượt loại 2 và 5 giao dịch thắng có net R lớn nhất.
- 5 symbol có positive net R lớn nhất đóng góp không quá 60% tổng positive symbol net R.
- Cluster-aware random null gồm 5.000 mô phỏng (seed `20261209`). Chia lịch thành block UTC 7 ngày và lấy cùng các block cho cả 35 symbol để giữ giai đoạn thị trường chung. Trong từng block, đặt lại thời điểm vào ngẫu nhiên cho từng slot, giữ số lệnh và số LONG/SHORT mỗi symbol; lấy hình học risk/exit chỉ từ dev, chạy cùng mô phỏng khớp/thoát/chi phí và cấm lệnh chồng lấn theo cùng quy tắc. PASS chỉ khi net R quan sát lớn hơn phân vị 95 của null.

Các ngưỡng trên là tiêu chuẩn quyết định đã chọn, không phải bảo đảm rằng cỡ mẫu đủ lực thống kê hay rằng phép kiểm định loại hết mọi dạng phụ thuộc.

## Phân tích nhóm và paper/live

Không tinh chỉnh ngưỡng trên bất kỳ giai đoạn đã xem. H1 chỉ được kiểm định trên dữ liệu thực sự unseen hoặc paper prospective; mỗi nhóm phải có ít nhất 15 fills. Nếu thiếu, chỉ mô tả, không kết luận xác nhận hay bác bỏ H1.

Paper log phải lưu cả lệnh không khớp, spread và slippage quan sát được, phí thực trả và funding. Live gate giữ nguyên: ít nhất 50 giao dịch đã đóng, net R dương, win rate không thấp hơn break-even sau chi phí, và net R vẫn dương khi bỏ 2 giao dịch thắng lớn nhất. Các mục tiêu live này không thay thế tiêu chí PASS/FAIL của dev và paper OOS.
