# Luyện đọc: chữ sáng khi đọc, kết quả nằm ngay trên câu

Ngày: 2027-01-01 · Trạng thái: chủ dự án đã duyệt (01/01) · Thay phần giao diện của `2026-12-20-pronunciation-redesign-design.md`

## Vì sao

Chủ dự án muốn làm lại trải nghiệm đọc và phần phân tích giọng đọc của học viên, tham khảo Duolingo. Hiện nay học viên phải bấm hai lần để thu, kết quả nằm trong bảng riêng tách khỏi câu, và sai một chữ vẫn phải đọc lại cả câu.

Mockup chủ dự án đã xem: `.superpowers/brainstorm/25607-1798771030/content/speaking-flow.html` (chỉ có trên máy). Khi khác nhau thì theo bản này.

## Mục tiêu

- Bấm một lần, đọc, từng chữ sáng lên, đọc xong tự dừng.
- Nhìn vào câu là biết chữ nào sai; chạm vào chữ đó là biết sai thế nào và luyện đúng chữ đó.
- Giọng học viên không rời khỏi máy. Câu "Giọng của bạn chỉ ở trên máy này, không gửi đi đâu" vẫn đúng.

## Không làm

- Tính phần đọc vào việc qua bài hay lịch ôn. (Mục tiêu ngày và chuỗi ngày: từ 01/01, mỗi câu được chấm tính một lần, theo lần đọc đầu; chủ dự án đồng ý.)
- Nhận dạng giọng nói của trình duyệt, dịch vụ chấm trả tiền, nói chuyện tự do với AI.
- Lưu bản ghi âm hoặc lịch sử thanh điệu. Mọi thứ mất khi rời màn hình.
- Đổi ngưỡng đúng/sai của bộ chấm.

**Coi là hỏng nếu:** học viên đang đọc mà bị cắt ngang, chữ sáng khi học viên chưa đọc tới, hoặc app báo sai mà không chỉ được cách sửa.

## Các cách đã cân nhắc

| Cách | Được | Mất |
|---|---|---|
| A. Chỉ đổi bố cục và tự dừng | Nhanh nhất | Không biết sửa thế nào |
| B. A, thêm soi từng chữ và tổng kết | Luyện đúng chỗ sai | Chưa có chữ sáng lúc đọc |
| **C. B, thêm chữ sáng lúc đọc (đã chọn)**, bằng bộ chấm trên máy | Sinh động, giữ riêng tư | Trễ trên điện thoại chậm |
| C bằng nhận dạng của trình duyệt | Ít tính toán trên máy | Giọng bị gửi đi; lần thử 11/12 không bắt được lỗi thanh |

## Đã thử (01/01, giọng máy Tingting, chưa có giọng học viên)

- **Câu đọc dở:** chấm đoạn đầu của bản ghi với câu mẫu cho kết quả đúng thứ tự. Đôi khi một chữ phía sau cũng được báo là có, nên chỉ nhận **dãy liên tục từ đầu câu**, mỗi chữ `omitted` = false và `prob` ≥ 0,5. Với quy tắc này, đọc một câu khác không làm chữ nào sáng.
- **Tốc độ:** mỗi lượt 0,2 giây cho câu ngắn trên máy Mac. Chỉ chấm phần chưa sáng (6 từ kế tiếp, âm thanh từ chỗ từ cuối đã sáng) thì độ trễ không tăng theo độ dài câu: khoảng 0,3–1,5 giây trên Mac, 1–2,3 giây khi giả lập chậm 4 lần, 1,5–3 giây khi chậm 6 lần.
- **Đường giọng:** tự tương quan (75–500 Hz, cửa sổ 40 ms, bước 10 ms) tách rõ bốn thanh ở từ đơn.
- **Giờ của từng âm** mà bộ chấm trả về rất ngắn (我 chỉ 0,04 giây), nên không cắt tiếng đúng theo mốc đó được.

## Thiết kế

### 1. Màn đọc câu (bước Luyện nói, buổi Luyện nói)

