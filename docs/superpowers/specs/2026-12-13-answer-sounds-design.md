# Âm báo đúng/sai và âm xong bài

Ngày: 2026-12-13 · Trạng thái: đã duyệt (thiết kế ngắn)

## Vì sao

Chủ dự án muốn có âm báo khi trả lời, giống Duolingo. Học viên trả lời đúng thì nghe tiếng "ting" vui tai, để có cảm giác được thưởng và muốn học tiếp.

## Mục tiêu

- **Trả lời đúng:** hai nốt đi lên, vui tai.
- **Trả lời sai:** một nốt trầm, nhẹ, không gắt. Học viên không được có cảm giác bị phạt.
- **Xong bài học, xong buổi luyện tập:** một đoạn nhạc ngắn khoảng 1 giây ở màn tổng kết.
- **Công tắc "Âm hiệu ứng" trong Cài đặt,** mặc định bật.

**Không làm:** nhạc nền, âm khi bấm nút, âm cho thẻ ghi nhớ (học viên tự chấm, không có đúng/sai), dùng âm của Duolingo (có bản quyền).

**Điều không được xảy ra:**
- âm đè lên giọng đọc tiếng Trung;
- âm phát khi học viên đã tắt;
- app báo lỗi hoặc treo khi trình duyệt không phát được âm.

## Cách làm

Đã cân nhắc hai cách:
- **Tạo âm bằng Web Audio** (bộ dao động và đường bao âm lượng), ngay trong trình duyệt. Chủ dự án chọn cách này.
  - Không cần file, không thêm dung lượng, chạy khi mất mạng, không lo bản quyền.
  - Nghe hơi "điện tử".
- **File âm thu sẵn, giấy phép CC0.** Không chọn lúc này. Âm giàu hơn, nhưng phải tìm, kiểm tra giấy phép và thêm vào bản build. Có thể thay vào sau mà không đổi chỗ gọi.

## Phần đã chốt

- **Module `src/features/sounds/sounds.ts`:** `playSound(kind: 'correct' | 'wrong' | 'finish')`.
  - Dùng chung một `AudioContext`, tạo ở lần gọi đầu. Lần đầu bấm Kiểm tra là một cú chạm, nên iOS cho phép phát.
  - Nếu context bị treo (`suspended`), gọi `resume()`.
  - Mọi lỗi đều được nuốt, không ném ra.
  - Bỏ qua khi trình duyệt không có `AudioContext`.
  - Âm lượng vừa phải, gain đỉnh khoảng 0,15–0,2.
  - Đúng ≈ 0,3 giây, sai ≈ 0,3 giây, xong bài ≈ 1 giây.
- **Chỗ gọi:**
  - Đúng/sai: cùng chỗ đang rung máy, tức `useEffect` lúc dải kết quả hiện ra. Đó là `LessonFeedback` (bài học, và các bài tập luyện tập dùng chung nó) và `AnswerFeedback` (luyện tập).
  - Xong bài: khi `LessonSummary` và `SessionSummary` hiện ra.
- **Cài đặt:**
  - Thêm `soundEffects: boolean`, mặc định `true`, vào `Settings`, cạnh `autoSpeak`.
  - Có công tắc trong trang Cài đặt, nhãn "Âm hiệu ứng", mô tả "Phát âm báo khi trả lời đúng, sai và khi xong bài."
  - Tắt thì `playSound` không được gọi.
- **Không đè giọng đọc:** âm ngắn, phát ngay lúc hiện kết quả. Câu nào tự đọc thì đã đọc từ trước, lúc câu hỏi hiện ra hoặc lúc học viên chạm vào.
- **Chuỗi i18n** mới có trong `vi.ts` và `en.ts`.

## Để người làm tự quyết

- Tần số và đường bao của từng âm, miễn là đúng tính chất trên.
- Cách giả lập `AudioContext` trong test.
