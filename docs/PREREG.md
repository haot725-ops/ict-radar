# Pre-registration: kiểm tra chiến lược ICT Radar

**Phiên bản 1.1 — đề xuất ngày 2026-12-09, chưa được chấp nhận.** Tài liệu này là đề xuất để review trên một PR riêng. Việc thêm H0 không tự động biến dữ liệu lịch sử thành blind holdout và không cho phép thay đổi hồ sơ, exit, chi phí hoặc tiêu chí sau khi đã xem kết quả.

## Thiết lập đóng băng

Dùng nguyên cấu hình `loose = {d1:{eqLo:.45,eqHi:.55,pdVeto:false,structWins:true}}`, logic exit gốc đang có trong bot, phí maker 0.02%, phí taker 0.06%, funding 0.01% và `maxHoldBars = 288`. Khóa lõi chiến lược tại commit `006ac67c00ef48ce3bec333ded4f71190b964885`; mọi sửa đổi logic trước khi chạy đánh giá mới đều cần phiên bản prereg mới. Không đổi tham số, exit, chi phí hay thời gian giữ lệnh đã đăng ký. Ghi nhận sai lệch vận hành, không thay chúng bằng thiết lập mới.

## Universe và dữ liệu lịch sử

Universe chính cố định gồm đúng 35 cặp từ `bot/symbols35.txt`:

- BTCUSDT, ETHUSDT, SOLUSDT, XRPUSDT, HYPEUSDT
- PEPEUSDT, NEARUSDT, ENAUSDT, DOGEUSDT, ADAUSDT
- SUIUSDT, BNBUSDT, WLDUSDT, UNIUSDT, BCHUSDT
- ARBUSDT, LINKUSDT, TAOUSDT, LTCUSDT, ONDOUSDT
- SHIBUSDT, AAVEUSDT, AVAXUSDT, XLMUSDT, APTUSDT
- RENDERUSDT, INJUSDT, HBARUSDT, FETUSDT, TRXUSDT
- ATOMUSDT, DOTUSDT, OPUSDT, JUPUSDT, CRVUSDT

Với từng mã trong danh sách khóa, chỉ tính từ listing chính thức và sau khi đủ warm-up dữ liệu; không tạo nến/giao dịch trước đó. Nếu bị delist, giữ mã đến thời điểm delist; vị thế còn mở phải đóng tại mức giá cuối hợp lệ và ghi rõ đây là xử lý delisting. Mã niêm yết muộn chỉ đủ điều kiện từ ngày listing cộng warm-up.

D1 phải dùng ranh giới mở nến **16:00 UTC**, cùng quy ước dữ liệu Bitget production. D1 được dựng từ nến 5m với đúng 288 nến 5m liên tiếp trong mỗi ngày; thiếu bất kỳ nến nào thì bỏ ngày D1 đó, không forward-fill. Không dùng nến 1d 00:00 UTC của Binance cho tín hiệu hoặc để trộn vào chuỗi D1 này. Lý do: nếu dùng ranh giới 00:00 UTC, ngày D1 không cùng kỳ với dữ liệu production và có thể làm thay đổi cấu trúc D1, bias và tín hiệu đa khung.

### H0 — holdout lịch sử một lần, tiền-đăng-ký

H0 được đề xuất là đoạn **2022-01-01 đến 2024-10-31 UTC**, sử dụng các file lịch sử Binance Vision đã tải và kiểm tra checksum. Đây là một holdout lịch sử một lần để bổ sung bằng chứng ngoài các giai đoạn Bitget đã được phân tích. H0 **không được gọi là blind holdout**: chiến lược, mã nguồn và một phần kết quả lịch sử đã tồn tại trước khi bản 1.1 được soạn, và chưa có bằng chứng độc lập rằng không ai đã xem mọi quan sát trong H0. Nhãn chính xác là **holdout lịch sử tiền-đăng-ký, một lần, không blind**.

Trước khi chạy H0 phải khóa trong artifact/manifest: commit lõi, phiên bản prereg được dùng, hồ sơ loose, danh sách mã, khoảng thời gian, nguồn, URL từng file, checksum, timezone, chi phí, funding convention, warm-up, quy tắc listing/delisting, quy tắc lệnh chồng lấn và tiêu chí PASS/FAIL. Chạy đúng một lần với thiết lập đã khóa. Sau khi kết quả được đọc, không tinh chỉnh tham số, exit, universe, chi phí, khoảng thời gian hay tiêu chí để chạy lại H0. Phải ghi `accessedAtUtc`, người/agent thực hiện, commit chạy và artifact hash; nếu không lưu được lịch sử truy cập thì chỉ báo cáo H0 là descriptive.

H0 không thay thế paper OOS prospective. Paper OOS vẫn bắt đầu từ **2026-12-09 00:00 UTC**; ngày 2026-12-08 không thuộc paper OOS. Chỉ các quan sát paper phát sinh sau mốc này mới có thể gọi là prospective/unseen theo đúng log thời gian.

### Quy trình chạy H0 chính thức

H0 chính thức phải chạy đúng một lần sau khi khóa artifact Vision mới: `profile=loose`, `index_file=index.html`, `vision_run_id=<id run historydata dùng preset h0>`, `BT_SIGNAL_FROM=2022-01-01` và dữ liệu phải có warm-up từ khoảng 2021-07-01 đến hết 2024-10-31. Khi có `vision_run_id`, workflow phải tải `binance-vision-data-<id>` và không khôi phục/lưu cache `.btdata`. PR này chỉ sửa code, selftest và hướng dẫn; **không chạy H0, backtest hoặc null thực tế**.

Lõi chính thức là `index.html` của `main`, không phải `/tmp/ict-live-index.html` hay nhánh `manus/live-signal-balance`. So với commit chiến lược tham chiếu `006ac67c00ef48ce3bec333ded4f71190b964885`, người chạy phải ghi diff/commit thực tế và đánh dấu mọi thay đổi có thể ảnh hưởng tín hiệu; helper `btNull`/`btNullCluster` được thêm trong PR này chỉ được gọi ở nhánh null backtest, không được gọi từ `evaluate` hoặc đường live.

Lệnh mẫu (chỉ là hướng dẫn, không phải lần chạy đã thực hiện):

```text
profile=loose
index_file=index.html
vision_run_id=<ID artifact mới, preset h0>
null_test=1
signal_from=2022-01-01
```

Null formal dùng 5.000 mô phỏng, seed `20261209`, block UTC 7 ngày, giữ số slot và tỷ lệ LONG/SHORT theo từng symbol, lấy risk/exit từ dev, dùng cùng khớp/thoát/phí/funding và loại lệnh chồng lấn. Nếu không đủ dữ liệu ứng viên trong một block, artifact phải ghi số fills null thực tế và không được tự động coi đó là PASS.

Lần chạy strict trước đây dùng lõi nhánh Manus (không phải `index.html` main), có 52 fills, net `-9,64R` và không có null hợp lệ vì lõi khi đó không export `btNull`. Đó chỉ là **operational run không chính thức**, không phải H0 formal và không được gộp vào kết luận H0. H0 formal là lần chạy sau, đúng một lần, với thiết lập loose/main ở trên.

### Survivorship và manifest mở rộng

Primary run giữ nguyên bộ 35 mã để bảo toàn prereg hiện có. Không được kết luận rằng H0 đại diện cho toàn bộ thị trường nếu không có manifest point-in-time của mọi USDT perpetual từng hoạt động trong giai đoạn.