- Câu hiện từng chữ kèm pinyin phía trên, dưới là nghĩa. Chữ và pinyin trong câu này không tô màu thanh điệu: thanh 1 màu đỏ và thanh 3 màu xanh sẽ lẫn với sai và đúng. Nút ẩn pinyin giữ lại. Bỏ hàng nhãn "Thanh 1…4"; thông tin này chuyển vào phần soi chữ.
- Trước khi đọc, chạm một chữ để nghe chữ đó. Hai nút "Nghe mẫu" và "Nghe chậm".
- Nút mic lớn "Bấm để đọc" ở thanh dưới, có "Tiếp tục" dạng chữ bên dưới. Đọc là tự nguyện như hiện nay, luôn đi tiếp được.
- **"Lúc này tôi không nói được"**: rời phần Luyện nói. Phần này không bắt buộc và là nơi duy nhất trong khoá có câu để nói, nên không cần ghi nhớ gì để bỏ qua các bước khác (sửa khi lập kế hoạch: bản duyệt ghi bỏ qua trong 15 phút).

### 2. Khi đang đọc

- Nút mic đổi thành sóng âm theo âm lượng thật. Chạm vào để dừng.
- **Chữ sáng:** chữ đã nghe thấy đổi sang màu accent. Màu này chỉ có nghĩa "đã nghe"; xanh/đỏ chờ đọc xong. Chữ đã sáng thì không tắt.
- Lượt chấm sau bắt đầu khi lượt trước xong, cách nhau ít nhất 0,25 giây. Nếu hai lượt liền nhau đều mất hơn 1,5 giây thì ngừng làm sáng cho tới khi mở lại app, chỉ còn sóng âm.
- Sáng theo **từ**, vì bộ chấm báo "đã nghe" theo từ. Ví dụ trong bài giảng không chia từ nên thử sáng theo âm tiết; không ổn thì sáng cả câu một lần.
- **Tự dừng:** sau khi đã nghe thấy tiếng nói, im lặng 1,2 giây thì dừng. Nếu chữ cuối chưa sáng mà chữ sáng vẫn đang hoạt động thì chờ tới 2,5 giây, để người đọc ngập ngừng không bị cắt. Không nghe thấy gì trong 6 giây thì dừng và báo "Chưa nghe thấy giọng bạn". Giới hạn 15 giây giữ nguyên.
- Chưa tải bộ chấm: vẫn thu, tự dừng và nghe lại được, không có chữ sáng và không có kết quả; lời mời tải giữ như hiện nay.

### 3. Kết quả

- Chấm lại toàn bộ bản ghi như hiện nay; kết quả này là kết quả duy nhất được tính.
- Chữ đúng màu xanh, chữ sai màu đỏ kèm nền nhạt và gạch chân. Trình đọc màn hình đọc được đúng/sai từng chữ.
- Dải dưới:
  - Đúng hết: "Đọc chuẩn cả câu!", tiếng "ting", nút "Tiếp tục".
  - Có chữ sai: "Gần đúng rồi, 5/6 chữ", nút chính "Sửa chữ 四" (chữ sai đầu tiên), phụ là "Đọc lại cả câu" và "Tiếp tục".
  - Không nhận ra câu: "Chưa nghe rõ, đọc lại nhé", không tô màu chữ nào.
- Hai nút "Nghe mẫu" và "Nghe bạn đọc". Bỏ điểm %: với học viên, số chữ đúng dễ hiểu hơn.

### 4. Soi một chữ

Chạm chữ sai hoặc nút "Sửa chữ" mở một bảng từ đáy:

