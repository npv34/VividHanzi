# Màn học và luyện tập toàn màn hình: nút và thông báo luôn trong tầm nhìn

Ngày: 2026-12-13 · Trạng thái: đã duyệt (13/12)

## Vì sao

Chủ dự án báo: trên điện thoại, học viên phải **lướt lên lướt xuống để bấm Tiếp tục và để xem thông báo đúng/sai** khi làm bài.

**Nguyên nhân, đọc từ code:**
- Bài học nằm trong khung chung của app (`AppLayout`): thanh điều hướng dưới đáy luôn hiện (cao 3,5rem), và trang có lề trên, lề dưới.
- Phía trên có dòng tiến độ kèm nút "Từ điển" (`SessionFrame`). Có máy còn thêm thông báo "máy không có giọng".
- Bốn lựa chọn xếp thành 4 hàng thẻ cao (`tall`) trên điện thoại.
- Khung đúng/sai (`LessonFeedback`, `AnswerFeedback`) và các nút Tiếp tục dính ở đáy (`sticky bottom-(--mobile-nav-height)`), **che các lựa chọn phía dưới**. Mỗi bước tự đặt nút của mình theo một kiểu riêng.

**Duolingo và SuperChinese:**
- bài học chiếm toàn màn hình;
- trên cùng là nút thoát và thanh tiến độ;
- dưới đáy có **một thanh hành động cố định**, luôn ở cùng một chỗ;
- thông báo đúng/sai hiện ngay trong thanh đó, kèm đáp án đúng, và không che đề.

## Mục tiêu, không làm, tuyệt đối tránh

**Mục tiêu**
- Mỗi bước có thể làm trọn **mà không phải lướt để tìm nút hay đọc thông báo**. Nút chính và thông báo đúng/sai luôn nằm ở thanh dưới cố định.
- Đề và các lựa chọn của câu trắc nghiệm thường gói gọn trong một màn hình điện thoại (khoảng 375×667 trở lên).
- Mọi màn luyện tập giống nhau: bài học, kiểm tra vượt, xếp lớp, và các phiên ôn tập hoặc học từ ở tab Học (`PracticeSession`, `LearnSession`). Tất cả đều dùng `SessionFrame`.

**Không làm**
- Tim, mạng sống, âm thanh hiệu ứng, hoạt hình.
- Đổi nội dung câu hỏi hay cách tính điểm.
- Đổi trang khoá học, trang bài học (danh sách phần) hay trang chủ.

**Tuyệt đối tránh**
- Thông báo đúng/sai **che mất đề** hoặc che lựa chọn đúng.
- Nút chính đổi chỗ giữa các bước.
- Mất phím tắt bàn phím hiện có (1–4, Enter) hoặc mất khả năng dùng với trình đọc màn hình.
- Mất thao tác đang có, như tra từ điển giữa chừng, nghe lại, hay bỏ qua câu viết.

## Cách làm

Đã cân nhắc:
- **A. Chế độ toàn màn hình, có thanh trên và thanh dưới cố định (chủ dự án chọn).**
- B. Tự cuộn xuống chỗ thông báo sau khi trả lời. Không chọn: màn hình vẫn nhảy lên xuống, và thông báo vẫn che đáp án.
- C. Chỉ làm gọn các lựa chọn và hình. Không chọn: trên điện thoại nhỏ vẫn tràn, và vẫn phải tìm nút.

## Thiết kế

```
┌──────────────────────────────┐
│ ✕  ███████░░░░░░  Từ vựng 3/9  典 │  thanh trên (cố định)
├──────────────────────────────┤
│                              │
│   Chọn nghĩa đúng của:       │  phần giữa (chỉ phần này cuộn
│            学生              │  khi nội dung dài hơn chỗ trống)
│  [ học sinh ] [ giáo viên ]  │
│  [ bác sĩ   ] [ công nhân ]  │
│                              │
├──────────────────────────────┤
│        [   Kiểm tra   ]      │  thanh dưới (cố định)
└──────────────────────────────┘
   sau khi kiểm tra → thanh dưới thành:
┌──────────────────────────────┐
│ ✗ Chưa đúng · Đáp án: học sinh 🔊│
│        [   Tiếp tục   ]      │
└──────────────────────────────┘
```

### Khung (`SessionFrame`)
- **Chiếm toàn màn hình** (`fixed inset-0`, cao `100dvh`) và **phủ lên thanh điều hướng** của app. Trang bên dưới (`AppLayout`) không đổi.
- **Thanh trên cố định:**
  - nút ✕ để thoát (`onExit` của bước, hoặc nút Quay lại sẵn có);
  - thanh tiến độ;
  - dòng tiến độ, ví dụ "Từ vựng · 3/9";
  - nút 典 mở từ điển như hiện nay.
