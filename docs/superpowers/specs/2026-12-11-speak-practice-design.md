# Đợt D, nấc 1: Bài tập "Nói câu này"

Ngày: 2026-12-11 · Trạng thái: đã duyệt · Lộ trình: `2026-12-11-learner-roadmap.md` (mục D)

## Vì sao

SuperChinese mạnh nhất ở phần luyện nói. Ngày 11/12, bản làm thử cho thấy nhận dạng giọng nói của trình duyệt không chấm được thanh điệu, vì nó tự sửa lỗi thanh. Nó chỉ cho biết máy có hiểu câu hay không. Chủ dự án chọn làm trước một bài luyện nói **không chấm điểm**: không tốn tiền, chạy trên hầu hết các máy. Việc chấm thanh điệu bằng dịch vụ trả phí (nấc 2) sẽ quyết định sau.

## Cách làm

Chọn: **một loại bước mới `speak`, không tính điểm**, giống bước tập viết hiện có. Bước này dùng một câu mẫu (`lesson.sentences`) của phần đang học.

Không chọn:
- **Chấm xanh/đỏ từng chữ bằng nhận dạng của trình duyệt:** sẽ báo đúng cả khi người học đọc sai thanh.
- **Ghi âm và nhận dạng cùng lúc:** trên Android, hai việc này tranh nhau mic. Nhận dạng được tách thành một nút riêng.

## Màn hình

```
Nói câu này                         Câu · Bước 9/14
┌─────────────────────────────────────────────┐
│  我喜欢喝茶。                                │
│  wǒ xǐhuan hē chá · Tôi thích uống trà.     │
│  [🔊 Nghe mẫu]  [🐢 Chậm]                    │
│                                             │
│  [🎤 Ghi âm]  →  đang ghi… [■ Dừng]          │
│  [▶ Nghe giọng tôi]  [🔁 Mẫu rồi tôi]         │
│                                             │
│  [Máy có hiểu không?] → Máy hiểu: 我喜欢喝茶  │
│  (Không chấm thanh điệu)                     │
└─────────────────────────────────────────────┘
                                 [Tiếp tục]
```

## Thay đổi

1. **Dựng bước** (`buildLessonSteps`):
   - Mỗi phần có tối đa 1 bước `speak`, thuộc khối `sentences`.
   - Câu được chọn là câu mẫu đầu tiên của phần có chữ Hán.
   - Bước chỉ được thêm khi máy ghi âm được: `deps.canRecord`, tính từ `MediaRecorder` và `navigator.mediaDevices.getUserMedia`.
   - Độ ưu tiên riêng `RANK.speak`, ngay trên tập viết. Nếu bằng tập viết thì bước này sẽ bị bỏ khi bài đầy, vì nó được thêm sau.
   - Không có trong bài kiểm tra vượt bài.
   - Không tính điểm: `isGraded` vẫn như cũ.
2. **Màn hình bước:**
   - **Câu và giọng mẫu:** chữ Hán, pinyin và nghĩa như các bước khác. Nút nghe mẫu và nghe chậm dùng `speak` sẵn có, và ẩn khi máy không có giọng tiếng Trung.
   - **Ghi âm:**
     - Bấm "Ghi âm" để bắt đầu, bấm "Dừng" để kết thúc. Tự dừng sau 15 giây.
     - Có hai nút nghe lại: "Nghe giọng tôi", và "Mẫu rồi tôi" (phát giọng mẫu, rồi giọng mình).
     - Ghi lại được nhiều lần.
   - **"Máy có hiểu không?":** chỉ có khi trình duyệt có nhận dạng giọng nói. Người học đọc lại, máy hiện câu nó nghe được, kèm dòng "Không chấm thanh điệu".
   - **Khi lỗi:** mic bị chặn hoặc không có mic thì hiện lời nhắn, và người học vẫn bấm "Tiếp tục" được.
   - Nút "Tiếp tục" luôn bấm được.
3. **Quyền riêng tư:**
   - Bản ghi âm chỉ nằm trong bộ nhớ của trang, không lưu và không gửi đi đâu.
   - Riêng nút "Máy có hiểu không?" gửi giọng đọc cho dịch vụ nhận dạng của trình duyệt (Google hoặc Apple). Màn hình ghi rõ điều này cạnh nút.
4. **Chuỗi i18n** mới có trong `vi.ts` và `en.ts`.

## Ràng buộc

- Không thêm thư viện.
- Nút bấm tối thiểu 44 px. Giao diện sáng và tối đều đúng.
- Bài đang học dở sẽ bắt đầu lại phần đó (dấu vân tay các bước đổi), như ở đợt C.

## Ngoài phạm vi

- Chấm điểm hay chấm thanh điệu (nấc 2).
- Lưu bản ghi âm.
- Luyện nói theo từng câu hội thoại.