- Chữ, pinyin, "thanh 4 · bạn đọc thành thanh 1", có ghi chú khi thanh bị biến.
- **Đường giọng:** đường mẫu là hình chuẩn của thanh cần đọc (sau biến thanh), đường của bạn lấy từ bản ghi, theo độ cao so với giọng trung bình của chính người đó. Hai đường khác cả màu lẫn nét. Đúng hay sai do bộ chấm quyết định, không do hình.
- Nếu không lấy được đủ dữ liệu (dưới 5 điểm) thì chỉ hiện đường mẫu, kèm "Chưa vẽ được giọng bạn".
- Mẹo sửa theo thanh, như hiện có. "Nghe mẫu 四" và "Nghe bạn 四". Đoạn tiếng của bạn cắt từ giữa khoảng trống trước chữ tới giữa khoảng trống sau chữ.
- **"Đọc lại chữ 四":** thu và chấm riêng chữ đó theo ngưỡng của từ đơn. Đúng thì bảng đóng và chữ thành xanh; còn chữ sai khác thì nút chính chuyển sang chữ kế tiếp. Chưa đúng thì cập nhật đường giọng, được thử lại thoải mái. "Nghe bạn đọc" cả câu vẫn là bản ghi cả câu.
- **Đọc lại theo từ:** nếu chữ nằm trong một từ nhiều chữ thì đọc lại cả từ (喜欢, không phải riêng 欢), với đúng các thanh mà câu cần. Chữ bị biến thanh vì từ bên cạnh, chữ thanh nhẹ đứng riêng (吗, 了) và ví dụ dài không chia từ thì không đọc riêng được: bảng hiện mẹo và nút "Đọc lại cả câu".

### 5. Thẻ từ mới và ví dụ trong bài giảng

Dùng chung phần thu, chữ sáng, tô màu và soi chữ. Khác ở bố cục: mic vẫn nằm trong thẻ vì thanh dưới là nút "Tiếp tục" của bước. Không có nút "không nói được", vì ở đây không có gì phải bỏ qua.

### 6. Cuối buổi Luyện nói

- Số câu đọc chuẩn (đúng cả câu, không tính nhờ sửa từng chữ) và số chữ đã sửa được.
- Đúng bao nhiêu lần theo từng thanh trong buổi, dạng "Thanh 4: 5/9", chỉ hiện thanh có từ 3 lần trở lên. Tính theo lần đọc đầu tiên của mỗi câu.
- "Nên đọc lại": tối đa 6 chữ còn sai, nút "Luyện các chữ này" mở lần lượt phần soi chữ.
- Nếu buổi này không có câu nào được chấm thì giữ màn tổng kết hiện nay.

### 7. Tiếng Hàn

Chia theo từ thay vì theo chữ. Chữ sáng và tô màu như trên. Phần soi từ có nghe mẫu, nghe bạn, mẹo và đọc lại; không có thanh điệu và đường giọng, và tổng kết không có phần thanh. Ngưỡng làm sáng phải thử với giọng Yuna trước; không đạt thì tiếng Hàn chỉ có sóng âm.

### 8. Chuyển động

Theo quy tắc chung: tắt khi máy bật "giảm chuyển động". Sóng âm khi đó là một vạch mức âm đứng yên một chỗ.

## Ràng buộc

- Không thêm thư viện. Bộ chấm vẫn chạy trong worker và chỉ làm một việc một lúc: dừng đọc thì bỏ lượt chấm tạm đang chờ, chấm kết quả ngay.
- Cần lấy mẫu âm thanh liên tục lúc thu. Bản ghi để nghe lại và để chấm vẫn đi đường cũ.
- Không nới CSP.

## Thứ tự làm

1. Màn mới, sóng âm, tự dừng, kết quả trên câu, "không nói được".
2. Chữ sáng lúc đọc.
3. Soi một chữ: đường giọng, nghe riêng, đọc lại chữ.
4. Tổng kết buổi Luyện nói.

## Kiểm tra

- Test tự động: quy tắc dãy liên tục, cắt câu và cắt âm thanh cho lượt sau, tự dừng (ngập ngừng, im lặng, ồn đều), đường giọng với tín hiệu có tần số biết trước, tổng kết.
- Chạy thật trong Chrome với micro giả phát giọng máy: câu đúng, câu sai một thanh, câu khác, câu đọc chậm.
- **Cần chủ dự án:** thử trên iPhone và điện thoại Android thật, nếu được với 2–3 học viên. Mọi ngưỡng hiện mới dựa trên giọng máy.

## Để người làm quyết định

Cách lấy mẫu âm thanh, ngưỡng âm lượng (phải tự thích nghi với tiếng ồn nền), cách tách component, hình chuẩn của từng thanh, chữ dịch tiếng Anh.

## Người làm đã quyết (01/01, sau lượt soát)

Năm điểm về luyện lại theo từ, màu thanh điệu, sáng theo từ, ngưỡng tắt phần sáng và nút "không nói được" ở trên là quyết định của người làm, không phải của chủ dự án.
