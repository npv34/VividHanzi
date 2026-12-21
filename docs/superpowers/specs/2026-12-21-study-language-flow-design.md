# Chọn và đổi ngôn ngữ học

Ngày: 2026-12-21 · Trạng thái: chủ dự án đã chốt các điểm dưới đây (21/12)

## Chủ dự án chốt
Các điểm này thay cho phần tương ứng trong đặc tả gốc bên dưới, và thay cho "Ngôn ngữ đang học" trong `2026-12-20-multi-language-design.md`.

- **Tài khoản và thiết bị khác ngôn ngữ:** hỏi một lần khi đăng nhập, lựa chọn được lưu vào tài khoản. Không giữ ngôn ngữ riêng cho từng thiết bị.
- **Trang chủ:** nút "Đang học: Tiếng Trung", bấm vào mở hộp xác nhận. Bỏ nút đổi một chạm.
- **Lớp học:** vẫn hỏi, không chọn sẵn, kèm dòng gợi ý ngôn ngữ của lớp.
- **Màn chọn** có lối "Đã có tài khoản? Đăng nhập".

## Người viết quyết định
- Chỉ một ngôn ngữ có khoá: dùng luôn ngôn ngữ đó, chưa lưu là đã chọn. Khi có ngôn ngữ thứ hai, người chưa học gì sẽ được hỏi. Hồ sơ và Cài đặt vẫn ghi đang học gì.
- Chưa có khoá nào (hoặc không tải được): app chạy như trước, không có màn chặn.
- Chuỗi ngày học vẫn dùng chung cho cả hai ngôn ngữ (chốt 20/12).
- **Số liệu theo ngôn ngữ (chủ dự án chốt 21/12):** số câu đã trả lời, độ chính xác và biểu đồ tính riêng từng ngôn ngữ. Chuỗi ngày, mục tiêu ngày và lịch hoạt động vẫn tính chung. Mỗi ngày lưu thêm phần tiếng Hàn (`DailyActivity.ko`); ngày cũ chưa có phần này tính là tiếng Trung.
- Từ, câu sai, luyện viết, khoá của lớp, bản tóm tắt để xuất: chỉ của ngôn ngữ đang học. Tệp JSON là bản sao lưu nên có đủ cả hai.
- Trang riêng của tiếng Trung nói rõ và cho chuyển; chuyển xong ở lại trang đó.
- Khoá đã gỡ của ngôn ngữ kia vẫn mở để xem như trước.
- Câu chữ dùng "mục Tôi" thay cho "Hồ sơ", theo tên trang trong app.

---

## Đặc tả gốc

**Phiên bản:** 1.0 · 21/12/2026  
**Phạm vi:** VividHanzi — luồng chọn ngôn ngữ học lần đầu, đổi ngôn ngữ học, đăng ký/đăng nhập tài khoản, deep link  
**Trạng thái:** đề xuất để thống nhất trước khi làm

---

## 1. Mục tiêu

1. Người mới **phải chủ động chọn ngôn ngữ học** (Tiếng Trung hoặc Tiếng Hàn) trước khi vào học; không bị đẩy ngầm vào tiếng Trung.
2. Người đang học tiếng Trung muốn học tiếng Hàn **phải chọn và xác nhận rõ ràng**; không bị đổi ngôn ngữ ngoài ý muốn.
3. Khi chọn hoặc đổi xong, **mọi màn hình phản ánh đúng ngôn ngữ đang học**: Home, Khoá học, Ôn tập, Hồ sơ, Thống kê, Cài đặt, điều hướng, nội dung.
4. Không mất tiến độ khi đổi qua lại; không bắt buộc tài khoản; tài khoản mới hoặc người dùng cũ đều có đường đi rõ ràng.
5. Không trộn ba khái niệm: **ngôn ngữ học** ≠ **ngôn ngữ giao diện** ≠ **ngôn ngữ của nghĩa**.

---

## Tóm tắt 1 phút

