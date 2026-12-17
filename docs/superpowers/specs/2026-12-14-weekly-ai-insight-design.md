# Nhận xét học tập hằng tuần bằng AI

Ngày: 2026-12-14 · Trạng thái: đã duyệt (14/12) · Việc trước: `2026-12-14-adaptive-review-design.md`

## Vì sao

Chủ dự án muốn AI đưa ra gợi ý ôn tập phù hợp năng lực và cá nhân hoá việc học (14/12). Việc này được chia làm ba phần:
1. **Ôn theo điểm yếu bằng quy tắc:** đã xong.
2. **Nhận xét hằng tuần bằng AI:** tài liệu này.
3. **AI tạo bài ôn:** để sau.

**Chủ dự án chốt:**
- Học viên **và giáo viên của lớp** đều xem được nhận xét.
- Chọn cách A: **app học viên tự tính số liệu, máy chủ gọi AI rồi lưu nhận xét**.

## Mục tiêu, không làm, tuyệt đối tránh

**Mục tiêu**
- **Thẻ "Nhận xét tuần này" ở trang chủ:**
  - 2–3 câu do AI viết, dựa trên số liệu học trong tuần;
  - tối đa 2 nút gợi ý, mỗi nút mở một phiên **đã có sẵn** trong app.
- **Mỗi học viên tối đa một nhận xét mỗi tuần**, tạo khi học viên mở trang chủ lần đầu trong tuần (nếu đủ điều kiện).
- **Giáo viên** thấy nhận xét gần nhất của từng học viên trong bảng tiến độ của lớp.
- **Admin bật hoặc tắt** tính năng trong trang AI.

**Không làm**
- Trò chuyện với AI.
- AI tạo bài tập. Đó là việc 3.
- Tự động tạo nhận xét cho mọi học viên theo lịch.
- Học viên bấm để tạo lại nhận xét.
- Gửi email hay thông báo.
- Lịch sử nhiều tuần: chỉ hiện tuần gần nhất. Các dòng cũ vẫn được giữ trong bảng.

**Tuyệt đối tránh**
- Gửi tên, email hay mã người dùng cho nhà cung cấp AI.
- AI gợi ý một nút dẫn tới phiên không tồn tại, hoặc nhận xét nói tới số liệu không có trong dữ liệu gửi đi.
- Tốn lượt gọi AI cho người không học trong tuần.
- Giáo viên đọc được nhận xét của học viên không thuộc lớp mình, hoặc học viên đọc được nhận xét của người khác.
- Trang chủ chậm đi hoặc báo lỗi vì AI. Nếu có lỗi thì thẻ chỉ đơn giản là không hiện.

## Cách làm đã chọn: A (chủ dự án chọn 14/12)

- App tính bản tóm tắt bằng code sẵn có, gồm `summarizeSkills`, `getDifficultItems`, `getWritingMistakeIds`, tiến độ khoá và `activity`. App gửi bản tóm tắt lên hàm máy chủ mới **`learner-insight`**.
- Hàm `learner-insight` gọi nhà cung cấp AI đang bật, kiểm tra kết quả trả về, rồi lưu vào bảng **`learner_insights`**.
- **Đổi lại:** học viên có thể sửa số liệu gửi lên. Như vậy chỉ làm sai nhận xét của chính họ, chấp nhận được.

**Đã cân nhắc và không chọn:**
- **B. Máy chủ tự đọc `user_data` rồi tính.** Phải viết lại phần tính toán cho Deno, và hai bản code dễ lệch nhau.
- **Chạy tự động cho mọi học viên mỗi tuần.** Tốn tiền cho cả người không học.

## Dữ liệu (migration mới)

**Bảng `public.learner_insights`**
- `user_id uuid not null references auth.users on delete cascade`
- `week date not null`: ngày thứ Hai của tuần, theo giờ `Asia/Ho_Chi_Minh`, **do máy chủ tính**. *(Mình tự quyết: trung tâm ở Việt Nam.)*
- `text text not null`: tối đa 600 ký tự.
- `actions text[] not null default '{}'`: tối đa 2 mã, mỗi mã thuộc danh sách hợp lệ bên dưới.
- `created_at timestamptz not null default now()`
- Khoá chính `(user_id, week)`.