Nếu muốn có sensitivity run không thiên lệch mã sống sót, trước khi tải dữ liệu phải dựng manifest gồm tối thiểu: mã hợp đồng, loại hợp đồng, venue, ngày/giờ listing, ngày/giờ delist hoặc ngày kiểm tra còn hoạt động, URL nguồn, thời điểm truy vấn và checksum/snapshot. Nguồn ưu tiên là danh mục hợp đồng và lịch sử công bố chính thức của venue; một danh sách hiện tại không đủ để suy ra các mã đã delist. Manifest phải được đóng băng trước khi xem kết quả, lưu cùng artifact và chỉ đưa vào sensitivity run các mã có dữ liệu hợp lệ sau listing. Nếu không dựng được manifest đầy đủ, phải ghi rõ giới hạn survivorship và chỉ kết luận cho 35 mã còn sống; không đổi nhãn thành kết luận cho toàn thị trường.

Artifact Vision hiện chỉ có tối đa **32/35 cặp**. `PEPEUSDT` và `SHIBUSDT` cần ánh xạ nguồn Binance futures tương ứng `1000PEPEUSDT` và `1000SHIBUSDT`; `HYPEUSDT` chưa có dữ liệu trong giai đoạn 2021–2024. Vì vậy H0 thực tế phải báo rõ coverage theo manifest, không điền giả dữ liệu thiếu. Bộ 35 mã hiện tại được chọn từ danh sách còn sống nên có survivorship bias; mã niêm yết muộn chỉ có dữ liệu từ ngày listing và sau warm-up.

### Chẩn đoán 13 ngày D1 thiếu chung

Các ngày cùng thiếu ở `SOLUSDT`, `XRPUSDT`, `NEARUSDT`, `LTCUSDT`, `XLMUSDT`, `HBARUSDT`, `TRXUSDT` là: `2021-07-31`, `2021-08-31`, `2021-09-30`, `2021-10-31`, `2021-11-30`, `2022-02-25`, `2022-02-26`, `2022-02-27`, `2022-02-28`, `2022-03-31`, `2022-04-01`, `2022-04-02`, `2024-10-31`.

Kiểm tra artifact cũ cho thấy các ngày cuối tháng 2021 bị mất đúng nến đầu archive tháng kế tiếp vì parser cũ bắt đầu từ dòng 1, trong khi CSV Binance có thể không có header. Ngày `2024-10-31` còn bị ảnh hưởng bởi việc không tải archive tháng 2024-11 để đủ 288 nến sau mốc 16:00 UTC. PR này sửa hai lỗi ghép ranh giới đó và thêm selftest CSV có/không header. Các gap lớn trong archive, ví dụ 864 nến tháng 2022-02 và 576 nến tháng 2022-04 của SOL, chưa được chứng minh là lỗi sàn; phải ghi là khoảng trống archive/source hoặc cần xác minh thêm, **không gọi là sự cố Binance** khi chưa có bằng chứng độc lập.

Vì parser cũ bỏ dòng đầu của mỗi file tháng, artifact `48873782230` và `48873571527` đều thiếu các nến mở tháng ở những file bị ảnh hưởng. Lần chạy strict operational có 52 fills và net `-9,64R` cũng dùng dữ liệu thiếu nến đầu tháng. Đây là run không chính thức, không dùng làm bằng chứng H0 hay bằng chứng hiệu suất.

`index.html` sẽ được chủ repo cập nhật thủ công bằng bản giao diện hiện hành có thêm nội dung `btNull`/`btNullCluster` tương đương PR này. PR này không sửa thêm phần giao diện và không thay đổi logic `evaluate` hoặc logic ra tín hiệu.

Artifact được tải qua `vision_run_id` phải còn trong thời hạn lưu trữ của GitHub Actions, run phải thuộc cùng repository và token của workflow phải có `actions: read`. Nếu artifact đã hết hạn hoặc run không còn truy cập được, workflow phải dừng; không được tự động quay về `.btdata` cũ cho H0 official.

## Tiêu chí PASS/FAIL đã đề xuất trước H0

Đếm **fills** là giao dịch đã khớp; đếm **closed** là giao dịch đã đóng. Net R của mỗi giao dịch phải trừ phí và funding. Kết quả thiếu cỡ mẫu tối thiểu là **inconclusive**, không phải FAIL. H0 chỉ được đánh giá bằng các tiêu chí dưới đây; đây là đề xuất, chưa phải quyết định đã chấp nhận.

- Có ít nhất 100 fills trong dev và ít nhất 50 giao dịch đã đóng trong paper OOS. Riêng H0 phải có ít nhất 100 giao dịch đã đóng để được đánh giá các tiêu chí H0; nếu H0 có dưới 100 lệnh đóng thì kết quả về số lượng là **inconclusive**, vẫn báo cáo mô tả đầy đủ và không dùng đó làm lý do đổi tiêu chí. H0 không thay thế ngưỡng paper OOS.
- Net R tổng dương.
- Win là giao dịch có net R dương; hòa vốn không tính là thắng. Break-even win rate theo payoff ròng là `mean(loss magnitude) / (mean(win) + mean(loss magnitude))`. Tính Wilson 95% lower bound cho win rate. Tính phân vị 95 của break-even rate bằng 5.000 block-bootstrap mẫu 7 ngày đồng bộ giữa các symbol, seed `20261208`. PASS điều kiện này khi Wilson lower bound ≥ phân vị 95 của break-even rate; payoff không đủ để tính thì inconclusive.
- Net R vẫn dương sau khi lần lượt bỏ 2 và 5 giao dịch thắng có net R lớn nhất.
- Năm symbol có positive net R lớn nhất đóng góp không quá 60% tổng positive symbol net R. Nếu tổng positive symbol net R không dương hoặc không đủ nhóm, là inconclusive.
- Null cluster-aware gồm 5.000 mô phỏng, seed `20261209`. Chia lịch theo block UTC 7 ngày và dùng cùng block cho tất cả symbol để giữ trạng thái thị trường chung. Trong mỗi block, xáo thời điểm vào ngẫu nhiên theo từng slot, giữ số lệnh và tỷ lệ LONG/SHORT từng symbol; dùng hình học risk/exit chỉ từ dev, mô phỏng cùng quy tắc khớp/thoát/phí/funding và cấm lệnh chồng lấn như run thật. PASS khi net R quan sát lớn hơn phân vị 95 của null.

Các tiêu chí trên có thể rất khó đạt ở cỡ mẫu khoảng 50–100, đặc biệt điều kiện Wilson lower bound phải vượt phân vị 95 của break-even rate và điều kiện bỏ top-2/top-5. Vì vậy phải báo thêm **inconclusive do power thấp** thay vì diễn giải là chiến lược thất bại. Ước lượng power trước H0 nên dùng mô phỏng với phân bố payoff giả định được khóa trước, không lấy tham số từ kết quả H0. Minh họa độc lập: khi break-even gần 50%, với n=50, Wilson lower bound chỉ vượt 50% khi số win quan sát ít nhất khoảng 32/50; với n=100, cần khoảng 60/100 trở lên. So sánh với phân vị bootstrap 95% và payoff bất đối xứng thường còn khó hơn. Đây là ước lượng độ nhạy, không phải kết quả H0 và không phải lý do để nới tiêu chí sau khi xem dữ liệu.

## Chi phí, funding và các rủi ro phải khóa trước

Giữ nguyên phí maker 0.02%, phí taker 0.06%, funding 0.01% như bản 1.0. Phải ghi rõ funding 0.01% là quy ước chi phí đã đăng ký hay là chuỗi funding lịch sử thực tế; không được gọi nó là funding lịch sử Binance nếu không có dữ liệu funding Binance tương ứng theo timestamp. Nếu nguồn chỉ có funding của venue khác, không trộn vào giá Binance mà phải ghi là sensitivity hoặc thiếu dữ liệu.

