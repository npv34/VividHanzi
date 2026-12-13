# Đợt D, nấc 2: Chấm thanh điệu ở bước "Nói câu này"

Ngày: 2026-12-13 · Trạng thái: chờ duyệt

Liên quan:
- Lộ trình: `2026-12-11-learner-roadmap.md` (mục D).
- Nấc 1: `2026-12-11-speak-practice-design.md`.
- Nghiên cứu: `../research/2026-12-12-pronunciation-assessment.md` (mục "Cập nhật 13/12").

## Vì sao

Học viên cần biết mình đọc sai thanh ở chữ nào. Đây là điểm mạnh nhất của SuperChinese.

Nấc 1 chỉ cho ghi âm và nghe lại. Lý do là nhận dạng giọng nói của trình duyệt tự sửa lỗi thanh, nên không chấm được thanh.

Ngày 13/12 đã chạy thử Pronunciada, một thư viện mã nguồn mở (Apache-2.0):
- Bản trình duyệt (gói npm `pronunciada` 1.3.1, WebAssembly) chấm ra trùng bản Python đến từng số.
- Bắt được cả 3 lỗi thanh cài sẵn: `tone_prob` từ 0,02 đến 0,04.
- Chữ đúng nhưng bị báo lệch có `tone_prob` từ 0,10 trở lên.

## Phạm vi

Chủ dự án muốn làm cả 3 chỗ chấm phát âm:
1. bước "Nói câu này";
2. từ mới và từng câu hội thoại;
3. khu luyện nói riêng.

Bản thiết kế này **chỉ làm chỗ 1**. Phần tạo đáp án mẫu và bộ chấm được làm sao để chỗ 2 và chỗ 3 dùng lại được.

- **Mục tiêu:** sau khi ghi âm, học viên thấy chữ nào đúng, chữ nào sai thanh, đọc thành thanh mấy và cần thanh mấy. Học viên nghe lại được chữ đó.
- **Không làm:**
  - chấm phụ âm đầu và vần;
  - tính điểm vào kết quả bài;
  - lưu điểm hoặc bản ghi;
  - cho giáo viên xem điểm;
  - chấm câu học viên tự gõ;
  - làm chỗ 2 và chỗ 3.
- **Điều không được xảy ra:**
  - chặn học viên học tiếp vì máy chấm nhầm;
  - gửi giọng học viên ra khỏi máy;
  - làm nặng trang cho người không dùng tính năng này;
  - làm treo hoặc sập trang trên máy yếu.

## Cách làm

Đã cân nhắc hai cách:

- **A. Chấm ngay trên máy học viên, bằng gói npm WebAssembly.** Chủ dự án chọn cách này.
  - Miễn phí, không cần máy chủ, giọng không rời khỏi máy.
  - Phải tải khoảng 76 MB ở lần đầu.
- **B. Chấm trên máy chủ riêng.** Không chọn.
  - Tốn khoảng 5–10 USD một tháng và phải lo vận hành thêm một máy chủ.
  - Giọng học viên bị gửi đi.

Không xét dịch vụ trả phí. Bản nghiên cứu đã chốt chỉ dùng tới khi Pronunciada không đạt.

**Đáp án mẫu (target):** đây là danh sách âm và thanh của câu mà bộ chấm cần. Gói npm không tự tạo được nó; bản Python làm việc này bằng `phones_for` hoặc `phones_from_pinyin`.

Chọn **viết lại bằng TypeScript phần đổi pinyin ra đáp án mẫu**, theo `pronunciada/reading/zh.py` (khoảng 580 dòng, Apache-2.0, ghi nguồn).
- Pinyin lấy từ chính bài học.
- Ngày 13/12, đáp án mẫu tạo từ pinyin cho kết quả chấm gần như y hệt `phones_for`. Nó còn bám đúng pinyin mình dạy: 学生 xuéshēng chấm 生 theo thanh 1.
- Không chọn tạo đáp án mẫu bằng Python lúc xuất bản bài: phải thêm một bước Python hoặc máy chủ, và không dùng được cho chỗ 3.

## Học viên thấy gì

