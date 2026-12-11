# Ôn nhanh mỗi ngày — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Phiên "Ôn nhanh" `/study/practice?focus=review` chỉ ôn từ đã học (tối đa 10 câu), và trang chủ luôn có lối vào khi người học đã học ít nhất một từ.

**Architecture:**
- Một hàm thuần `selectQuickReview` chọn danh sách mã từ.
- Trang Ôn tập dùng chung khuôn của phiên "Từ khó": tách `DifficultPractice` thành `FocusPractice`, nhận danh sách mã từ và các chuỗi chữ, rồi dùng cho cả hai phiên.
- Trang chủ đổi đích và nhãn của nút ôn.

**Tech Stack:** React 19, TypeScript strict, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-11-quick-review-design.md`

## Global Constraints

- Không đổi dữ liệu tiến độ hay cách tính lịch ôn.
- Mọi chuỗi mới có trong `src/i18n/vi.ts` và `en.ts`.
- Phiên thường `/study/practice` giữ nguyên.
- `npm run check` qua trước mỗi commit.

## Review Focus

- **Người mới chưa học từ nào:** trang chủ không có nút ôn, và mở thẳng `?focus=review` thì thấy lời nhắn kèm link Khoá học, không có phiên trống. Test ở Task 1 và Task 2.
- **Chỉ có từ "basic"** (được đánh dấu đã biết khi chọn cấp HSK): các từ này được xếp cuối nhưng vẫn ôn được. Test ở Task 1.
- **Từ bị loại trừ** không bao giờ vào phiên. Test ở Task 1.
- **Hơn 10 từ đến hạn:** lấy 10 từ đến hạn sớm nhất, không chêm từ hay sai. Test ở Task 1.
- **Phiên "Từ khó" sau khi tách khuôn** vẫn chạy y như cũ: các test sẵn có của `?focus=difficult` phải qua.

---

### Task 1: Chọn từ cho phiên Ôn nhanh

**Files:**
- Create: `src/features/practice/quickReview.ts`
- Test: `src/features/practice/quickReview.test.ts`

**Interfaces:**
- Produces: `selectQuickReview(progress: ProgressData, now: Date, size?: number): StudyItemId[]`. `size` mặc định là `DEFAULT_SESSION_SIZE` (10).

- [ ] **Step 1: Viết test hỏng**

Dựng tiến độ bằng `recordAnswer` và `introduceItem` từ `src/features/progress/progress.ts`. Với từ bị loại trừ, dùng helper sẵn có trong `progress.ts` (tìm hàm ghi `excluded`). Với từ "basic", dùng `applyHskLevel` hoặc gán trực tiếp `basic: true` vào bản ghi.
```ts
it('takes only learned items, never new ones', ...)                         // empty progress → []
it('puts due items first, earliest first', ...)                             // 2 due at different nextReviewAt + 1 not due → due ones first in order
it('then difficult items, then the soonest upcoming', ...)                  // item missed ≥3 times (isDifficult) comes before a plain upcoming item
it('never repeats an item and stops at size', ...)                          // 12 due → 10 ids, all due, no duplicates
it('skips excluded items', ...)
it('puts basic items last', ...)
```

- [ ] **Step 2: Chạy, thấy hỏng**

Run: `npx vitest run src/features/practice/quickReview.test.ts`
Expected: FAIL, không tìm thấy module.

- [ ] **Step 3: Viết `selectQuickReview`**

- Duyệt `Object.entries(progress.items)`. Bỏ các từ `isExcluded`.
- `due` gồm các từ `isDue`, sắp theo `nextReviewAt`.
- `difficult` lấy theo thứ tự của `getDifficultItems(progress)`, bỏ những từ đã có.
- `rest` là các từ còn lại, sắp theo cờ basic (basic xếp cuối) rồi theo `nextReviewAt`.
- Nối ba nhóm, bỏ trùng, cắt còn `size`.

- [ ] **Step 4: Chạy, thấy qua.** Rồi chạy `npm run check` và commit:

```bash
git add src/features/practice/quickReview.ts src/features/practice/quickReview.test.ts
git commit -m "Quick review: pick learned items only, due then difficult then upcoming"
```

---

### Task 2: Trang `?focus=review` và nút trên trang chủ

**Files:**
- Modify: `src/pages/PracticePage.tsx` (tách `DifficultPractice` thành `FocusPractice`, thêm nhánh `focus === 'review'`)
- Modify: `src/features/courses/components/CourseToday.tsx` (đích và nhãn của nút ôn)
- Modify: `src/pages/DashboardPage.tsx` (truyền thêm `canReview`)
- Modify: `src/i18n/en.ts`, `src/i18n/vi.ts`
- Test: `src/pages/PracticePage.test.tsx`, `src/pages/DashboardPage.test.tsx`, `src/features/courses/components/CourseToday.test.tsx`

**Interfaces:**
- Consumes: `selectQuickReview` (Task 1).
- Produces:
  - `CourseToday({ dueCount, canReview }: { dueCount: number; canReview: boolean })`.
  - Chuỗi i18n mới:
    - `'practice.reviewTitle'`: en `'Quick review'`, vi `'Ôn nhanh'`
    - `'practice.reviewDescription'`: en `'A few minutes on words you have already learned.'`, vi `'Vài phút với những từ bạn đã học.'`
    - `'practice.reviewEmpty'`: en `'Nothing to review yet. Learn a lesson first.'`, vi `'Chưa có gì để ôn. Hãy học một bài trước.'`
    - `'today.quickReview'`: en `'Quick review'`, vi `'Ôn nhanh'`

- [ ] **Step 1: Viết test hỏng**

`PracticePage.test.tsx`:
```ts
it('?focus=review only asks about learned words', async () => {
  // progress: introduceItem 'word:老师'; settings exerciseTypes ['flashcard'] or as the ?type= test does
  // render path '/study/practice?focus=review' → heading 'Quick review'; start; the exercise is about 老师 (not a new word)
})
it('?focus=review with nothing learned says so and links to Courses', () => {
  // empty progress → text 'Nothing to review yet. Learn a lesson first.'; link 'Courses' href '/courses'; no 'Start review' button
})
```
`DashboardPage.test.tsx`:
- Sửa test `'offers the due review even with no published course'`: nút giờ có `href` `'/study/practice?focus=review'`.
- Thêm test: một từ đã học nhưng chưa đến hạn (`recordAnswer(..., true, now)`) thì có link `'Quick review'` dẫn tới `'/study/practice?focus=review'`.
- Thêm test: tiến độ trống thì không có link `'Quick review'` và không có link `/Review today/`.

`CourseToday.test.tsx`: sửa các chỗ kiểm tra `href` `'/study/practice'` của nút ôn thành `'/study/practice?focus=review'`.

- [ ] **Step 2: Chạy, thấy hỏng**

Run: `npx vitest run src/pages/PracticePage.test.tsx src/pages/DashboardPage.test.tsx src/features/courses/components/CourseToday.test.tsx`
Expected: FAIL ở các test mới và sửa.

- [ ] **Step 3: Viết code**

- **`PracticePage`:**
  - `DifficultPractice` trở thành `FocusPractice({ title, description, empty, itemIds })`. `empty` là ReactNode hiện khi `poolSize === 0`.
  - `focus=difficult` truyền đúng các chuỗi và lời nhắn rỗng như hiện nay, kèm link Thống kê.
  - `focus=review` truyền danh sách `selectQuickReview(progress, new Date())`, lấy một lần khi vào trang (giống `difficult`), và lời nhắn `practice.reviewEmpty` kèm `ButtonLink` tới `/courses` với chữ `t('nav.courses')`.
- **`CourseToday`:**
  - `review` là nút tới `/study/practice?focus=review`.
  - Có từ đến hạn (`dueCount > 0`) thì nhãn là `today.review`. Không có từ đến hạn mà `canReview` thì nhãn là `today.quickReview`. Không thì không có nút.
- **`DashboardPage`:** `canReview = Object.keys(progress.items).length > 0`.

- [ ] **Step 4: Chạy, thấy qua.** Kể cả các test `?focus=difficult` cũ. Rồi chạy `npm run check` và commit:

```bash
git add src/pages/PracticePage.tsx src/pages/PracticePage.test.tsx src/features/courses/components/CourseToday.tsx src/features/courses/components/CourseToday.test.tsx src/pages/DashboardPage.tsx src/pages/DashboardPage.test.tsx src/i18n/en.ts src/i18n/vi.ts
git commit -m "Quick review: /study/practice?focus=review, reached from Home every day"
```
