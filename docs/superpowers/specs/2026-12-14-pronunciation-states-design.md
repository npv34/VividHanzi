# Luyện phát âm: giao diện 5 trạng thái

Ngày: 2026-12-14 · Trạng thái: đã duyệt (14/12) · Liên quan: `2026-12-14-word-read-along-design.md`, `2026-12-13-pronunciation-scoring-design.md`

## Vì sao

Chủ dự án gửi ảnh tham khảo (case study LiuLi Talk) về một bài luyện phát âm có 5 trạng thái: sẵn sàng, đang ghi, đang phân tích, đúng, thử lại.

**Chủ dự án chốt (14/12):**
- **Giữ luyện phát âm không bắt buộc**, chỉ làm lại giao diện theo 5 trạng thái.
- Kết quả hiện **ngay trong thẻ, thay chỗ nút micro** (cách A), không dùng bảng trượt từ dưới lên.

Chỉ lấy cách sắp xếp và luồng của ảnh tham khảo, không lấy màu, linh vật hay hình ảnh.

**Hiện có hai chỗ ghi âm:**
- **Thẻ từ mới** (`IntroStep`):
  - nút micro nhỏ, không bắt buộc;
  - kết quả là một dòng chữ: "Thanh điệu tốt!" hoặc "bạn đọc thành X, cần Y".
- **Bước "Nói câu này"** (`SpeakStep`):
  - nút micro, nút nghe giọng mình, nút nghe mẫu rồi nghe mình;
  - kết quả là hàng ✓/✗ cho từng chữ, kèm các dòng "đọc thành thanh X".
- **Phần chấm** (`ToneCheck`) còn lo việc mời tải mô hình, tiến độ tải, và báo lỗi tải hoặc thiết bị không hỗ trợ.

## Mục tiêu, không làm, tuyệt đối tránh

**Mục tiêu.** Cả hai chỗ đi qua cùng 5 trạng thái:

1. **Sẵn sàng:**
   - nút micro tròn to và dòng "Chạm để bắt đầu";
   - phía trên có một **mẹo** ngắn.
2. **Đang ghi:**
   - nút đỏ, icon dừng;
   - dòng "Đang nghe… chạm để dừng", có vai trò thông báo cho trình đọc màn hình (`role="status"`).
3. **Đang phân tích:**
   - nút xám, không bấm được;
   - dòng "Đang phân tích phát âm của bạn…".
   - Gồm lúc chờ dừng ghi âm và lúc bộ chấm đang chạy.
4. **Đúng:** một khung kết quả **ngay trong thẻ, thay chỗ nút micro**:
   - ✓ "Chính xác!" và một câu ngắn;
   - nút ▶ nghe lại giọng mình;
   - nút "Đọc lại" để quay về trạng thái sẵn sàng.
5. **Thử lại:** khung kết quả, cũng nằm trong thẻ, gồm:
   - ✕ "Gần đúng rồi, thử lại nhé!";
   - các chữ đọc sai, mỗi chữ một dòng "你 nǐ: nghe như thanh 2" kèm nút 🔊 nghe chữ đó;
   - **"Mục tiêu:"** một câu sửa theo thanh cần đọc của chữ sai đầu tiên;
   - nút ▶ nghe lại giọng mình;
   - nút chính **"Thử lại"**: ghi âm ngay;
   - liên kết **"Làm lại sau"**: đóng khung, quay về trạng thái sẵn sàng.

**Các trường hợp khác cũng hiện trong khung kết quả:**
- **Chưa nghe rõ:** "Máy chưa nghe rõ…", với "Thử lại" và "Làm lại sau".
- **Lỗi chấm:** dùng câu sẵn có, với "Thử lại".

**Không làm**
- Bắt buộc luyện phát âm, hay thêm bước luyện phát âm riêng.
- Bảng trượt che thanh dưới.
- Đổi cách chấm, ngưỡng chấm, cách ghi âm, hay cách tải mô hình.
- Hiện sóng âm thật của giọng nói. Chỉ có nút nghe lại.

**Tuyệt đối tránh**
- Che hoặc chặn nút **Tiếp tục** ở thanh dưới. Học viên luôn đi tiếp được.
- Mất các chức năng sẵn có của "Nói câu này": nghe giọng mình, nghe mẫu rồi nghe mình, ghi chú "Giọng bạn chỉ ở trên máy này".
- Mất phần mời tải mô hình, tiến độ tải, và báo lỗi tải hoặc không hỗ trợ.
- Người dùng trình đọc màn hình không biết trạng thái đang đổi.

