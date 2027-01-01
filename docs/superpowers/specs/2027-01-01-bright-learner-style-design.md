# Phong cách rực rỡ cho app học (phong cách B)

Ngày: 2027-01-01 · Trạng thái: chủ dự án đã duyệt (01/01).

## Vì sao

Chủ dự án thấy Duolingo đẹp, bắt mắt và cho trải nghiệm học tốt, nên muốn nâng giao diện học của Bút Son theo hướng đó. Cách học thì đã có sẵn (lộ trình, chọn rồi bấm Kiểm tra, hỏi lại câu sai, chuỗi ngày, mục tiêu ngày). Cái thiếu là vẻ ngoài tươi vui và phản hồi có cảm xúc.

Chủ dự án đã xem ba mockup và **chọn B**. Mockup: `.superpowers/brainstorm/16029-1798768247/content/style-directions.html` (chỉ có trên máy, git bỏ qua). Khi mockup và bản này khác nhau thì theo bản này.

## Mục tiêu

- Màu tươi, nút khối nổi bấm thấy lún, áp dụng cho toàn bộ app học, cả giao diện sáng và tối.
- Lộ trình khóa học là một đường ngoằn ngoèo.
- Trả lời đúng/sai có chuyển động; đúng nhiều câu liền được khen.
- Cuối bài có cảm giác ăn mừng và cho thấy còn bao xa tới mục tiêu ngày.

## Không làm

- Tim, xếp hạng, xu, cửa hàng ảo, linh vật (đã loại trong spec 08/12 và 14/12). Điểm XP cũng không thêm.
- Đổi cách chấm, cách tính tiến độ, lịch ôn, dữ liệu lưu hay đồng bộ (trừ một thay đổi ở mục 4).
- Đổi giao diện admin, logo, biểu tượng app, âm thanh.
- Thêm thư viện hoặc tải phông chữ. Giữ phông hệ thống để app nhẹ và chạy offline.

**Coi là hỏng nếu:** chữ khó đọc hơn hiện nay, chuyển động làm học chậm lại, hoặc app giống Duolingo đến mức mất nhận diện đỏ son.

## Các cách đã cân nhắc

| Cách | Được | Mất |
|---|---|---|
| A. Giấy và mực, sống động hơn | Ít việc, giữ nguyên nhận diện | Ít bắt mắt nhất |
| **B. Rực rỡ, khối nổi (đã chọn)** | Gần cảm giác Duolingo nhất, không cần vẽ hình | Đổi bảng màu và nút toàn app |
| C. Hành trình qua phong cảnh | Bản sắc riêng nhất | Phải vẽ cảnh cho các chương |

## Thiết kế

### 1. Màu và nút

Đổi giá trị các biến trong `src/index.css`; thành phần vẫn dùng tên lớp cũ.

| Biến | Sáng | Tối |
|---|---|---|
| paper | `#faf8fd` | `#17131f` |
| surface | `#ffffff` | `#231d2f` |
| ink | `#2b2140` | `#f1ecfa` |
| ink-muted | `#655c78` | `#b3a9c6` |
| line | `#e4dff0` | `#40374f` |
| accent | `#d63a20` | `#ff7a5c` |
| accent-strong | `#aa2a14` | `#ffa48d` |
| accent-soft | `#fff1ec` | `#3a2024` |
| on-accent | `#ffffff` | `#1f0d09` |
| success | `#0e7356` | `#4fd1a5` |
| success-soft | `#d9f6ea` | `#12372c` |
| danger | `#c01f4a` | `#ff86a3` |
| danger-soft | `#ffe6ec` | `#431a28` |
| gold (mới) | `#ffb41f` | `#ffc34d` |
| on-gold (mới) | `#2b2140` | `#2b2140` |