- **Người mới (kể cả khách):** khi cả hai ngôn ngữ đều có khoá, phải chọn Tiếng Trung hoặc Tiếng Hàn ở một màn hình riêng trước khi vào Home. Không có lựa chọn mặc định.
- **Tài khoản mới:** nếu chưa có ngôn ngữ học, chọn ngay sau khi đăng ký xong (hoặc trước khi vào học); nếu khách đã chọn trước đó thì mang lựa chọn đó vào tài khoản, không hỏi lại.
- **Đang học tiếng Trung, muốn học tiếng Hàn:** vào Hồ sơ/Cài đặt → “Đổi ngôn ngữ học” → xác nhận đang chuyển Trung → Hàn → đổi toàn bộ ngữ cảnh. Tiến độ tiếng Trung giữ nguyên; quay lại tiếp tục đúng chỗ cũ.
- **Deep link sang khoá khác ngôn ngữ:** không tự động đổi; hỏi “Ở lại” hay “Chuyển sang ngôn ngữ kia”. 
- **Ở chế độ tiếng Hàn:** không còn CTA, nav chữ Hán, HSK, “Cấp HSK”, “Thanh điệu” hay nội dung chỉ dành cho tiếng Trung.

## 2. Định nghĩa và trạng thái

| Khái niệm | Ý nghĩa |
|---|---|
| **Ngôn ngữ học** (`studyLanguage`) | Ngôn ngữ người dùng đang học: `zh` (Tiếng Trung) hoặc `ko` (Tiếng Hàn). Mỗi thời điểm chỉ có **một** ngôn ngữ đang học. |
| **Ngôn ngữ giao diện** | Tiếng Việt / English. Không thay đổi khi đổi ngôn ngữ học. |
| **Ngôn ngữ của nghĩa** | Tiếng Việt / English cho nghĩa từ. Không thay đổi khi đổi ngôn ngữ học. |
| **Người mới** | Chưa có `studyLanguage`, chưa có tiến độ học và chưa có khoá học nào đang theo. |
| **Người cũ / dữ liệu cũ** | Đã có tiến độ học (đặc biệt là tiếng Trung) nhưng chưa có `studyLanguage`. |
| **Khách** | Chưa đăng nhập; lựa chọn và tiến độ lưu trên thiết bị. |
| **Tài khoản mới** | Vừa tạo tài khoản, chưa có ngôn ngữ học và chưa có tiến độ. |
| **Tài khoản cũ** | Đã có ngôn ngữ học hoặc tiến độ trên máy chủ. |

**Quy ước:** `studyLanguage = null` chỉ có nghĩa “chưa chọn”. Sau khi người dùng đã chọn một lần, giá trị phải là `zh` hoặc `ko`; không quay lại `null` trừ khi người dùng xoá dữ liệu ứng dụng.

---

## 3. Nguyên tắc thiết kế

1. **Lựa chọn có chủ đích:** khi có từ 2 ngôn ngữ trở lên, màn chọn không được có sẵn lựa chọn nào; không tự động vào tiếng Trung.
2. **Một ngôn ngữ đang học tại một thời điểm:** đổi ngôn ngữ là đổi toàn bộ ngữ cảnh học, không phải chỉ đổi nhãn.
3. **Đổi có xác nhận:** chuyển ngôn ngữ phải đi qua một hộp xác nhận nêu rõ đang chuyển từ đâu sang đâu và tiến độ cũ sẽ ra sao.
4. **Không mất dữ liệu:** tiến độ, chuỗi ngày, bộ từ, bài đang học dở của ngôn ngữ cũ được giữ nguyên; quay lại phải tiếp tục đúng chỗ.
5. **Không rò rỉ ngôn ngữ:** ở chế độ tiếng Hàn không còn CTA/nội dung/thiết lập của tiếng Trung, và ngược lại.
6. **Nguồn chuẩn:** khách → lựa chọn trên thiết bị; đã đăng nhập → lựa chọn trong tài khoản. Khi đăng nhập, không tự đổi ngầm nếu thiết bị và tài khoản khác nhau.
7. **Không ngõ cụt:** chỉ đưa ra ngôn ngữ có khoá học đang xuất bản; ngôn ngữ không có nội dung bị ẩn hoặc vô hiệu kèm lý do, không tự chuyển sang ngôn ngữ khác.
8. **Truy cập được:** mọi lựa chọn là radio/checkbox hoặc nút có tên rõ ràng; hộp thoại giữ focus, Esc đóng, focus trả về nút mở; chạy tốt trên mobile.