## Cách làm

Chỉ có một cách hợp lý: **một component dùng chung** `PronunciationPractice` cho cả hai chỗ, thay cho `RecordButton`, `RecordStatus` và phần hiển thị kết quả của `ToneCheck`.

**Đã cân nhắc và không chọn:**
- **Bảng trượt (cách B):** chủ dự án đã chọn A.
- **Sửa riêng từng chỗ:** hai chỗ sẽ lệch nhau và lặp code.

**Phần mới:**

- **`src/features/lessons/components/PronunciationPractice.tsx`:**
  - nhận `sentence`, `word`, `rec` (kết quả `useVoiceRecording` do trang cha giữ) và `ownVoice?: ReactNode` (các nút nghe giọng mình do trang cha dựng);
  - dùng `useScorer`, `scorer` và `judgeTones` như `ToneCheck` hiện làm.
- **Trang cha giữ việc ghi âm và phát lại.** `IntroStep` và `SpeakStep` gọi `useVoiceRecording`, tạo URL của bản ghi, và dựng các nút nghe:
  - ▶ nghe giọng mình ở cả hai chỗ (mới với thẻ từ);
  - "nghe mẫu rồi nghe mình" chỉ ở "Nói câu này".
  - Lý do: `compare()` của `SpeakStep` cần `left`, `audioUrl` và một `Audio` dùng chung. *(Mình tự quyết, sau bước đọc thử.)*
- **Nút nghe giọng mình (`ownVoice`)** hiện ở **mọi trạng thái đã có bản ghi**, trừ lúc đang ghi hoặc đang phân tích. Tức là cả khi mô hình chưa tải, câu không chấm được, chưa nghe rõ, có lỗi, hoặc sau "Làm lại sau".
- **Trạng thái:** tính từ dữ liệu, cộng thêm hai cờ cục bộ:
  - **`stopping`:** bật khi bấm dừng, tắt khi có bản ghi mới. Lúc này hiện "đang phân tích". Hook ghi âm không có pha "đang dừng".
  - **`dismissed`:** bật khi bấm "Làm lại sau" hoặc "Đọc lại", tắt khi ghi âm mới.
  - *(Mình tự quyết, sau bước đọc thử.)*

  | Trạng thái | Khi nào |
  |---|---|
  | `ready` | chưa có bản ghi; hoặc `dismissed`; hoặc câu không chấm được (`sentenceTarget` là null); hoặc mô hình chưa sẵn sàng (chưa tải, đang tải, lỗi). Trong lúc mic đang mở (`phase === 'starting'`), nút micro bị khoá. |
  | `recording` | `phase === 'recording'` và chưa bấm dừng |
  | `analysing` | `stopping`; hoặc đã có bản ghi, mô hình đã sẵn sàng, mà chưa có kết quả |
  | `good` | kết quả `good` |
  | `mistakes` | kết quả `mistakes` |
  | `unclear` | kết quả `unclear` |
  | `error` | lỗi chấm |

- **Trạng thái mô hình chấm:**
  - Mô hình chưa tải, đang tải hoặc lỗi: vẫn ghi âm được.
  - Phần mời tải, tiến độ tải và báo lỗi hiện **trong khung kết quả**, thay cho phần chấm.
  - Trên thẻ từ, phần này chỉ hiện sau lần ghi âm đầu tiên, như hiện nay.

- **Mẹo và mục tiêu theo thanh:** hàm thuần `toneTip(tone: number): string`, đặt trong `src/features/speech/pronunciation/tips.ts`.
  - Thanh 1: "Giữ giọng cao và đều từ đầu đến cuối."
  - Thanh 2: "Lên giọng từ giữa lên cao, như khi hỏi."
  - Thanh 3: "Hạ giọng xuống thấp rồi lên nhẹ."
  - Thanh 4: "Xuống giọng nhanh và dứt khoát."
  - Thanh nhẹ (5 hoặc 0): "Đọc nhẹ và ngắn."
- **Mẹo ở trạng thái sẵn sàng:**
  - Thẻ từ: `toneTip` theo thanh của chữ đầu tiên của từ, lấy từ pinyin bằng `getSyllableTone`.
  - "Nói câu này": "Nghe mẫu trước, rồi đọc cả câu."
