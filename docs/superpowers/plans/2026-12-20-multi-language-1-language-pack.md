# Nhiều ngôn ngữ, bước 1: khung gói ngôn ngữ (tiếng Trung không đổi) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dựng khung gói ngôn ngữ (`src/languages`), đưa các chỗ đang cố định cho tiếng Trung (danh sách dạng bài, kiểm tra pinyin của khóa, mục điều hướng Từ điển, Từ của ngày) sang đọc từ gói `zh`. Học viên và giáo viên không thấy gì thay đổi.

**Architecture:** Một kiểu `LanguagePack` mô tả những gì riêng của một ngôn ngữ, cùng một bảng gói tra theo mã. Khóa học có trường `language?` (không có thì là `zh`). Giao diện lấy gói đang dùng qua `useLanguagePack()`, đọc từ một React context có giá trị mặc định là gói `zh`. Bước 3 sẽ cho context này đọc cài đặt `studyLanguage`.

**Tech Stack:** React 19, TypeScript, Vitest + Testing Library, Vite.

**Spec:** `docs/superpowers/specs/2026-12-20-multi-language-design.md`

**Phạm vi của plan này:** chỉ có bước 1 ("Thứ tự làm") của spec. Các bước 2 (dữ liệu tiếng Hàn và admin), 3 (app học viên) và 4 (AI, import PDF, TTS) sẽ có plan riêng, viết sau khi bước này merge, để dựa trên interface có thật. Giọng đọc (`speechLang`) và TTS chưa đưa vào gói ở bước này vì chưa có ngôn ngữ thứ hai dùng đến.

## Global Constraints
- Không đổi hành vi của tiếng Trung. Mọi test hiện có phải xanh mà không sửa assertion. Chỉ được sửa import khi file bị di chuyển.
- `npm run check` (typecheck + oxlint + vitest) xanh sau mỗi task.
- Không chạy `prettier --write` vì repo không có cấu hình prettier. Giữ style hiện có: 2 dấu cách, nháy đơn, không dấu chấm phẩy (riêng `speech.ts` có dấu chấm phẩy, giữ nguyên).
- Nội dung đã xuất bản không có `language` thì hiểu là `'zh'`. Không chuyển đổi dữ liệu và không thêm migration.
- Làm trên nhánh `feat/language-pack`, không làm trực tiếp trên `main`.

## Review Focus
1. **App cũ hoặc app này nhận được khóa có `language` lạ** (ví dụ `'ko'` trước bước 2): phải bỏ qua khóa đó (`parseCourseContent` trả `null`), không hiển thị khóa tiếng Hàn như thể là tiếng Trung. Test ở Task 2.
2. **Admin sửa và lưu lại một khóa có `language: 'zh'`:** trường này phải còn nguyên sau khi parse lại. Test round-trip ở Task 2.
3. **Cài đặt dạng bài đã lưu từ trước** (`exerciseTypes`, `writingExercises: false`): kết quả chuẩn hóa không đổi, vì `EXERCISE_TYPES` vẫn đúng thứ tự cũ. Test ở Task 1.
4. **Thông báo lỗi pinyin của khóa tiếng Trung** phải đúng từng chữ như cũ, vì giáo viên quen với chúng. Các test hiện có trong `course.test.ts` đã giữ điều này. Task 2 thêm một test dùng chính chuỗi lỗi đó.
5. **Thanh điều hướng trên điện thoại** dùng `grid-cols-5`. Khi gói thiếu tính năng `dictionary` (bước 3), thanh chỉ còn 4 mục và lưới phải co theo. Test ở Task 3.

---

### Task 1: Kiểu `LanguagePack`, gói `zh` và bảng gói

**Files:**
- Create: `src/languages/types.ts`, `src/languages/zh.ts`, `src/languages/index.ts`
- Modify: `src/features/practice/exerciseDefinitions.ts:37-46`
- Test: `src/languages/index.test.ts`

**Interfaces:**
- Produces:
  - `type LanguageCode = 'zh'` (bước 2 thêm `'ko'`)
  - `type LanguageFeature = 'dictionary' | 'todaysWord' | 'writing' | 'readings' | 'topicSets' | 'grammar' | 'pronunciation' | 'hskStats'`
  - `interface LanguagePack { code: LanguageCode; name: LocalizedText; exerciseTypes: readonly ExerciseType[]; features: ReadonlySet<LanguageFeature>; wordProblem(word: ReadingContentWord): string | null }`
  - `const LANGUAGE_CODES: readonly LanguageCode[]`, `isLanguageCode(value: unknown): value is LanguageCode`, `getLanguagePack(code: LanguageCode): LanguagePack` (trong `index.ts`)
  - `zhPack: LanguagePack` (trong `zh.ts`)

- [ ] **Step 1: Write the failing test** `src/languages/index.test.ts`

