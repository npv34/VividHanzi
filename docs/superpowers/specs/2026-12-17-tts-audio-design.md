# Giọng đọc tạo sẵn bằng Azure

Ngày: 2026-12-17 · Trạng thái: đã duyệt hướng làm, đang thử nghiệm (bước 0)

## Vì sao

Hiện app dùng giọng đọc có sẵn trong máy học viên (Web Speech). Cách này gây ra các vấn đề đã gặp:

- **Mỗi máy một giọng:** có máy Android không có giọng tiếng Trung, có máy giọng rất máy móc.
- **iPhone hay chặn hoặc tắt tiếng** (sửa ở PR #32).
- **Không biết chính xác đang đọc tới từ nào:** phải ước lượng khi tô chữ chạy (PR #34).
- **Không có giọng riêng** cho từng nhân vật trong hội thoại.

**Chủ dự án chọn (17/12):**
- Tạo sẵn file âm thanh bằng **Azure**.
- **Admin cấu hình được** trong trang quản trị.

**Ước tính khối lượng:** toàn bộ nội dung đang đăng khoảng 36.500 ký tự (8.700 tiếng Trung, 27.800 tiếng Việt). Hạn mức miễn phí của Azure là 500.000 ký tự mỗi tháng.

## Mục tiêu, không làm, tuyệt đối tránh

**Mục tiêu**
- **Âm thanh tạo sẵn cho nội dung đã đăng:** từ vựng, câu, hội thoại, lời giảng (tiếng Trung và tiếng Việt), câu hỏi nghe. Âm thanh giống nhau trên mọi máy.
- **Cả các từ có sẵn trong app:** từ HSK, chủ đề có sẵn, Từ của hôm nay. Phần luyện tập và ôn tập đọc những từ này. Thêm khoảng 15.000 ký tự, tạo một lần. *(Quyết định của người viết, sau khi người đọc độc lập chỉ ra rằng nếu không có phần này thì phần lớn những gì học viên nghe vẫn là giọng máy.)*
- **Tô chữ chạy đúng từ đang đọc**, theo mốc thời gian Azure trả về.
- **Mỗi người trong hội thoại một giọng**, nam và nữ rõ ràng.
  - Giáo viên chọn **nam hoặc nữ** cho từng người nói trong trang soạn hội thoại (chủ dự án chọn 17/12).
  - Admin chọn giọng nam và giọng nữ dùng chung. Người nói chưa được chọn thì xen kẽ nữ/nam theo thứ tự xuất hiện trong cả đoạn hội thoại.
- **Đọc đúng chữ nhiều âm khi đứng riêng** (好 hǎo/hào, 了 le/liǎo, 长 cháng/zhǎng): dùng pinyin có sẵn trong nội dung.
- **Trang "Giọng đọc" trong admin:** bật/tắt, chọn giọng, nghe thử, đặt giới hạn ký tự mỗi tháng, xem thống kê, tạo phần âm thanh còn thiếu.
- **Không bao giờ im lặng:** chưa có file hoặc tải lỗi thì app quay về giọng của máy như hiện nay.
- **Nghe được khi mất mạng** với những bài đã mở.

**Không làm (đợt này)**
- Giáo viên tự thu âm (phương án C). Thiết kế để sau này thêm được.
- ElevenLabs, nhân bản giọng giáo viên. Chỉ chừa chỗ cho nhà cung cấp khác.
- Xoá file cũ không còn dùng. Dung lượng rất nhỏ: khoảng 1.400 đoạn × 15 KB ≈ 20 MB.
- Học viên chọn giọng riêng cho mình.

**Tuyệt đối tránh**
- **Lộ khoá Azure:** khoá ra trình duyệt, vào mã nguồn hay vào bảng dữ liệu.
- **Tự động vượt hạn mức miễn phí** khi admin không biết.
- **Phát file sai nội dung:** file của câu cũ cho câu đã sửa.
- **Bài học chờ âm thanh mới chạy được**, hoặc im lặng vì thiếu file.
- **Đọc sai thanh điệu** vì ép pinyin vào cả câu, làm mất biến điệu như 你好 → ní hǎo (xem mục Đọc đúng chữ nhiều âm).

## Cách làm đã chọn

**Tạo khi đăng, phát file, có dự phòng.** Admin là người kích hoạt việc tạo âm thanh. App học viên chỉ đọc file công khai.

Đã cân nhắc và không chọn:
- **Tạo khi học viên bấm nghe:** lần đầu chậm, cần mạng, và hàm máy chủ phải chặn lạm dụng từ học viên.
- **Chỉ đổi giọng máy cho tốt hơn:** không giải quyết được iPhone, máy thiếu giọng và việc tô chữ.

## Thiết kế

### 1. Mã của mỗi đoạn âm thanh (không cần danh sách file)

Mỗi đoạn được đặt tên bằng **mã băm** của: `nhà cung cấp | giọng | tốc độ | ngôn ngữ | nội dung đọc (kể cả pinyin ép nếu có) | phiên bản cách tạo`.
- **File:** `tts-audio/<mã>.mp3`, kèm `tts-audio/<mã>.json` chứa thời lượng và mốc thời gian từng chữ.
- **App và admin tự tính cùng một mã** bằng code dùng chung trong `src/`. Vì vậy:
  - sửa một câu thì mã đổi: không bao giờ phát nhầm file cũ;
  - đổi giọng thì mọi mã đổi: tạo lại toàn bộ, admin được báo trước số ký tự;
  - không cần bảng ghi file nào thuộc bài nào.

### 2. Cấu hình (migration mới)

**Bảng `public.tts_settings`**: một dòng duy nhất, theo kiểu `ai_settings`.
- `enabled boolean default false`
- `provider text default 'azure'`, kiểm tra thuộc `('azure')`
- `region text`, ví dụ `southeastasia`
- **Không có cột khoá.** Khoá Azure do admin nhập trên trang Giọng đọc (chủ dự án chọn 17/12), lưu mã hoá trong **Supabase Vault** dưới tên `tts_azure_key`:
  - Hàm `set_tts_key(p_key text)` (security definer, chỉ admin) tạo hoặc thay bí mật trong Vault. Truyền `null` để xoá.
  - Hàm `tts_key_status()` (chỉ admin) trả về có khoá hay chưa, 4 ký tự cuối và ngày đặt. **Không bao giờ trả khoá.**
  - Chỉ hàm máy chủ `tts`, chạy bằng service role, đọc được khoá đã giải mã (`vault.decrypted_secrets`).
- `voice_zh text`: giọng tiếng Trung đọc từ, câu và ví dụ.
- `voice_dialogue_female text`, `voice_dialogue_male text`: giọng nữ và giọng nam cho hội thoại.
- `voice_vi text`: giọng tiếng Việt cho lời giảng.
- `slow_rate numeric default 0.7`: tốc độ đọc chậm, tạo riêng cho tiếng Trung.
- `monthly_char_limit int default 450000`: dừng trước khi chạm 500.000 ký tự miễn phí.
- `version int`: tăng mỗi lần đổi giọng hoặc tốc độ, để app biết cấu hình mới.

**Quyền:**
- Admin đọc và sửa toàn bộ bảng.
- Học viên chỉ đọc được phần công khai qua view `tts_public`: `enabled`, `provider`, các giọng, `slow_rate`, `version`. Không có `region`; khoá thì nằm trong Vault, không nằm trong bảng.

**Bảng `public.tts_usage(month date, chars int)`**:
- Đếm số ký tự **theo cách Azure tính tiền**, cộng bằng một hàm chạy một lệnh duy nhất như `record_ai_call`.
- Người đọc độc lập nhớ rằng Azure tính mỗi chữ Hán là 2 ký tự; bước 0 sẽ kiểm tra. Nếu đúng, toàn bộ nội dung hiện tại khoảng 45.000 ký tự tính tiền thay vì 36.500.
- **Giữ chỗ trước khi gọi:** cộng số ký tự trước khi gửi và trừ lại nếu gọi lỗi. Nhờ vậy hai tab admin chạy cùng lúc cũng không vượt giới hạn.
- Chỉ service role ghi được.

**Kho file `tts-audio`:** công khai để đọc, chỉ service role ghi, chỉ nhận `audio/mpeg` và `application/json`.

### 3. Hàm máy chủ `tts` (Edge Function mới, chỉ admin gọi được)

Có ba thao tác:
- **`voices`:** lấy danh sách giọng `zh-CN` và `vi-VN` từ Azure, cho admin chọn. Đây cũng là nút **Kiểm tra khoá**: báo rõ khoá sai, sai region hoặc hết hạn mức.
- **`preview`:** đọc thử một câu ngắn, trả âm thanh về luôn, không lưu. Có tính vào số ký tự đã dùng.
- **`generate`:** nhận tối đa 50 đoạn, mỗi đoạn gồm `{lang, text, voice, rate, phonemes?}`.
  1. Tính mã của từng đoạn.
  2. Bỏ qua đoạn đã có file.
  3. Nếu số ký tự đã dùng trong tháng cộng phần sắp gửi vượt `monthly_char_limit`: dừng, báo `monthly_limit`.
  4. Với mỗi đoạn còn lại: tạo SSML, gọi Azure, lưu file mp3 và json, cộng số ký tự.
  5. Trả về số đoạn đã tạo, số đoạn bỏ qua và số ký tự đã dùng.

**Bảo mật và giới hạn:**
- Khoá chỉ gửi tới máy chủ Azure của đúng region đã cấu hình, theo cách `ALLOWED_PROVIDER_HOSTS` đang làm, và không đi theo chuyển hướng.
- Gọi Azure từng đoạn một, có giãn cách, để không vượt giới hạn tốc độ của gói miễn phí.

**Mốc thời gian từng chữ:** cần kiểm chứng ở bước 0. API đọc thường của Azure (REST) không trả mốc từng chữ; mốc này có qua Speech SDK hoặc API tạo hàng loạt (batch synthesis). Chọn một trong hai sau bước 0.
- Nếu không lấy được, file json chỉ có thời lượng. App sẽ ước lượng như hiện nay nhưng chính xác hơn, vì biết chính xác độ dài đoạn.

### 4. Đọc đúng chữ nhiều âm

- **Chỉ ép với chữ đơn có nhiều cách đọc** (好, 了, 长, 还, 行, 重, 得, 都, 乐, 差…): dùng `<phoneme>` của SSML.
  - Pinyin lấy từ mục từ điển mà nơi gọi đã có (`item.entry.pinyin`). Vì vậy `speak`, `speakMixed` và `SpeakButton` nhận thêm tham số `pinyin` không bắt buộc. Những nơi đọc một mục từ sẽ truyền vào, khoảng 10 chỗ.
  - Pinyin chỉ được tính vào mã khi thật sự ép, nên app và admin luôn ra cùng mã.
- **Từ ghép, câu và hội thoại:** **không ép.** Pinyin lưu trong dữ liệu là thanh gốc (一起 lưu "yī qǐ", đọc là yì qǐ), nên ép sẽ làm mất biến điệu. Azure tự xử lý biến điệu; bước 0 sẽ kiểm tra điều này.
- **Admin nghe lại** các đoạn trong trang duyệt bài. Đoạn nào Azure đọc sai, giáo viên ghi cách đọc đúng cho riêng đoạn đó; app lưu vào nội dung bài (`ttsOverrides`) và tạo lại. Phần này làm ở đợt 3.

### 5. Trang "Giọng đọc" trong admin (`Cấu hình AI › Giọng đọc`, `/ai/voice`, chỉ admin)

```
Giọng đọc                                   [Bật] ●
Nhà cung cấp  Azure       Region  [Southeast Asia ▾]
Khoá Azure    Đã có khoá · …a1b2 (đặt 17/12)   [Thay khoá] [Xoá khoá] [Kiểm tra khoá]

Giọng tiếng Trung     [Xiaoxiao (nữ) ▾]   [▶ Nghe thử]
Giọng hội thoại nữ    [Xiaoxiao ▾]   Giọng hội thoại nam  [Yunxi ▾]
Giọng tiếng Việt      [HoaiMy (nữ) ▾]     [▶ Nghe thử]
Tốc độ đọc chậm       [0.7]
Giới hạn mỗi tháng    [450.000] ký tự

Tháng này: 36.512 / 450.000 ký tự
Nội dung đã đăng: 1.380 / 1.393 đoạn có âm thanh
[ Tạo âm thanh còn thiếu (13 đoạn · ~420 ký tự) ]
```

- **Đổi giọng hoặc tốc độ:** hộp xác nhận báo số đoạn và số ký tự cần tạo lại.
- **Tạo lại chạy theo từng đợt 50 đoạn**, có thanh tiến độ, như nút "AI hoàn thiện nội dung". Rời trang thì dừng; lần sau bấm tiếp, đoạn đã có thì bỏ qua.
- **Sau khi đăng một bài:** trang duyệt tự tạo âm thanh cho bài đó, nếu tính năng đang bật.
- Nội dung phần này nằm trong `admin/src/text.ts` như các trang khác.

### 6. App học viên

- **Lấy cấu hình:** đọc `tts_public` khi mở app, lưu lại trên máy như cách đang làm với âm báo.
- **Lớp phát âm thanh:** đặt trong `features/speech`, ngay dưới `speak`, `speakLines`, `speakMixed`. Mọi nơi đang gọi các hàm này tự dùng được mà không phải sửa.
  - **Có file:** phát bằng một thẻ `<audio>` dùng chung cho cả app. Các sự kiện `onLine`, `onBoundary`, `onEnd` lấy từ file json.
  - **Không có file, tải lỗi hoặc tính năng tắt:** dùng giọng máy như hiện nay.
  - Một bài đọc có thể trộn đoạn có file và đoạn đọc bằng máy.
- **Dừng, cắt ngang, đọc tiếp:** giữ đúng như bây giờ (`stopSpeaking`, ưu tiên lời mới nhất).
- **iPhone:** thẻ `<audio>` dùng chung được mở khoá ở cú chạm đầu tiên, giống cách mở khoá giọng đọc ở PR #32.
- **Mất mạng:**
  - File đã nghe được lưu vào bộ nhớ đệm `tts-1` (Cache API), tương tự cách đang lưu âm báo.
  - Khi mở một bài học, app tải sẵn các đoạn của bài đó ở phía sau.
- **Tô chữ chạy:** có mốc thời gian thì dùng mốc thật. Phần ước lượng trong `speech.ts` chỉ còn dùng cho giọng máy.

### 7. Chia việc

0. **Thử nghiệm (1 ngày), chạy qua trang Giọng đọc của bước 1** vì khoá được nhập trên admin. Vì vậy bước 1 làm trước, bước 0 dùng nút Nghe thử và một trang tạm để nghe so sánh:
   - Lấy 30–40 mục khó từ khoá học: chữ lẻ, chữ nhiều âm, 一 và 不 biến thanh, thanh nhẹ, câu hội thoại.
   - Nghe thử các giọng `zh-CN` và `vi-VN`.
   - Kiểm tra `<phoneme>` với pinyin.
   - Xác định cách lấy mốc thời gian từng chữ trên gói F0.
   - Kết quả: một trang so sánh cho giáo viên nghe; chốt giọng và cách gọi Azure.
1. **Cấu hình và trang admin:**
   - migration, view, bucket;
   - hàm `tts` (`voices`, `preview`);
   - trang "Giọng đọc";
   - ô chọn nam/nữ cho từng người nói trong trang soạn hội thoại, lưu ở `speakers: { [tên]: 'female' | 'male' }` của nội dung hội thoại. Dữ liệu cũ không có trường này vẫn hợp lệ.
2. **Tạo âm thanh:** `generate`, code dùng chung để liệt kê đoạn của từng loại nội dung và tính mã, nút tạo phần còn thiếu, tự tạo sau khi đăng.
3. **Phát trong app:** lớp phát âm thanh, dự phòng giọng máy, mở khoá iPhone, mốc thời gian, lưu cho lúc mất mạng.
4. **Sửa cách đọc từng đoạn** trong trang duyệt bài (`ttsOverrides`).

Mỗi bước là một PR riêng. Hai bước 1 và 2 chưa thay đổi gì với học viên.

## Ràng buộc

- **Migration không tự chạy khi deploy:** sau khi merge phải chạy `npx supabase db push --remote`.
- **Hàm máy chủ mới phải deploy:** `npx supabase functions deploy tts`.
- **Khoá Azure do admin nhập trên trang Giọng đọc.** Ô nhập là ô mật khẩu, không tự điền, và được xoá trắng sau khi lưu. Không gửi khoá qua chat.
- **Mọi chữ hiện cho người dùng:** nằm trong `vi.ts`/`en.ts` (app) và `admin/src/text.ts` (admin).
- **Test:** chạy không có Azure; giả lập `fetch` và thẻ `<audio>`.
- **Dữ liệu và tiến độ học** của học viên không đổi.

## Để người làm tự quyết

- Gọi Azure bằng REST, batch synthesis hay Speech SDK: chốt sau bước 0.
- Định dạng mp3 cụ thể. Gợi ý `audio-24khz-48kbitrate-mono-mp3`: nhỏ và iPhone phát được.
- Hàm băm cụ thể. Gợi ý SHA-256 lấy 24 ký tự đầu, có sẵn trên cả trình duyệt và Deno.
- Thời gian giãn cách giữa các lần gọi Azure.

## Đã chốt (17/12)

1. **Giọng theo nhân vật:** giáo viên chọn nam hoặc nữ cho từng người nói (mục Mục tiêu và bước 1).
2. **Gói Azure:** chấp nhận gói trả tiền (S0) nếu mốc thời gian từng chữ cần đến nó.
   - Khi đó giới hạn `monthly_char_limit` là chốt chặn duy nhất, nên phải giữ chỗ ký tự trước khi gọi (mục 2).
   - Bài thử dùng gói F0 trước.

Việc sửa cách đọc ở bước 4 sẽ đi qua quy trình nháp → duyệt → đăng như mọi chỉnh sửa khác.
