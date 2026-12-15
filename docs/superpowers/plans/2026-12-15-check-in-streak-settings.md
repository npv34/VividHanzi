# Check-in, Streak Page and Settings List Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A once-a-day check-in screen after studying, a streak page with a month calendar, and Settings as a list with one page per section.

**Architecture:** Everything about days is derived from `progress.activity`; only "shown today" is stored, on the device. The check-in wraps the exits of the two end-of-session summaries. Settings keeps its existing controls and moves them under `/settings/:section`.

**Tech Stack:** React 19, React Router 8, TypeScript, Tailwind 4 tokens, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-15-check-in-streak-settings-design.md`

## Global Constraints

- No new dependency, no database change, no coins or chests.
- Every string in `src/i18n/vi.ts` and `src/i18n/en.ts`. Colours from the tokens in `src/index.css`.
- Local calendar days (`src/lib/dates.ts`), weeks start on Monday.
- `npm run check` passes with 0 lint warnings. No `prettier --write`.
- Tasks 1-3 are PR 1, Task 4 is PR 2.

## Review Focus

1. Streak alive from yesterday, nothing answered today: the challenge shows today as still open, not as missed. *(Task 1)*
2. The fifth day was yesterday: today shows 0/5, a new round. *(Task 1)*
3. Corrupt or blocked localStorage: the app still works; the check-in may show again. *(Task 1)*
4. The admin lesson preview (`persist` false) never shows the check-in. *(Task 2)*
5. An old bookmark or typo such as `/settings/xyz` shows the not-found page. *(Task 4)*

---

### Task 1: Day logic

**Files:** Create `src/features/progress/checkIn.ts`, `src/features/progress/checkIn.test.ts`.

**Interfaces:**
- Consumes: `getCurrentStreak`, `addDays`, `toDateKey`, `readJson`, `writeJson`.
- Produces:
  - `CHALLENGE_DAYS = 5`
  - `type ChallengeDay = { date: Date; done: boolean; today: boolean }`
  - `getChallenge(activity, today: Date): { count: number; days: ChallengeDay[] }`, always 5 days
  - `type MonthDay = { date: Date; studied: boolean; today: boolean }`
  - `getMonthWeeks(activity, month: Date, today: Date): (MonthDay | null)[][]`, rows of 7 from Monday, `null` outside the month
  - `getFirstMonth(activity, today: Date): Date`, the first of the earliest studied month, else of this month
  - `isCheckInDue(activity, today: Date, storage?): boolean`
  - `markCheckInShown(today: Date, storage?): void`, key `hanzivocab.checkInShown`, value the `DateKey`

- [ ] **Step 1:** Write failing tests, with today = 15 Dec 2026 (a Tuesday):
  - `getChallenge`: no activity → count 0, days 15-19 Dec, none done; studied today only → 1, days 15-19; 7 days ending today → 2, days 14-18, the first two done; 3 days ending yesterday → 3, days 12-16, today not done *(Review Focus 1)*; 5 days ending yesterday → 0, days 15-19 *(Review Focus 2)*; 5 days ending today → 5, days 11-15, all done.
  - `getMonthWeeks` for Dec 2026: 5 rows, the first is `[null, 1, 2, 3, 4, 5, 6]`, 15 is `today`.
  - `getFirstMonth`: activity on 3 Oct 2026 → 1 Oct 2026; none → 1 Dec 2026.
  - `isCheckInDue`: false with no answer today; true after one; false after `markCheckInShown`; true again the next day once answered; true with `'not json'` stored; `markCheckInShown` does not throw when `setItem` throws *(Review Focus 3)*.
- [ ] **Step 2:** `npx vitest run src/features/progress/checkIn.test.ts`. Expected: FAIL, module missing.
- [ ] **Step 3:** Implement. Run again. Expected: PASS.
- [ ] **Step 4:** Commit "Check-in: five-day challenge, month weeks and once-a-day rule".

### Task 2: Check-in screen

**Files:**
- Create: `src/features/progress/components/ChallengeDays.tsx`, `FlameIcon.tsx`, `CheckInScreen.tsx`, `src/features/progress/useCheckIn.tsx`
- Modify: `src/features/lessons/LessonPlayer.tsx` (the `finished` branch), `src/features/practice/components/PracticeSession.tsx` and `SessionSummary.tsx`, both i18n files
- Test: `src/features/progress/useCheckIn.test.tsx`, plus a case in `src/pages/courses/LessonPage.test.tsx` and `PracticeSession.test.tsx`

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `ChallengeDays({ challenge })`: a list of 5 tiles; each says its date or `checkIn.today`, and for screen readers whether it is done
  - `FlameIcon({ className })`
  - `useCheckIn(enabled: boolean): { screen: ReactNode | null; leave: (action: () => void) => void }`. `leave` runs `action` at once when disabled or not due; otherwise it marks today as shown and sets `screen`, whose button runs `action`.

**Copy:**

| Key | vi | en |
|---|---|---|
| `checkIn.title` | Điểm danh thành công! | Checked in! |
| `checkIn.roundDone` | Đủ 5 ngày liên tiếp. Giỏi lắm! | Five days in a row. Well done! |
| `checkIn.continue` | Tiếp tục | Continue |
| `checkIn.today` | Hôm nay | Today |
| `checkIn.done` | đã học | studied |

- [ ] **Step 1:** Write failing tests:
  - `useCheckIn`: due → `leave(action)` shows the title and "1/5" and does not call `action` until the button is pressed; a second `leave` that day calls `action` at once; `enabled` false calls it at once *(Review Focus 4)*; a fifth day shows `checkIn.roundDone`.
  - Lesson: finishing a persisted part and pressing the summary's exit shows the check-in, and "Continue" then goes to the lesson page. Retry does not show it.
  - Practice: pressing home on the summary shows it, then Continue goes to `/`.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement. In `LessonPlayer` use `useCheckIn(persist)` around `onExit` and `onNext` of `LessonSummary`. `SessionSummary` takes `onHome: () => void` in place of its home link, and `PracticeSession` passes `leave(() => navigate('/'))`. The ✕ stays as it is.
- [ ] **Step 4:** `npm run check`. Expected: PASS.
- [ ] **Step 5:** Commit "Check-in screen after the first lesson or session of the day".

### Task 3: Streak page

**Files:**
- Create: `src/pages/StreakPage.tsx`, `src/pages/StreakPage.test.tsx`, `src/features/progress/components/GoalArc.tsx`, `MonthCalendar.tsx`
- Modify: `src/app/AppRoutes.tsx` (`streak`), `StreakChip.tsx` (a `Link` to `/streak`), `src/pages/DashboardPage.tsx`, `src/pages/courses/CoursePage.tsx`, i18n (add `formatMonthYear` in `src/i18n/index.ts`), tests that query the chip

**Interfaces:**
- Consumes: Tasks 1 and 2 (`ChallengeDays`, `FlameIcon`).
- Produces: `GoalArc({ value, goal })`, an SVG half circle with `role="progressbar"`; `MonthCalendar({ activity, today })`, a table with previous and next buttons.

**Copy:**

| Key | vi | en |
|---|---|---|
| `streak.title` | Chuỗi ngày học | Study streak |
| `streak.today` | Hôm nay: {answers}/{goal} câu trả lời | Today: {answers}/{goal} answers |
| `streak.challenge` | Thử thách 5 ngày | Five-day challenge |
| `streak.current` | Liên tiếp | In a row |
| `streak.longest` | Dài nhất | Longest |
| `streak.previousMonth` | Tháng trước | Previous month |
| `streak.nextMonth` | Tháng sau | Next month |
| `streak.open` | Xem chuỗi ngày học | See study streak |

- [ ] **Step 1:** Write failing tests: 12 answers of 20 gives a progressbar with `aria-valuenow` 12; 30 of 20 caps the arc but the text reads 30/20; current and longest streak are shown; the calendar marks studied days for screen readers; "next" is disabled in the current month and "previous" in the first studied month; a new learner sees 0/5 and no error; the dashboard chip links to `/streak`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement; `npm run check` passes.
- [ ] **Step 4:** View both screens in the browser at phone width, light and dark.
- [ ] **Step 5:** Commit "Streak page: today's goal, five-day challenge and month calendar". Open PR 1.

### Task 4: Settings as a list

**Files:**
- Create: `src/pages/settings/SettingsListPage.tsx`, `src/pages/settings/SettingsSectionPage.tsx`, `src/pages/settings/sections.tsx`
- Modify: `src/app/AppRoutes.tsx` (`settings`, `settings/:section`), i18n
- Move: the controls of `src/pages/SettingsPage.tsx` into `sections.tsx` unchanged, then delete it; split its test the same way

**Interfaces:**
- Produces: `SETTINGS_SECTIONS: { id: 'language' | 'study' | 'tones' | 'sound' | 'appearance' | 'app' | 'data' | 'about'; titleKey: MessageKey; value?: (settings: Settings) => string; Content: ComponentType }[]`. The account row is a plain link to `/profile`.

**Row values:** language → the interface language; study → `{goal}` answers a day; appearance → the theme's label; others → none.

- [ ] **Step 1:** Write failing tests: the list has 9 links with those values; every control of the old page is found on exactly one section page (interface and meaning language; session size, goal, exercise types; theme; tone colours, tone numbers, legend; auto speak, sound effects; install; export, reset; all sources, the licence text and the source link); each section page links back to `/settings`; `/settings/xyz` shows not found *(Review Focus 5)*.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement on a new branch from `main` after PR 1; `npm run check` passes.
- [ ] **Step 4:** View the list and two sections at phone width, light and dark.
- [ ] **Step 5:** Commit "Settings: a list with one page per section". Open PR 2.
