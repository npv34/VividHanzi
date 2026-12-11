# AI hoàn thiện khoá học

Ngày: 2026-12-11 · Trạng thái: đã duyệt (11/12)

## Vì sao

Chủ dự án muốn **bấm một nút là AI lấp hết chỗ trống của khoá, rồi khoá chờ duyệt**. Hiện có 6 nút AI rời nhau, nằm ở nhiều chỗ: AI điền khoá học, AI sửa pinyin, AI viết ghi chú (từng điểm hoặc cả n), AI viết câu hỏi (từng bài), Dựng lại từ PDF (từng bài), AI soát (trang Chờ duyệt). Giáo viên phải tự biết bài nào thiếu gì rồi bấm lần lượt từng nút.

## Mục tiêu, không làm, tuyệt đối tránh

**Mục tiêu**
- Trang khoá học (`CourseEditorPage`) có nút **"AI hoàn thiện khoá"**. Nút này chạy lần lượt các bước AI sẵn có trên những chỗ còn trống, rồi gửi duyệt khoá cùng các ghi chú ngữ pháp vừa viết.
- Có danh sách bước, tiến độ, ước tính số lượt AI, và nút Dừng.
- Bị ngắt (Dừng, hết lượt AI, lỗi mạng, F5) thì bấm lại sẽ **chạy tiếp từ chỗ còn thiếu**, không làm lại phần đã xong.
- Cuối lượt có **báo cáo**: đã làm gì, còn gì AI không làm được. Ví dụ "Bài 13 chưa có hội thoại: cần dựng lại từ PDF".

**Không làm**
- AI **tự sáng tác** nội dung dạy mới: hội thoại, bài, từ mới. Bài thiếu hội thoại chỉ được nêu trong báo cáo.
- Dựng lại bài từ PDF. Việc này cần chọn file, nên vẫn làm tay từng bài.
- Chạy ngầm trên máy chủ (cách B). Trang phải để mở trong lúc chạy.
- **Xuất bản.** Khoá và các ghi chú chỉ tới **Chờ duyệt**; người duyệt và xuất bản như hiện nay.

**Tuyệt đối tránh**
- Ghi đè chữ giáo viên đã nhập. Chỉ lấp chỗ trống; các bước sẵn có đã làm đúng như vậy.
- AI tự tick xác nhận quyền đăng thay người.
- Bấm lại sau khi bị ngắt mà phải trả tiền lại cho phần đã làm xong.

## Cách làm

Đã cân nhắc:
- **A. Một nút chạy lần lượt các bước AI sẵn có, ngay trên trang khoá (chủ dự án chọn).** Dùng lại các bước đã có test. Mỗi bước lưu nháp khi xong (`saveNow`), nên chạy lại tự bỏ qua phần đã đủ.
- B. Chạy ngầm trên máy chủ, với hàng đợi việc và khoá không cho sửa trong lúc chạy. Không chọn: khối lượng gấp nhiều lần A. Đã để sau từ 10/12.

## Các bước, theo thứ tự

Mỗi bước tự tính lại chỗ còn trống **từ nội dung hiện tại** của khoá ngay lúc bắt đầu bước. Nhờ vậy chạy lại là chạy tiếp.

| # | Bước | Chỗ còn trống (dùng hàm sẵn có) | Cách làm (dùng lại) | Lượt AI |
|---|---|---|---|---|
| 1 | Nghĩa và bản dịch | `courseBlanks` | `callAiFill` theo `chunkItems`, rồi `applyCourseFill` qua `saveNow` (như `AiFillButton`) | 1 mỗi lô |
| 2 | Pinyin chưa chắc | các mục cần xem loại pinyin chưa đánh dấu xem | `fixPinyin` | 1 mỗi 50 từ |
| 3 | Ghi chú ngữ pháp còn thiếu | các điểm "ngữ pháp chưa có ghi chú" chưa bỏ qua | `writeNotes` (mỗi điểm một ghi chú nháp, gắn vào bài) | 1 mỗi điểm |
| 4 | Câu hỏi đọc hiểu | bài có hội thoại mà ít hơn 4 câu hỏi | `callQuestions` như nút trong `LessonQuestions`, lưu qua `saveNow` | 1 mỗi bài |
| 5 | AI soát các ghi chú | ghi chú nháp gắn vào bài của khoá (xem "Ghi chú được gửi duyệt") chưa có kết quả soát | `callGrammarReview` theo lô 10, lưu kết quả bằng `saveReviews` (trang Chờ duyệt hiện nhãn ✓ / ⚠) | 1 mỗi 10 ghi chú |
| 6 | Gửi duyệt | khoá, và các ghi chú nháp gắn vào bài của khoá | lưu nguồn và xác nhận (`saveContent`), rồi `submitContent` cho từng mục | 0 |