```
Nói câu này                                   ✕  ▓▓▓▓░░  9/14
┌──────────────────────────────────────────────┐
│            我  家  有  四  口  人              │
│        wǒ jiā yǒu sì kǒu rén                 │
│          Nhà tôi có bốn người                │
│        [🔊 Nghe mẫu] [🐢 Chậm]                │
│                                              │
│        [🎤 Ghi âm]   [▶ Giọng tôi] [🔁 So]    │
│ ──────────────────────────────────────────── │
│  Kết quả:  我 家 有 四 口 人                   │
│            ✓  ✓  ✓  ✗  ✓  ✓                  │
│  四 sì: bạn đọc thành thanh 1 (sī), cần thanh 4│
│  [🔊 Nghe 四]                                  │
└──────────────────────────────────────────────┘
[ Tiếp tục ]
```

1. **Chưa tải bộ chấm.** Dưới các nút ghi âm có một khung:
   - nội dung: "Chấm thanh điệu ngay trên máy. Cần tải khoảng 76 MB một lần, nên dùng Wi-Fi.";
   - nút **[Tải bộ chấm]**.
   - Học viên bấm thì hiện thanh tiến độ (theo `onProgress`), và vẫn ghi âm, học tiếp được trong lúc tải.
   - Tải xong lần đầu thì những lần sau, kể cả ở bài khác, bộ chấm tự nạp từ bộ nhớ trình duyệt mà không hỏi lại.
   - Không tải thì bước vẫn như nấc 1.
2. **Chấm.** Khi học viên bấm Dừng và bộ chấm đã sẵn sàng, chấm tự động.
   - Trong lúc chấm hiện "Đang chấm…".
   - Ghi âm lại thì chấm lại, kết quả mới thay kết quả cũ.
   - Nếu học viên ghi âm trước khi bộ chấm tải xong, tải xong thì chấm bản ghi gần nhất.
3. **Kết quả.**
   - Một hàng chữ Hán của câu, mỗi chữ có dấu ✓ (màu success) hoặc ✗ (màu danger). Không dùng mỗi màu: phải có ký hiệu cho người mù màu.
   - Mỗi chữ sai có một dòng: "四 sì: bạn đọc thành thanh 1, cần thanh 4", kèm nút nghe riêng chữ đó bằng `speak` sẵn có.
   - Nếu không có chữ nào sai: "Thanh điệu tốt!".
   - Nếu câu đọc thiếu hoặc khác hẳn, tức điểm cả câu (`prob`) thấp hoặc có chữ bị bỏ (`omitted`): "Máy chưa nghe rõ cả câu, thử ghi lại."
   - Kết quả nằm trong vùng `aria-live="polite"`.
4. **Không tính điểm.** Nút Tiếp tục luôn bấm được, và `isGraded` giữ nguyên như nấc 1.
5. **Bỏ nút "Máy có hiểu không?"** cùng các chuỗi của nó. Phần chấm mới thay được nút này, và nhờ vậy giọng học viên không còn bị gửi tới Google hay Apple nữa.
6. **Khi không chấm được** (trình duyệt thiếu WebAssembly, tải lỗi, hết bộ nhớ, lỗi khi chấm):
   - hiện một dòng nhắn ngắn, kèm nút "Thử lại" nếu là lỗi tải;
   - ghi âm và nghe lại vẫn chạy như nấc 1.

## Phần kỹ thuật đã chốt

- **Thư viện:** thêm gói npm `pronunciada@1.3.1`, phiên bản cố định.
  - Chỉ nạp bằng `import()` động khi cần, nên trang không nặng thêm cho người không dùng.
  - File `.wasm` (13 MB) đi theo bản build. Dùng `locateFile` nếu Vite đổi chỗ file.
- **Mô hình** (`model.onnx`, 52 MB) và **file tiếng Trung** (`pronunciada-zh.bin`, 11 MB): lấy từ địa chỉ mặc định của gói (Hugging Face), và để trong một hằng số để sau này đổi sang chỗ của mình.
  - Gói tự giữ file trong Cache Storage.
  - Chỉ có tải file mô hình đi qua mạng; không gửi âm thanh.
- **Chạy trong Web Worker**, mỗi trang một bộ chấm, dùng 1 luồng (GitHub Pages không đặt được header COOP/COEP).
  - Worker giữ bộ chấm suốt phiên. Không nạp lại cho mỗi bước.
  - Bộ chấm cần khoảng 300 MB bộ nhớ khi chấm.