- **Phần giữa:** cuộn riêng khi nội dung dài hơn chỗ trống (thẻ từ dài, ngữ pháp, Bài khoá). Mỗi bước mới bắt đầu từ đầu phần giữa.
- **Thanh dưới cố định:** khung cung cấp một chỗ để mỗi bước đặt nút hành động của mình vào (ví dụ `ActionBar`, gắn qua portal hoặc context).
  - Các nút đang dùng `sticky bottom-(--mobile-nav-height)` chuyển vào đây: Tiếp tục của thẻ từ, ngữ pháp, Bài khoá, nói, xếp câu; các nút của `LearnSession`.
  - Có tính tới vùng an toàn dưới đáy iPhone (`env(safe-area-inset-bottom)`).
- **Thông báo "máy không có giọng"** (`NoVoiceNote`) thu thành một dòng nhỏ dưới thanh trên, có nút "Cách cài" mở phần hướng dẫn như hiện nay.
- **Bảng từ điển** vẫn mở chồng lên như hiện nay. Lúc từ điển đang mở thì tắt phím tắt.

### Câu trắc nghiệm: **chọn rồi bấm Kiểm tra**
- Chủ dự án chốt (13/12): đổi từ "chạm là chấm" sang **"chọn rồi bấm Kiểm tra"** như Duolingo, vì người mới học hay chạm nhầm trên điện thoại. Mỗi câu thêm một lần bấm.
- Chạm vào một lựa chọn thì lựa chọn đó **được chọn** (viền nhấn), và chạm lựa chọn khác thì đổi. Nút **"Kiểm tra"** ở thanh dưới mờ cho tới khi có lựa chọn.
- Bấm Kiểm tra thì chấm. Thanh dưới thành **thông báo**:
  - "Đúng rồi" hoặc "Chưa đúng" kèm đáp án đúng, bản dịch nếu có, và nút nghe lại (như `LessonFeedback` hiện nay);
  - nút **Tiếp tục** ở **đúng chỗ** nút Kiểm tra vừa nằm.
- Lựa chọn đúng và lựa chọn sai đã chọn vẫn được tô ở phần giữa như hiện nay.
- **Phím tắt:**
  - 1–4: chọn lựa chọn;
  - Enter: Kiểm tra nếu đã chọn, Tiếp tục nếu đã chấm.
- **Áp dụng cho các câu có lựa chọn:**
  - của bài học (`AnswerOptions`: nghe chọn, chọn hình, đọc hiểu, điền chỗ trống);
  - luyện tập chung (`ChoiceQuestion`, `ToneQuestion`).
- **Dạng không có lựa chọn đơn** giữ cách chấm riêng, chỉ chuyển nút và thông báo xuống thanh dưới:
  - xếp câu: đã có nút Kiểm tra;
  - ghép nghĩa: chấm theo từng cặp;
  - viết chữ;
  - nói.

### Gọn lại để vừa một màn hình
- Lựa chọn dạng chữ xếp **2 cột trên điện thoại** khi mọi lựa chọn đều ngắn (dưới khoảng 12 ký tự). Lựa chọn dài thì 1 cột.
- Thẻ lựa chọn bớt cao (bỏ `tall` trên điện thoại).
- Hình của từ trong câu hỏi giảm xuống khoảng 72px trên điện thoại.
- Khoảng cách giữa các khối nhỏ lại.

## Ràng buộc

- Không thêm thư viện. Chuỗi mới trong `src/i18n/vi.ts` và `en.ts`.
- Nút bấm cao tối thiểu 44 px. Sáng và tối đều đúng.
- Trình đọc màn hình:
  - thông báo đúng/sai được đọc (vùng `aria-live`);
  - sau khi chấm, tiêu điểm chuyển tới nút Tiếp tục như `LessonFeedback` hiện nay;
  - nút ✕ có tên đọc được;
  - toàn màn hình có `role="dialog"` hoặc tương đương, để không lạc ra thanh điều hướng bên dưới.
- Màn hình rộng (`md` trở lên): cùng bố cục, nội dung rộng tối đa `max-w-xl` ở giữa, thanh dưới căn giữa theo nội dung.
- Không đổi dữ liệu lưu, tiến độ, hay cách tính điểm.

## Test

- **Khung:**
  - có thanh trên với nút thoát và thanh tiến độ;
  - nút chính của từng loại bước (thẻ từ, ngữ pháp, Bài khoá, nói, xếp câu, câu trắc nghiệm, `LearnSession`) nằm trong thanh dưới;
  - thanh điều hướng của app không nhận tiêu điểm khi đang trong phiên học.
- **Chọn rồi Kiểm tra:**
  - chạm một lựa chọn thì chưa chấm và Kiểm tra bật lên;
  - đổi lựa chọn rồi Kiểm tra thì chấm đúng lựa chọn cuối;
  - sau khi chấm, thanh dưới có thông báo, đáp án và Tiếp tục, và tiêu điểm nằm ở Tiếp tục;
  - các phím 1–4 và Enter làm đúng như trên.