- Đỏ chính đậm hơn mockup một chút: đỏ của mockup với chữ trắng chỉ đạt 4,10:1, màu này đạt 4,68:1.
- Nền trang là trắng ngả tím rất nhạt, không trắng hẳn như mockup, vì nhiều ô `bg-paper` nằm trong thẻ `bg-surface` sẽ biến mất nếu hai màu trùng nhau.
- Màu thanh điệu 2, 3 và 5 ở giao diện sáng cần đậm thêm một chút để đạt 4,5:1 trên các nền nhạt mới. Giữ nguyên sắc độ vì học viên đã quen màu.
- Một test đọc `src/index.css` và kiểm tra từ 4,5:1 trở lên cho cả hai giao diện: ink, ink-muted và các thanh điệu trên paper, surface và ba nền nhạt; accent-strong trên paper, surface và accent-soft; success và danger trên nền nhạt của chúng; on-accent trên accent, success, danger; on-gold trên gold.
- **Khối nổi:** nút chính, nút phụ và nút danger có cạnh dưới dày 4px, màu đậm hơn mặt nút; khi bấm thì lún xuống. Nút `danger-quiet` giữ phẳng. Nút bị khóa thì phẳng. Ô đáp án, ô ghép cặp và nút "Tiếp tục" trong dải đúng/sai dùng cùng kiểu.
- Thanh tiến độ cao 12px, có vệt sáng phía trên.
- `index.html` và `manifest.webmanifest` đổi màu nền theo paper mới. Logo giữ nguyên.

**Admin giữ nguyên vẻ ngoài.** Admin nhập chung `src/index.css` và dùng chung nút, nên `admin/src/admin.css` khai báo lại các giá trị màu cũ và đặt độ dày cạnh nút bằng 0. Thanh tiến độ cũng dùng chung, nên chiều cao và vệt sáng của nó cũng là biến để admin giữ như cũ. Phần xem trước bài học trong admin vì vậy vẫn mang màu cũ; chấp nhận được.

### 2. Trả lời câu hỏi

- Dải đúng/sai trượt lên từ đáy (khoảng 0,25 giây), dấu ✓/✗ nảy nhẹ. Ô đúng nhún lên, ô sai lắc ngang.
- Nút "Tiếp tục" bấm được ngay, không đợi chuyển động.
- **Khen khi đúng liền:** ở câu đúng thứ 5, 10, 15… liên tiếp, dải đúng có thêm nhãn vàng "5 câu đúng liền!". Sai một câu thì đếm lại từ đầu.
  - Áp dụng cho bài học và phiên ôn (`LessonPlayer`, `ReviewSession`), cả phần làm lại câu sai.
  - Bước không chấm điểm (giới thiệu từ, bài giảng) không làm đứt chuỗi.
  - Thẻ ghi nhớ (học viên tự chấm, không có dải đúng/sai) không cộng vào chuỗi và cũng không làm đứt chuỗi.
  - Không lưu: thoát rồi vào lại thì đếm từ 0.
  - Không áp dụng cho bài kiểm tra xếp lớp, thi vượt bài và phần luyện tập tự chọn.
- Câu sai không bị chê: giữ lời hiện có.

### 3. Lộ trình khóa học (`CoursePage`)

```
      (✓) Chào hỏi
  (✓) Gia đình
      (果) Trái cây
   ┌──────────────────┐
   │ Phần 2/4         │
   │ [   Học tiếp   ] │
   └──────────────────┘
          (🔒) Mua sắm
      (🔒) Ôn chương 2
```

- Các nút lệch trái phải theo nhịp cố định, lặp lại sau mỗi 4 bài, nối nhau bằng một đường dày màu `line`. Đường này chỉ để trang trí, trình đọc màn hình bỏ qua.
- Tên bài nằm cạnh nút, phía còn nhiều chỗ hơn. Tên dài thì xuống dòng, không cắt chữ, và hàng cao lên theo.
- Bài đang học giữ thẻ hiện có (các phần, nút Học tiếp, thi vượt) ngay dưới nút, rộng hết cột. Nút của bài đang học nhấp nhô nhẹ.
- Đầu chương là khối màu nổi. Chương đang học màu accent, chương xong màu success, chương sau màu nhạt. Số bài đã xong vẫn hiện.
- Giữ nguyên: gập chương, khóa bài, kiểm tra xếp lớp, mọi link, chữ cho trình đọc màn hình. Phải dùng được ở màn hình rộng 320px.

