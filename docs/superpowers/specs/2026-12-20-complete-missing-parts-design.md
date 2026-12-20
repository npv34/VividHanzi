# "AI hoàn thiện khoá" bổ sung phần còn thiếu của từng bài

## Vì sao

Khoá nhập từ PDF (nhất là sách ngữ pháp, bản scan) hay có bài thiếu từ mới, câu mẫu, hội thoại, câu hỏi hoặc bài giảng.
Hiện "AI hoàn thiện khoá" chỉ điền nghĩa/bản dịch, pinyin, ghi chú ngữ pháp, câu hỏi (chỉ cho bài đã có hội thoại), soát
và gửi duyệt; bài thiếu hội thoại chỉ được báo "cần dựng lại từ PDF", còn bài giảng phải soạn tay từng bài. Giáo viên muốn
một lần bấm là mọi bài có đủ phần.

## Mục tiêu

- Một bước mới ở đầu "AI hoàn thiện khoá": **Bổ sung phần thiếu** (từ mới, câu mẫu, hội thoại) và một bước **Bài giảng**
  cho bài chưa có bài giảng. Câu hỏi vẫn do bước "Câu hỏi đọc hiểu" làm, nay chạy được cả cho bài vừa có hội thoại.
- Nguồn nội dung **kết hợp** (người dùng chọn): nếu giáo viên chọn lại file PDF đã nhập và bài được dựng từ file đó, AI đọc
  đúng khoảng trang của bài; nếu không, AI tự soạn theo tên bài, trình độ khoá và những gì bài đã có.
- Chỉ **thêm vào chỗ trống**: phần nào bài đã có thì giữ nguyên, không ghi đè.
- Mỗi bài được bổ sung có ghi chú review cho biết phần nào do AI thêm và nguồn (sách / AI tự soạn).

## Không làm

- Không sửa hay viết lại nội dung đã có (đã có "Dựng lại từ PDF" và "AI đề xuất sửa theo ghi chú").
- Không thêm bài/chương mới, không đổi khoảng trang.
- Không lưu file PDF lên server.

## Phải tránh

- Ghi đè nội dung giáo viên đã soạn.
- Gửi duyệt nội dung AI tự soạn mà không có dấu hiệu nào cho người duyệt biết.
- Tốn lượt AI ngoài ước tính: mỗi bài thiếu = 1 lượt cho phần thiếu (+1 lượt bài giảng nếu chọn).

## Thế nào là "thiếu"

Với mỗi bài (bỏ qua bài chỉ có bài giảng: có `lecture` và không có từ — như quy tắc `missingDialogue` hiện nay):
- Từ mới: tiếng Trung `words` rỗng; tiếng Hàn `vocab` rỗng/không có.
- Câu mẫu: `sentences` rỗng.
- Hội thoại: `dialogue === null`.
- Bài giảng: `lecture` không có hoặc rỗng (áp dụng cho mọi bài).
- Câu hỏi: như hiện nay (< 4 câu và có hội thoại) — tính lại sau bước bổ sung.

## Cách làm

### Hộp thoại "AI hoàn thiện khoá"

- Thêm danh sách tick các phần cần bổ sung: Từ mới · Câu mẫu · Hội thoại · Bài giảng (mặc định tick tất cả), kèm số bài
  thiếu mỗi phần. Ước tính lượt AI cộng thêm số bài cần bổ sung và số bài cần bài giảng.
- Thêm ô tuỳ chọn "File PDF của khoá (để lấy nội dung từ sách)". Khi chọn: đọc file (readPdf), tìm bản ghi nhập
  (`listRecords`/`loadRecord` theo fingerprint) và cho biết "N bài sẽ lấy từ sách, M bài AI tự soạn". Không có bản ghi
  (nhập trên máy khác, file khác) → báo rằng mọi bài sẽ do AI tự soạn. File scan: dùng kết quả OCR đã lưu
  (`loadOcrPages`) cho các trang của bài, trang nào chưa có thì OCR ngay trang đó (lượt 1), tiếng Hàn đọc thêm lượt 2 như
  khi nhập.
- Bỏ dòng báo "chưa có hội thoại: cần dựng lại từ PDF" khi phần Hội thoại được tick (bước mới lo việc đó); vẫn báo cho bài
  mà bước bổ sung làm không được.

### Bước mới, theo thứ tự chạy

`parts` (Bổ sung phần thiếu) → `lecture` (Bài giảng) → các bước cũ `fill` → `pinyin` → `grammar` → `questions` → `review` → `submit`.
Phần thêm vào sẽ được điền nghĩa/pinyin/ngữ pháp/câu hỏi ở các bước sau. Kế hoạch câu hỏi (`questionLessons`) được tính lại
khi bước `questions` bắt đầu, từ khoá lúc đó.