**Quyền (RLS):**
- Học viên chỉ đọc được dòng của mình.
- Không ai ghi trực tiếp vào bảng: chỉ hàm máy chủ ghi, bằng service role.
- Giáo viên đọc qua `class_progress`, xem bên dưới.

**`ai_settings`** thêm cột `learner_insights boolean not null default false`. Mặc định **tắt**, admin bật trong trang AI. *(Mình tự quyết: tính năng có tốn tiền thì nên để admin chủ động bật.)*

**`class_progress(p_class)`** trả thêm hai cột `insight_text text` và `insight_week date`, lấy từ dòng mới nhất của mỗi thành viên.
- Kiểu trả về thay đổi, nên migration phải `drop function` rồi `create function` lại. `create or replace` không đổi được kiểu trả về. Sau đó cấp lại quyền `grant`/`revoke` như cũ.
- Mọi kiểm tra quyền giữ nguyên.
- **Chỉ lấy nhận xét tạo sau khi học viên vào lớp** (`created_at ≥ class_members.created_at`), để giáo viên lớp mới không đọc được nhận xét viết trước khi học viên vào lớp. *(Mình tự quyết, sau bước đọc thử.)*
- Admin app (`admin/src/classes/classesApi.ts`) đọc thêm hai cột này.

## Bản tóm tắt app gửi lên

```json
{
  "language": "vi",
  "daysActive": 4,
  "answers": 86,
  "skills": [{ "skill": "tones", "accuracy": 0.55, "answers": 40 }],
  "weakWords": [{ "hanzi": "好", "pinyin": "hǎo", "meaning": "tốt", "wrong": 5 }],
  "writingMistakes": ["学", "师"],
  "course": { "title": "Tiếng Trung sơ cấp 1", "done": 3, "total": 12, "next": "Bài 4 · Gia đình" },
  "actions": ["quick_review", "difficult", "writing_mistakes", "next_lesson"]
}
```

- **`daysActive`, `answers`:** tính trong 7 ngày gần nhất, từ `progress.activity`.
- **`skills`:** chỉ gồm các kỹ năng nhận biết có đủ `MIN_SKILL_ANSWERS` câu. Số liệu tính trên **toàn bộ lịch sử**, vì app không lưu kỹ năng theo từng ngày. Prompt phải nói rõ đây là "từ trước tới nay", còn `daysActive` và `answers` là "7 ngày qua". *(Mình tự quyết.)*
- **`weakWords`:** tối đa 10 từ, lấy từ `getDifficultItems`.
- **`writingMistakes`:** tối đa 10 chữ.
- **`course`:** khoá đang học (`activeCourseSlug`). Không có khoá nào thì bỏ trường này.
- **`actions`:** những nút **dùng được lúc này** cho học viên này. Ví dụ không có chữ viết sai thì không có `writing_mistakes`.
- **Mã nút và đường dẫn tương ứng:**
  - `quick_review` → `/study/practice?focus=review`
  - `difficult` → `/study/practice?focus=difficult`
  - `writing_mistakes` → `/study/practice?focus=writing-mistakes`
  - `next_lesson` → trang danh sách phần của bài tiếp theo
- **Điều kiện gọi:** chỉ gọi khi `answers ≥ 10` trong 7 ngày qua. Học viên không học thì không gọi AI.

## Hàm máy chủ `learner-insight`

- **Người gọi:** người dùng đã đăng nhập, ở bất kỳ vai trò nào.
- **Kiểm tra trước khi gọi AI:**
  - `ai_settings.learner_insights` đang tắt thì trả `409 disabled`;
  - tuần này đã có dòng thì trả lại dòng đó, **không gọi AI**;
  - thân yêu cầu là `{ "peek": true }` (chỉ hỏi, không gọi AI) mà tuần này chưa có dòng thì trả `200 { "none": true }`;
  - bản tóm tắt sai cấu trúc, hoặc vượt giới hạn kích thước hay số phần tử ở trên, thì trả `400`.