- Logic từng bước giữ nguyên chỗ hiện có. Phần cần dùng chung thì **tách ra**, không viết lại. Ví dụ phần dựng yêu cầu câu hỏi trong `LessonQuestions` (`turnsOf`) tách thành hàm dùng chung.
- **Báo cáo** liệt kê thêm những gì AI không làm được:
  - bài không có hội thoại;
  - lỗi kiểm tra còn lại, tức những lỗi chặn gửi duyệt;
  - điểm ngữ pháp AI viết không được;
  - mục bị bỏ qua.

## Bắt đầu: hộp thoại xác nhận

```
AI hoàn thiện khoá "Tiếng Trung Sơ Cấp 1"
  Sẽ làm: 3 nhóm nghĩa · 2 lô pinyin · 68 ghi chú ngữ pháp · câu hỏi cho 2 bài · soát · gửi duyệt
  Ước tính ~80 lượt AI. Giới hạn hiện tại: 50 lượt/người/ngày (đổi ở trang AI).
  Sẽ gửi duyệt: khoá này và 74 ghi chú ngữ pháp đang ở bản nháp, có gắn vào bài của khoá   [xem danh sách]
  Nguồn của khoá:                      [Giáo trình Elementary Chinese I ]
  Nguồn của các ghi chú chưa có nguồn: [Tự soạn (AI hỗ trợ)             ]
  ☐ Tôi xác nhận khoá và các ghi chú trên được phép đăng.
                                   [Huỷ]  [Bắt đầu]
```

### Ghi chú được gửi duyệt (chủ dự án chốt 11/12)

- Là **mọi ghi chú ngữ pháp ở bản nháp** (`draft` hoặc `changes_requested`) mà slug **đang gắn vào ít nhất một bài của khoá này**, cả ghi chú do AI viết lẫn do người viết. Ghi chú AI viết hôm qua không có dấu riêng, nên không lọc theo "do AI viết".
- Danh sách hiện đầy đủ trong hộp thoại (`xem danh sách`), để người tick biết mình xác nhận cho những gì. Ghi chú viết ở bước 3 trong lượt này cũng thuộc nhóm trên, vì bước 3 gắn chúng vào bài.
- **Nguồn:**
  - Nguồn của khoá điền sẵn từ nguồn hiện có, sửa được; để trống thì nút Bắt đầu bị vô hiệu.
  - Ghi chú chưa có nguồn nhận nguồn trong ô thứ hai, mặc định "Tự soạn (AI hỗ trợ)". Ghi chú đã có nguồn thì giữ nguyên.
- Ô xác nhận đặt `source_confirmed = true` cho khoá và cho từng ghi chú ở trên, ngay trước khi gửi duyệt ở bước 6 (một lần `saveContent` cho mỗi mục). Ghi chú mới tạo ở bước 3 vẫn tạo như hiện nay (`createContent` với nguồn rỗng); nguồn được đặt ở bước 6.
- Ước tính lấy từ số chỗ trống của từng bước, theo cột "Lượt AI".
- Nếu đọc được số lượt đã dùng hôm nay thì hiện cả số lượt còn lại. Nếu không thì chỉ hiện ước tính và giới hạn.
- **Ô xác nhận quyền đăng do người tick**, và bắt buộc tick thì mới bắt đầu được.

