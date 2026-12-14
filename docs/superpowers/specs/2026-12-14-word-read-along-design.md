# Thẻ từ mới: đọc theo và chấm thanh điệu

Ngày: 2026-12-14 · Trạng thái: đã duyệt (14/12) · Việc nhỏ

## Vì sao

Chủ dự án muốn học viên đọc theo từ ngay ở thẻ giới thiệu từ mới và được chấm. Hiện chỉ bước "Nói câu này" (cả câu) mới có ghi âm và chấm.

## Làm gì

- **Nút micro trên thẻ từ (`IntroStep`)**, nằm cạnh các nút nghe. Khi đang ghi thì hiện nút dừng và dòng "Đang ghi âm…".
- **Không bắt buộc.** Học viên không đọc vẫn bấm Tiếp tục được, và kết quả không tính vào điểm bài.
- **Kết quả:**
  - đọc đúng: "Thanh điệu tốt!";
  - đọc sai: "<chữ> <pinyin>: bạn đọc thành thanh X, cần thanh Y", kèm nút nghe chữ đó;
  - với từ thì không hiện hàng ✓/✗ đỏ, vì còn có thể báo nhầm.
- **Tải mô hình:** giống bước "Nói câu này". Máy đã tải thì chấm ngay, máy chưa tải thì có lời mời tải.

## Ngưỡng cho từ đơn

Thử với giọng máy, ngưỡng đang dùng cho câu (`tone_prob < 0,05`) chỉ bắt được 1 trong 7 lỗi cài sẵn:

| Từ | Đọc thành | `tone_prob` |
|---|---|---|
| 好 | 号 | 0,35 |
| 你 | 泥 | 0,15 |
| 学 | 雪 | 0,07 |
| 妈 | 马 | 0,07 |
| 四 | 丝 | 0,06 |

Với từ, một chữ được tính là sai khi **máy nghe ra thanh khác thanh cần đọc và `tone_prob < 0,4`**. Ngưỡng này bắt được cả 7 lỗi, nhưng báo nhầm 好 đọc đúng (máy nghe thành thanh 2, 0,19). Ngưỡng nằm trong một hằng số, sẽ chỉnh khi có ghi âm học viên thật.

## Cách làm

- Tách phần ghi âm của `SpeakStep` thành hook `useVoiceRecording` và nút `RecordButton`, dùng chung cho cả hai bước.
- `ToneCheck` nhận thêm `word`: dùng ngưỡng cho từ, và không hiện hàng ✓/✗.
- Câu mẫu dựng từ chữ Hán và pinyin của từ. Chữ có nhiều cách đọc thì lấy cách đọc đầu tiên.

## Không làm

- Bắt buộc đọc đúng mới được qua.
- Nghe lại giọng mình trên thẻ từ.
