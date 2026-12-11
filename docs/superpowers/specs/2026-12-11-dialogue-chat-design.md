# Bài khoá dạng khung chat, tô sáng câu và từ đang đọc

Ngày: 2026-12-11 · Trạng thái: đã duyệt (11/12)

## Vì sao

Chủ dự án thấy phần hội thoại (phần Bài khoá `~d` của bài học) khó theo: **người học không biết ai đang nói, cũng không biết máy đang đọc tới từ nào**.

**`DialogueStep` hiện nay:**
- Hội thoại hiện **hai lần**:
  - `ReadingView` kiểu bài báo: mỗi đoạn có tên người nói rồi ":", bấm từ thì xem nghĩa;
  - một danh sách các câu có nút 🔊, nhưng **không có tên người nói**.
- "Nghe cả hội thoại" (`speakLines`) đọc lần lượt, mỗi người một giọng, nhưng **không tô sáng câu nào đang đọc**.

## Cách làm

Đã cân nhắc:
- **A. Khung chat theo người nói (chủ dự án chọn).**
- B. Giữ bố cục cũ, chỉ thêm tô sáng câu đang đọc. Không chọn: hội thoại vẫn hiện hai lần, và danh sách câu vẫn không có tên người nói.
- C. Tô từng từ ở mọi máy bằng cách ước lượng thời gian. Không chọn: trên máy không báo vị trí, chỗ tô sẽ lệch dần so với giọng đọc. Muốn chính xác ở mọi máy thì cần âm thanh thu sẵn (dự án 3).

## Thiết kế

```
 [▶ Nghe cả bài]                         [Hiện dịch]
 ┌ 王老师 ──────────────────┐
 │ 你好！我姓王。           🔊│
 └──────────────────────────┘
              ┌ 大卫 ─────────────────────┐
              │ 王老师好！我叫[大卫]。   🔊│   ← câu đang đọc: viền màu nhấn
              │ Chào cô Vương! Em tên David.│   ← bản dịch (khi bật)
              └───────────────────────────┘
```

- **Một danh sách duy nhất.** Thay `ReadingView` và danh sách câu bằng một danh sách khung (`<ol>`), **mỗi câu một khung**:
  - Một đoạn có nhiều câu thì thành nhiều khung liền nhau, cùng người nói. Chỉ khung đầu ghi tên người nói.
  - Đoạn không có người nói thì khung không có tên.
- **Người nói:**
  - mỗi người một màu, lấy theo thứ tự xuất hiện từ một bảng 4 màu dùng token có sẵn, đúng cả nền sáng và tối;
  - tên người nói hiện bằng chữ Hán, kèm pinyin nhỏ phía trên nếu có.
- **Bố cục:**
  - Hội thoại đúng **2 người** thì người thứ nhất ở trái, người thứ hai ở phải, như tin nhắn.
  - Từ **3 người** trở lên thì mọi khung ở trái, chỉ khác màu.
  - Trên màn hẹp, khung rộng tối đa khoảng 85%.
- **Từ trong câu:** bấm một từ thì xem nghĩa và pinyin như `ReadingView` hiện nay, dùng lại `WordButton` và khung "Nghĩa" dính trên đầu. Từ không có pinyin là chữ thường.
- **Bản dịch:** nút "Hiện dịch / Ẩn dịch" bật hoặc tắt bản dịch dưới mỗi câu. Mặc định ẩn, để người học tự đọc trước.
- **Nghe:**
  - Nút **"Nghe cả bài"** (bấm lần nữa để dừng) đọc lần lượt như `speakLines` hiện nay. Khung đang đọc có **viền màu nhấn**, và màn hình tự cuộn để khung đó nằm trong tầm nhìn (`scrollIntoView({ block: 'nearest', behavior: 'smooth' })`). Nếu người dùng bật giảm chuyển động thì cuộn không dùng hiệu ứng.
  - Nút 🔊 của từng khung chỉ đọc câu đó, và tô viền khung đó trong lúc đọc.
  - Rời bài thì ngừng đọc, như hiện nay.
- **Từ đang đọc:**
  - Khi trình duyệt gửi sự kiện `boundary` (vị trí ký tự) cho câu đang đọc, tô nền nhẹ cho **từ chứa ký tự đó** (`charIndex` đổi ra chỉ số từ theo độ dài chữ của các từ).
  - Không có sự kiện thì chỉ tô khung, **không đoán**.
  - Hết câu thì bỏ tô từ.
- **API giọng đọc:** `speakLines` và `speak` nhận thêm callback (tuỳ chọn):
  - `onLine(index)` khi bắt đầu đọc câu `index`;
  - `onBoundary(index, charIndex)` khi có sự kiện `boundary`.

  Người gọi cũ không đổi.
- **Trình đọc màn hình:** khung đang đọc có `aria-current="true"`. Tên người nói đọc được trước câu, ví dụ "王老师: 你好！…".

**Không làm:**
- đổi trang Bài đọc riêng (`/readings/...`);
- âm thanh thu sẵn;
- điều chỉnh tốc độ đọc;
- ảnh đại diện người nói.

**Ràng buộc:**
- Không thêm thư viện. Chuỗi mới trong `vi.ts` và `en.ts`.
- Nút bấm cao tối thiểu 44 px. Sáng và tối đều đúng.

**Test:**
- 2 người nói thì người thứ hai ở phía phải; 3 người thì tất cả ở trái.
- Tên người nói chỉ ở khung đầu của mỗi đoạn.
- `onLine(1)` thì khung 2 có `aria-current`.
- `onBoundary(1, k)` thì từ chứa ký tự `k` được tô; không có boundary thì không từ nào được tô.
- Bấm từ thì hiện nghĩa.
- "Hiện dịch" hiện bản dịch.
- Dừng hoặc rời bài thì bỏ tô.
- `speakLines` gọi `onLine` và `onBoundary` đúng chỉ số (test với `speechSynthesis` giả).

**Để người làm tự quyết:**
- Tên component (ví dụ `DialogueView`) và cách chia giữa nó với `ReadingView`. Có thể tách `WordButton` và khung nghĩa ra để dùng chung, nếu cần.
- Màu cụ thể cho người nói.