---

## 4. Luồng A — Lần đầu mở ứng dụng (khách, chưa đăng nhập)

### A1. Khi vào app
1. Nếu đã có `studyLanguage` → vào **Home của ngôn ngữ đó**. Không hỏi lại.
2. Nếu chưa có `studyLanguage` và **đã có tiến độ tiếng Trung** (người cũ) → xem **Luồng F**.
3. Nếu chưa có `studyLanguage` và chưa có tiến độ → xem A2.

### A2. Màn hình chọn ngôn ngữ
Hiển thị trước Home, dạng màn hình toàn phần (không có nút ✕):

- **Tiêu đề:** “Bạn muốn học ngôn ngữ nào?”
- **Mô tả:** “Chọn một ngôn ngữ để bắt đầu. Bạn có thể đổi bất cứ lúc nào trong Hồ sơ.”
- **Hai thẻ lựa chọn:**
  - **Tiếng Trung** — “Học chữ Hán, từ vựng HSK và luyện viết.”
  - **Tiếng Hàn** — “Học Hangul, phát âm và từ vựng sơ cấp.”
- **Trạng thái ban đầu:** chưa chọn thẻ nào.
- **Nút chính:** bị vô hiệu khi chưa chọn, nhãn “Chọn một ngôn ngữ để tiếp tục”. Khi chọn, nhãn đổi thành “Bắt đầu học tiếng Trung” / “Bắt đầu học tiếng Hàn”.
- **Ghi chú nhỏ:** “Ngôn ngữ giao diện và ngôn ngữ của nghĩa được đổi riêng trong Cài đặt.”
- **Không có nút đóng.** Back của trình duyệt chỉ rời trang; không tự lưu mặc định.
- **Ngôn ngữ hiển thị:** theo ngôn ngữ giao diện hiện tại (Việt/Anh). Tên ngôn ngữ dùng cách gọi trong language pack.

**Người dùng tương tác:**
- Chọn thẻ → thẻ được đánh dấu (radio) → nút chính bật.
- Enter/Space trên thẻ = chọn; Enter trên nút chính = xác nhận.
- Bấm nút chính → lưu `studyLanguage`; nếu không có deep link → **Home của ngôn ngữ vừa chọn**. Nếu có deep link → xem Luồng D.

### A3. Sau khi chọn
- Home dùng đúng ngôn ngữ: CTA “Bắt đầu học tiếng Trung” hoặc “Bắt đầu học tiếng Hàn”; bài đầu tiên, khoá học, thống kê, điều hướng và Cài đặt đều theo ngôn ngữ đó.
- Reload / mở lại app → vào thẳng Home, **không hỏi lại**.
- Chọn xong không bắt buộc đăng ký; người dùng vẫn học tiếp như khách.

**Ngoại lệ:** nếu chỉ có một ngôn ngữ đang có khoá học (ví dụ nội dung ngôn ngữ kia chưa xuất bản) → có thể tự chọn ngôn ngữ đó và vào Home, nhưng phải hiển thị rõ “Bạn đang học tiếng Trung” cùng lối đổi ngôn ngữ. Nếu chưa có ngôn ngữ nào → màn thông báo “Chưa có khoá học” + thử lại; không hiện màn chọn rỗng.

---

## 5. Luồng B — Tài khoản mới đăng ký

> Hiện tại tài khoản là **không bắt buộc**. Luồng này áp dụng khi người dùng chủ động tạo tài khoản; nếu sau này sản phẩm bắt buộc đăng ký thì vẫn dùng đúng các bước dưới đây.

