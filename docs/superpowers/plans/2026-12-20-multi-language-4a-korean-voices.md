# Nhiều ngôn ngữ, bước 4a: giọng cloud cho tiếng Hàn — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:**
- Admin chọn được ba giọng cloud cho tiếng Hàn: giọng chính, giọng nữ và giọng nam cho hội thoại.
- Trang Giọng đọc tạo sẵn audio cho khóa tiếng Hàn.
- Học viên nghe tiếng Hàn từ file audio đó. Khi chưa có file thì nghe bằng giọng của máy, như hiện nay.

**Architecture:**
- **Không thêm vai giọng mới.** Một clip có `lang: 'ko'` dùng bộ giọng tiếng Hàn: vai `zh` (giọng chính) → `voice_ko`, `female` → `voice_ko_dialogue_female`, `male` → `voice_ko_dialogue_male`.
- **Tên file không đổi cách tính.** Khóa tên file đã gồm `lang`, nên file tiếng Trung đã tạo vẫn dùng được.
- **Nhận diện tiếng Hàn theo chữ.** Mọi chỗ dựng clip từ chữ (từ, câu, ô xếp câu, hội thoại, lời giảng) gắn `lang` theo chữ: có Hangul là `ko`.

**Tech Stack:** Postgres migration (Supabase), Deno edge function `tts`, React admin và app học viên, Vitest, pgTAP.

**Spec:** `docs/superpowers/specs/2026-12-20-multi-language-design.md` (phần "Hàm server (Supabase functions)", mục `tts`).

**Triển khai lên project thật (không phải việc của plan, cần chủ dự án cho phép):**
- CI không chạy migration và không deploy function.
- Sau khi merge, phải chạy `supabase db push` (migration mới) và `supabase functions deploy tts` lên project `xrsmarlsnlsdypqoegqz`.
- Phải chạy migration trước khi app mới đọc các cột `voice_ko*`.

## Global Constraints
- File audio tiếng Trung đã tạo vẫn dùng được, tức là `clipKey` của clip `lang: 'zh'` không đổi. `KEY_VERSION` giữ nguyên.
- Tiếng Trung không đổi hành vi. Test cũ chỉ được sửa khi plan nêu rõ.
- `npm run check`, `npm run build` và `npm run build:admin` đều xanh.
- Migration chỉ thêm cột và thay view/trigger, không xóa dữ liệu.
- Không thêm dependency.

## Review Focus
1. **Clip tiếng Trung giữ đúng tên file cũ**, nếu không học viên sẽ mất toàn bộ audio đã tạo. Test ở Task 1 dùng một key tiếng Trung tính trước khi sửa.
2. **Clip tiếng Hàn khi chưa chọn giọng tiếng Hàn:** `clipKey` trả `null`. Trang Giọng đọc đếm clip này vào nhóm "chưa có giọng", và học viên nghe bằng giọng máy, không im lặng. Test ở Task 1 và Task 3.
3. **Đổi giọng tiếng Hàn làm tăng `version`**, để app học viên biết cấu hình đã đổi. Test pgTAP ở Task 2.
4. **Học viên không có file audio tiếng Hàn (đã có giọng nhưng chưa tạo file):** nghe bằng giọng máy, như khi thiếu file tiếng Trung. Test ở Task 3.
5. **Lời giảng tiếng Việt có chèn tiếng Hàn:** phần tiếng Hàn đọc bằng giọng tiếng Hàn, phần tiếng Việt bằng giọng tiếng Việt. Test ở Task 3.

---

### Task 1: Clip và giọng theo ngôn ngữ (dùng chung admin, function, app)

**Files:**
- Modify: `supabase/functions/tts/clipKey.ts`:
  - `Clip.lang` thành `'zh' | 'vi' | 'ko'`;
  - `VoiceSettings` có thêm `voice_ko`, `voice_ko_dialogue_female`, `voice_ko_dialogue_male` (kiểu `string | null`);
  - `voiceFor(settings, role, lang = 'zh')`;
  - `clipKey` gọi `voiceFor(settings, clip.role, clip.lang)`;
  - `parseClips` nhận `ko`;
  - `overrideId(lang: 'zh' | 'vi' | 'ko', text)`.
