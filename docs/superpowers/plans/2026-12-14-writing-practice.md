# Writing Practice for a Lesson and for Words Written Wrong — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Learners can write every word of a course lesson, even a locked one, and review the words whose last writing attempt failed. Both run on the existing "Practice writing" page.

**Architecture:**
- **Progress:** each writing record remembers whether its last attempt failed.
- **Selection:** pure helpers in `practice/writing.ts` pick the lesson's words and the words written wrong.
- **Page:** `PracticePage` routes two new URL sources into the existing `WritingPractice`/`WritingSession`.
- **Entry points:** buttons on the lesson page and on Home link there. Locked lessons become reachable on the course path.

**Tech Stack:** React 19, TypeScript, React Router, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-14-writing-practice-design.md`

## Global Constraints

- **URLs:**
  - `/study/practice?focus=writing&course=<slug>&lesson=<group id>`
  - `/study/practice?focus=writing-mistakes`
  - Plain `?focus=writing` (and `?type=writing`) behaves exactly as today.
- **Writable word:** only Han characters, at most `MAX_WRITING_LENGTH` (4), and a non-empty meaning label.
  - The lesson and mistakes sessions do **not** require `masteryLevel ≥ WRITING_MIN_LEVEL`.
  - Plain `?focus=writing` keeps that requirement.
- **Lesson session:**
  - all writable words of every part of the group, in order of appearance, deduplicated;
  - no `sessionSize` limit, no shuffle;
  - "Restart" rebuilds the same list.
- **Written wrong:** the writing record's last attempt failed, from any writing path (`recordWritingAnswer` is the single place).
  - One passing attempt removes the word.
  - Records without the new field are never counted.
  - Order: `timesWrong` descending, then `itemId`. At most `sessionSize` per session.
- **Storage field:** `lastWrong?: true` on `ItemProgress`, set only on writing records.
  - It is present (`true`) when the last writing attempt failed, and omitted otherwise.
  - Never use `skills.writing`.
- **Texts:** add to `src/i18n/vi.ts`, with matching keys and English text in `en.ts`:
  - `lessonOverview.practiceWriting`: 'Luyện viết bài này ({n} từ)' / 'Practice writing this lesson ({n} words)'
  - `today.writingMistakes`: 'Ôn chữ viết sai ({n})' / 'Review words written wrong ({n})'
  - `practice.writingMistakesTitle`: 'Ôn chữ viết sai' / 'Words written wrong'
  - `practice.writingMistakesEmpty`: 'Không còn chữ viết sai nào.' / 'No words written wrong left.'
  - `practice.writingLessonTitle`: 'Luyện viết: {lesson}' / 'Writing: {lesson}'
- **Prettier:** do not run `prettier --write`. Match the surrounding style. `npm run check` must pass with 0 lint warnings.

## Review Focus

1. **A word that is both in an earlier lesson and in this one** must appear once in the lesson session. Pinned in Task 2 (`lessonWritingIds` dedupe test).
2. **A disambiguated word id** like `word:长[cháng]` must be judged by its hanzi `长`, not by the `[cháng]` suffix, in both the Han-only check and the length check. Pinned in Task 1 (`getWritingMistakeIds`) and Task 2.
3. **Syncing with a device on the old app** may drop `lastWrong`. The merge must still pick by `lastReviewedAt`, and nothing may throw. Pinned in Task 1 (merge test).
4. **Opening `?focus=writing&course=x&lesson=y` for a missing course or lesson** shows the existing `NotFoundPage`, not a crash or an empty session. Pinned in Task 2.
5. **The Home count must match the session:** after the last wrong word is written correctly, the button disappears. Pinned in Task 3 (the count uses the same `getWritingMistakeIds`).

---

### Task 1: Remember the last writing result; list the words written wrong

**Files:**
- Modify: `src/features/progress/types.ts` (`ItemProgress`), `src/features/progress/progress.ts` (`recordWritingAnswer`), `src/features/progress/storage.ts` (`isItemProgress`), `src/features/practice/writing.ts`
- Test: `src/features/progress/progress.test.ts`, `src/features/progress/storage.test.ts`, `src/features/sync/merge.test.ts`, `src/features/practice/writing.test.ts`

**Interfaces:**
- Produces:
  - `ItemProgress.lastWrong?: true`
  - `getWritingMistakeIds(progress: ProgressData): StudyItemId[]` in `practice/writing.ts`: writable-by-text (Han-only hanzi, ≤ 4 characters, hanzi taken from the id before any `[`), `lastWrong === true`, sorted by `timesWrong` descending then `itemId`.
  - `hanziOfId(id: StudyItemId): string`, exported from `practice/writing.ts`: the text after `:` and before any `[`.

- [ ] **Step 1: Write the failing tests**
  - `progress.test.ts`, test "recordWritingAnswer remembers a failed last attempt and forgets it on a pass":
    - after a wrong answer, `progress.writing[id].lastWrong` is `true`;
    - after a correct answer, it is `undefined` (key absent);
    - `progress.items` is unchanged.
  - `storage.test.ts`:
    - a saved writing record with `lastWrong: true` loads with it;
    - one with `lastWrong: 'x'` loads **without** it, and the record is kept, not dropped.
  - `merge.test.ts`: local has `lastWrong: true` at `lastReviewedAt` T2, remote has no field at T1. The merge keeps `lastWrong: true`. Swap the dates and the field is gone.
  - `writing.test.ts`, `getWritingMistakeIds`:
    - returns only records with `lastWrong`;
    - orders `timesWrong` 3 before 1;
    - skips `word:abc` (not Han) and a 5-character word;
    - keeps `word:长[cháng]`;
    - ignores `progress.items`.

- [ ] **Step 2: Run the tests and see them fail.**
  Run `npx vitest run src/features/progress src/features/sync src/features/practice/writing.test.ts`.
  Expected: the new tests FAIL.

- [ ] **Step 3: Implement.**
  - `recordWritingAnswer` builds the record with `answeredRecord`, then adds `lastWrong: true` when `!correct`.
  - `isItemProgress` stays permissive. The loader strips a `lastWrong` that is not `true`, as with other optional fields.
  - The merge needs no change if the test passes, because it already picks whole records.

- [ ] **Step 4: Run the tests and see them pass.** Same command. Expected: PASS.

- [ ] **Step 5: Commit:** `git commit -m "Writing: remember a failed last attempt; list the words written wrong"`.

### Task 2: Lesson and mistakes sessions on the Practice writing page

**Files:**
- Modify: `src/features/practice/writing.ts`, `src/pages/PracticePage.tsx` (`PracticePage` routing ~line 112, `WritingPractice` ~line 390, `WritingSession` ~line 411), `src/i18n/vi.ts`, `src/i18n/en.ts`
- Test: `src/features/practice/writing.test.ts`, `src/pages/PracticePage.test.tsx`

**Interfaces:**
- Consumes: `getWritingMistakeIds`, `hanziOfId` (Task 1). `findGroup(course, id)` and `usePublishedCourses()` from `features/courses`.
- Produces:
  - `isWritable(item: StudyItem): boolean`: Han-only, ≤ 4, has a meaning label. `canWrite` becomes `isWritable(item) && mastery ≥ WRITING_MIN_LEVEL`.
  - `lessonWritingIds(group: LessonGroup): StudyItemId[]`: every part's `words` in order, deduplicated, Han-only and ≤ 4 by `hanziOfId`.
  - `WritingPractice({ source }: { source: WritingSource })` with `type WritingSource = { kind: 'known' } | { kind: 'lesson'; title: string; itemIds: StudyItemId[] } | { kind: 'mistakes' }`.
  - How each source builds its items in `WritingSession`:
    - `known` uses `selectWritingItems`, as today;
    - `lesson` uses the ids in order, filtered by `isWritable`, unlimited and unshuffled;
    - `mistakes` uses `getWritingMistakeIds(current)` filtered by `isWritable` and sliced to `sessionSize`.

- [ ] **Step 1: Write the failing tests**
  - `writing.test.ts`:
    - `lessonWritingIds` keeps order across parts;
    - it dedupes a word in two parts;
    - it skips a 5-character word and a non-Han word;
    - it keeps `word:长[cháng]`.
  - `PracticePage.test.tsx`, with a published course fixture whose group `l1` has parts `l1~v1` and `l1~v2`, and progress with **no** recognition records:
    - `?focus=writing&course=<slug>&lesson=l1`: the session shows `Card 1 of N` with N = the lesson's writable word count, and the header reads `Luyện viết: <lesson title>` in English as `Writing: …`. The first prompt is the first word in lesson order.
    - `?focus=writing&course=<slug>&lesson=nope`: renders `NotFoundPage`.
    - `?focus=writing-mistakes`, with two writing records `lastWrong: true` (`timesWrong` 1 and 3): the session's first card is the `timesWrong` 3 word.
    - `?focus=writing-mistakes` with none shows `No words written wrong left.` and a link to Home `/`.
    - `?focus=writing` alone still requires mastery: keep the existing tests green.

- [ ] **Step 2: Run the tests and see them fail.**
  Run `npx vitest run src/features/practice/writing.test.ts src/pages/PracticePage.test.tsx`. Expected: FAIL.

- [ ] **Step 3: Implement.**
  - **Routing in `PracticePage`, before the `focus === 'writing'` line:**
    - `focus === 'writing-mistakes'` → `<WritingPractice source={{ kind: 'mistakes' }} />`.
    - `focus === 'writing'` with both `course` and `lesson` → a small `LessonWriting` component. It resolves `usePublishedCourses()`, waits while the status is loading, and renders `NotFoundPage` when the course or group is missing. Otherwise it renders `WritingPractice` with the `lesson` source. The title is `pickLocalized(group.title, language)`.
  - **Page title:** `known` keeps `practice.writingTitle`. The others use `practice.writingLessonTitle` or `practice.writingMistakesTitle`.
  - **Empty session:** the empty card for `mistakes` uses `practice.writingMistakesEmpty` with a link to `/` labelled `nav.dashboard`.
  - **Restart:** `createSession` re-runs the same source builder, so the lesson list is identical.

- [ ] **Step 4: Run the tests and see them pass.** Same command, then `npm run check`. Expected: all pass, 0 warnings.

- [ ] **Step 5: Commit:** `git commit -m "Practice writing: a course lesson's words, or the words written wrong"`.

### Task 3: Entry points — lesson page, locked lessons on the path, Home

**Files:**
- Modify: `src/pages/courses/LessonOverviewPage.tsx`, `src/pages/courses/CoursePage.tsx` (locked node, ~line 134-139), `src/features/courses/components/CourseToday.tsx`, `src/i18n/vi.ts`, `src/i18n/en.ts`
- Test: `src/pages/courses/LessonOverviewPage.test.tsx`, `src/pages/courses/CoursePages.test.tsx`, `src/features/courses/components/CourseToday.test.tsx`

**Interfaces:**
- Consumes: `lessonWritingIds`, `getWritingMistakeIds` (Tasks 1–2). The URLs from Global Constraints.
- Produces: nothing for later tasks.

- [ ] **Step 1: Write the failing tests**
  - **`LessonOverviewPage.test.tsx`:**
    - an open lesson shows link `Practice writing this lesson (n words)` with `href` `/study/practice?focus=writing&course=<slug>&lesson=<group id>`, where n is `lessonWritingIds(group).length`;
    - a **locked** lesson shows the same link, and still shows the locked message with no part links;
    - a lesson with no writable words has no such link.
  - **`CoursePages.test.tsx`:** a locked node is now a link to `/courses/<slug>/lessons/<group id>`. Its accessible name still contains `Locked` (`t('courses.locked')`).
  - **`CourseToday.test.tsx`:**
    - with two `lastWrong` writing records, link `Review words written wrong (2)` → `/study/practice?focus=writing-mistakes`;
    - with none, no such link;
    - with mistakes but nothing due, no review allowed and a lesson to continue (the branch that returns `null` today), the mistakes link is shown.

- [ ] **Step 2: Run the tests and see them fail.**
  Run `npx vitest run src/pages/courses src/features/courses/components/CourseToday.test.tsx`. Expected: FAIL.

- [ ] **Step 3: Implement.**
  - **`LessonOverviewPage`:** a secondary `ButtonLink` under the continue or locked area, rendered whenever n > 0, including when `locked`.
  - **`CoursePage`:** the locked branch becomes a `Link` with the same node markup and an `sr-only` `courses.locked`.
  - **`CourseToday`:**
    - read `useProgress().progress` and render the mistakes `ButtonLink` (secondary) next to `review`;
    - each branch that shows `review`, or returns `null` because there is no review, must now also show the mistakes link when n > 0.

- [ ] **Step 4: Run the tests and see them pass,** then run `npm run check`. Expected: all pass, 0 warnings.

- [ ] **Step 5: Commit:** `git commit -m "Writing practice: buttons on the lesson page (locked lessons too) and on Home"`.