- **Gọn lại:** lựa chọn ngắn thì có lớp 2 cột, lựa chọn dài thì 1 cột.
- **Không đổi:** các test sẵn có về chấm điểm, ghi kết quả, tiến độ và từ điển vẫn qua. Các test đang bấm thẳng vào lựa chọn để chấm phải thêm bước bấm Kiểm tra.

## Các điểm đã chốt sau khi đọc thử (quyết định của người viết)

1. **Thanh dưới chỉ chứa phần ngắn:**
   - đúng hay sai;
   - đáp án đúng, một dòng, kèm bản dịch nếu có;
   - nút nghe lại;
   - nút chính (Kiểm tra hoặc Tiếp tục).

   Phần chi tiết của `AnswerFeedback` ở luyện tập chung **ở lại phần giữa**, ngay dưới câu hỏi: nút tra từ điển (`LookUpButtons`), danh sách "các từ khác" của bài ghép, chữ Hán tô màu thanh, pinyin và nghĩa đầy đủ. Thanh dưới cao tối đa khoảng 40% màn hình; dài hơn thì cuộn bên trong thanh, không che hết đề.
2. **`Flashcard` (lật thẻ, tự chấm 4 mức):**
   - thanh dưới chứa nút "Hiện đáp án" (Space hoặc Enter);
   - lật xong, thanh dưới chứa 4 nút tự chấm trên một hàng (mỗi nút cao ít nhất 44 px, chia đều chiều ngang); phím 1–4 giữ nguyên;
   - lựa chọn được chọn không cần bước Kiểm tra.
3. **Nút ✕ và nút Quay lại:**
   - ✕ luôn là **thoát phiên**, gọi `onExit`. Bài học, kiểm tra vượt và xếp lớp đã có `onExit`. `PracticeSession` và `LearnSession` có thêm prop `onExit`; ở `PracticePage`, nút này quay về trang trước (`navigate(-1)`), hoặc về `/study` nếu không có trang trước.
   - Không hỏi xác nhận, vì kết quả đã lưu theo từng câu và bài học tự tiếp tục được.
   - Nút "Thoát" đang nằm phía trên bước trong `LessonStepView` được bỏ, vì ✕ thay cho nó.
   - Nút **Quay lại hiện có** (hoàn tác câu vừa trả lời trong `PracticeSession` và `LearnSession`) giữ nguyên, đặt trên thanh trên cạnh nút 典, nhãn "Hoàn tác".
4. **Màn tổng kết và màn chờ cũng toàn màn hình.** `LessonSummary`, `SessionSummary`, màn tổng kết của `LearnSession`, màn "không có bài tập" và màn chờ giọng đọc đều nằm trong cùng khung, có ✕. Các nút của chúng nằm ở thanh dưới, ví dụ "Học phần tiếp" và "Thoát". Thanh điều hướng của app chỉ hiện lại khi đã rời phiên.
5. **`NoVoiceNote`:** khung nhận thêm một chỗ cho thông báo, nằm ở đầu phần giữa, ngay dưới thanh trên. Thông báo một dòng, phần "Cách cài" mở ra ngay tại chỗ (`<details>`), và chỉ phần giữa cuộn.
6. **Bài khoá và bài nói:**
   - Thanh dưới chỉ chứa nút **Tiếp tục**.
   - Các nút của Bài khoá (Nghe từ đầu, Câu tiếp, Hiện cả bài, dịch, pinyin) và các nút thu và phát của bài nói ở lại phần giữa.
   - Khung "Nghĩa của từ" của Bài khoá vẫn dính ở đầu (`sticky top-0`), nhưng tính theo vùng cuộn của phần giữa.
7. **Phím tắt** giữ cách hiện nay: tắt khi từ điển mở; Enter không được chạy hai lần (giữ cơ chế `once` của `LessonPlayer`, và câu chọn rồi Kiểm tra cũng chống bấm hai lần). Phím 1–4 vẫn chạy khi tiêu điểm đang ở thanh dưới.
8. **Cách gắn:** mỗi câu hỏi vẫn tự giữ trạng thái của mình (đã chọn gì, đã chấm chưa), và đưa nút cùng thông báo xuống thanh dưới qua **portal** tới chỗ khung cung cấp. Không phải kéo trạng thái lên trên. Các test sẵn có đang bấm thẳng vào lựa chọn để chấm phải thêm bước bấm Kiểm tra.
9. **Từ điển trên màn hình rộng:** như hiện nay, mở từ điển thì nội dung dịch sang trái (`md:pr-[28rem]`), và **thanh trên cùng thanh dưới cũng dịch theo** để không nằm dưới bảng từ điển.

## Để người làm tự quyết

- Cách gắn nút vào thanh dưới: portal tới một chỗ trong khung, hoặc context.
- Tên component và file.
- Ngưỡng độ dài để xếp 2 cột (khoảng 12 ký tự).