- Modify: `supabase/functions/tts/providers.ts`:
  - `Voice.lang` có thêm `'ko'`;
  - danh sách giọng Azure nhận `ko-KR`;
  - `synthesizeRequest` dùng locale `ko-KR` cho `ko`;
  - yêu cầu nghe thử nhận `lang: 'ko'`;
  - model ElevenLabs có cờ `ko` (danh sách ngôn ngữ có `ko`).
- Modify: `supabase/functions/tts/index.ts`: gọi `voiceFor` có truyền `clip.lang`, và đọc thêm các cột `voice_ko*`.
- Test: `supabase/functions/tts/clipKey.test.ts`, `supabase/functions/tts/providers.test.ts`

**Interfaces:**
- Produces: `voiceFor(settings: VoiceSettings, role: ClipRole, lang?: Clip['lang']): string | null`. Khi `lang === 'ko'`: vai `zh` → `voice_ko`, `female` → `voice_ko_dialogue_female`, `male` → `voice_ko_dialogue_male`, `vi` → `voice_vi`.

- [ ] **Step 1: Write the failing tests.**
  - Trước khi sửa code, chạy `clipKey` cho một clip tiếng Trung với cấu hình mẫu và ghi lại chuỗi kết quả. Test so sánh với hằng số đó.
  - `voiceFor(s, 'male', 'ko')` là `s.voice_ko_dialogue_male`; `voiceFor(s, 'male')` là `s.voice_dialogue_male`.
  - `clipKey` của clip tiếng Hàn khi `voice_ko: null` là `null`.
  - `parseClips([{ lang: 'ko', text: '사과', role: 'zh', slow: false }])` có độ dài 1.
  - `synthesizeRequest` với Azure và `lang: 'ko'` cho ra body chứa `xml:lang="ko-KR"`.
  - Danh sách giọng Azure có một giọng `ko-KR` thì giọng đó có `lang: 'ko'`.
- [ ] **Step 2: Run** `npx vitest run supabase/functions/tts`. Expected: FAIL.
- [ ] **Step 3: Implement** theo phần Files.
- [ ] **Step 4: Run** `npm run check`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(tts): Korean voices for Korean clips`

### Task 2: Cột giọng tiếng Hàn trong database và trang Giọng đọc

**Files:**
- Create: `supabase/migrations/20261225000001_tts_korean_voices.sql`:
  - thêm ba cột `voice_ko`, `voice_ko_dialogue_female`, `voice_ko_dialogue_male` (kiểu `text`, null được) vào `tts_settings`;
  - thay `tts_settings_touch` để tăng `version` khi cả ba cột này đổi;
  - tạo lại view `tts_public` có thêm ba cột, và giữ quyền `select` cho `anon` và `authenticated`.
- Create: `supabase/tests/tts_korean_voices.test.sql` (pgTAP):
  - view `tts_public` có cột `voice_ko`;
  - cập nhật `voice_ko` làm `version` tăng 1;
  - `anon` đọc được `tts_public.voice_ko`.
- Modify: `admin/src/ai/ttsApi.ts`: đọc và ghi ba cột mới (`COLUMNS` và kiểu dữ liệu).
- Modify: `admin/src/ai/AiVoicePage.tsx` và `admin/src/text.ts`:
  - thêm ba ô chọn giọng tiếng Hàn, chỉ liệt kê giọng có `lang: 'ko'` hoặc `'any'`;
  - nút nghe thử đọc câu mẫu `안녕하세요`.
- Modify: `admin/src/ai/ttsAudio.ts`: bỏ chặn tiếng Hàn của bước 2, để khóa tiếng Hàn cũng có clip.
- Test: `admin/src/ai/AiVoicePage.test.tsx`, `admin/src/ai/ttsAudio.test.ts`

- [ ] **Step 1: Write the failing tests.**
  - Trang Giọng đọc:
    - có ô "Tiếng Hàn: từ, câu, ví dụ" liệt kê một giọng `ko-KR` và không liệt kê giọng `zh-CN`;
    - lưu cấu hình thì gửi `voice_ko`.
  - `publishedClips` của một khóa tiếng Hàn có câu `사과를 먹어요.`:
    - có clip `{ lang: 'ko', text: '사과', role: 'zh' }` cho từ vựng;
    - có clip `{ lang: 'ko', text: '사과를 먹어요.', role: 'zh' }` cho câu.
  - Khóa tiếng Trung cho đúng các clip như trước.
  - Sửa test cũ "reads Chinese courses, never Korean ones…" của bước 2 thành "reads Korean courses with Korean clips".
- [ ] **Step 2: Run** `npx vitest run admin/src/ai`. Expected: FAIL. Then run the database test with `npx supabase start` followed by `npx supabase test db`. Expected: FAIL (cột `voice_ko` chưa có). Nếu không chạy được Supabase local thì ghi vào ledger.
- [ ] **Step 3: Implement** theo phần Files. Riêng phần clip của khóa tiếng Hàn làm ở Task 3 (`courseClips`); ở đây chỉ bỏ chặn trong `ttsAudio.ts`.
- [ ] **Step 4: Run** `npm run check` and `npx supabase test db`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(admin): choose Korean voices`