### B1. Khách đã chọn ngôn ngữ rồi mới đăng ký
- Khi tạo tài khoản, **không hỏi lại ngôn ngữ**.
- Lựa chọn trên thiết bị được ghi vào tài khoản; tài khoản mới thừa hưởng luôn tiến độ/ngôn ngữ đang có (theo cơ chế đồng bộ hiện có).
- Sau khi đăng ký xong, người dùng tiếp tục ở Home/ngữ cảnh hiện tại.

### B2. Tạo tài khoản mới khi chưa có lựa chọn ngôn ngữ
- Nếu người dùng đi theo đường đăng ký trước (chưa qua A2), sau khi đăng ký thành công phải chuyển đến **màn chọn ngôn ngữ A2**.
- Chọn xong → lưu vào tài khoản → vào Home. Không được tạo tài khoản xong rồi đẩy thẳng vào tiếng Trung.
- Nếu người dùng rời đi trước khi chọn → lần sau vào vẫn ở màn chọn; tài khoản chưa có `studyLanguage`.
- Ngoại lệ: nếu sản phẩm chỉ có một ngôn ngữ khả dụng (A2), tự chọn ngôn ngữ đó và hiển thị rõ đang học ngôn ngữ nào; khi ngôn ngữ kia có khoá, lối đổi ngôn ngữ xuất hiện.

### B3. Tài khoản mới đã được gán ngôn ngữ từ lớp học
- Nếu tài khoản được mời vào lớp và lớp đó gắn với một ngôn ngữ, hiển thị rõ ngôn ngữ của lớp và yêu cầu xác nhận trước khi vào Home.
- Nếu người dùng đang có lựa chọn khác trên thiết bị → dùng hộp xác nhận ở Luồng E, không tự ghi đè.

---

## 6. Luồng C — Đang học tiếng Trung, muốn chuyển sang tiếng Hàn

### C1. Điểm vào
- **Hồ sơ:** một dòng/card “Ngôn ngữ học: Tiếng Trung” + nút “Đổi ngôn ngữ học”.
- **Cài đặt → Ngôn ngữ học:** mục riêng, đặt cạnh “Ngôn ngữ giao diện” nhưng tách biệt.
- **Home:** chip “Đang học: Tiếng Trung” hoặc nút đổi ngôn ngữ mở cùng hộp xác nhận. *Không dùng segmented toggle một chạm như hiện tại để đổi ngay.*
- **Deep link** (Luồng D).

### C2. Hộp xác nhận
Tiêu đề: **“Đổi ngôn ngữ học?”**

Nội dung:
- Dòng chuyển: **Tiếng Trung → Tiếng Hàn**
- Giải thích: “Bạn sẽ chuyển sang học tiếng Hàn. Tiến độ học tiếng Trung, chuỗi ngày và các bộ từ của bạn vẫn được giữ nguyên. Bạn có thể quay lại bất cứ lúc nào.”
- Nếu đang có bài học dở: thêm “Bài đang học dở của tiếng Trung sẽ được giữ ở đúng bước.”
- Nút phụ: **“Ở lại học tiếng Trung”** — nhận focus ban đầu.
- Nút chính: **“Chuyển sang tiếng Hàn”**.
- Esc, bấm nền, nút ✕ = huỷ, không thay đổi gì; focus quay về nút mở hộp thoại.

### C3. Sau khi xác nhận
1. Ghi `studyLanguage = ko` vào thiết bị (và tài khoản nếu đang đăng nhập).
2. Cập nhật **ngay** toàn bộ giao diện, không cần tải lại:
   - Home: CTA/“Học tiếp” theo khoá tiếng Hàn; không còn “Bắt đầu học tiếng Trung”.
   - Khoá học: chỉ khoá tiếng Hàn.
   - Ôn tập: bộ từ, ô luyện riêng, tiến độ tiếng Hàn.
   - Hồ sơ/Thống kê: số liệu tiếng Hàn; không còn HSK 1–4/“Chữ Hán”/“Cấp HSK”.
   - Cài đặt: ẩn “Thanh điệu”, “Cấp HSK”, các mô tả hán tự/pinyin; vẫn giữ mục “Ngôn ngữ học”.
   - Điều hướng: biểu tượng/ngôn ngữ phù hợp tiếng Hàn hoặc trung tính; không dùng 首/课/学/我.
   - Các tính năng chỉ có cho tiếng Trung (Từ điển, Bài đọc, HSK, Từ của hôm nay nếu chưa có bản tiếng Hàn…) biến mất khỏi nav/Study/Home; nếu truy cập bằng URL, xem Luồng D.