```ts
import { describe, expect, it } from 'vitest'
import { getLanguagePack, isLanguageCode, LANGUAGE_CODES } from './index.ts'

describe('language packs', () => {
  it('lists zh and resolves its pack', () => {
    expect(LANGUAGE_CODES).toEqual(['zh'])
    expect(getLanguagePack('zh').code).toBe('zh')
    expect(getLanguagePack('zh').name).toEqual({ vi: 'Tiếng Trung', en: 'Chinese' })
  })
  it('recognises only known codes', () => {
    expect(isLanguageCode('zh')).toBe(true)
    expect(isLanguageCode('ko')).toBe(false)
    expect(isLanguageCode(undefined)).toBe(false)
  })
  it('keeps the Chinese exercise types in their old order', () => {
    expect(getLanguagePack('zh').exerciseTypes).toEqual(['flashcard', 'meaning-choice', 'hanzi-choice', 'pinyin-choice', 'tone-choice', 'match-pinyin', 'match-meaning', 'writing'])
  })
  it('gives Chinese every feature', () => {
    for (const f of ['dictionary', 'todaysWord', 'writing', 'readings', 'topicSets', 'grammar', 'pronunciation', 'hskStats'] as const) {
      expect(getLanguagePack('zh').features.has(f)).toBe(true)
    }
  })
  it('checks Chinese words by their pinyin', () => {
    const { wordProblem } = getLanguagePack('zh')
    expect(wordProblem({ text: '你好', pinyin: 'nǐ hǎo' })).toBeNull()
    expect(wordProblem({ text: '你好' })).toBe('"你好" thiếu pinyin')
    expect(wordProblem({ text: '你好', pinyin: 'nǐ' })).toBe('"你好" có 2 chữ Hán nhưng pinyin có 1 âm tiết')
  })
})
```

- [ ] **Step 2: Run it to make sure it fails.** Run `npx vitest run src/languages`. Expected: FAIL, cannot resolve `./index.ts`.

- [ ] **Step 3: Implement.**
  - `types.ts` chỉ chứa kiểu, dùng `import type` để không tạo vòng import với `practice`.
  - `zh.ts`: chuyển `pinyinError` (gồm cả `HAN` và `splitSyllables`) từ `src/features/content/course.ts:165-174` sang đây làm `wordProblem`, giữ nguyên câu chữ. Hằng `exerciseTypes` lấy đúng mảng ở `exerciseDefinitions.ts:37-46`.
  - Trong `exerciseDefinitions.ts`, đổi thành `export const EXERCISE_TYPES = zhPack.exerciseTypes` để các chỗ đang dùng không phải sửa.
  - Phần xóa `pinyinError` khỏi `course.ts` làm ở Task 2.

- [ ] **Step 4: Run the tests.** Run `npx vitest run src/languages src/features/practice src/features/settings`. Expected: PASS.

- [ ] **Step 5: Commit.** `git commit -m "feat(languages): language pack type and Chinese pack"`

### Task 2: Khóa học có ngôn ngữ, kiểm tra nội dung đi qua gói

**Files:**
- Modify: `src/features/content/course.ts` (interface `CourseContent`, `parseCourseContent:140-159`, xóa `pinyinError:165-174` và `HAN:10`, các chỗ gọi `pinyinError` trong `validateCourseLocated`)
- Modify: `admin/src/content/course/courseDiff.ts:27` (thêm dòng báo đổi ngôn ngữ)
- Test: `src/features/content/course.test.ts`, `admin/src/content/course/courseDiff.test.ts`

**Interfaces:**
- Consumes: `isLanguageCode`, `getLanguagePack`, `LanguageCode` từ Task 1
- Produces: `CourseContent.language?: LanguageCode`, `courseLanguage(course: CourseContent): LanguageCode` (trong `course.ts`)

- [ ] **Step 1: Write the failing tests** (thêm vào `course.test.ts`, dùng lại helper `course()` và `lesson()` có sẵn)

```ts
describe('course language', () => {
  it('defaults to zh when unset and keeps a known one', () => {
    const plain = parseCourseContent(JSON.parse(JSON.stringify(course())))!
    expect('language' in plain).toBe(false)
    expect(courseLanguage(plain)).toBe('zh')
    const zh = parseCourseContent({ ...JSON.parse(JSON.stringify(course())), language: 'zh' })!
    expect(zh.language).toBe('zh')
    expect(parseCourseContent(JSON.parse(JSON.stringify(zh)))).toEqual(zh)
  })
  it('skips a course in a language this app does not know', () => {
    expect(parseCourseContent({ ...JSON.parse(JSON.stringify(course())), language: 'ko' })).toBeNull()
  })
  it('still reports Chinese pinyin problems word for word', () => {
    const bad = lesson('l1', { sentences: [{ words: [{ text: '你好', pinyin: 'nǐ' }], translation: { vi: 'Xin chào.' } }] })
    expect(validateCourse(course(bad)).errors.some((e) => e.includes('"你好" có 2 chữ Hán nhưng pinyin có 1 âm tiết'))).toBe(true)
  })
})
```

  Trong `courseDiff.test.ts`, thêm test: đổi `language` từ không có thành `'zh'` thì `changes` chứa `'Đổi ngôn ngữ khoá học'`.