- **Gọi nhà cung cấp AI** đang bật.
  - `buildChatRequest` và `parseChatReply` trong `ai-fill/provider.ts` gắn với việc dịch nghĩa, nên không dùng lại được.
  - **Phần dùng chung** chuyển vào `supabase/functions/_shared/`, thư mục Supabase hỗ trợ cho code dùng chung giữa các hàm. Phần đó gồm: tìm nhà cung cấp đang bật, kiểm tra tên secret của khoá, gọi API có giới hạn 60 giây và thử lại không kèm `response_format` khi bị lỗi 400, `providerExtras`, `extractJson`.
  - `ai-fill` chuyển sang import từ `_shared/`, hành vi giữ nguyên, và test của `ai-fill` vẫn phải qua.
  - `learner-insight` viết riêng phần dựng prompt và đọc kết quả. *(Mình tự quyết, sau bước đọc thử.)*
  - **Prompt tiếng Việt** (hoặc tiếng Anh nếu `language: "en"`) yêu cầu trả về JSON `{ "text": "...", "actions": ["..."] }`:
    - 2–3 câu, dưới 600 ký tự, giọng khích lệ, cụ thể;
    - chỉ nói về số liệu có trong bản tóm tắt;
    - chọn tối đa 2 mã nút, và chỉ lấy trong `actions` đã gửi.
- **Kiểm tra kết quả AI:**
  - `text` phải có và dài 1–600 ký tự;
  - `actions` bị lọc, chỉ giữ các mã có trong danh sách đã gửi, tối đa 2.
  - Sai cấu trúc thì trả `502` và không lưu gì.
- **Lưu** bằng `insert … on conflict do nothing`, rồi trả về dòng đang có. Hai lần gọi cùng lúc cũng chỉ tốn tối đa hai lượt AI, và chỉ lưu một dòng.
- **Không ghi vào `ai_usage`:** việc này đã được giới hạn một lần mỗi tuần, và không được ăn vào hạn mức hằng ngày của giáo viên. *(Mình tự quyết.)*

## App học viên

- **Thẻ "Nhận xét tuần này"** ở trang chủ, đặt dưới phần Hôm nay. Chỉ hiện khi đã đăng nhập, đang có mạng, và có nhận xét của tuần này.
  - App vẫn dùng được khi không có tài khoản, hoặc khi không cấu hình Supabase. Khi đó thẻ không hiện và app không gọi gì.
  - Gọi hàm bằng `client.functions.invoke`. Phiên đăng nhập lấy từ phần tài khoản sẵn có. Hiện app chưa có chỗ nào gọi hàm máy chủ, đây là chỗ đầu tiên.
  - **Tuần:** máy chủ tính theo giờ Việt Nam, còn app tính 7 ngày theo giờ trên máy. Học viên ở nước khác có thể lệch một ngày ở ranh giới tuần. Chấp nhận được. *(Mình tự quyết.)*
- **Khi mở trang chủ:**
  1. Luôn lấy nhận xét **qua hàm** `learner-insight` (không đọc bảng trực tiếp), mỗi lần mở trang chủ gọi tối đa một lần. Nhờ vậy admin tắt tính năng thì thẻ ẩn ngay (`409`).
  2. Đủ điều kiện gọi và hôm nay chưa thử hỏng thì gửi bản tóm tắt: hàm trả dòng tuần này nếu có, chưa có thì gọi AI. Ngược lại gửi `{ "peek": true }`: hàm chỉ trả dòng đã lưu, không gọi AI.
  3. Đang chờ thì **không** hiện gì. Chỉ hiện thẻ khi hàm trả về một dòng.
  4. Lỗi, hoặc tính năng đang tắt, cũng không hiện gì. **Mỗi học viên chỉ thử gọi AI hỏng một lần mỗi ngày:** lỗi `5xx` (vd. `502 provider_error`) hoặc lỗi mạng thì app lưu `hanzivocab.insightAttempt.<userId>` = ngày hôm nay (giờ trên máy), và tới hết ngày chỉ gửi `peek`. Lỗi `4xx` (tắt, chưa có nhà cung cấp) không gọi AI nên không đánh dấu.