3. Điều hướng **replace** về Home tiếng Hàn; hiện toast: “Đang học tiếng Hàn. Tiến độ tiếng Trung vẫn được giữ nguyên.”
4. Không đánh dấu thành thạo, không xoá, không trộn tiến độ hai ngôn ngữ.
5. Nếu đổi từ Cài đặt/Hồ sơ: sau khi đổi, không ở lại trang cũ (trang đó có thể chứa nội dung tiếng Trung).

### C4. Dữ liệu và quay lại
- Tiến độ tiếng Trung (từ, bài, vị trí bài đang học, chuỗi ngày, lịch sử ôn, bộ từ) giữ nguyên.
- Khi quay lại tiếng Trung bằng cùng luồng C: thấy lại đúng thẻ “Học tiếp”/vị trí cũ; không hỏi lại như người mới.
- Nếu trước đó chưa học tiếng Trung gì: vẫn vào Home tiếng Trung bình thường, không hiện màn chọn lần đầu.
- Nếu người dùng xoá tiến độ: **không** đổi ngôn ngữ học; lần sau vẫn vào ngôn ngữ đang học. Muốn đổi thì dùng Luồng C.

### C5. Nếu đổi khi đang có bài học/bài kiểm tra dở
- Việc đổi chỉ thực hiện từ Hồ sơ/Cài đặt (không có trong lúc đang làm bài).
- Trạng thái bài đang học dở được lưu trước; khi quay lại ngôn ngữ cũ, “Học tiếp” mở đúng bước đã lưu.
- Không tự động hoàn thành, không tính điểm, không xoá bài đang làm.

---

## 7. Luồng D — Deep link, khoá khác ngôn ngữ, tính năng chỉ có ở một ngôn ngữ

### D1. Deep link khi chưa chọn ngôn ngữ
- Mở khoá/bài của tiếng Hàn → vẫn phải qua **màn chọn A2** trước.
- Hiển thị thêm ngữ cảnh: “Bạn vừa mở một khoá tiếng Hàn.”
- Nếu chọn đúng ngôn ngữ của khoá → đi tiếp vào khoá/bài đó.
- Nếu chọn ngôn ngữ khác → vào Home của ngôn ngữ được chọn, kèm thông báo ngắn: “Khoá vừa mở thuộc tiếng Hàn; bạn đang học tiếng Trung.” Không tự đổi ngôn ngữ.

### D2. Deep link khi đã học ngôn ngữ khác
- Không tự đổi ngôn ngữ.
- Hiện màn chặn nhẹ: “Khoá này thuộc tiếng Hàn. Bạn đang học tiếng Trung.”
  - Nút phụ: “Ở lại học tiếng Trung” → quay lại trang trước/Home.
  - Nút chính: “Chuyển sang tiếng Hàn và mở khoá” → chạy Luồng C (kèm xác nhận) → mở đúng khoá/bài.
- Nếu người dùng huỷ → không đổi gì.

### D3. URL tính năng chỉ có cho tiếng Trung khi đang học tiếng Hàn
Ví dụ `/dictionary`, `/readings`, `/study/hsk`.
- Không redirect im lặng về Home.
- Hiện thông báo tại chỗ: “Từ điển và Bài đọc chỉ có cho tiếng Trung. Bạn đang học tiếng Hàn.” + “Về Home tiếng Hàn” + “Chuyển sang tiếng Trung” (mở Luồng C).
- Tương tự chiều ngược lại nếu sau này có tính năng riêng cho tiếng Hàn.

### D4. Ngôn ngữ/khoá không còn
- Nếu khoá đã gỡ xuất bản: 404 như hiện tại.
- Nếu ngôn ngữ đang học không còn khoá nào: màn thông báo + lối đổi ngôn ngữ; không tự chuyển sang ngôn ngữ kia.
- Nếu đang offline và nội dung ngôn ngữ đích chưa có trong cache: không đổi; báo “Cần kết nối để tải khoá tiếng Hàn” và giữ nguyên ngôn ngữ hiện tại.

