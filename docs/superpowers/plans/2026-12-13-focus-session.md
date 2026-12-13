# Màn học và luyện tập toàn màn hình — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mọi phiên học và luyện tập chiếm toàn màn hình, gồm thanh trên cố định, phần giữa cuộn được và thanh dưới cố định chứa nút chính cùng thông báo đúng/sai. Câu trắc nghiệm đổi sang "chọn rồi bấm Kiểm tra".

**Architecture:**
- `SessionFrame` thành một lớp phủ toàn màn hình (`fixed inset-0`, `role="dialog"`, `aria-modal`). Lớp này cung cấp chỗ cho thanh dưới qua context.
- Component `ActionBar` (portal) cho mọi bước đưa nút và thông báo của mình xuống thanh dưới. Mỗi câu hỏi vẫn tự giữ trạng thái của nó.
- Câu có lựa chọn dùng chung một hook "chọn rồi kiểm tra".

**Tech Stack:** React 19 (`createPortal`), Tailwind, TypeScript, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-13-focus-session-layout-design.md`. Đọc cả mục "Các điểm đã chốt sau khi đọc thử".

## Global Constraints

- Không thêm thư viện. Chuỗi mới trong `src/i18n/vi.ts` và `en.ts`.
- Nút cao tối thiểu 44 px. Sáng và tối đều đúng. Có tính vùng an toàn của iPhone (`env(safe-area-inset-bottom)`).
- Không đổi dữ liệu lưu, tiến độ hay cách tính điểm. Giữ phím tắt: 1–4 và Enter, Space cho thẻ lật; tắt khi từ điển đang mở.
- Thông báo đúng/sai đọc được bằng trình đọc màn hình (`aria-live`). Sau khi chấm, tiêu điểm chuyển tới nút Tiếp tục. Enter không chạy hai lần.
- Thanh dưới cao tối đa khoảng 40% màn hình; dài hơn thì cuộn bên trong thanh.
- Không chạy `prettier --write`; giữ kiểu code của dự án. `npm run check` phải qua trước mỗi commit.

## Review Focus

- **Màn hình nhỏ (375×667) với 4 lựa chọn dài:** thanh dưới không che lựa chọn cuối; phần giữa cuộn được tới hết. Test ở Task 3, kiểm tra phần giữa có khoảng đệm bằng chiều cao thanh dưới hoặc dùng bố cục flex.
- **Mở từ điển giữa câu hỏi:** phím tắt tắt, đóng từ điển thì câu hỏi vẫn giữ lựa chọn đang chọn. Test ở Task 3.
- **Bấm Enter hai lần nhanh sau khi chọn:** chỉ chấm một lần và chỉ sang câu sau một lần. Test ở Task 3.
- **Thoát giữa bài:** ✕ gọi `onExit`, và bài học tự tiếp tục được như hiện nay. Test ở Task 2.
- **Rời phiên:** thanh điều hướng của app hiện lại. Đang trong phiên thì thanh điều hướng không nhận tiêu điểm. Test ở Task 1.

---

### Task 1: Khung toàn màn hình và thanh dưới

**Files:**
- Modify: `src/features/practice/components/SessionFrame.tsx` (+ test)
- Create: `src/features/practice/components/ActionBar.tsx` (+ test)

**Interfaces (Produces):**
```ts
// SessionFrame props (mở rộng)
type SessionFrameProps = {
  progressText: string; value: number; max: number
  onExit: () => void                 // nút ✕ (bắt buộc)
  onUndo?: () => void                // nút "Hoàn tác" (thay cho onBack cũ)
  notice?: ReactNode                 // ví dụ NoVoiceNote, đặt ở đầu phần giữa
  children: (lookUp: (item: StudyItem) => void) => ReactNode
}
// ActionBar.tsx
export function ActionBar({ children, tone }: { children: ReactNode; tone?: 'neutral' | 'correct' | 'wrong' }): JSX.Element | null
// render children qua portal vào thanh dưới của SessionFrame gần nhất; ngoài SessionFrame thì render tại chỗ (để component dùng riêng vẫn chạy)
export function useInSessionFrame(): boolean
```
- **Bố cục:** `fixed inset-0 z-30 flex flex-col bg-paper`, cao `100dvh`. Thanh trên `shrink-0`; phần giữa `flex-1 overflow-y-auto`, với nội dung `mx-auto max-w-xl` và tự cuộn về đầu khi `value` đổi; thanh dưới `shrink-0`, có `max-h-[40dvh] overflow-y-auto` và `pb-[env(safe-area-inset-bottom)]`.
- **Khi từ điển mở trên `md`:** cả ba vùng có `md:pr-[28rem]`.
- **Thanh trên:**
  - nút ✕ có nhãn `t('session.exit')` ("Thoát");
  - thanh tiến độ, dòng `progressText`;
  - nút "Hoàn tác" khi có `onUndo`;
  - nút 典 như hiện nay.
- Phần tử gốc có `role="dialog"`, `aria-modal="true"` và `aria-label={progressText}`.
- **Chuỗi:** `session.exit` (vi "Thoát", en "Exit"), `session.undo` (vi "Hoàn tác", en "Undo").

- [ ] **Step 1: Viết test hỏng.**
  - Khung có `role="dialog"`.
  - Nút "Exit" gọi `onExit`.
  - `onUndo` thì có nút "Undo".
  - `ActionBar` bên trong khung thì nội dung nằm trong phần tử `data-testid="action-bar"` của khung, không nằm trong phần giữa.
  - `ActionBar` ngoài khung thì render tại chỗ.
  - `notice` hiện ở đầu phần giữa.
  - Đổi `value` thì phần giữa được đặt `scrollTop = 0` (giả `scrollTop`).
- [ ] **Step 2:** Chạy `npx vitest run src/features/practice/components/SessionFrame.test.tsx src/features/practice/components/ActionBar.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Viết code.** Chỗ nào đang dùng `onBack` của `SessionFrame` thì tạm truyền vào `onUndo`; `onExit` tạm thời cho phép thiếu, để Task 2 nối đủ. Ghi rõ điều này trong báo cáo.
- [ ] **Step 4:** Chạy lại lệnh trên, rồi `npm run check`. Expected: PASS.
- [ ] **Step 5: Commit** `Session frame: full screen with a fixed top bar and a bottom action bar`

