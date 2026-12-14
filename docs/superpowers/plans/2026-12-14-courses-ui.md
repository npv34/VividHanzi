# Courses UI Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each of the three course screens shows at a glance where the learner is and what to tap next, with one shared look.

**Architecture:**
- **Pure helpers** in `src/features/courses/lessonStats.ts` give the part counts and the time estimate.
- **Shared parts:**
  - `useActiveCourse` holds the course choice, extracted from `ContinueCard`;
  - `CourseProgressLine` and `LessonRow` are shared components.
- **The three pages** (`CoursesPage`, `CoursePage`, `LessonOverviewPage`) are rearranged to use these parts.

**Tech Stack:** React 19, TypeScript, Tailwind, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-14-courses-ui-design.md`

## Global Constraints

- **Kept as they are:** the design system (existing `Card`, `ProgressBar`, `ButtonLink`, colours, dark mode). No new colours, mascots or images.
- **Unchanged:** routes, progress data, unlocking, placement, test-out, writing practice entry, the daily goal, streak, class courses.
- **Time estimate:** `lessonMinutes(group)` is 1 per vocab word plus 0.5 per published grammar item, text sentence and review question. Speak is not counted. Round **up** to a multiple of 5, with a minimum of 5. Constants: `MINUTES_PER_WORD = 1` and `MINUTES_PER_ITEM = 0.5`.
- **Part counts:** `partCount(part, publishedGrammarIds)`:
  - vocab: `words.length`;
  - grammar: the slugs with a published note;
  - text: sum of `dialogue.paragraphs[].sentences.length`;
  - review: `min(TEST_OUT_QUESTIONS, words.length + questions.length + sentences.length)`;
  - speak: `min(MAX_SPEAK_STEPS, sentences with a Han character)`. Export `MAX_SPEAK_STEPS` from `src/features/lessons/steps.ts`;
  - unsuffixed part: `undefined`.
- **Statuses:** ✓ done, ▶ current, ○ to do, 🔒 locked. Each always has visible or sr-only text, using `courses.done`, `lessonOverview.status.current`, `lessonOverview.partTodo` and `courses.locked`.
- **New texts** (vi/en):
  - `courses.continueLesson`: 'Bài {n} · {title}' / 'Lesson {n} · {title}'
  - `courses.start`: 'Bắt đầu: {title}' / 'Start: {title}'
  - `courses.reviewCourse`: 'Ôn lại khoá' / 'Review the course'
  - `courses.upNext`: 'Bài tiếp theo' / 'Up next'
  - `courses.hereNow`: 'Bạn đang ở đây' / 'You are here'
  - `courses.showChapter`: 'Xem các bài đã học' / 'Show finished lessons'
  - `lessonOverview.estimate`: 'Khoảng {minutes} phút · {parts} phần' / 'About {minutes} min · {parts} parts'
  - `lessonOverview.inThisLesson`: 'Trong bài này' / 'In this lesson'
  - `lessonOverview.count.vocab`: '{n} từ' / '{n} words'
  - `lessonOverview.count.grammar`: '{n} mục' / '{n} points'
  - `lessonOverview.count.sentences`: '{n} câu' / '{n} sentences'
  - `lessonOverview.optional`: 'không bắt buộc' / 'optional'
  - `lessonOverview.status.current`: 'đang học' / 'in progress'
  - `lessonOverview.textSub` becomes 'Hội thoại' / 'Dialogue', with no count.
- **Prettier:** do not run `prettier --write`. `npm run check` must pass with 0 warnings. Existing tests change only where they pin the replaced layout; say which in the report.

## Review Focus

1. **A learner with no progress and no class** sees the first course by level as the big card on `/courses`. Home's `ContinueCard` still shows nothing. Pinned in Task 1 (hook tests with both options) and Task 2.
2. **A placement-skipped learner:** "Up next" rows after the current lesson may be done or open, not locked. Pinned in Task 2.
3. **The last lesson of a course:** the "Up next" heading is hidden, and a finished course shows "Review the course". Pinned in Task 2.
4. **A finished course on the path:** no chapter is collapsed. Pinned in Task 3.
5. **A lesson with unpublished grammar notes:** the grammar count drops them, and the estimate stays a multiple of 5 and at least 5. Pinned in Task 1.

---

### Task 1: Shared helpers and parts

**Files:**
- Create: `src/features/courses/lessonStats.ts` (+ `.test.ts`), `src/features/courses/useActiveCourse.ts` (+ `.test.tsx`), `src/features/courses/components/CourseProgressLine.tsx`, `src/features/courses/components/LessonRow.tsx` (+ `LessonRow.test.tsx`)
- Modify: `src/features/lessons/steps.ts` (export `MAX_SPEAK_STEPS`), `src/features/courses/components/ContinueCard.tsx` (use the hook), `src/i18n/vi.ts`, `src/i18n/en.ts`

**Interfaces (produces):**
- `partCount(part: LessonContent, publishedGrammarIds: ReadonlySet<string>): number | undefined`
- `lessonMinutes(group: LessonGroup, publishedGrammarIds: ReadonlySet<string>): number`
- `useActiveCourse(courses: { slug: string; course: CourseContent }[], options: { fallbackToFirst: boolean }): { slug: string; course: CourseContent; classNames?: string[] } | null`
  - The choice: `activeCourseSlug(progress, slugs)`, else the first class course in `courses`, else (only with `fallbackToFirst`) `courses[0]`, else `null`.
- `<CourseProgressLine done total unit="lessons"|"parts" />`: a `ProgressBar` plus text using `courses.lessonsDone` or `lessonOverview.progress`.
- `<LessonRow status="done"|"current"|"todo"|"locked" title sub? count? score? to? />`: renders a `Link` when `to` is set, else a `div`. The status glyph is `aria-hidden` and the status word is `sr-only`.

- [ ] **Step 1: Write the failing tests.**
  - **`lessonMinutes`:** 15 words, 2 published grammar items, 6 text sentences and 10 review questions give 25. One word gives 5. An unpublished grammar slug is ignored.
  - **`partCount`:** one case per kind. Review is capped at 10. Speak is capped at 5 and counts only sentences with Han characters. An unsuffixed part gives `undefined`.
  - **`useActiveCourse`:**
    - with progress it picks the latest course;
    - with no progress and a class, the class course;
    - with neither and `fallbackToFirst: true`, `courses[0]`;
    - with `false`, `null`.
  - **`LessonRow`:** a locked row with `to` is still a link, and its accessible name includes "Locked". A row without `to` is not a link.
  - **`ContinueCard`:** its existing tests stay green unchanged.
- [ ] **Step 2: Run them and see them fail.**
  Run `npx vitest run src/features/courses`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them and see them pass,** then `npm run check`. Expected: all pass, 0 warnings.
- [ ] **Step 5: Commit:** `git commit -m "Courses: lesson counts and time estimate, active-course hook, shared progress line and lesson row"`.

### Task 2: Course list (`/courses`)

**Files:** Modify `src/pages/courses/CoursesPage.tsx`. Test `src/pages/courses/CoursePages.test.tsx`, `src/pages/courses/CoursesPage.classes.test.tsx`.

**Interfaces:** consumes everything from Task 1, plus `continueLesson`, `groupsOf`, `groupStatus`, `withLegacyParts`, `lessonIdOf`, `sortCourses` and `courseProgress`.

- [ ] **Step 1: Write the failing tests.**
  - **Big card:** shows `Lesson n · title`, the progress line, and a button "Continue: <part>" → `/courses/<slug>/lessons/<group id>`.
    - With no progress the button is "Start: <lesson 1 title>".
    - When finished it is "Review the course" → `/courses/<slug>`.
  - **"Up next":**
    - lists the next 2 lessons with status words;
    - a locked one is still a link;
    - after placement, the following lessons read Done/open;
    - on the last lesson the heading is absent.
  - **Other courses:**
    - exclude the big-card course;
    - each shows a progress line, and the whole card is a link;
    - a description equal to the title is not rendered.
  - **Class grouping:** the "Your class courses" heading shows only when another class course remains; "All courses" shows only when non-empty.
  - **Retired courses** are never in the big card.
- [ ] **Step 2: Run them and see them fail.**
  Run `npx vitest run src/pages/courses`. Expected: FAIL.
- [ ] **Step 3: Implement.** The big card is not a stretched link. Compact cards keep the `after:absolute` stretched title link.
- [ ] **Step 4: Run them and see them pass,** then `npm run check`.
- [ ] **Step 5: Commit:** `git commit -m "Courses list: big card for the current course, up next, compact cards"`.

### Task 3: Course path and lesson page

**Files:** Modify `src/pages/courses/CoursePage.tsx` and `src/pages/courses/LessonOverviewPage.tsx`. Test `src/pages/courses/CoursePages.test.tsx` and `src/pages/courses/LessonOverviewPage.test.tsx`.

- [ ] **Step 1: Write the failing tests.**
  - **Path:**
    - the current node shows "You are here";
    - each chapter heading shows "x/y lessons";
    - a fully done chapter before the current one is inside a closed `<details>` whose summary is "Show finished lessons";
    - a finished course has no closed `<details>`;
    - a description equal to the title is not rendered;
    - there is still exactly one "Continue" link.
  - **Lesson page:**
    - shows "About 25 min · 5 parts" for the fixture;
    - a heading "In this lesson";
    - each row's count ("8 words", "2 points", "6 sentences");
    - status words for done, current, to do and locked;
    - the speak row reads "optional";
    - the text sub reads "Dialogue";
    - the writing button comes after the list (DOM order);
    - a locked lesson keeps `lessonOverview.locked`.
- [ ] **Step 2: Run them and see them fail.**
  Run `npx vitest run src/pages/courses`. Expected: FAIL.
- [ ] **Step 3: Implement.** Get the published grammar ids from `useGrammarNotes()`.
- [ ] **Step 4: Run them and see them pass,** then `npm run check`.
- [ ] **Step 5: Look at all three pages in the browser.**
  - Use the dev server with the local seed: 375px and desktop, light and dark.
  - Fix any spacing issue in the same task.
- [ ] **Step 6: Commit:** `git commit -m "Course path and lesson page: you-are-here, chapter progress, in-this-lesson counts and time"`.