- **Âm thanh:** dùng Blob từ `startRecording` sẵn có, đưa qua `decodeAudioData` rồi `to16k` để thành mono 16 kHz.
- **Đáp án mẫu từ pinyin:** `src/features/speech/pronunciation/target.ts`, viết lại theo `zh.py`. Vào là chữ Hán và pinyin của câu, ra là đúng định dạng `pronunciada-target` mà `score()` nhận.
  - Lấy pinyin của từng từ trong `sentence.words`, bỏ dấu câu.
  - Có thể dùng lại `splitSyllables` và `getSyllableTone` trong `src/lib/tones.ts`.
  - Thanh nhẹ là chữ không có dấu thanh.
  - Biến thanh do bản viết lại làm, như `sandhi=True` trong Python: chuỗi thanh 3, 一, 不.
  - **Test đối chiếu:** tạo file mẫu bằng Python (`phones_from_pinyin`) cho mọi câu mẫu của khoá "Tiếng Trung Sơ Cấp 1", cộng một bộ câu khó: 一 và 不 biến thanh, ba thanh 3 liền nhau, er hoá, ü/lü/nü, dấu nháy (xi'an), thanh nhẹ. Bản TypeScript phải ra giống hệt. File mẫu commit trong repo, kèm script tạo lại.
  - Câu có từ thiếu pinyin, hoặc số âm tiết không khớp số chữ Hán: không chấm câu đó, bước giữ như nấc 1.
- **Ngưỡng báo sai:** một chữ là sai thanh khi `tone_prob < 0,1`. Để trong một hằng số; sẽ chỉnh khi có ghi âm học viên thật.
  - Chữ có `tone_heard` khác `tone_expected` nhưng `tone_prob ≥ 0,1` thì tính là đúng.
  - "Chưa nghe rõ cả câu" là khi `prob < 0,5` hoặc có từ `omitted`. Ngưỡng này cũng để trong một hằng số.
- **Riêng tư:** chữ dưới nút ghi âm đổi thành "Giọng của bạn chỉ ở trên máy này, không gửi đi đâu."
- **Chuỗi i18n** mới có trong `vi.ts` và `en.ts`. Bỏ các chuỗi `lesson.speak.check`, `heard`, `heardNothing`, `unavailable` và `noTones`.

### Kết quả `score()` thật (bản thử 13/12)

`index.d.ts` của gói không khai báo các trường thanh điệu, nhưng kết quả có đủ. Với tiếng Trung, `words` là từ (có thể nhiều chữ); mỗi chữ là một phần tử của `syllables`:

```json
{ "prob": 0.98, "words": [
  { "text": "我家", "prob": 0.98, "tone_prob": 0.98, "omitted": false, "start": 0.13, "end": 0.43,
    "syllables": [
      { "text": "我", "tone_expected": 3, "tone_heard": 4, "tone_prob": 0.10, "prob": 0.95, "start": 0.13, "end": 0.21 },
      { "text": "家", "tone_expected": 1, "tone_heard": 1, "tone_prob": 0.92, "prob": 0.98, "start": 0.29, "end": 0.43 } ],
    "phones": [ { "ipa": "w", "prob": 0.99 } ] } ] }
```

- Tự khai báo kiểu cho các trường này trong code của mình. Các trường không phải số thì coi như không có.
- `tone_heard` và `tone_expected` từ 1 đến 5; 5 là thanh nhẹ. Câu báo sai ghi "thanh nhẹ" thay cho "thanh 5", ví dụ "cần thanh nhẹ".
- `tone_expected` là thanh **sau biến thanh**: 你 trong 你好 là 2. Câu báo sai dùng đúng số này, và kèm pinyin gốc của chữ trong bài.
- Chữ thanh nhẹ cũng chấm như chữ khác.
- **Ghép kết quả về chữ:** đi lần lượt `words[].syllables[]` theo thứ tự, ghép với các chữ Hán của câu (bỏ dấu câu). Số âm tiết khác số chữ Hán thì không hiện kết quả từng chữ; khi đó chỉ hiện câu "Máy chưa nghe rõ cả câu" hoặc "Thanh điệu tốt!" theo điểm cả câu.
  - Mình tự chọn: câu có 儿 hoá (儿 gộp vào âm tiết trước) không chấm. Khi dựng bước thì vẫn dùng câu đó, nhưng không có phần chấm.

### Phạm vi viết lại

- **Hàm cần khớp:** `reference_from_pinyin(reading, text, sandhi=True)` trong `zh.py`, tức hàm đứng sau `phones_from_pinyin`. Bản viết lại nhận **cả chữ Hán**, vì luật 一 và 不 cần chữ.
- **Các phần phải viết lại:**
  - `zh.py`;
  - các phần `_cjk_common.py` mà nó dùng (`Ph`, `Syl`, `Wd`, `assemble`, khoảng 100 dòng);
  - file dữ liệu `data/cjk/zh_tw_tones.txt` (31 dòng, chép vào repo kèm ghi nguồn).

  Tổng cộng khoảng 700 dòng Python.
- **Đầu ra:** một object thường, giống hệt JSON mà Python in ra (`format: "pronunciada-target"`, `version: 1`). `score()` nhận được object hay chuỗi JSON đều được.
- **Các ký hiệu `·`, `=` và `|`** của pinyin trong Python: bài học không có, nên không cần viết lại.
- **Pinyin trong bài học coi là thanh gốc** (từ điển ghi 不客气 là `bù kè qi`). Luật 一 và 不 đặt thanh theo chữ đứng sau, nên dù bài ghi sẵn `bú` thì kết quả vẫn đúng. Test đối chiếu có cả hai kiểu ghi.

### Hạ tầng

- **Hugging Face cho phép tải chéo nguồn:** `access-control-allow-origin` có cả `https://npv34.github.io` và `*` (đã kiểm ngày 13/12).
  - Mình tự chọn: tạm phụ thuộc vào Space của dự án, vì không có cam kết hoạt động. Nếu không tải được thì hiện dòng lỗi và nút "Thử lại", bước vẫn chạy như nấc 1.
  - Chuyển file về chỗ của mình là việc sau.
- **Service worker:** `src/sw/precache.ts` hiện giữ sẵn mọi file trong `assets/`. File `.wasm` (13 MB) **không được nằm trong danh sách giữ sẵn**: phải loại `.wasm` ra, kèm test. Nếu không, mọi người dùng đều phải tải 13 MB.
- **Đường dẫn trên GitHub Pages:** dùng `new URL('pronunciada/pronunciada-module.wasm', import.meta.url)` hoặc `?url` của Vite, đưa vào `locateFile`, để đường dẫn đúng với `base` của trang.
- **iPhone hết bộ nhớ** (Safari có thể tải lại cả trang):
  - trước khi nạp bộ chấm, ghi một cờ "đang nạp" vào `localStorage`, nạp xong thì xoá;
  - lần mở sau mà cờ vẫn còn, tức lần trước đã sập, thì không tự nạp nữa;
  - khi đó hiện "Máy này có thể không đủ bộ nhớ để chấm" và nút "Thử lại".
  - Worker báo lỗi (`onerror`) thì xử lý như lỗi khi chấm.

## Ràng buộc

- Nút bấm tối thiểu 44 px. Giao diện sáng và tối đều đúng.
- Bước nằm trong khung toàn màn hình (`SessionFrame`, `ActionBar`) như mọi bước khác.
- Lint 0 cảnh báo. `npm run check` phải qua.
- Ghi nguồn Apache-2.0 cho phần viết lại theo `zh.py`: comment đầu file, và một dòng trong mục giấy phép hoặc NOTICE của repo nếu có.

## Để người làm tự quyết

- Tên file, cách chia component và chi tiết giao tiếp với worker.
- Cách giả lập bộ chấm trong test: test giao diện dùng kết quả giả, không nạp WebAssembly thật.
- Bố cục chi tiết của khung tải và dòng lỗi, miễn là theo phác thảo trên.

## Sau khi làm xong

- Kiểm tra trên Chrome ở cỡ màn hình điện thoại 375×667: tải bộ chấm, ghi âm bằng file âm thanh giả, xem kết quả.
- Chủ dự án thử trên điện thoại thật, nhất là iPhone, và đo thời gian tải, thời gian chấm.
- Chủ dự án gửi 10–20 câu ghi âm học viên thật để chỉnh ngưỡng.
