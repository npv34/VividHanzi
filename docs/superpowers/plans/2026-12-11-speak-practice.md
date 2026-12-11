# "Nói câu này" — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mỗi phần bài có tối đa một bước "Nói câu này", không chấm điểm. Người học nghe mẫu, ghi âm, nghe lại, và nếu trình duyệt hỗ trợ thì xem máy hiểu câu ra sao.

**Architecture:**
- Thêm loại bước `speak` trong `buildLessonSteps`. Bước chỉ có khi `deps.canRecord` là true.
- Phần ghi âm và nhận dạng tách thành hàm trong `src/features/speech/recorder.ts`, bọc API của trình duyệt.
- Màn hình là component `SpeakStep`.

**Tech Stack:** React 19, TypeScript, MediaRecorder và getUserMedia, Web Speech API (SpeechRecognition và speechSynthesis), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-11-speak-practice-design.md`

## Global Constraints

- Không thêm thư viện.
- Bản ghi âm không được lưu, không được gửi đi.
- Nút bấm tối thiểu 44 px.
- Chuỗi mới có trong `vi.ts` và `en.ts`.
- `npm run check` qua trước mỗi commit.

## Review Focus

- **Mic bị chặn hoặc không có mic:** hiện lời nhắn, "Tiếp tục" vẫn bấm được. Test ở Task 2.
- **Trình duyệt không có nhận dạng giọng nói:** không có nút "Máy có hiểu không?". Test ở Task 2.
- **Rời bước khi đang ghi:** dừng ghi, tắt mic, thu hồi URL của bản ghi. Người review kiểm tra phần dọn dẹp khi component bị gỡ.
- **Phần không có câu mẫu nào có chữ Hán:** không có bước `speak`. Test ở Task 1.
- **Bước `speak`** không có trong bài kiểm tra vượt bài và không tính vào điểm. Test ở Task 1.

---

### Task 1: Bước `speak` trong bài

**Files:**
- Modify: `src/features/lessons/steps.ts`, `src/features/lessons/LessonPlayer.tsx` (truyền `canRecord: canRecord()`)
- Test: `src/features/lessons/steps.test.ts`, `src/features/lessons/session.test.ts`

**Interfaces:**
- Produces:
  - `StepBody` có thêm `{ kind: 'speak'; sentence: LessonSentence }`.
  - `LessonStepDeps` có thêm `canRecord?: boolean`, mặc định false.
  - `canRecord(): boolean` export từ `src/features/speech/recorder.ts`. Hàm này tạo ở task này, nhưng chỉ cần kiểm tra có `MediaRecorder` và có `navigator.mediaDevices?.getUserMedia`.

- [ ] **Step 1: Viết test hỏng**
  - `run` nhận thêm `canRecord`. Với `canRecord` true: có đúng 1 bước `speak`, thuộc section `'sentences'`, câu là câu mẫu đầu tiên có chữ Hán.
  - Với `canRecord` false: không có bước `speak`.
  - Phần không có câu mẫu: không có bước `speak`.
  - `quizSteps` không có bước `speak`.
  - `session.test`: `answerStep` trên một bước `speak` đi tiếp mà không tính vào điểm.
- [ ] **Step 2: Chạy, thấy hỏng.**
- [ ] **Step 3: Viết code.**
  - Thêm bước `speak` với `RANK.writing` và section `'sentences'`, ngay sau bước tập viết.
  - `LessonStepView` cần nhánh `case 'speak'`. Ở task này cho tạm `return null`, kèm comment `shortcut:` ghi rằng Task 2 sẽ thay. Hoặc làm luôn ở Task 2, miễn là typecheck qua.
- [ ] **Step 4: Chạy test, chạy `npm run check`, rồi commit:** `Lessons: a speak step per part when the device can record`

### Task 2: Màn hình "Nói câu này"

**Files:**
- Modify: `src/features/speech/recorder.ts`
- Create: `src/features/lessons/components/SpeakStep.tsx`
- Modify: `src/features/lessons/components/LessonStepView.tsx`, `src/i18n/en.ts`, `src/i18n/vi.ts`
- Test: `src/features/lessons/components/SpeakStep.test.tsx`

**Interfaces:**
- Produces trong `recorder.ts`:
  - `startRecording(maxMs: number): Promise<{ stop(): Promise<Blob> }>`. Ném lỗi khi mic bị từ chối.
  - `canRecognize(): boolean`
  - `recognizeOnce(): Promise<string>`, với `lang` là `'zh-CN'`. Trả `''` khi không nghe thấy gì.
- Chuỗi i18n:
  - `lesson.speak.title`: 'Say this sentence' / 'Nói câu này'
  - `lesson.speak.record`: 'Record' / 'Ghi âm'
  - `lesson.speak.stop`: 'Stop' / 'Dừng'
  - `lesson.speak.playMine`: 'Play my voice' / 'Nghe giọng tôi'
  - `lesson.speak.compare`: 'Model, then me' / 'Mẫu rồi tôi'
  - `lesson.speak.check`: 'Does the machine understand?' / 'Máy có hiểu không?'
  - `lesson.speak.heard`: 'Machine heard: {text}' / 'Máy hiểu: {text}'
  - `lesson.speak.heardNothing`: 'The machine heard nothing.' / 'Máy không nghe thấy gì.'
  - `lesson.speak.noTones`: 'Tones are not graded. Your voice is sent to the browser's speech service.' / 'Không chấm thanh điệu. Giọng đọc được gửi tới dịch vụ nhận dạng của trình duyệt.'
  - `lesson.speak.micBlocked`: 'The microphone is blocked or missing. You can go on.' / 'Không dùng được mic. Bạn vẫn có thể học tiếp.'

- [ ] **Step 1: Viết test hỏng**
  - Mock module `recorder.ts` bằng `vi.mock`, mock `speak` và `speakLines` nếu cần. Các test:
    - Hiện câu (chữ Hán) và bản dịch. Bấm "Continue" thì gọi `onContinue`.
    - Bấm "Record" rồi "Stop" thì hiện nút "Play my voice". `URL.createObjectURL` được stub.
    - `startRecording` bị từ chối thì hiện lời nhắn mic bị chặn, và "Continue" vẫn bấm được.
    - `canRecognize` false thì không có nút "Does the machine understand?".
    - `canRecognize` true và `recognizeOnce` trả `'我喜欢喝茶'` thì hiện "Machine heard: 我喜欢喝茶", cùng dòng không chấm thanh điệu.
- [ ] **Step 2: Chạy, thấy hỏng.**
- [ ] **Step 3: Viết code**
  - Viết `recorder.ts` theo Interfaces: tự dừng ở `maxMs`, và dừng mọi track của mic khi `stop()`.
  - `SpeakStep({ sentence, onContinue })`:
    - Hiện câu như `SentenceOrderQuestion`: chữ Hán ghép từ `words`, pinyin ghép từ `words.pinyin` nếu có, bản dịch lấy bằng `pickLocalized`.
    - Có `SpeakButtons` cho giọng mẫu.
    - Phát bản ghi bằng `new Audio(url)`.
    - Nút "Mẫu rồi tôi" gọi `speakLines([...], onEnd)`, rồi phát bản ghi khi `onEnd`.
    - Khi gỡ component: dừng ghi nếu đang ghi, và `URL.revokeObjectURL`.
    - Giới hạn ghi `MAX_RECORD_MS = 15_000`.
- [ ] **Step 4: Chạy test, chạy `npm run check`, rồi commit:** `Lessons: the speak step — listen, record, compare, see what the machine heard`