---

## 8. Luồng E — Đăng nhập, đồng bộ, thiết bị khác

| Tình huống | Hành vi |
|---|---|
| Khách đã chọn tiếng Hàn rồi tạo tài khoản | Không hỏi lại; lưu tiếng Hàn vào tài khoản (B1). |
| Tài khoản mới không có ngôn ngữ | Bắt buộc chọn ở màn A2 sau khi đăng ký (B2). |
| Đăng nhập tài khoản đã có ngôn ngữ, thiết bị chưa có | Dùng ngôn ngữ của tài khoản; hiển thị toast “Tài khoản này đang học tiếng Trung.” Lưu vào thiết bị. |
| Đăng nhập tài khoản đã có ngôn ngữ, thiết bị đang học ngôn ngữ khác | Không tự đổi ngầm. Hiện hộp xác nhận: “Tài khoản này đang học tiếng Trung. Thiết bị này đang chọn tiếng Hàn.” → “Tiếp tục tiếng Hàn trên thiết bị này (không ghi đè tài khoản)” / “Chuyển sang tiếng Trung theo tài khoản”. Ghi rõ lựa chọn nào sẽ lưu vào tài khoản; nếu giữ tiếng Hàn, lần đăng nhập sau vẫn hỏi lại. |
| Tài khoản cũ chưa có ngôn ngữ, thiết bị đã chọn | Dùng lựa chọn thiết bị, lưu vào tài khoản. |
| Đăng xuất | Giữ lựa chọn ngôn ngữ trên thiết bị; không quay về màn chọn. |
| Đổi ngôn ngữ khi đang đăng nhập | Lưu vào tài khoản; thiết bị khác nhận khi đồng bộ. |

---

## 9. Luồng F — Người dùng cũ (migration)

Điều kiện: chưa có `studyLanguage` nhưng đã có tiến độ học hoặc khoá đang theo.

1. Tự động gán `studyLanguage` theo ngôn ngữ đã có tiến độ (ưu tiên ngôn ngữ có hoạt động gần nhất nếu có cả hai); **không** hiện màn chọn chặn người dùng.
2. Vào Home của ngôn ngữ đó như cũ.
3. Hiện một thông báo nhỏ, có thể đóng: “Bạn đang học tiếng Trung. Có thể đổi ngôn ngữ trong Hồ sơ.” Có link đến mục đổi ngôn ngữ.
4. Không tự đổi sang ngôn ngữ kia; nếu người dùng muốn, dùng Luồng C.

Nếu người dùng cũ đã có `studyLanguage` hợp lệ → giữ nguyên. Nếu giá trị bị hỏng/không hợp lệ → coi như chưa có; áp dụng bước 1 nếu có tiến độ, còn không thì A2.

---

## 10. Sơ đồ luồng chính

```mermaid
flowchart TD
    S["Mở ứng dụng"] --> Q{"Có studyLanguage?"}
    Q -- "Có" --> H["Home / khoá của ngôn ngữ đó"]
    Q -- "Chưa" --> P{"Có tiến độ học?"}
    P -- "Có" --> M["Gán ngôn ngữ theo tiến độ + thông báo nhẹ"]
    M --> H
    P -- "Chưa" --> C["Màn chọn ngôn ngữ"]
    C -- "Chọn + xác nhận" --> H
    H --> E["Đổi ngôn ngữ học"]
    E --> CF{"Hộp xác nhận"}
    CF -- "Ở lại / Esc" --> H
    CF -- "Chuyển + xác nhận" --> K["Lưu lựa chọn, cập nhật toàn bộ"]
    K --> H2["Home ngôn ngữ mới"]
    L["Deep link khoá khác ngôn ngữ"] --> DL{"Khớp ngôn ngữ đang học?"}
    DL -- "Có" --> T["Mở khoá/bài"]
    DL -- "Chưa" --> CF2["Thông báo: đang học A, khoá thuộc B"]
    CF2 -- "Ở lại" --> H
    CF2 -- "Chuyển + xác nhận" --> K2["Luồng đổi ngôn ngữ"]
    K2 --> T
```