### 4. Tổng kết

Áp dụng cho `LessonSummary` và `SessionSummary` (ôn, luyện tập).

- **Vòng mục tiêu ngày** màu vàng, chạy tới số câu đã làm hôm nay, ở giữa ghi "18/20 câu hôm nay". Dưới vòng là câu có sẵn: còn mấy câu, hoặc đã đạt mục tiêu. Vòng này thay cho cúp. Vượt mục tiêu thì vòng đầy và số hiện đúng số câu thật, ví dụ 26/20.
- Ba ô số của bài học có ba màu: success-soft, vàng nhạt, accent-soft; hiện lần lượt.
- **Pháo giấy** rơi một lần, khoảng 2 giây, khi qua bài học, hoặc khi xong bất kỳ phiên ôn hay luyện tập nào (các phiên này không có đạt/chưa đạt). Bài học chưa đạt thì không có. Không chặn thao tác, làm bằng CSS.
- Chưa đạt thì vẫn có vòng mục tiêu, vì công sức vẫn được tính, cùng lời nhắc làm lại hiện có.
- Danh sách từ khó, các nút và màn điểm danh giữ nguyên chức năng.
- Bỏ hàng T2–CN trong mockup: màn điểm danh và trang chuỗi ngày đã có phần này.

**Câu hỏi trong bài học tính vào mục tiêu ngày (chủ dự án chốt 01/01).** Hiện nay khi học bài mới, chỉ câu về từ, bài viết chữ và bài giảng được tính vào `activity`. Câu điền chỗ trống, xếp câu, nghe, chọn hình và đọc hiểu thì không, dù chính các câu đó được tính khi gặp lại trong phiên ôn. Học xong một phần ngữ pháp vì vậy vẫn là "0/20", và ngày đó không được tính vào chuỗi ngày.

Cách tính mới: lần trả lời đầu tiên của mỗi câu được tính một câu cho ngày, đúng hay sai đều tính, như câu đố trong bài giảng (chốt 16/12). Phần làm lại không tính thêm. Chỉ tính từ khi có bản mới, không tính bù các ngày trước. Đây là ngoại lệ duy nhất của dòng "không đổi cách tính tiến độ" và làm trong đợt 4, kèm test.

### 5. Chuyển động

Toàn bộ chuyển động mới tắt khi máy bật "giảm chuyển động" (`prefers-reduced-motion`); nội dung khi đó hiện ngay ở trạng thái cuối. Không thêm cài đặt riêng.

## Thứ tự làm

Mỗi đợt một PR, xong đợt nào dùng được đợt đó:

1. Màu, nút, thanh tiến độ, giữ nguyên admin.
2. Dải đúng/sai và lời khen đúng liền.
3. Lộ trình ngoằn ngoèo.
4. Tổng kết, vòng mục tiêu, pháo giấy.

## Kiểm tra

- Test tự động: độ tương phản; chuỗi đúng liền (đúng, sai, bước không chấm, làm lại); nhãn khen chỉ hiện ở mốc; pháo giấy chỉ có khi đạt; vòng khi vượt mục tiêu; câu hỏi bài học tính cho ngày đúng một lần. `npm run check` và cả hai lệnh build đều đạt.
- Xem tận mắt ở 320px, 390px và máy tính, sáng và tối: trang chủ, lộ trình, một bài từ đầu đến cuối, ôn tập, từ điển, hồ sơ. Xem admin để chắc không đổi.
- Test hiện có chỉ sửa khi chúng kiểm tra đúng thứ đã đổi ở trên.

## Để người làm quyết định

Tên biến cho độ dày và màu cạnh nút, cách vẽ đường nối, cách truyền số câu đúng liền tới dải phản hồi, giá trị đậm thêm của màu thanh điệu, cách làm vàng nhạt, chữ dịch tiếng Anh.