### Task 2: Đưa mọi phiên và mọi nút vào khung mới

**Files:**
- Modify:
  - `src/features/lessons/LessonPlayer.tsx`: `NoVoiceNote` thành `notice`; màn "không có bài tập", màn chờ giọng và `LessonSummary` đặt trong `SessionFrame`.
  - `components/LessonStepView.tsx`: bỏ nút "Thoát", truyền `onExit` cho khung.
  - Các bước `IntroStep`, `GrammarStep`, `DialogueStep`, `SpeakStep`, `SentenceOrderQuestion`: các đoạn `sticky bottom-(--mobile-nav-height)` thay bằng `<ActionBar>`.
  - `src/features/lessons/QuizPlayer.tsx` (kiểm tra vượt và xếp lớp).
  - `src/features/practice/components/PracticeSession.tsx`, `LearnSession.tsx` (nút đáy thành `ActionBar`; thêm prop `onExit`; `onBack` thành `onUndo`), `SessionSummary.tsx`.
  - `src/pages/PracticePage.tsx` (khoảng 5 chỗ): `onExit = () => (history.length > 1 ? navigate(-1) : navigate('/study'))`.
  - Test của các file trên.
- Trong `DialogueView`, khung "Nghĩa của từ" vẫn `sticky top-0` theo vùng cuộn của phần giữa.

**Interfaces:** dùng `SessionFrame` và `ActionBar` từ Task 1. `PracticeSession` và `LearnSession` có thêm prop `onExit: () => void`.

- [ ] **Step 1: Viết test hỏng.**
  - Bài học: nút Tiếp tục của thẻ từ, ngữ pháp, Bài khoá và bài nói nằm trong `action-bar`. Không còn nút "Thoát" trong thân bước. ✕ gọi `onExit`.
  - Màn tổng kết bài học nằm trong khung, nút của nó ở `action-bar`.
  - `NoVoiceNote` nằm ở đầu phần giữa.
  - `PracticeSession` và `LearnSession`: có ✕ (gọi `onExit`) và "Undo" (hoàn tác như `onBack` cũ). Nút đáy của `LearnSession` ở `action-bar`.
  - Không còn `sticky bottom-(--mobile-nav-height)` trong `src/features/lessons` và `src/features/practice`. Kiểm bằng test đọc mã nguồn, hoặc bằng `grep` trong bước kiểm tra.
- [ ] **Step 2:** Chạy `npx vitest run src/features/lessons src/features/practice src/pages`. Expected: FAIL.
- [ ] **Step 3: Viết code.** `onExit` của `SessionFrame` giờ bắt buộc.
- [ ] **Step 4:** Chạy lại lệnh trên, `grep -rn "mobile-nav-height" src/features/lessons src/features/practice` (Expected: không còn dòng nào), rồi `npm run check`. Expected: PASS.
- [ ] **Step 5: Commit** `Lessons and practice: every session in the full-screen frame, buttons in the bottom bar`