Phải khóa quy tắc khi nhiều mã có tín hiệu cùng thời điểm: giới hạn vị thế/tổng rủi ro, thứ tự khớp, khả năng chồng lấn lệnh giữa các mã và cách tính vốn dùng chung. Nếu runner hiện tại không áp dụng giới hạn danh mục hoặc không có vốn dùng chung, phải ghi đó là giới hạn của phép thử thay vì ngầm coi các lệnh độc lập là một danh mục giao dịch được.

Phải ghi timezone UTC, thời điểm mở nến, nến đóng dùng cho tín hiệu, latency/slippage, ngày listing và xử lý delist. Không tạo nến trước listing, không forward-fill khoảng thiếu và không gọi dữ liệu Binance Vision raw OHLCV là dữ liệu đã bao gồm funding.

## Phân tích nhóm, paper và live

Không tinh chỉnh ngưỡng trên bất kỳ giai đoạn đã xem. H1 chỉ được kiểm định trên dữ liệu thực sự unseen hoặc paper prospective; mỗi nhóm phải có ít nhất 15 fills. Nếu thiếu, chỉ mô tả, không kết luận xác nhận hay bác bỏ H1.

Paper log phải lưu cả lệnh không khớp, spread và slippage quan sát được, phí thực trả và funding. Live gate giữ nguyên: ít nhất 50 giao dịch đã đóng, net R dương, win rate không thấp hơn break-even sau chi phí, và net R vẫn dương khi bỏ 2 giao dịch thắng lớn nhất. Các mục tiêu live này không thay thế tiêu chí PASS/FAIL của dev, H0 hay paper OOS.

## Ghi chú sau khi chạy H0 chính thức (thêm ngày 2026-12-15; KHÔNG sửa các phần đã đăng ký ở trên)

Phần này chỉ ghi nhận sự việc đã xảy ra. Tiêu chí, hồ sơ, exit, chi phí và null ở trên giữ nguyên.