**parts** — mỗi bài thiếu ít nhất một phần được tick:
- Có sách: gọi `buildOneLesson` với khoảng trang từ bản ghi nhập (cùng đường dẫn như dựng bài, kể cả OCR lượt 2).
- Không có sách: gọi `callCourseLesson` ở chế độ **tự soạn** (mới): gửi tên bài, trình độ khoá, ngôn ngữ, các từ/câu/ngữ pháp
  bài đã có và danh sách phần cần soạn; server dùng prompt tự soạn (Trung/Hàn) nhưng trả về đúng dạng `ImportLesson`, qua
  cùng bước kiểm tra như dựng bài.
- Kết quả được dựng thành bài tạm (`assembleLesson`/`assembleKoreanLesson`), rồi **chỉ lấy phần đang thiếu và được tick**
  ghép vào bài hiện tại (đọc lại bài từ khoá ngay lúc lưu, như bước câu hỏi). Câu hỏi AI trả kèm được thêm nếu bài < 4 câu
  (bằng `appendQuestions`). Ghi chú ngữ pháp/review của bài tạm được giữ như khi dựng bài.
- Thêm review `ai_problem`: "Bổ sung bởi AI (theo sách | AI tự soạn, không theo sách): <các phần>".
- Lỗi AI một bài → bỏ qua bài đó (ghi vào danh sách lỗi), lỗi dừng (hết lượt, không có nhà cung cấp) → dừng cả lượt như cũ.

**lecture** — mỗi bài chưa có bài giảng: `callLecture(lectureRequest(...))` với tên bài, từ, ngữ pháp, ngôn ngữ như
`LectureDraftDialog`, rồi `toLectureBlocks` và lưu nếu bài vẫn chưa có bài giảng.

### Server (ai-fill)

- `course_lesson` nhận thêm `compose` (tuỳ chọn): `{ level, have: { words, sentences, grammar }, need: ('vocab'|'sentences'|'dialogue')[] }`.
  Có `compose` → prompt tự soạn: soạn phần cần, phù hợp trình độ, dùng lại từ/ngữ pháp bài đã có, câu ngắn tự nhiên, kèm
  4 câu hỏi nếu soạn hội thoại; giới hạn độ dài như hiện nay. Không có `compose` → như cũ.
- Cần deploy `ai-fill`.

## Hướng đã cân nhắc

- A. Chỉ AI tự soạn — đơn giản nhất, nhưng bài nhập từ sách sẽ lệch sách.
- B. Chỉ đọc lại sách — đúng sách, nhưng khoá soạn tay hoặc không còn file thì không bổ sung được.
- **C. Kết hợp (đã chọn)** — đúng sách khi có file, vẫn bổ sung được khi không có.

## Các quyết định chi tiết (người viết tự chốt, người dùng xem lại)

1. **Bài "từ sách"** = id bài nằm trong `built` của bản ghi nhập khớp fingerprint file đã chọn. Bài khác (soạn tay, nhập từ
   file khác, bản ghi ở máy khác) → AI tự soạn. Chỉ chọn **một** file mỗi lần chạy; muốn dùng file khác thì chạy lại (phần
   đã được AI điền lúc đó không còn thiếu nên không bị thay).
2. **Thiếu = rỗng hẳn.** Danh sách có ít phần tử (vd 2 câu mẫu) coi là đã có, không bổ sung.
3. **Chế độ tự soạn ở server:** `text` được phép rỗng khi có `compose`; server vẫn trả đủ dạng `ImportLesson` (phần không
   cần có thể rỗng) và vẫn qua cùng bước kiểm tra; máy khách chỉ lấy các phần trong `need`. `have` gửi kèm từ, câu mẫu, hội
   thoại (dạng văn bản, cắt theo giới hạn) và tên ngữ pháp đã có, để AI soạn phần thiếu khớp với phần có (vd từ mới lấy từ
   hội thoại đã có).
4. **Bài giảng:** áp dụng cho mọi bài chưa có bài giảng (bài chỉ-có-bài-giảng thì đã có rồi). Từ/ngữ pháp rỗng vẫn gửi được.
5. **Dừng/lỗi:** như các bước hiện có — mỗi bài lưu ngay khi xong; lỗi dừng (hết lượt, không có nhà cung cấp, lỗi lưu) hay
   bấm Dừng thì các bước sau, gồm Gửi duyệt, không chạy; bấm lại chạy tiếp phần còn thiếu. Ghi chú "AI tự soạn" không chặn
   gửi duyệt; nó hiện cho người duyệt như các ghi chú review khác.
6. **OCR không tính vào lượt AI.** Ước tính chỉ đếm lượt AI; khi file là bản scan, hộp thoại ghi thêm số trang cần OCR.

## Để người làm tự quyết

Tên hàm/thành phần, cách hiển thị danh sách tick, nội dung prompt tự soạn (theo các quy tắc trên), bố cục test.
