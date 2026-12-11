# Khối trong bài và Kiểm tra nhanh — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mỗi bước của bài mang nhãn khối, mỗi phần kết thúc bằng tối đa 3 câu "Kiểm tra nhanh", và thanh tiến độ hiện tên khối.

**Architecture:**
- `buildLessonSteps` gắn `section` cho mỗi bước ngay lúc tạo, và thêm các câu kiểm tra với độ ưu tiên mới `check`.
- `quizSteps` bỏ các câu kiểm tra.
- `LessonPlayer` ghép nhãn khối vào chữ tiến độ.

**Tech Stack:** TypeScript, React 19, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-11-lesson-sections-design.md`

## Global Constraints

- Không bấm giờ.
- Giới hạn số bước giữ nguyên (`MAX_STEPS = 15`, `MIN_OTHER_STEPS = 9`, mọi thẻ giới thiệu luôn được giữ).
- Mọi chuỗi mới có trong `vi.ts` và `en.ts`.
- `npm run check` qua trước mỗi commit.

## Review Focus

- **Phần chỉ có 1 hoặc 2 từ:** số câu kiểm tra không vượt số từ, và không hỏi trùng một từ. Test ở Task 1.
- **Từ không dựng được câu hỏi** (không có nghĩa, ví dụ `word:nomean`): câu đó bị bỏ, không làm hỏng bài. Test ở Task 1.
- **Bài kiểm tra vượt bài:** không có câu `check`. Test ở Task 1.
- **Câu sai được hỏi lại ở cuối:** mang nhãn "Try again", kể cả khi câu gốc là câu kiểm tra. Test ở Task 2.
- **Bài không có hội thoại:** các câu kiểm tra vẫn nằm cuối danh sách. Test ở Task 1.

---

### Task 1: Gắn nhãn khối và thêm câu kiểm tra

**Files:**
- Modify: `src/features/lessons/steps.ts`
- Test: `src/features/lessons/steps.test.ts`

**Interfaces:**
- Produces:
  - `export type LessonSection = 'vocab' | 'grammar' | 'sentences' | 'dialogue' | 'check'`
  - `LessonStep` trở thành kiểu hợp như cũ, giao với `{ section: LessonSection }`. Mọi bước do `buildLessonSteps` tạo đều có `section`.
  - `export const CHECK_QUESTIONS = 3`

- [ ] **Step 1: Viết test hỏng** (thêm vào `steps.test.ts`, dùng `run`, `full`, `ids` sẵn có)
```ts
it('labels each step with its section, in lesson order', () => {
  const steps = run(full)
  const order = ['vocab', 'grammar', 'sentences', 'dialogue', 'check']
  const seen = steps.map((s) => order.indexOf(s.section))
  expect(seen).toEqual([...seen].sort((a, b) => a - b))           // never goes back to an earlier section
  expect(steps.filter((s) => s.kind === 'intro').every((s) => s.section === 'vocab')).toBe(true)
  expect(steps.filter((s) => s.kind === 'grammar').every((s) => s.section === 'grammar')).toBe(true)
  expect(steps.filter((s) => s.kind === 'dialogue').every((s) => s.section === 'dialogue')).toBe(true)
})
it('ends with up to 3 quick-check questions on different words, meaning to hanzi', () => {
  const check = run(full).filter((s) => s.section === 'check')
  expect(check).toHaveLength(3)
  expect(check.every((s) => s.kind === 'practice' && s.exercise.type === 'hanzi-choice')).toBe(true)
  expect(new Set(check.map((s) => (s.kind === 'practice' ? s.exercise.item : null))).size).toBe(3)
})
it('asks no more check questions than the part has words', () => {
  expect(run({ ...full, words: ids(2) }).filter((s) => s.section === 'check').length).toBeLessThanOrEqual(2)
})
it('skips a word it cannot ask about', () => {
  const steps = run({ ...full, words: ['word:nomean' as StudyItemId] })
  expect(steps.filter((s) => s.section === 'check')).toHaveLength(0)
})
it('puts the check last even without a dialogue', () => {
  const steps = run({ ...full, dialogue: null, questions: [] })
  expect(steps.at(-1)?.section).toBe('check')
})
it('leaves the quick check out of the test-out quiz', () => {
  // use quizSteps with the same deps as run(); every returned step has section !== 'check'
})
```
Giữ nguyên các test cũ: tối đa 15 bước, mọi thẻ giới thiệu được giữ, chạy cùng seed thì ra cùng kết quả.

- [ ] **Step 2: Chạy, thấy hỏng**

Run: `npx vitest run src/features/lessons/steps.test.ts`
Expected: FAIL ở các test mới (chưa có `section`).

- [ ] **Step 3: Viết code**

- **Độ ưu tiên:** đổi `RANK` thành `{ intro: 0, teacher: 1, check: 2, grammar: 3, writing: 4, order: 5, drill: 6 }`. Thứ tự tương đối của các loại cũ không đổi.
- **Gắn nhãn:** `add(step, rank)` nhận thêm `section`. Từng chỗ gọi truyền nhãn đúng như bảng ở mục Thay đổi của spec. `lessonStep` cũng nhận `section`.
- **Câu kiểm tra:** sau khối hội thoại, lấy `shuffle(words, random)`. Với mỗi từ, dựng `hanziChoiceDefinition` (không được thì `pinyinChoiceDefinition`) từ `poolFor(...)`, như cách các bước `practice` hiện có dựng bài. Bỏ từ nào không dựng được. Dừng khi đủ `CHECK_QUESTIONS`. Thêm với `RANK.check`, nhãn `'check'`.
- **`quizSteps`:** lọc thêm điều kiện `step.section !== 'check'`.
- **Sửa chỗ dùng kiểu** nếu typecheck báo, ví dụ các chỗ tự tạo `LessonStep` trong `QuizPlayer.tsx` hay trong test: thêm `section`.

- [ ] **Step 4: Chạy, thấy qua.** Rồi chạy `npm run check` và commit:
```bash
git add src/features/lessons/steps.ts src/features/lessons/steps.test.ts
git commit -m "Lessons: steps labelled by section; each part ends with a quick check"
```
Thêm vào lệnh `git add` các file khác mà Step 3 phải sửa vì kiểu dữ liệu.

---

### Task 2: Nhãn khối trên thanh tiến độ

**Files:**
- Modify: `src/features/lessons/LessonPlayer.tsx` (dòng tạo `progressText`), `src/i18n/en.ts`, `src/i18n/vi.ts`
- Test: test sẵn có của `LessonPlayer` (`src/pages/courses/LessonPage.test.tsx` hoặc test cạnh `LessonPlayer`; tìm test đang kiểm tra `lesson.progress`)

**Interfaces:**
- Consumes: `LessonSection`, trường `step.section` (Task 1).
- Produces:
  - Chuỗi i18n `lesson.section.vocab|grammar|sentences|dialogue|check|retry`:
    - en: `'Vocabulary' | 'Grammar' | 'Sentences' | 'Dialogue' | 'Quick check' | 'Try again'`
    - vi: `'Từ vựng' | 'Ngữ pháp' | 'Câu' | 'Hội thoại' | 'Kiểm tra nhanh' | 'Làm lại câu sai'`
  - `progressText` có dạng `` `${label} · ${t('lesson.progress', …)}` ``.

- [ ] **Step 1: Viết test hỏng**
  - Mở một bài bắt đầu bằng thẻ giới thiệu từ: chữ tiến độ bắt đầu bằng `'Vocabulary · '`.
  - Trả lời sai một câu, rồi đi tới phần hỏi lại: chữ tiến độ bắt đầu bằng `'Try again · '`.
  - Tìm cách mở bài và trả lời trong test sẵn có của LessonPage và làm theo.

- [ ] **Step 2: Chạy, thấy hỏng.**

- [ ] **Step 3: Viết code**
  - Trong `LessonPlayer`, nhãn là `lesson.section.retry` khi bước hiện tại là câu hỏi lại, tức `state.index >= originalCount` (`originalCount` đã có sẵn). Còn lại thì nhãn là `lesson.section.<step.section>`.
  - `QuizPlayer` không đổi.

- [ ] **Step 4: Chạy, thấy qua.** Rồi chạy `npm run check` và commit:
```bash
git add src/features/lessons/LessonPlayer.tsx src/i18n/en.ts src/i18n/vi.ts <test file>
git commit -m "Lessons: the progress line names the current section"
```