- **Cuối thẻ có dòng nhỏ:** "Do AI viết từ số liệu học của bạn. Giáo viên lớp bạn cũng xem được."
  - Vế sau chỉ hiện khi học viên là **thành viên (`status = 'member'`) của ít nhất một lớp**, kể cả lớp đã lưu trữ (giáo viên vẫn xem được tiến độ của lớp đã lưu trữ). Dùng `useMyClasses()`.
- **Nút gợi ý** dùng nhãn cố định trong app, theo mã nút. AI chỉ chọn nút, không viết nhãn.

## Admin

- **Trang AI:** thêm công tắc "Nhận xét học tập hằng tuần cho học viên". Bên dưới ghi rõ là mỗi học viên có học trong tuần tốn tối đa một lượt AI mỗi tuần.
- **Bảng tiến độ lớp** (`ClassProgress` trong admin app):
  - thêm cột "Nhận xét AI", hiện câu đầu của nhận xét;
  - bấm vào thì mở rộng, kèm "tuần <ngày>";
  - học viên chưa có nhận xét thì hiện "—".

## Chữ hiển thị

Tiếng Việt, kèm tiếng Anh cho app học viên.

**App học viên**
- `insight.title`: "Nhận xét tuần này"
- `insight.disclaimer`: "Do AI viết từ số liệu học của bạn."
- `insight.disclaimerClass`: "Do AI viết từ số liệu học của bạn. Giáo viên lớp bạn cũng xem được."
- `insight.action.quick_review`: "Ôn nhanh"
- `insight.action.difficult`: "Ôn từ khó"
- `insight.action.writing_mistakes`: "Viết lại chữ sai"
- `insight.action.next_lesson`: "Học bài tiếp"

**Admin**
- công tắc: "Nhận xét học tập hằng tuần cho học viên"
- cột: "Nhận xét AI"

## Kiểm tra

- **pgTAP:**
  - học viên đọc được dòng của mình, không đọc được dòng của người khác;
  - không ai ghi trực tiếp được;
  - `class_progress` trả nhận xét cho giáo viên của lớp, và vẫn trả `42501` cho người ngoài lớp.
- **Test hàm máy chủ** (Deno, theo kiểu `ai-fill`):
  - kiểm tra bản tóm tắt;
  - dựng prompt;
  - kiểm tra kết quả AI: lọc mã nút lạ, cắt còn 2 nút, từ chối `text` rỗng.
- **Test app:**
  - dựng bản tóm tắt: lọc theo 7 ngày, chỉ lấy nút dùng được, ngưỡng 10 câu;
  - thẻ: hiện, ẩn khi lỗi, nút đúng đường dẫn.
- **Test admin:** công tắc, và cột trong bảng tiến độ.

## Để người làm tự quyết

- Đặt hàm mới ở thư mục riêng `supabase/functions/learner-insight/` hay import chung code nhà cung cấp từ `ai-fill`. Ưu tiên import đường dẫn tương đối, nếu Supabase CLI đóng gói được.
- ~~Cách đọc nhận xét tuần này: query bảng trực tiếp hay để hàm trả về luôn.~~ Đã chốt: luôn qua hàm (chế độ `peek`).
- Câu chữ cụ thể của prompt.

## Bổ sung 17/12: hiện ngay trên trang chủ

Trước đây mỗi lần mở trang chủ, thẻ phải chờ đăng nhập, nội dung khoá và hàm máy chủ rồi mới hiện, đẩy phần dưới xuống.
- Nhận xét được lưu trên máy (`hanzivocab.insight`, kèm mã người dùng và tuần) và hiện ngay. App vẫn hỏi lại máy chủ ở phía sau.
- Chưa có nhận xét của tuần mà đủ điều kiện: hiện khung chờ để giữ chỗ. Không hiện khung nếu lần trước máy chủ báo tính năng đang tắt.
- Mất mạng thì giữ nhận xét đã lưu. Tính năng bị tắt, hoặc máy chủ không còn nhận xét, thì xoá.
- Đăng xuất hoặc hết phiên thì xoá khỏi máy. Không bao giờ hiện nhận xét của tài khoản khác.