### Task 3: Clip tiếng Hàn trong nội dung và giọng đọc ở app học viên

**Files:**
- Modify: `src/features/tts/clips.ts`:
  - `both(text, role)` gắn `lang` theo chữ;
  - `HAN` được thay bằng `STUDY_TEXT`;
  - `courseClips` thêm `lesson.vocab` (mỗi `text`);
  - lời giảng giữ lại đoạn `ko` với vai `zh`;
  - `speakerRole` giữ nguyên.
- Modify: `src/features/speech/clipPlayer.ts`: thêm `clipsOnFor(lang: Clip['lang']): boolean`. Hàm này đúng khi `clipsOn()` đúng và `voiceFor(settings, 'zh', lang) !== null`.
- Modify: `src/features/speech/speech.ts`:
  - `speak` tiếng Hàn: khi `clipsOnFor('ko')` thì đi đường clip (có giọng máy dự phòng), nếu không thì dùng giọng máy như hiện nay;
  - `speakLines` và `speakMixed` gắn `lang` theo chữ, và dùng clip khi `clipsOnFor` của ngôn ngữ đó đúng;
  - `canSpeak('ko')` là `clipsOnFor('ko')` hoặc máy có giọng tiếng Hàn.
- Test: `src/features/tts/clips.test.ts`, `src/features/speech/speech.korean.test.ts`

**Interfaces:**
- Consumes: `voiceFor(settings, role, lang)` (Task 1)
- Produces: `clipsOnFor(lang: 'zh' | 'vi' | 'ko'): boolean`

- [ ] **Step 1: Write the failing tests.**
  - `courseClips` của khóa tiếng Hàn gồm:
    - clip từ vựng `ko` cho 사과;
    - clip câu và các ô của câu;
    - clip hội thoại dùng vai `female` và `male` với `lang: 'ko'`;
    - đoạn lời giảng `ko`.
  - `courseClips` của khóa tiếng Trung vẫn giống hệt (so với một bản ghi lại trước khi sửa).
  - Speech, với clip bật và `voice_ko` đã đặt (mock `clipsOnFor`):
    - `speak('사과')` gọi `playLines` với clip `{ lang: 'ko', role: 'zh', text: '사과' }`;
    - với `voice_ko: null`: không gọi `playLines`, và đọc bằng giọng `ko-KR` của máy;
    - `canSpeak('ko')` đúng khi `clipsOnFor('ko')` đúng, kể cả khi máy không có giọng tiếng Hàn.
  - Sửa test của bước 3: "reads Korean with the device Korean voice, never a file" giờ chỉ đúng khi không có giọng tiếng Hàn trên cloud, nên đặt mock `clipsOnFor('ko')` là `false` cho các test cũ.
- [ ] **Step 2: Run** `npx vitest run src/features/tts src/features/speech`. Expected: FAIL.
- [ ] **Step 3: Implement** theo phần Files.
- [ ] **Step 4: Run** `npm run check && npm run build && npm run build:admin`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(learner): Korean from the cloud voice files`
