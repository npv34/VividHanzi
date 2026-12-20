# Chấm phát âm tiếng Hàn (trên máy)

## Vì sao
Nút "Nhấn để nói" ở bài tiếng Hàn chỉ ghi âm và cho nghe lại; phần chấm chỉ có cho tiếng Trung (dựa trên pinyin). Người dùng muốn bài tiếng Hàn cũng được chấm.

## Đã kiểm chứng (bản thử)
Pronunciada (mô hình đang dùng cho tiếng Trung) có gói `pronunciada-ko.bin`. Chạy trong Node với giọng Yuna của macOS: đọc đúng câu được điểm câu 0.58–0.99, đọc sai câu 0.02–0.09 (độ đầy đủ 25–50 %). Điểm từng từ (`prob`) nhiễu với giọng máy (từ đọc đúng có khi 0.07), điểm `score` (0–10) của từ ổn hơn.

## Hướng đã chọn (người dùng chọn A)
- A. Chấm trên máy bằng Pronunciada tiếng Hàn — đã chọn: giọng không rời máy, đúng lời hứa riêng tư.
- B. Nhận dạng giọng nói (Google) rồi so chữ — bỏ: gửi giọng đi, không chỉ ra âm sai.

## Thiết kế
1. **Đáp án phát âm tiếng Hàn** (`koreanTarget.ts`): chuyển `pronunciada/text/ko.py` + `hangul.py` (1.3.1, Apache-2.0) sang TypeScript, cùng định dạng target như tiếng Trung (`tone` null, `tense` theo âm căng). Quy tắc r20 tắt mặc định cho tiếng Hàn nên không chuyển (`_n_insertion_alt`). Fixture sinh bằng Python để đối chiếu từng câu.
2. **Bộ chấm theo ngôn ngữ**: `scorer.load(lang)`; worker giữ một bộ chấm, đổi ngôn ngữ thì giải phóng bộ cũ (`free()`) rồi tạo bộ mới với `pronunciada-<lang>.bin`. Trạng thái `ready` mang `lang`; câu tiếng Hàn chỉ chấm khi bộ chấm tiếng Hàn sẵn sàng. Đã cài bộ chấm (cờ hiện có) thì tự nạp ngôn ngữ của câu.
3. **Kết luận cho tiếng Hàn** (`judgeKorean`): chưa rõ khi điểm câu < 0.5 hoặc bỏ sót từ (như tiếng Trung); từ "chưa chuẩn" khi `score` < 7 (shortcut: ngưỡng từ bản thử nhỏ, chỉnh khi có giọng người thật); điểm % = điểm câu.
4. **Giao diện kết quả**: như tiếng Trung nhưng theo **từ**: các thẻ từ ✓/✗, mỗi từ chưa chuẩn có nút nghe mẫu, mẹo "Nghe mẫu rồi đọc chậm, rõ từng âm tiết". Không có dòng thanh điệu.
5. Giọng vẫn chỉ ở trên máy; mô hình và gói ngôn ngữ tải từ Hugging Face như tiếng Trung (CSP đã cho phép).

## Không làm
Chấm từng âm vị trên giao diện; chỉnh ngưỡng bằng dữ liệu người thật (để sau).