---

## 11. Copy chính

| Màn hình / trạng thái | Tiếng Việt |
|---|---|
| Chọn ngôn ngữ — tiêu đề | “Bạn muốn học ngôn ngữ nào?” |
| Chọn ngôn ngữ — mô tả | “Chọn một ngôn ngữ để bắt đầu. Bạn có thể đổi bất cứ lúc nào trong Hồ sơ.” |
| Chọn ngôn ngữ — ghi chú | “Ngôn ngữ giao diện và ngôn ngữ của nghĩa được đổi riêng trong Cài đặt.” |
| Chọn ngôn ngữ — nút chính | “Bắt đầu học tiếng Trung” / “Bắt đầu học tiếng Hàn” |
| Đổi ngôn ngữ — tiêu đề | “Đổi ngôn ngữ học?” |
| Đổi ngôn ngữ — nội dung | “Bạn sẽ chuyển sang học tiếng Hàn. Tiến độ học tiếng Trung, chuỗi ngày và các bộ từ của bạn vẫn được giữ nguyên. Bạn có thể quay lại bất cứ lúc nào.” |
| Đổi ngôn ngữ — nút | “Ở lại học tiếng Trung” / “Chuyển sang tiếng Hàn” |
| Đổi xong — toast | “Đang học tiếng Hàn. Tiến độ tiếng Trung vẫn được giữ nguyên.” |
| Deep link khác ngôn ngữ | “Khoá này thuộc tiếng Hàn. Bạn đang học tiếng Trung.” |
| Deep link — nút | “Ở lại học tiếng Trung” / “Chuyển sang tiếng Hàn và mở khoá” |
| Tính năng chỉ có tiếng Trung | “Từ điển và Bài đọc chỉ có cho tiếng Trung. Bạn đang học tiếng Hàn.” |

Ghi chú: nếu giao diện là tiếng Anh, toàn bộ copy và tên ngôn ngữ phải lấy từ language pack tiếng Anh, không ghép chuỗi cứng. Tên ngôn ngữ hiển thị theo ngôn ngữ giao diện (Chinese/Korean hoặc Tiếng Trung/Tiếng Hàn).

---

## 12. Tiêu chí nghiệm thu

| # | Given / When / Then |
|---|---|
| AC1 | Khách mới, chưa có `studyLanguage`, cả hai ngôn ngữ đều có khoá → trước Home là màn chọn; **không** có lựa chọn nào được chọn sẵn; nút chính bị vô hiệu; không thể vào `/courses` nếu chưa chọn. |
| AC2 | Chọn “Tiếng Hàn” → lưu; Home có “Bắt đầu học tiếng Hàn”, khoá đầu tiên là khoá tiếng Hàn; không còn CTA/nội dung tiếng Trung; reload không hỏi lại. |
| AC3 | Tài khoản mới không có ngôn ngữ → sau khi đăng ký phải thấy màn chọn trước Home; lựa chọn được lưu vào tài khoản; đăng nhập thiết bị khác dùng đúng ngôn ngữ đó. |
| AC4 | Khách đã chọn tiếng Hàn rồi đăng ký → không bị hỏi lại; tài khoản nhận tiếng Hàn; Home vẫn tiếng Hàn. |
| AC5 | Người cũ có tiến độ tiếng Trung nhưng thiếu `studyLanguage` → tự động vào Home tiếng Trung, không bị chặn; thấy lối đổi ngôn ngữ. |
| AC6 | Đang học tiếng Trung, đổi sang tiếng Hàn → có hộp xác nhận; “Ở lại”/Esc không đổi gì; xác nhận thì toàn bộ giao diện đổi theo; tiến độ tiếng Trung giữ nguyên; quay lại tiếng Trung thấy đúng “Học tiếp”. |
| AC7 | Đổi “Ngôn ngữ giao diện” hoặc “Ngôn ngữ của nghĩa” không làm đổi ngôn ngữ học; và ngược lại. |
| AC8 | Deep link sang khoá khác ngôn ngữ không tự đổi; hỏi rõ; nếu xác nhận thì mở đúng khoá; nếu huỷ thì ở lại ngôn ngữ cũ. |
| AC9 | Ở chế độ tiếng Hàn, mở `/dictionary` hoặc `/readings` không redirect im lặng; có thông báo và lối quay lại/đổi ngôn ngữ. |
| AC10 | Không có khoá cho ngôn ngữ đích → lựa chọn bị ẩn hoặc vô hiệu kèm lý do; không tự rơi sang ngôn ngữ khác; không xoá ngôn ngữ hiện tại. |
| AC11 | Offline, nội dung ngôn ngữ đích chưa có trong cache → không đổi; báo cần kết nối; ngôn ngữ hiện tại không đổi. |
| AC12 | Hộp xác nhận: focus nằm ở “Ở lại”, Tab không thoát ra ngoài, Esc đóng, focus trả về nút mở; thao tác được bằng bàn phím trên mobile/desktop. |
| AC13 | Ở chế độ tiếng Hàn không còn bất kỳ nội dung tiếng Trung nào: CTA, nav chữ Hán, thống kê HSK, “Cấp HSK”, “Thanh điệu”, mô tả “hán tự/pinyin”. |