### Task 3: Chọn rồi bấm Kiểm tra, thông báo ở thanh dưới, gọn lại

**Files:**
- Create: `src/features/practice/components/useCheckedChoice.ts` (+ test)
- Modify:
  - `src/features/lessons/components/AnswerOptions.tsx`, `LessonFeedback.tsx`, `ListenChoiceQuestion.tsx`, `PictureChoiceQuestion.tsx`, `ComprehensionQuestion.tsx`, `FillBlankQuestion.tsx`;
  - `src/features/practice/components/ChoiceQuestion.tsx`, `ToneQuestion.tsx`, `ChoiceParts.tsx`, `Flashcard.tsx`, `MatchQuestion.tsx`, `WritingExercise.tsx`;
  - test của các file trên;
  - i18n.

**Interfaces (Produces):**
```ts
export function useCheckedChoice(count: number, onGrade: (index: number) => void): {
  selected: number | null; checked: boolean
  select: (index: number) => void      // bỏ qua khi đã chấm
  check: () => void                    // chấm `selected` đúng một lần
}
// Phím: 1..count → select; Enter → check nếu đã chọn và chưa chấm (Tiếp tục do nút trong thanh dưới xử lý); tắt khi ShortcutsEnabledContext là false
```
- **Trước khi chấm:** thanh dưới có nút `t('practice.check')` ("Kiểm tra" / "Check"). Nút mờ khi chưa chọn gì.
- **Sau khi chấm:** thanh dưới là `LessonFeedback` gọn (đúng/sai, đáp án một dòng, bản dịch, nghe lại, Tiếp tục), với `tone` là correct hoặc wrong. Tiêu điểm chuyển tới Tiếp tục.
- **`AnswerFeedback` của luyện tập chung** tách làm hai:
  - phần ngắn (đúng/sai, đáp án, Tiếp tục) đưa xuống `ActionBar`;
  - phần chi tiết (`LookUpButtons`, các từ khác, chữ tô màu thanh, pinyin, nghĩa) ở lại phần giữa dưới câu hỏi.
- **Thẻ lật:** `ActionBar` chứa "Hiện đáp án" (Space/Enter). Lật xong thì chứa 4 nút tự chấm trên một hàng, chia đều chiều ngang (phím 1–4).
- **Bài ghép, bài viết:** cách chấm giữ nguyên; nút và thông báo của chúng đưa xuống `ActionBar`.
- **Gọn lại:**
  - lựa chọn dạng chữ có lớp `grid-cols-2` trên điện thoại khi mọi lựa chọn có tối đa 12 ký tự; nếu không thì `grid-cols-1`;
  - bỏ `tall` trên điện thoại;
  - hình trong đề cỡ `size-[72px] sm:size-24`.

- [ ] **Step 1: Viết test hỏng.**
  - `useCheckedChoice`: `select(1)` rồi `select(2)` rồi `check()` thì `onGrade(2)` được gọi đúng một lần; `check()` lần nữa không làm gì; `select` sau khi chấm bị bỏ qua; Enter khi chưa chọn không làm gì.
  - Mỗi câu có lựa chọn (nghe chọn, chọn hình, đọc hiểu, điền chỗ trống, `ChoiceQuestion`, `ToneQuestion`):
    - chạm lựa chọn thì chưa chấm và "Check" bật lên;
    - bấm "Check" thì `onAnswer` được gọi với kết quả của lựa chọn cuối cùng;
    - `action-bar` có thông báo và "Continue", và tiêu điểm nằm ở "Continue".
  - Enter hai lần nhanh chỉ chấm một lần. Đang mở từ điển thì phím 1–4 không chọn.
  - Lựa chọn ngắn thì có `grid-cols-2`, lựa chọn dài thì không.
  - Thẻ lật: "Show answer" ở `action-bar`; sau khi lật có 4 nút tự chấm ở `action-bar`.
  - Phần chi tiết của `AnswerFeedback` (nút tra từ) nằm ngoài `action-bar`.
  - Sửa các test sẵn có đang chạm thẳng lựa chọn để chấm: thêm bước bấm "Check".
- [ ] **Step 2:** Chạy `npx vitest run src/features/practice src/features/lessons src/pages`. Expected: FAIL.
- [ ] **Step 3: Viết code.**
- [ ] **Step 4:** Chạy lại lệnh trên, rồi `npm run check`. Expected: PASS.
- [ ] **Step 5: Commit** `Choice questions: pick then Check; feedback in the bottom bar; compact options`