- **Mục tiêu ở trạng thái thử lại:** `toneTip` theo thanh **cần đọc** (`expected`) của chữ sai đầu tiên.
  - Nếu không chia được kết quả theo từng chữ (`chars` là undefined), không hiện dòng chữ sai. Mục tiêu khi đó là câu chung: "Nghe mẫu rồi đọc chậm từng chữ" (`lesson.speak.genericTarget`).
  - Dòng chữ sai giữ ghi chú biến thanh "(đổi thanh)" như hiện nay, khi thanh viết khác thanh cần đọc.
- **Không có mẹo** nếu không lấy được thanh. Pinyin của thẻ từ lấy âm tiết đầu tiên của cách đọc đầu tiên.
- **Giữ nguyên:**
  - cảnh báo micro bị chặn;
  - ghi chú "Giọng bạn chỉ ở trên máy này", đặt dưới khung kết quả.
- **Trình đọc màn hình:** một vùng thông báo (`aria-live="polite"`) cố định cho các dòng đang nghe, đang phân tích, kết quả và tải mô hình.
- **Thẻ từ:** không hiện hàng ✓/✗, như hiện nay. **"Nói câu này":** giữ hàng ✓/✗ từng chữ trong khung kết quả.
- **Nghe lại giọng mình:** URL của bản ghi tạo bằng `useMemo` và giải phóng khi đổi, như `SpeakStep`.
  - "Nói câu này" còn giữ thêm nút "nghe mẫu rồi nghe mình", truyền vào qua `playback`.

## Chữ mới

Tiếng Việt, kèm tiếng Anh tương ứng:
- `lesson.speak.tapToStart`: "Chạm để bắt đầu"
- `lesson.speak.listening`: "Đang nghe… chạm để dừng" (thay cho `lesson.speak.recording`)
- `lesson.speak.analysing`: "Đang phân tích phát âm của bạn…"
- `lesson.speak.correct`: "Chính xác!"
- `lesson.speak.correctSub`: "Bạn đã giữ đúng thanh điệu."
- `lesson.speak.almost`: "Gần đúng rồi, thử lại nhé!"
- `lesson.speak.heardAs`: "{char} {pinyin}: nghe như {heard}"
- `lesson.speak.target`: "Mục tiêu: {tip}"
- `lesson.speak.tipPrefix`: "Mẹo: {tip}"
- `lesson.speak.sentenceTip`: "Nghe mẫu trước, rồi đọc cả câu."
- `lesson.speak.tryAgain`: "Thử lại"
- `lesson.speak.later`: "Làm lại sau"
- `lesson.speak.again`: "Đọc lại"
- Năm câu `toneTip` ở trên: `lesson.speak.tip.1`, `.2`, `.3`, `.4`, `.neutral`.
- `lesson.speak.genericTarget`: "Nghe mẫu rồi đọc chậm từng chữ."

## Kiểm tra

- **Test thuần cho `toneTip`:** các thanh 1–4, thanh nhẹ 5 và 0.
- **Test component `PronunciationPractice`**, với bộ ghi âm và bộ chấm giả như các test hiện có:
  - chuyển lần lượt qua sẵn sàng, đang ghi, đang phân tích, rồi đúng hoặc thử lại;
  - "Thử lại" ghi âm ngay;
  - "Làm lại sau" quay về sẵn sàng;
  - mục tiêu theo thanh cần đọc của chữ sai đầu tiên;
  - có nút nghe lại giọng mình;
  - trạng thái chưa nghe rõ và lỗi;
  - mời tải mô hình hiện trong khung khi mô hình chưa tải.
- **Test của `IntroStep` và `SpeakStep`:**
  - vẫn qua, hoặc được sửa nếu đang kiểm tra bố cục cũ;
  - thêm test rằng nút Tiếp tục vẫn bấm được ở mọi trạng thái.
- **Xem trên trình duyệt** ở cỡ 375px:
  - thẻ từ với trạng thái sẵn sàng;
  - "Nói câu này" khi đang tải mô hình.
  - Các trạng thái có kết quả cần mic thật, nên chỉ kiểm bằng test.

## Để người làm tự quyết

- Tách component con.
- Kiểu dáng cụ thể của khung kết quả, theo `Card` và màu thành công hoặc lỗi sẵn có.
- Có giữ `ToneCheck` làm phần bên trong hay gộp hẳn vào `PronunciationPractice`.
