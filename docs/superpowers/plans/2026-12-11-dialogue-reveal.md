# Bài khoá: câu hiện ra khi được nói — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Các câu của Bài khoá ẩn cho tới khi được đọc tới, hoặc khi người học bấm "Câu tiếp" hay "Hiện cả bài".

**Architecture:** `DialogueView` có thêm state `shown: number`. Danh sách chỉ render `turns.slice(0, shown)`. Callback `onLine` của `speakLines` tăng `shown`.

**Tech Stack:** React 19, TypeScript, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-11-dialogue-reveal-design.md`

## Global Constraints
- Chuỗi mới có trong `src/i18n/vi.ts` và `en.ts`.
- Nút bấm cao tối thiểu 44 px.
- Không chạy `prettier --write`.
- `npm run check` phải qua.

## Review Focus
- Bấm "Câu tiếp" khi đang "Nghe từ đầu": phần đang đọc dừng, câu tiếp theo hiện ra và được đọc, số câu đã hiện không bị lùi. Test ở Task 1.
- Câu được tô (`reading.turn`) luôn là câu đã hiện. Test ở Task 1.

---

### Task 1: Hiện dần các câu trong `DialogueView`

**Files:** sửa `src/features/lessons/components/DialogueView.tsx`, `DialogueStep.test.tsx`, `src/i18n/vi.ts` và `en.ts`.

**Chuỗi mới:**

| Khoá | vi | en |
|---|---|---|
| `lesson.listenFromStart` | `Nghe từ đầu` | `Listen from the start` |
| `lesson.nextLine` | `Câu tiếp` | `Next line` |
| `lesson.showAllLines` | `Hiện cả bài` | `Show the whole dialogue` |
| `lesson.linesLeft` | `Còn {n} câu` | `{n} more lines` |
| `lesson.revealHint` | `Bấm Nghe từ đầu hoặc Câu tiếp để bắt đầu.` | `Tap Listen from the start or Next line to begin.` |

- [ ] **Step 1: Viết test hỏng.** Viết các test trong spec, và sửa các test sẵn có của `DialogueStep.test.tsx` vốn giả định cả bài hiện sẵn: bấm "Show the whole dialogue" trước, hoặc dùng "Listen from the start". Nút "Listen to the whole dialogue" đổi thành "Listen from the start".
- [ ] **Step 2:** Chạy `npx vitest run src/features/lessons/components/DialogueStep.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Viết code.**
  - `read()` nhận thêm `reveal: boolean`. Khi `onLine(i)` chạy thì `setShown((s) => Math.max(s, first + i + 1))`.
  - "Nghe từ đầu" đặt `setShown(0)` trước khi đọc.
  - "Câu tiếp" làm `setShown(shown + 1)`, rồi nếu `canSpeak` thì `read(shown, 1)`.
  - "Hiện cả bài" làm `setShown(turns.length)`.
- [ ] **Step 4:** Chạy lại lệnh trên rồi chạy `npm run check`. Expected: PASS.
- [ ] **Step 5: Commit** `Dialogue: lines appear as they are read, or one by one with Next line`