---

## 13. Việc cần chốt trước khi làm

1. **Học song song hay một ngôn ngữ tại một thời điểm?** Đặc tả này giả định **một ngôn ngữ đang học tại một thời điểm** (như hiện tại). Nếu muốn học song song, cần thiết kế lại Home, chuỗi ngày và điều hướng.
2. **Xử lý xung đột tài khoản:** đề xuất ở Luồng E — không tự đổi ngầm, luôn hỏi. Cần chốt lựa chọn nào sẽ được ghi vào tài khoản khi hai bên khác nhau.
3. **Vị trí nút đổi ngôn ngữ:** Hồ sơ + Cài đặt là bắt buộc; chip ở Home là tùy chọn. Có bỏ hẳn segmented “Tiếng Trung / Tiếng Hàn” một chạm hay không?
4. **Một ngôn ngữ duy nhất có khoá:** tự chọn hay vẫn bắt xác nhận? Đề xuất tự chọn nhưng luôn hiển thị “Đang học…”.
5. **Ngôn ngữ của lớp học:** nếu lớp được gán ngôn ngữ khác lựa chọn của người dùng, xử lý theo Luồng B3/E; cần chốt ưu tiên.
6. **Có bắt buộc học tiếng Trung trước rồi mới mở tiếng Hàn không?** Đặc tả này **không** làm vậy: người mới chọn trực tiếp một trong hai ngôn ngữ. Nếu sản phẩm muốn tiếng Trung là bước bắt buộc, cần thêm một bước khoá tiếng Hàn và thông báo rất rõ; không khuyến nghị nếu tiếng Hàn đã được giới thiệu là ngôn ngữ có thể học.
7. **Ngôn ngữ giao diện:** có cần đưa “Ngôn ngữ giao diện” vào màn chọn đầu tiên không? Đề xuất giữ riêng trong Cài đặt để màn chọn chỉ hỏi một việc.
8. **Tên ngôn ngữ và nội dung mô tả:** lấy từ language pack; không hard-code “tiếng Trung” trong các chuỗi dùng chung.

---

## 14. Ngoài phạm vi

- Thiết kế lại nội dung khoá học hoặc thêm khoá tiếng Hàn mới.
- Gộp tiến độ hai ngôn ngữ hoặc chuyển tiến độ từ ngôn ngữ này sang ngôn ngữ kia.
- Thiết kế lại luồng lớp học/giáo viên và quyền của giáo viên.
- Đăng ký bắt buộc; tài khoản vẫn là tùy chọn.
- Thay đổi cơ chế đồng bộ dữ liệu hiện có (chỉ bổ sung trường ngôn ngữ học vào phạm vi đồng bộ).