- **Lần chạy lỗi hạ tầng:** run `49186683416` (main `4884908`) dừng sau khoảng 13 giây vì workflow đặt `BT_DATA_DIR` vào gốc artifact (có `visiondata/`, `smoke-visiondata/` và hai file manifest), loader đọc manifest như dữ liệu cặp và báo `TypeError ... reading 'length'`. Chưa có tín hiệu, lệnh khớp hay R nào được tạo hoặc xem. Bản sửa chỉ đổi `backtest.yml` (chọn `visiondata-manifest.json`, trỏ `BT_DATA_DIR` vào thư mục `visiondata`), không đổi tham số, code phân tích hay tiêu chí.
- **H0 chính thức (chạy đúng một lần):** run `49193333542`, main `374fb120e69e474afa9007db66647484ac5c579d`, lõi `2026-12-13.89`, `profile=loose`, `index_file=index.html`, `null_test=1`, `crypto_only=1`, artifact Vision `49010045756`, 32 cặp, tín hiệu từ 2022-01-01. Kết quả: 150 tín hiệu, 45 fills, 14 thắng (31,1%), net +1,41R, bỏ top-2 −7,44R, bỏ top-5 −15,87R. Null cluster-aware (5.000 mô phỏng, seed 20261209, block 7 ngày UTC, meanNullFills 44,19): P(null ≥ thật) = 40,9% cho tổng R và 47,8% cho winrate. Năm mã dương lớn nhất chiếm 88,2% tổng lãi dương theo mã. Theo hạng: A 7 lệnh −7,96R, B 15 lệnh +9,22R, C 23 lệnh +0,15R.
- **Kết luận theo tiêu chí đã đăng ký:** dưới 100 fills nên **inconclusive**, không PASS/FAIL. Các điều kiện còn lại cũng không đạt (null, dương sau khi bỏ top-2, giới hạn tập trung 60%). Không có căn cứ để tăng độ tin cậy vào hồ sơ `loose`; không đổi hồ sơ, ngưỡng hay exit dựa trên kết quả này.
- **Dev/holdout:** H0 không có mốc dev/holdout nội bộ được đăng ký. Mốc `2023-10-17` in trong log chỉ là chẩn đoán mặc định của runner (28 fills +1,70R trước mốc, 17 fills −0,29R sau mốc), không dùng làm bằng chứng. Mục "thử cách thoát lệnh khác" trong log báo 0 lệnh và không có giá trị.
- **Chẩn đoán ngày D1 thiếu (thay cho mục "13 ngày"):** sau khi vá parser (PR #9), artifact `49010045756` chỉ còn **7 ngày D1** thiếu ở `SOL/XRP/NEAR/LTC/XLM/HBAR/TRX` (1212/1219 ngày), tương ứng **5 ngày lịch không có nến 5m trong archive nguồn**: 2022-02-26 đến 2022-02-28 (864 nến 5m, kiểm tra trên SOL) và 2022-04-01 đến 2022-04-02 (576 nến). Đây là khoảng trống của nguồn lưu trữ, không phải lỗi loader; vẫn không kết luận nguyên nhân phía sàn. Các mã niêm yết muộn có ít ngày D1: ENA 213, TAO 204, JUP 274, ONDO 286, RENDER 98, SUI 548, WLD 466, ARB 589, APT 744, INJ 807, FET 654, OP 884.
- **Provenance:** log ghi nguồn dữ liệu từng cặp là `unknown_legacy_cache`; hash từng file dữ liệu chưa được ghi. Hash của artifact tải về và manifest cần giữ cùng run `49010045756` (5 phần tar.xz đã đối chiếu `SHA256SUMS` khi nhận).
- Lần chạy strict của Manus (52 fills, −9,64R) vẫn là operational run không chính thức và không được gộp.

## Phiên bản 1.2 — BẢN NHÁP, chỉ là tài liệu (soạn 2026-12-16; chưa chạy gì, chưa được chấp nhận)

Phần này **chỉ bổ sung**; không sửa bất kỳ tiêu chí, hồ sơ, exit, chi phí hay null đã đăng ký ở trên. Chưa có lần chạy nào theo phần này. Người soạn là Claude theo yêu cầu của chủ repo; chủ repo phải review và chấp nhận trước khi có hiệu lực.

### 1. Sổ đếm số lần thử (multiple testing)

Mục đích: bất kỳ cấu hình nào được chọn *sau khi xem kết quả* phải chịu hiệu chỉnh cho số lần đã thử. Chỉ có đúng **một** cấu hình được đăng ký trước là `loose` (lõi `006ac67`).

| Nhóm đã thử trên dữ liệu dev | Số cấu hình | Ghi chú / nguồn kiểm chứng |
|---|---:|---|
| Hồ sơ có tên trong `index.exp.html` (`strict`, `loose`, `loose_h4pd`, `strict_h4pd`, `live2_base/fb1/fb2/a/all`, `pdh*`, `either`, `anchor*`) | 21 | đếm bằng `Object.keys(MTF.PROFILES)` trên `index.exp.html` |
| Lưới nhạy cảm sweep/POI của `BT_GRID` (gốc, sweep 12/24 nến, reclaim 6, sweep sâu 3 ATR, POI 1.0 ATR, gộp) | 8 | danh sách `V` trong `bot/backtest.js` |
| Cờ thử khác trong `index.exp.html` (pretouch, anchor, fallback sweep, kịch bản A) | đã nằm trong 21 hồ sơ nếu có hồ sơ riêng; phần còn lại **chưa đếm được** | ghi là cận dưới, không đoán |
| Cửa sổ dữ liệu đã xem: Bitget 60/90/365 ngày (đến 11/2026), H0 Vision 2022-01-01→2024-10-31 | ≥ 4 | H0 là một lần chạy đã dùng |

**N_trials ≥ 29** (cận dưới; hồ sơ trùng giữa hai nhóm có thể làm số thật thấp hơn một ít, nhưng số lần chạy thử các nhóm khác chắc chắn làm nó cao hơn). Quy tắc:

- Một cấu hình *không* phải `loose` chỉ được xem là "có bằng chứng" nếu vượt ngưỡng **Bonferroni α = 0,05 / N_trials** (với N_trials ≥ 29 ⇒ α ≤ 0,0017) trên dữ liệu chưa từng xem, thay vì α = 0,05.
- Với mọi chỉ số kiểu Sharpe/R-trung-bình được báo cáo cho cấu hình chọn lọc, phải kèm bản **giảm giá kiểu Deflated Sharpe**: kỳ vọng cực đại của N_trials thử nghiệm độc lập dưới giả thuyết không có lợi thế được trừ khỏi chỉ số quan sát; nếu phần còn lại không dương thì xem là không có lợi thế. (Chưa đăng ký công thức chi tiết; sẽ chốt trước khi dùng. Nếu không chốt được thì dùng Bonferroni ở trên.)
- Số này phải được cập nhật (chỉ tăng) mỗi khi có thêm cấu hình mới được chạy trên dữ liệu dev.

### 2. Cửa sổ niêm phong SEAL-1 — **HỦY (đã bị xem), cập nhật 2026-12-16**

Bản nháp ban đầu đề xuất SEAL-1 = 2024-11-01 → 2025-11-30 UTC (tên SEAL-1 để không trùng "H1" ở mục "Phân tích nhóm" của bản 1.1). Audit chỉ đọc lịch sử GitHub Actions (do Manus thực hiện ngày 2026-12-16) cho thấy **hai lần chạy Backtest `days=730`** đã phủ cửa sổ này: run `47828136795` (2026-12-07, `loose`, preset `clean`) và run `48039019457` (2026-12-08, `loose`, preset `35`). 730 ngày lùi từ 2026-12-07/08 bắt đầu khoảng 2024-12-07, tức trùm khoảng 359/395 ngày của SEAL-1 (chỉ 2024-11-01 → 2024-12-06 nằm ngoài). Log không ghi rõ mốc cắt tín hiệu, nên không thể tách phần tín hiệu nào nằm trong cửa sổ.

**Kết luận:** SEAL-1 **không còn là dữ liệu chưa xem** và không được dùng làm bằng chứng blind/OOS. Không dùng nó cho RS-1 hay bất kỳ cấu hình nào. Đoạn 2024-11-01 → 2024-12-06 (36 ngày) quá ngắn để có ý nghĩa.

Phạm vi dữ liệu đã bị xem (theo audit và lịch sử): H0 2022-01-01 → 2024-10-31 (Vision); Bitget 2024-12-07 → 2026-12-11 (các run 60/90/365/730 ngày). Dữ liệu **chưa xem duy nhất** là:

- **Tương lai:** paper OOS từ 2026-12-09 00:00 UTC. Đây là bằng chứng sạch duy nhất và là thứ ưu tiên.
- **Ứng viên SEAL-2 (chưa niêm phong, chỉ để quyết sau):** 2020-01-01 → 2021-06-30 trên Binance Vision. Ưu: trước warm-up của H0 (từ 2021-07-01) nên chưa dùng. Nhược: chế độ thị trường khác (chu kỳ 2020–21), chỉ một phần nhỏ universe 35 mã đã niêm yết (nhiều mã niêm yết sau 2021), nên chỉ là kiểm tra phụ trên nhóm mã nhỏ. Chỉ được chốt khi chủ repo chấp nhận và sau khi Manus/chủ repo xác nhận bằng audit rằng chưa run nào chạm khoảng này (các run đã liệt kê đều bắt đầu từ 2021-07-01 trở đi).

Nếu chọn SEAL-2 thì áp dụng đúng quy tắc cũ: không tải/vẽ/chạy trước khi quyết, chạy một lần, `coreHash` ghi trong artifact, `profile=loose`, tiêu chí bản 1.1, dưới 100 fills ⇒ inconclusive, null cluster-aware seed mới `20261216`.

### 3. Giả thuyết bộ lọc sức mạnh tương đối RS-1 (đăng ký trước, chưa kiểm)

Nguồn ý tưởng: bài viết của một trader ẩn danh về momentum xuyên-mã; các tuyên bố trong bài **chưa được xác minh**, nên đây chỉ là giả thuyết cần kiểm bằng dữ liệu chưa xem.

- **Định nghĩa** (tại thời điểm tín hiệu, chỉ dùng nến D1 đã đóng, không nhìn tương lai): `RS = ret7(coin) − mean_{j≠coin}(ret7(j))`, trong đó `ret7` là lợi suất đóng-đóng 7 ngày D1 (ranh giới 16:00 UTC) và trung bình lấy trên các mã còn lại của universe đã niêm yết và đủ dữ liệu tại thời điểm đó.
- **Luật lọc:** chỉ giữ lệnh LONG khi `RS > 0`; chỉ giữ lệnh SHORT khi `RS < 0`. Lọc **sau** khi bộ tín hiệu sinh lệnh (không đổi logic tín hiệu hay mã băm lõi); tập lệnh bị loại vẫn được ghi.
- **Chỉ kiểm trên dữ liệu chưa xem**: paper OOS (và SEAL-2 nếu được chấp nhận; SEAL-1 đã hủy). **Không** tính RS-1 trên H0 hay dữ liệu dev, vì các lệnh H0 đã được xem (theo mã, hạng, chiều); tính trên đó là lọc theo hậu kiến thức. Nếu ai đó vẫn tính, kết quả không được dùng làm bằng chứng.
- **Tiêu chí (một giả thuyết, α = 0,05):** cần ít nhất 30 fills sau lọc (paper OOS có thể mất vài tháng mới đủ; thiếu thì chờ, không hạ ngưỡng); tổng net R sau lọc > 0; net R trung bình/lệnh sau lọc > của tập chưa lọc cùng cửa sổ; và vượt null "bỏ ngẫu nhiên cùng số lệnh" (5.000 lần, seed `20261217`) ở phân vị ≥ 95. Thiếu mẫu ⇒ inconclusive. Chỉ được báo "có bằng chứng" nếu paper OOS (cửa sổ chưa xem chính) đạt tiêu chí; kết quả SEAL-2 nếu có chỉ là kiểm tra phụ và không thay thế paper OOS.
- Không thử thêm biến thể (7→5/10/14 ngày, rổ khác, ngưỡng khác) trên dữ liệu đã xem; mỗi biến thể là một lần thử mới tăng N_trials.

### 4. Chế độ khắt khe (`BT_STRESS=1`) và chỉ số bổ sung

- `BT_STRESS=1` (phí ×2, ngưỡng xuyên entry thô hơn khoảng ×10) chỉ chạy **sau** khi lần chạy chính thức của cùng cửa sổ đã xong, và chỉ để mô tả độ nhạy. Quy ước đọc: "chịu được" nếu tổng net R vẫn dương **và** vẫn dương sau khi bỏ 2 lệnh thắng lớn nhất; ngược lại là "mong manh". Kết quả stress không bao giờ nâng một kết luận inconclusive/FAIL thành PASS, và không dùng để chọn tham số. Chưa có lần chạy nào.
- Các chỉ số bổ sung (R theo tháng UTC, % tháng dương, drawdown tối đa tính bằng R, tương quan R/ngày với lợi suất D1 của BTC) chỉ để đọc. Không phải tiêu chí PASS/FAIL và không được dùng làm lý do đổi tiêu chí.
- Mọi lần chạy chính thức từ nay phải ghi `software.coreHash`; sổ giấy mới ghi `core` trên từng lệnh để biết lệnh sinh bởi phiên bản logic nào.

### 5. Việc chưa làm (ghi để không bị quên)

- Universe point-in-time gồm cả mã đã delist (survivorship): cần manifest hợp đồng lịch sử; chưa có.
- Chưa có hash từng file dữ liệu cặp (provenance `unknown_legacy_cache`); phải có trước khi chạy bất kỳ cửa sổ niêm phong nào.
- Chưa chốt công thức Deflated Sharpe; tạm dùng Bonferroni.
- Trễ khớp lệnh 1 nến (độ trễ thật) không có trong chế độ khắt khe vì nằm trong lõi; nếu muốn phải đăng ký phiên bản lõi mới.

## Phiên bản 1.3 — BẢN NHÁP (soạn 2026-12-22; chỉ là tài liệu, chưa kiểm gì)

### 6. Giả thuyết EXT-1: kèo vào muộn trong sóng có kỳ vọng thấp hơn kèo vào sớm (app, chiến lược A/B/C)

- **Động cơ:** chủ repo thấy kèo của app thường xuất hiện giữa sóng nên rủi ro. Đây là quan sát chủ quan, chưa phải bằng chứng.
- **Định nghĩa cố định** (app v.139, nằm ngoài lõi, không đổi mã băm lõi): `ext = |close(nến tín hiệu) − EMA20| / ATR14` tại nến tín hiệu. Ba nhóm cố định: Sớm `ext ≤ 1`, Giữa sóng `1 < ext ≤ 2`, Muộn `ext > 2`. Không đổi mốc 1 và 2 sau khi xem kết quả.
- **Giả thuyết (một chiều):** kỳ vọng R mỗi lệnh (đã trừ phí) của nhóm Sớm > nhóm Muộn.
- **Dữ liệu được phép dùng để KIỂM:** chỉ lệnh có thời điểm tín hiệu từ 2026-12-22 trở đi (nhật ký theo dõi tiến tới). Backtest lịch sử trong app chỉ để quan sát; dữ liệu đó đã bị xem nên không tính là kiểm.
- **Điều kiện đủ mẫu:** mỗi nhóm ít nhất 30 lệnh; thiếu thì chờ, không hạ ngưỡng, không gộp nhóm.
- **Chưa dùng làm bộ lọc.** Chỉ khi EXT-1 qua kiểm mới được đề xuất bật lọc, và việc bật là một thay đổi riêng phải ghi vào sổ đếm số lần thử.
- Mỗi biến thể khác (mốc ATR khác, EMA khác, đo theo fib/swing) là một lần thử mới, tăng N_trials.

### 7. Chiến lược D "Quét thanh khoản & đảo chiều" (app v.143; quy tắc khóa trước khi chạy, chưa kiểm)

- **Động cơ:** A/B/C đều dùng EMA/phá vỡ nên vào muộn giữa sóng; backtest M15 Top 30 (22/12/2026) cho kỳ vọng nửa sau A −0,19R, B −0,00R, C −0,43R. D đổi bản chất điều kiện: vào ở điểm đảo chiều sau khi quét thanh khoản, không dùng EMA.
- **Quy tắc cố định** (nến tín hiệu i, ATR14, lấy 20 nến liền trước i): LONG nếu `low[i] < min(low 20 nến trước) − 0,1·ATR` và `close[i] > min(low 20 nến trước)` và nến tăng; SHORT đối xứng với đỉnh. Bỏ nếu biên độ nến i > 3·ATR. Vào ở giá mở nến kế tiếp. Không chỉnh 20, 0,1, 3 sau khi xem kết quả.
- **SL/TP:** dùng nguyên bộ 9 cấu hình của app (chọn trên nửa đầu, chấm nửa sau), không thêm cấu hình.
- **Dữ liệu:** lần chạy lịch sử trong app chỉ để quan sát. Chỉ kiểm giả thuyết bằng kèo tiến tới từ 2026-12-22 (nhật ký theo dõi), cần ≥100 lệnh độc lập tính trên ≥10 mã; thiếu thì chờ.
- **Tiêu chí:** nhãn "Tốt" theo luật hiện hành của app (n≥100, lãi cả hai nửa, bỏ top-2 vẫn lãi, ≥60% mã dương, từ 10 mã). Một giả thuyết, α = 0,05, tính vào N_trials.
- **Biến thể để dành, mỗi cái là một lần thử mới:** D + funding cực đoan (funding lịch sử có thể backtest), D + OI giảm mạnh (OI lịch sử Binance chỉ ~30 ngày nên chủ yếu kiểm tiến tới), D + vùng heatmap thanh lý.

## Phiên bản 1.3 (tiếp) — Mục 8: Chiến lược E "Quét & dòng tiền" (soạn 2026-12-23; quy tắc KHÓA trước khi chạy, chưa chạy gì)

**Trạng thái:** nháp chờ chủ repo chấp nhận. Script `tools/e_backtest.js` đã có và chỉ được kiểm bằng dữ liệu giả (`--selftest`, `--synthetic`); chưa có kết quả thật nào.

### 8.1 Dữ liệu và phạm vi
- Nguồn: data.binance.vision, futures USD-M. Klines 15m (có taker-buy volume) và `metrics` (OI theo 5 phút, cột `sum_open_interest_value`). Điều khoản nguồn: chỉ nghiên cứu/backtest cá nhân phi thương mại; không phát tán lại dữ liệu.
- Khoảng thời gian: 2021-12-01 → 2026-12-21 (UTC). Rổ mã: BTC, ETH, SOL, BNB, XRP, DOGE, ADA, AVAX, LINK, LTC (10 mã Manus đã xác minh có đủ metrics từ 2021-12, không thiếu ngày). Đây là rổ còn sống nên có thiên lệch sống sót; ghi nhận, không sửa.
- Kiểm múi giờ bắt buộc trước khi chạy: tương quan giữa `sum_taker_long_short_vol_ratio` và tỉ lệ taker mua/bán từ klines 5m trên 3 ngày cuối phải cao nhất ở độ lệch 0 giờ và ≥0,3; nếu không thì dừng.
- OI ghép vào nến 15m: lấy mốc metrics mới nhất ≤ (mở nến + 10 phút), tức sớm hơn lúc đóng nến ít nhất 5 phút để chắc chắn không nhìn trước.
- Chia thời gian cho "hai nửa": mốc giữa khoảng thời gian (xấp xỉ 2024-06-11).

### 8.2 Điều kiện bắt buộc (tín hiệu cơ sở, nến 15m, ATR14 của lõi app `atrArr`)
- Quét: LONG nếu `low < min(low 20 nến trước) − 0,1·ATR`, `close > min(low 20 nến trước)`, nến tăng, và **close nằm ở 30% trên** của biên độ nến; SHORT đối xứng (close ở 30% dưới). Bỏ nếu biên độ nến > 3·ATR.
- Vào ở giá mở nến kế tiếp; SL 1,5 ATR; TP theo `BT_MODES[1]`; phí+trượt giá theo `STRAT_COST` của app (0,15%). Cấu hình cố định, **không chọn trong 9 cách** như so sánh A/B/C.

### 8.3 Điều kiện cộng thêm (định nghĩa cố định)
- **C1 CVD:** delta nến = 2·taker_buy − volume; CVD là tổng tích lũy. Trong 5 nến liền trước, tìm nến có đáy thấp nhất (LONG) hoặc đỉnh cao nhất (SHORT); C1 đúng nếu CVD tại nến tín hiệu **cao hơn** (LONG) hoặc **thấp hơn** (SHORT) CVD tại nến đó.
- **C2 HVN:** VPVR từ 192 nến liền trước (48 giờ), 70 bin giữa đáy và đỉnh của cửa sổ, khối lượng mỗi nến chia đều theo các bin nến phủ; HVN là bin có volume > median + 1·độ lệch chuẩn của 70 bin; C2 đúng nếu mức bị quét (đáy/đỉnh 20 nến) nằm trong một bin HVN hoặc kề bin đó (±1 bin).
- **C3 OI đột biến:** Δ = OI(i)/OI(i−3) − 1; đột biến nếu |Δ| ≥ phân vị 90 của |Δ| trong 200 kỳ liền trước. Ghi cả dấu: "tăng" (Δ>0) và "giảm" (Δ<0), **kiểm cả hai chiều, không chọn trước**.
- **C4 Heatmap thanh lý ước tính:** cùng mô hình với app (đòn bẩy 10/25/50/100x tỉ trọng 30/30/25/15%, mmr 0,5%, tạo mức khi OI tăng, tiêu thụ khi giá quét qua, giảm trọng số khi OI giảm), mỗi mức sống tối đa 500 nến. Tại nến tín hiệu (trạng thái trước nến này), C4 đúng nếu tổng trọng số các mức cùng phía trong ±0,5 ATR quanh mức bị quét ≥ phân vị 75 của 21 cửa sổ rộng ±0,5 ATR có tâm cách nhau 0,5 ATR quanh mức đó.
- Chưa kiểm trong lần chạy này: C1 theo phương pháp percentile của delta, bộ lọc phiên NY/London, thoát lệnh trailing M5, biến thể maker. Mỗi cái là lần thử mới.

### 8.4 Chín biến thể (= 9 lần thử, tính vào N_trials; ngưỡng Bonferroni cho các biến thể phụ: 0,05/9)
V0 = cơ sở (mục 7, có thêm luật 30%) · V1 = +C1 · V2 = +C2 · **V3 = +C1+C2 (E1, biến thể CHÍNH)** · V4 = V3 + OI tăng · V5 = V3 + OI giảm · V6 = V3 + C4 · V7 = V3 + C4 + OI tăng · V8 = V3 + C4 + OI giảm.

### 8.5 Tiêu chí (chỉ áp cho V3; các biến thể khác chỉ mô tả)
V3 ĐẠT khi đồng thời: ≥100 cụm độc lập (cụm = chiều + ngày UTC, gộp mọi mã), cận dưới CI95 bootstrap theo cụm (2000 lần, hạt giống cố định) của E(R) sau phí > 0, E(R) > 0 ở cả hai nửa thời gian, và ≥60% số mã dương trên ≥10 mã. Không ĐẠT thì kết luận là không có bằng chứng; không đổi ngưỡng, không thêm biến thể để "cứu".
- V4–V8: chỉ để mô tả. Muốn dùng làm lọc phải kiểm lại trên kèo tiến tới từ 2026-12-23 và đạt ngưỡng 0,05/9.

### 8.6 Quy tắc chạy
- Chạy **một lần** bằng `node tools/e_backtest.js` (cần mạng; Manus chạy) trên bản `index.html` có mã băm lõi `e42e70636c45`; kết quả JSON ghi mã băm. Chạy lại vì lỗi kỹ thuật phải ghi lý do vào sổ; chạy lại vì kết quả không đẹp là vi phạm.
- Lần chạy này dùng dữ liệu lịch sử **chưa từng được xem** cho các biến thể này, nhưng cùng loại tín hiệu D đã xem trên dữ liệu nhỏ ở app; ghi nhận.

## Phiên bản 1.4 — Mục 9: Kết quả E1/E2 và giả thuyết HTF (soạn 2026-12-23; quy tắc KHÓA trước khi chạy HTF)

### 9.0 Ghi nhận kết quả mục 8 (đã chạy một lần, 2026-12-23, GitHub Actions)
- Múi giờ metrics khớp (tương quan 0,9998, lệch 0 giờ). 10 mã, ~177 nghìn nến 15m mỗi mã.
- **V3 (E1) KHÔNG ĐẠT** cả ba điều kiện còn lại: E(R) −0,37R, CI95 [−0,41; −0,32], hai nửa −0,36 và −0,37, 0/10 mã dương (2.543 cụm). V0 −0,32R (28.042 lệnh, 0/10 mã dương); mọi biến thể V0–V6 âm, mọi năm 2021–2026 âm. V7/V8 chỉ ~22 lệnh, không kết luận được.
- Kết luận: chiến lược D và E1/E2 theo định nghĩa mục 7–8 **không có edge sau phí**. Không chỉnh tham số và không chạy lại để tìm kết quả khác. Chiến lược D giữ tắt mặc định trong app.
- Lần chạy lại chỉ để xuất file lệnh chi tiết và vẽ biểu đồ (`tools/e_report.js`) cho cùng mã nguồn, cùng dữ liệu: kết quả bắt buộc giống hệt; **không tính là lần thử mới**. Nếu khác thì ghi nhận lỗi, không dùng số mới.
- Sổ đếm N_trials: +9 (mục 8).

### 9.1 Giả thuyết HTF (H0, H1 = 2 lần thử mới, N_trials +2)
Giả thuyết: quét đỉnh/đáy **ngày hôm trước** trên khung 1h là thanh khoản có ý nghĩa hơn quét 20 nến 15m, và phí 0,15% chiếm tỉ lệ nhỏ hơn so với khoảng SL. Đây là thay đổi bản chất điều kiện chứ không chỉnh tham số mục 8. Xác suất đạt được ước lượng thấp; chấp nhận kết quả âm.

### 9.2 Quy tắc cố định (không đổi sau khi xem kết quả)
- Dữ liệu: klines 1h futures USD-M, data.binance.vision; cùng rổ 10 mã; tín hiệu tính từ 2021-12-01 đến 2026-12-21 (UTC); nạp thêm 275 ngày trước đó chỉ để khởi động ATR/EMA, không tính lệnh.
- Ngày = ngày UTC. PDH/PDL = cao nhất/thấp nhất của ngày UTC liền trước (đã đóng).
- Tín hiệu (xét lúc nến 1h đóng): với mỗi mức PDL/PDH, chỉ **nến đầu tiên trong ngày** có giá vượt qua mức đó được xét. LONG nếu nến đó có `low < PDL`, `PDL − low ≥ 0,25·ATR14(1h)` và `close > PDL`. SHORT đối xứng với PDH. Nếu nến đầu tiên vượt mức mà đóng cửa bên kia mức thì mức đó coi như đã bị phá, không tạo tín hiệu cả ngày. Nếu một nến tạo cả hai tín hiệu thì bỏ.
- Vào lệnh ở giá mở nến kế tiếp. SL = cực trị của nến quét (low với LONG, high với SHORT), không đệm. Rủi ro R = |vào − SL| phải nằm trong [0,5; 3]·ATR14, ngoài khoảng thì bỏ tín hiệu.
- TP = vào ± 1,5R, thoát toàn bộ khối lượng. Nếu cùng nến chạm cả SL và TP thì tính SL. Hết 48 nến mà chưa chạm thì thoát ở giá đóng nến thứ 48.
- Mỗi mã chỉ giữ một lệnh tại một thời điểm (bỏ tín hiệu trong lúc đang có lệnh).
- Phí + trượt giá: 0,15% khứ hồi tính trên giá vào, quy ra R bằng 0,0015·vào/rủi ro.
- **H0 (CHÍNH):** quy tắc trên. **H1:** H0 + chỉ LONG nếu đóng cửa ngày hôm trước > EMA200 ngày, chỉ SHORT nếu < EMA200 ngày (EMA200 khởi tạo bằng SMA 200 ngày đầu; chưa đủ 200 ngày thì bỏ).
- Không có biến thể tuần (PWH/PWL), không có session, không có bộ lọc khác trong lần chạy này; mỗi cái là lần thử mới.

### 9.3 Tiêu chí (áp cho cả H0 và H1, mỗi biến thể xét riêng; vì có 2 lần thử nên dùng CI 97,5% = Bonferroni 0,05/2)
ĐẠT khi đồng thời: ≥100 cụm độc lập (cụm = chiều + ngày UTC, gộp mọi mã); cận dưới CI97,5% bootstrap theo cụm (2000 lần, hạt giống cố định) của E(R) sau phí > 0; cả hai nửa thời gian (cắt tại giữa khoảng) có E(R) > 0; ≥10 mã được xét và ≥60% số mã có tổng R dương. Thiếu một điều kiện là KHÔNG ĐẠT.
- ĐẠT mới chỉ là "đáng kiểm tiếp trên kèo tiến tới", không phải bằng chứng đủ để dùng tiền thật.
- KHÔNG ĐẠT thì chốt: bot chỉ là công cụ báo kèo và lọc coin; ngừng tìm thêm biến thể 15m–1h cùng loại tín hiệu kỹ thuật.

### 9.4 Quy tắc chạy
- Chạy **một lần** bằng `node tools/htf_backtest.js` (workflow `htf-backtest.yml`, GitHub Actions) trên bản `index.html` có mã băm lõi `e42e70636c45`. Lỗi mạng trước khi có kết quả thì được chạy lại và không tính lần thử.
- Không sửa `tools/htf_backtest.js` sau khi chạy. Kết quả JSON, file lệnh và báo cáo HTML được lưu cùng lần chạy.

### 9.5 Kết quả HTF (chạy một lần, 2026-12-23, GitHub Actions; mã băm lõi e42e70636c45)
- Dữ liệu: 10 mã, ~50.800 nến 1h mỗi mã; không có lỗi tải.
- **H0 (chính): KHÔNG ĐẠT.** 4.127 lệnh, 1.898 cụm, thắng 40%, E(R) sau phí −0,19R, CI97,5% [−0,25; −0,14]; nửa đầu −0,13, nửa sau −0,27; 0/10 mã dương. Năm nào 2021–2026 cũng âm.
- **H1 (thêm EMA200 ngày): KHÔNG ĐẠT.** 1.998 lệnh, 1.135 cụm, thắng 41%, E(R) −0,17R, CI97,5% [−0,25; −0,10]; nửa đầu −0,09, nửa sau −0,28; 0/10 mã dương.
- Nhận xét: với TP 1,5R thì tỉ lệ thắng hòa vốn là 40% và tỉ lệ thắng thực tế 40–41%, nên tín hiệu gần như ngẫu nhiên trước phí; phí kéo xuống ~−0,2R mỗi lệnh (suy ra từ tỉ lệ thắng, chưa tách riêng từ dữ liệu).
- Sổ đếm N_trials: +2 (tổng cộng với mục 8: +11).

### 9.6 Kết luận chốt (theo 9.3)
- Cả bốn nhóm chiến lược đã kiểm đều không có edge sau phí trên 10 mã crypto futures lớn: A/B/C (xu hướng, phá vỡ, hồi về), D và E1/E2 (quét 15m kèm dòng tiền), H0/H1 (quét PDH/PDL 1h).
- Quyết định: không thêm chiến lược E vào app hay bot; không tìm thêm biến thể kỹ thuật 15m–1h cùng loại tín hiệu; chiến lược D giữ tắt mặc định.
- Vai trò của bot/app: công cụ báo kèo và lọc coin để người dùng tự cân nhắc. Không có bằng chứng để dùng tiền thật hay tự động đặt lệnh.
- Mọi hướng mới (ví dụ funding, sự kiện, chênh lệch giữa các sàn, hoặc kiểm lại A/B/C bằng kèo tiến tới) là giả thuyết mới: phải viết quy tắc khóa vào PREREG trước khi chạy.

## Phiên bản 1.5 — Mục 10: Thu thập dữ liệu dòng tiền thật và kiểm tiến tới (BẢN NHÁP, soạn 2026-12-23; chưa thu thập gì, chưa chạy gì, chờ chủ repo chấp nhận)

### 10.0 Hiệu chỉnh nhận định trước đó
- Dữ liệu lịch sử MIỄN PHÍ chưa chạm trần như đã nói: file `metrics` trên data.binance.vision đã có OI theo số hợp đồng (`sum_open_interest`), tỉ lệ long/short của top trader (cột vị thế và cột tài khoản), tỉ lệ long/short toàn sàn; ngoài ra lịch sử funding cũng miễn phí. Mục 8 chỉ dùng OI tính bằng USD (`sum_open_interest_value`, chịu ảnh hưởng của giá). Những biến này có thể kiểm bằng lịch sử NGAY, không cần thu thập. Mỗi kiểm là một lần thử mới, phải có mục PREREG riêng.
- Chỉ những thứ KHÔNG có lịch sử miễn phí mới cần thu thập tiến tới: thanh lý thật theo từng sự kiện, ảnh chụp sổ lệnh (độ sâu), và (nếu cần) bản sao OI/funding ở các sàn khác.

### 10.1 Dữ liệu thu thập (không sửa `bot/scan.js`, không sửa lõi; collector là script và workflow riêng)
- Rổ: 10 mã BTC, ETH, SOL, BNB, XRP, DOGE, ADA, AVAX, LINK, LTC (futures USDT-M). Mở rộng rổ là thay đổi cần ghi PREREG.
- Mỗi 5 phút, mỗi mã: giá mark/index, funding hiện tại và dự báo, OI theo hợp đồng và theo USD, ảnh chụp sổ lệnh (tổng khối lượng USD mua/bán trong ±0,25%, ±0,5%, ±1%, ±2% quanh giá giữa; 5 mức giá lớn nhất mỗi phía kèm khối lượng).
- Liên tục: mọi sự kiện thanh lý (luồng `!forceOrder@arr`): thời điểm, mã, phía, giá, số lượng, khối lượng USD.
- Mỗi giờ: tỉ lệ long/short top trader và toàn sàn, tỉ lệ taker (REST lịch sử, để vá chỗ hổng).
- Lưu: nhánh `data` của repo, tệp `data/YYYY-MM-DD/*.jsonl.gz`, không cần secret nào. Mỗi bản ghi ghi nguồn (sàn, endpoint) và thời điểm nhận.
- Việc phải làm trước khi bắt đầu thu: kiểm đường kết nối từ runner GitHub Actions tới nguồn (REST và WebSocket Binance Futures; nếu bị chặn theo vùng thì dùng nguồn khác và ghi lại). Chưa biết kết quả; xem `bot/oitest.js` và workflow `oi-test.yml`.
- Liên tục nghe WebSocket trên GitHub Actions bị giới hạn ~6 giờ mỗi lượt, nên cần chuỗi lượt chồng lên nhau; khoảng hổng là rủi ro thật.

### 10.2 Độ phủ và ngày hợp lệ
- Một ngày UTC chỉ "hợp lệ" nếu: đã nhận ≥95% số ảnh chụp 5 phút của mọi mã, và luồng thanh lý nghe liên tục ≥95% thời gian trong ngày (ghi nhật ký kết nối/ngắt). Ngày không hợp lệ bị loại khỏi mọi kiểm, không vá lại bằng dữ liệu khác.
- Ngày bắt đầu S = ngày UTC hợp lệ đầu tiên của chuỗi có ≥7 ngày hợp lệ liền kề. Ghi S vào PREREG khi xác định.
- Không có phân tích nào dùng để rút ra giả thuyết trên dữ liệu thu từ S trở đi trước mốc kiểm (10.4); xem dữ liệu để kiểm chất lượng thu (độ phủ, lỗi) thì được.

### 10.3 Giả thuyết F1 (1 lần thử mới; N_trials +1; cộng dồn hiện tại sau mục 9: 13, nếu tính A/B/C và ICT gốc thì nhiều hơn)
Giả thuyết: thanh lý dây chuyền một phía đẩy giá quá đà; sau khi cú thanh lý kết thúc, giá hồi lại một phần.
- Sự kiện (xét lúc nến 15m đóng): tổng thanh lý "long bị thanh lý" của mã đó trong nến 15m này ≥ phân vị 99 của tổng thanh lý cùng loại trong 30 ngày trước đó (theo nến 15m, của chính mã đó) và ≥ 100.000 USD, và nến đó là nến giảm (close < open) → LONG. Đối xứng: "short bị thanh lý" tương tự và nến tăng → SHORT.
- Vào ở giá mở nến 15m kế tiếp. SL = cực trị của nến sự kiện (low với LONG, high với SHORT). Rủi ro nằm trong [0,5; 3]·ATR14(15m) (ATR theo `atrArr` của lõi), ngoài khoảng thì bỏ.
- TP = vào ± 1,5R toàn phần; nếu cùng nến chạm cả SL và TP thì tính SL; tối đa 32 nến (8 giờ) rồi thoát ở giá đóng cửa; mỗi mã một lệnh một lúc; phí+trượt giá 0,15% khứ hồi tính trên giá vào.
- Chưa có 30 ngày dữ liệu thì chưa tính phân vị, không phát tín hiệu.
- Dữ liệu sổ lệnh và các cột khác chỉ mô tả; mọi giả thuyết rút từ chúng là lần thử mới với mục PREREG riêng, khóa trước khi xem.

### 10.4 Mốc kiểm và tiêu chí (chạy MỘT lần)
- Kiểm khi có ≥120 ngày hợp lệ kể từ S (kèm 30 ngày khởi động phân vị, tức khoảng 150 ngày lịch tối thiểu); ghi ngày kiểm vào PREREG trước khi chạy.
- Cụm = chiều + ngày UTC, gộp mọi mã. ĐẠT khi đồng thời: ≥100 cụm; cận dưới CI bootstrap theo cụm của E(R) sau phí > 0, với CI hai phía mức 1 − 0,05/13 (10.000 lần lấy mẫu, hạt giống cố định) để phản ánh sổ đếm thử cộng dồn; cả hai nửa thời gian (cắt ở ngày giữa) dương; ≥10 mã và ≥60% mã tổng R dương; 5 sự kiện lớn nhất không chiếm hơn 50% tổng R dương.
- ĐẠT mới chỉ là "đáng giữ lại để kiểm tiếp", không phải cho phép dùng tiền thật. KHÔNG ĐẠT thì chốt, không tìm thêm biến thể.
- Nếu không đủ 100 cụm trong cửa sổ thì kết luận "không đủ mẫu", không tự kéo dài cửa sổ nhiều lần để đạt.

### 10.5 Điều khoản chấp nhận
- Mục này chỉ có hiệu lực khi chủ repo chấp nhận bằng cách đặt "ĐÃ CHẤP NHẬN" kèm ngày. Collector chưa tồn tại; mã nguồn sẽ viết và kiểm bằng dữ liệu giả trước khi chạy thật.

### 10.6 Sửa đổi 2026-12-25 (thay thế nguồn và định nghĩa trong 10.1–10.3; sửa TRƯỚC khi thu bất kỳ dữ liệu nào; chưa xem dữ liệu nào)
Lý do: kiểm kết nối từ GitHub Actions (2026-12-24/25): Binance Futures REST bị chặn (HTTP 451), WebSocket Binance mở được nhưng không có dữ liệu; Bybit REST bị chặn (403); OKX và Bitget REST thông; REST thanh lý của OKX trả về 100 sự kiện gần nhất mỗi cặp (BTC: ~1,2 giờ, ETH: ~1,6 giờ lúc thị trường yên); WebSocket thanh lý của OKX và Bybit không cho sự kiện trong 300 giây (không dùng).
- **Nguồn thanh lý:** REST `public/liquidation-orders` của OKX (`instType=SWAP`, `state=filled`, mỗi mã một lần hỏi), **không phải Binance**. Thanh lý OKX chỉ là một phần thị trường, dùng làm đại diện cho cú thanh lý dây chuyền; không tuyên bố nó bằng thanh lý của Binance. Quy ra USD bằng `sz × ctVal × bkPx` (ctVal lấy từ `public/instruments`, lưu kèm).
- **Cách thu:** `tools/collect_flow.js`, mỗi lượt ~270 giây, mỗi 20 giây hỏi thanh lý của 10 mã; đầu và cuối lượt chụp sổ lệnh OKX (400 mức), funding, OI, mark, tỉ lệ long/short và OI/khối lượng 5 phút của OKX, ticker Bitget. Gọi mỗi 5 phút bằng cron-job.org. Dữ liệu vào nhánh `data`, tệp `data/YYYY-MM-DD/HHMM_<run>.jsonl`; loại trùng sự kiện theo (mã, ts, giá, số lượng, phía) khi phân tích.
- **Bị cắt:** nếu một lần hỏi trả đủ 100 sự kiện mà cái cũ nhất vẫn mới hơn sự kiện mới nhất của lần trước thì ghi cờ `trunc` (có thể mất sự kiện); tổng thanh lý của nến chứa cờ đó là cận dưới. Nến bị cờ vẫn được xét (đạt ngưỡng theo số đo được) và vẫn nằm trong phân vị tham chiếu như đã đo; báo cáo kèm số nến bị cờ.
- **Ngày hợp lệ (thay 10.2):** ≥95% số lần hỏi thanh lý theo lịch (mỗi mã, mỗi 20 giây) thành công và ≥95% ảnh chụp 5 phút của mọi mã có mặt. Lượt cron bị bỏ lỡ làm tăng khoảng hổng; ngày không hợp lệ bị loại.
- **F1 (thay 10.3):** theo nến 15m UTC, theo mã, theo phía (`posSide`): tổng USD thanh lý của vị thế long (LONG bị thanh lý) hoặc short. Sự kiện LONG: tổng long-thanh-lý của nến ≥ phân vị 99 (theo mọi nến 15m có dữ liệu của chính mã đó trong 30 ngày liền trước, tính cả nến bằng 0) **và** ≥ 25.000 USD, và nến đó là nến giảm. Đối xứng cho SHORT. Giá, ATR và mô phỏng lệnh dùng nến futures 15m của Binance từ data.binance.vision, theo đúng luật vào/ra/phí của 10.3. Các phần còn lại của 10.3 và toàn bộ 10.4 giữ nguyên.
- Ngưỡng 25.000 USD được khóa ngẫu nhiên vì chưa có phân phối thực của thanh lý OKX; không được đổi sau khi xem dữ liệu.
- Cần 2–3 tháng thu thập trước khi kiểm; trong thời gian đó chỉ được kiểm chất lượng thu (độ phủ, lỗi, cờ bị cắt).
  
### 10.7 Chấp nhận
**ĐÃ CHẤP NHẬN mục 10 (gồm 10.1–10.6)**: chủ repo haot725-ops, 2026-12-25. Từ ngày này quy tắc F1 khóa, không sửa sau khi xem dữ liệu.