- [ ] **Step 2: Run them to make sure they fail.** Run `npx vitest run src/features/content/course.test.ts admin/src/content/course/courseDiff.test.ts`. Expected: FAIL (`courseLanguage` is not exported, and `'ko'` still parses).

- [ ] **Step 3: Implement.**
  - `parseCourseContent`:
    - `language` không có thì bỏ qua trường này.
    - `isLanguageCode(data.language)` đúng thì giữ `{ language }`.
    - Có giá trị nhưng không phải mã đã biết thì `return null`.
  - `courseLanguage = (c) => c.language ?? 'zh'`.
  - Trong `validateCourseLocated`, thay `pinyinError(word)` bằng `getLanguagePack(courseLanguage(content)).wordProblem(word)`.
  - `courseDiff`: `if ((published.language ?? 'zh') !== (draft.language ?? 'zh')) changes.push('Đổi ngôn ngữ khoá học')`.

- [ ] **Step 4: Run the tests.** Run `npm run check`. Expected: PASS, and no existing test in `course.test.ts` or `admin/src/content` was edited.

- [ ] **Step 5: Commit.** `git commit -m "feat(content): course language, validated through its language pack"`

### Task 3: Gói đang dùng điều khiển điều hướng và trang chủ

**Files:**
- Create: `src/languages/LanguagePackContext.ts`
- Modify: `src/app/navigation.ts` (thêm `feature?` vào `NavigationItem`, gắn `feature: 'dictionary'` cho `/dictionary`)
- Modify: `src/app/layout/MainNavigation.tsx:31-32` (lọc mục theo gói, số cột lưới theo số mục)
- Modify: `src/pages/DashboardPage.tsx:40` (chỉ hiện `TodaysWord` khi gói có `todaysWord`)
- Test: `src/app/layout/MainNavigation.test.tsx` (tạo mới nếu chưa có), `src/pages/DashboardPage.test.tsx`

**Interfaces:**
- Consumes: `LanguagePack`, `LanguageFeature`, `getLanguagePack` từ Task 1
- Produces:
  - `LanguagePackContext = createContext<LanguagePack>(getLanguagePack('zh'))`
  - `useLanguagePack(): LanguagePack`
  - `NavigationItem.feature?: LanguageFeature`
  - Bước 3 sẽ bọc app trong `<LanguagePackContext value={…}>` theo `studyLanguage`. Ở bước này chưa có provider, nên giá trị mặc định là `zh` và hành vi không đổi.

- [ ] **Step 1: Write the failing tests.**

```tsx
// MainNavigation.test.tsx: render trong MemoryRouter
it('shows all five sections for Chinese', () => {
  render(<MemoryRouter><MainNavigation /></MemoryRouter>)
  expect(screen.getAllByRole('link').filter((a) => a.closest('ul'))).toHaveLength(5)
  expect(screen.getByRole('list')).toHaveClass('grid-cols-5')
})
it('hides a section whose feature the language lacks, and narrows the bar', () => {
  const pack = { ...getLanguagePack('zh'), features: new Set<LanguageFeature>() }
  render(<LanguagePackContext value={pack}><MemoryRouter><MainNavigation /></MemoryRouter></LanguagePackContext>)
  expect(screen.queryByRole('link', { name: /Từ điển|Dictionary/ })).toBeNull()
  expect(screen.getByRole('list')).toHaveClass('grid-cols-4')
})
```

  Trong `DashboardPage.test.tsx`, thêm test dùng cách render và provider mà file đang dùng, cộng thêm `LanguagePackContext` với gói không có `todaysWord`. Assert rằng thẻ Từ của ngày không được render (dùng cùng selector mà các test Từ của ngày hiện có trong file đang dùng).

- [ ] **Step 2: Run them to make sure they fail.** Run `npx vitest run src/app/layout src/pages/DashboardPage.test.tsx`. Expected: FAIL (`LanguagePackContext` does not exist).

- [ ] **Step 3: Implement.**
  - `MainNavigation`: `const items = NAVIGATION_ITEMS.filter((i) => !i.feature || pack.features.has(i.feature))`.
  - Tailwind không đọc được class ghép động, nên số cột lấy từ map tĩnh `{ 4: 'grid-cols-4', 5: 'grid-cols-5' }`.
  - Dashboard: `{pack.features.has('todaysWord') && <TodaysWord now={now} />}`.

- [ ] **Step 4: Run the tests.** Run `npm run check`. Expected: PASS.

- [ ] **Step 5: Check by hand that nothing changed.** Run `npm run dev`. Open `/` and `/dictionary` on both a narrow screen and a wide one: the bar has 5 items and Today's Word is still on Home.

- [ ] **Step 6: Commit.** `git commit -m "feat(languages): navigation and home follow the active language pack"`
