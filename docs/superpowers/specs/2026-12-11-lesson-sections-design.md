# Đợt C: Khối trong bài và Kiểm tra nhanh

Ngày: 2026-12-11 · Trạng thái: đã duyệt · Lộ trình: `2026-12-11-learner-roadmap.md`

## Vì sao

`buildLessonSteps` (`src/features/lessons/steps.ts`) đã xếp các bước trong mỗi phần theo thứ tự:
1. Từ vựng: giới thiệu và bài tập.
2. Ngữ pháp: ghi chú và câu điền chỗ trống.
3. Câu: xếp câu, nghe rồi xếp câu, tập viết.
4. Hội thoại và câu hỏi.

Cuối bài, các câu sai được hỏi lại. So với SuperChinese, còn thiếu hai thứ:
- Người học không biết mình đang ở khối nào.
- Phần nào làm đúng hết thì cuối phần không có lần ôn nào.

Chủ dự án chọn phương án (b): thêm nhãn khối và khối "Kiểm tra nhanh". Khối này không bấm giờ.

## Cách làm

Chọn: **gắn nhãn khối ngay lúc dựng bước**, và thêm 3 câu kiểm tra vào cuối danh sách. Dữ liệu khoá, cách chia phần và tiến độ đã lưu không đổi.

Không chọn:
- **Xếp lại toàn bộ bài theo khối** (giới thiệu hết từ rồi mới làm bài tập): thứ tự hiện tại vốn đã theo khối, và học xong từ nào làm bài tập từ đó ngay thì dễ nhớ hơn.
- **Đếm bước theo từng khối** (ví dụ "Từ vựng 2/5"): khi câu sai được thêm lại vào cuối, con số sẽ nhảy, gây rối.

## Thay đổi

1. **Mỗi bước có trường `section`**, nhận một trong các giá trị `'vocab' | 'grammar' | 'sentences' | 'dialogue' | 'check'`:
   - giới thiệu từ, bài tập từng từ, ghép nghĩa → `vocab`
   - ghi chú ngữ pháp, câu điền chỗ trống → `grammar`
   - xếp câu, nghe xếp câu, tập viết → `sentences`
   - hội thoại, câu hỏi đọc hiểu → `dialogue`
   - Kiểm tra nhanh → `check`
2. **Kiểm tra nhanh:**
   - Gồm tối đa 3 câu, đặt ở cuối phần, sau hội thoại.
   - Mỗi câu hỏi một từ khác nhau của phần, theo dạng "nhìn nghĩa, chọn chữ Hán" (`hanzi-choice`). Đây là chiều ngược với các bài tập lúc học. Không dựng được thì dùng "chọn pinyin" (`pinyin-choice`). Vẫn không được thì bỏ câu đó.
   - Từ được chọn ngẫu nhiên theo `random` sẵn có.
   - Độ ưu tiên đứng ngay sau nội dung giáo viên soạn, nên khi bài dài, các bài tập từ vựng bị bớt trước. Giới hạn số bước giữ nguyên.
   - Không có trong bài kiểm tra vượt bài (`quizSteps`).
3. **Thanh tiến độ:**
   - Chữ trên thanh có dạng "Từ vựng · 3/12".
   - Các câu sai hỏi lại ở cuối mang nhãn "Làm lại câu sai".
   - Bài kiểm tra vượt bài và xếp lớp không hiện nhãn.
4. **Chuỗi i18n mới:**
   - Từ vựng / Vocabulary
   - Ngữ pháp / Grammar
   - Câu / Sentences
   - Hội thoại / Dialogue
   - Kiểm tra nhanh / Quick check
   - Làm lại câu sai / Try again

## Ràng buộc

- Không bấm giờ.
- Bài đang học dở: `LessonPlayer` chỉ cho học tiếp khi dấu vân tay (fingerprint) của các bước khớp với lần lưu trước. Bài thêm câu kiểm tra thì dấu vân tay đổi, nên người học sẽ bắt đầu lại phần đó từ đầu, nhưng không mất điểm của các phần đã xong. Chủ dự án đồng ý (11/12).
- Mọi chuỗi có trong `vi.ts` và `en.ts`.

## Ngoài phạm vi

- Bấm giờ, điểm thưởng theo tốc độ.
- Màn chuyển tiếp giữa các khối.