## Trong lúc chạy

```
✨ AI hoàn thiện khoá                         [Dừng]
 ✓ Nghĩa và bản dịch       12 chỗ
 ✓ Pinyin chưa chắc        31 từ
 ▶ Ghi chú ngữ pháp        23/68
 · Câu hỏi đọc hiểu
 · AI soát ghi chú mới
 · Gửi duyệt
```
- Chỉ một việc AI chạy mỗi lúc trên trang khoá (`aiBusy`). Trong lúc chạy, các nút AI khác bị khoá.
- Rời trang lúc đang chạy thì trình duyệt hỏi lại (`beforeunload`).
- **Dừng:** làm xong việc đang dở (một lượt gọi AI và lưu) rồi dừng.
- **Hết lượt AI** (`daily_limit`): dừng, báo "Hết lượt AI hôm nay; bấm lại vào ngày mai để chạy tiếp".
- **Lỗi lưu** (xung đột, mạng): dừng và giữ phần đã lưu. Lỗi AI ở một mục thì bỏ qua mục đó, như `writeNotes` hiện nay.

## Ràng buộc

- Không thêm thư viện. Không đổi máy chủ, migration hay `ai-fill`.
- Chuỗi giao diện trong `admin/src/text.ts`.
- `CourseEditorPage.tsx` đã dài 690 dòng. Phần điều phối nên nằm ở file riêng: lập kế hoạch các bước là hàm thuần, có test.
- **Test:**
  - lập kế hoạch: đếm đúng chỗ trống từng bước, và bước không có gì thì ghi "không cần";
  - ước tính số lượt;
  - chạy lại sau khi dừng thì bỏ qua bước đã đủ;
  - `daily_limit` ở bước 3 thì dừng và giữ phần trước;
  - không tick xác nhận thì không bắt đầu được;
  - bước 6 gửi duyệt khoá và các ghi chú mới;
  - báo cáo có bài thiếu hội thoại.

## Các điểm đã chốt sau khi đọc thử (quyết định của người viết)

1. **Khoá đang chờ duyệt hoặc đã xuất bản** vẫn chạy được. AI chỉ sửa bản nháp (`saveContent` đưa trạng thái về `draft`), nên học viên vẫn thấy bản đã xuất bản cho tới khi khoá được duyệt lại. Bước 6 gửi duyệt lại khoá.
2. **Ghi chú bị AI soát gắn ⚠** vẫn được gửi duyệt; trang Chờ duyệt hiện nhãn và lý do cho người duyệt.
3. **Bước 4** giữ đúng như nút hiện có: chỉ **viết thêm** cho đủ 4 câu, không sửa câu đã có.
4. **Còn lỗi chặn gửi duyệt** (`missing_vi` và các lỗi khác): vẫn thử gửi từng mục, rồi ghi lý do vào báo cáo. Khoá và từng ghi chú gửi riêng, nên một mục lỗi không chặn các mục khác.
5. **Bước 2** dùng đúng các mục pinyin "cần xem" chưa đánh dấu, như nút "AI sửa pinyin". Nếu trạng thái "đã xem" đang nằm trong `CourseChecks` thì đưa lên chỗ dùng chung.
6. **Không khoá trình soạn trong lúc chạy,** như các nút AI hiện nay. Giáo viên sửa song song mà gây xung đột khi lưu thì lượt chạy dừng, và lần bấm lại chạy tiếp.

## Để người làm tự quyết

- Tên file và cách chia: ví dụ `aiComplete.ts` (kế hoạch, ước tính) và `AiCompleteDialog.tsx`.
- Cách đọc số lượt còn lại (`ai_calls_today` hiện chỉ cấp cho `service_role`). Nếu cần sửa máy chủ thì bỏ phần này, chỉ hiện ước tính.
- Cách lấy danh sách ghi chú nháp gắn vào khoá: ví dụ `listContent(kind: 'grammar')` rồi lọc theo slug có trong `lesson.grammar` của khoá và trạng thái nháp.
