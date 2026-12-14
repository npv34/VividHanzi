# Adaptive Review Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Review sessions lean towards the learner's weak skills, ask harder exercise types only once a word has been answered right, and Home names today's focus skill.

**Architecture:**
- A new pure module `src/features/practice/adaptive.ts` holds the skill factors, the difficulty tiers and `focusSkill`.
- `createSessionExercises` computes the factors once per session and passes them to `pickDefinition`. It also filters the candidates by difficulty tier, with a safety net.
- `CourseToday` shows the focus line inside its shared `review` fragment.

**Tech Stack:** React 19, TypeScript, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-14-adaptive-review-design.md`

## Global Constraints

- **Constants**, exported from `adaptive.ts`:
  - `MIN_SKILL_ANSWERS = 20`
  - `WEAKNESS_BOOST = 2`
  - `FOCUS_BELOW = 0.8`
- **Skill factor:** `1 + WEAKNESS_BOOST × (1 − accuracy)` when the skill has `answers ≥ MIN_SKILL_ANSWERS`, else `1`. Only for recognition skills (`meaning`, `pinyin`, `tones`). Writing is unaffected.
- **New weight in `pickDefinition`:** `1 / (1 + streak) × factor[EXERCISE_SKILLS[type]]` (factor 1 for `writing`).
- **Difficulty tiers by the item's `timesCorrect`** (`progress.items[id]?.timesCorrect ?? 0`). Never use `masteryLevel`.
  - `flashcard`, `meaning-choice`, `match-meaning`: always;
  - `hanzi-choice`, `pinyin-choice`, `match-pinyin`: from 1;
  - `tone-choice`: from 2.
- **Safety net:** if the tier filter leaves no candidate for an item, use the unfiltered candidates.
- **No filtering** when `definitions.length === 1` (`?type=` sessions). Lessons and writing-only sessions are untouched.
- **`focusSkill(progress, enabledTypes)`:**
  - returns the recognition skill with the lowest accuracy among those with `answers ≥ 20`, `accuracy < 0.8`, and at least one enabled exercise type of that skill;
  - returns `undefined` when there is none.
- **Text:** add `today.focus` to `src/i18n/vi.ts` ('Hôm nay tập trung: {skill} ({percent}% đúng)') and `src/i18n/en.ts` ("Today's focus: {skill} ({percent}% right)").
  - The skill name comes from the existing `skills.meaning`, `skills.pinyin` or `skills.tones`.
  - `percent` is `Math.round(accuracy × 100)`.
- **Prettier:** do not run `prettier --write`. `npm run check` must pass with 0 warnings.

## Review Focus

1. **A word missed many times** (`timesCorrect` 0, many `timesWrong`) still gets asked, with easy types only. It must never be dropped from the session. Pinned in Task 1 (safety net and tier test).
2. **A learner with fewer than 20 answers in every skill** gets today's behaviour exactly (all factors 1) and no focus line. Pinned in Task 1 and Task 2.
3. **A learner who disabled every tone type in Settings** sees no "Thanh điệu" focus. Pinned in Task 1 (`focusSkill` enabled types) and Task 2.
4. **A `?type=tone-choice` session with new words** still builds tone questions (no tier filter when there is one definition). Pinned in Task 1.
5. **Weights stay positive:** a skill at 100% accuracy keeps factor 1, so every buildable type keeps a non-zero chance. Pinned in Task 1.

---

### Task 1: Adaptive exercise choice

**Files:**
- Create: `src/features/practice/adaptive.ts`, `src/features/practice/adaptive.test.ts`
- Modify: `src/features/practice/session.ts` (`createSessionExercises` ~line 44, `pickDefinition` ~line 83)
- Test: `src/features/practice/session.test.ts`

**Interfaces:**
- Produces (`adaptive.ts`):
  - `skillFactors(progress: ProgressData): Record<RecognitionSkill, number>`
  - `allowedByDifficulty(type: ExerciseType, timesCorrect: number): boolean`
  - `focusSkill(progress: ProgressData, enabledTypes: readonly ExerciseType[]): { skill: RecognitionSkill; accuracy: number } | undefined`
  - the three constants.
- `pickDefinition(candidates, item, progress, random, factors?: Record<RecognitionSkill, number>)`: `factors` is optional, and when omitted behaves exactly as today.

- [ ] **Step 1: Write the failing tests (`adaptive.test.ts`)**
  - **`skillFactors`:**
    - 19 tone answers at 0% gives `tones` 1;
    - 20 answers at 55% gives 1.9 (`toBeCloseTo`);
    - 100% gives 1;
    - no answers gives 1.
  - **`allowedByDifficulty`:**
    - `tone-choice` is false at 0 and 1, true at 2;
    - `hanzi-choice` is false at 0, true at 1;
    - `flashcard` is true at 0.
  - **`focusSkill`:**
    - pinyin 70% and tones 55% (both ≥ 20 answers) gives `tones`, 0.55;
    - with `tone-choice` not in the enabled types, it gives `pinyin`;
    - all ≥ 80% gives `undefined`;
    - fewer than 20 answers gives `undefined`.
- [ ] **Step 2: Write the failing tests (`session.test.ts`)**
  - **Weak skill favoured:** with a fixed sequence of `random` values and factors `{ tones: 1.9, meaning: 1, pinyin: 1 }`, `pickDefinition` over `[meaning-choice, tone-choice]` with equal streaks picks `tone-choice` for a draw in (1/2.9, 1). Each weight stays > 0.
  - **Easy types for a never-right word:** `createSessionExercises` for an item with `timesCorrect` 0 never yields `tone-choice`, `hanzi-choice` or `pinyin-choice` over 50 seeded runs.
  - **Harder types unlocked:** an item with `timesCorrect` 2 can yield `tone-choice`.
  - **Safety net:** with `definitions: [toneDef, hanziDef]` (two definitions) and `timesCorrect` 0, an exercise is still produced.
  - **Single definition:** `definitions: [toneDef]` and `timesCorrect` 0 yield `tone-choice`.
- [ ] **Step 3: Run the tests and see them fail.**
  Run `npx vitest run src/features/practice/adaptive.test.ts src/features/practice/session.test.ts`. Expected: FAIL.
- [ ] **Step 4: Implement.**
  - `skillFactors` uses `summarizeSkills`.
  - `createSessionExercises` calls `skillFactors(progress)` once, filters `candidates` with `allowedByDifficulty` unless `definitions.length === 1` (falling back to the unfiltered list when empty), and passes the factors to `pickDefinition`.
- [ ] **Step 5: Run the tests and see them pass,** then `npm run check`. Expected: all pass, 0 warnings.
- [ ] **Step 6: Commit:** `git commit -m "Review: exercise types lean to weak skills; harder types once a word was answered right"`.

### Task 2: Today's focus on Home

**Files:**
- Modify: `src/features/courses/components/CourseToday.tsx`, `src/i18n/vi.ts`, `src/i18n/en.ts`
- Test: `src/features/courses/components/CourseToday.test.tsx`

**Interfaces:**
- Consumes: `focusSkill` (Task 1); `useProgress().progress`; `useSettings().settings.exerciseTypes`.

- [ ] **Step 1: Write the failing tests.** Use the existing `CoursesLoaded` probe pattern in that file.
  - With progress giving tones 11/20 right, and nothing else ≥ 20 answers, while a review is offered, the text `Today's focus: Tones (55% right)` appears.
  - With no skill under 80%, no `Today's focus` text.
  - With settings `exerciseTypes` lacking `tone-choice`, the same progress shows no tones focus.
- [ ] **Step 2: Run the tests and see them fail.**
  Run `npx vitest run src/features/courses/components/CourseToday.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Put a `<p className="text-sm text-ink-muted">` with `t('today.focus', …)` inside the shared `review` fragment, above the review button.
  - Render it only when the review button renders and `focusSkill` returns a skill.
- [ ] **Step 4: Run the tests and see them pass,** then `npm run check`. Expected: all pass, 0 warnings.
- [ ] **Step 5: Commit:** `git commit -m "Home: today's focus names the weakest skill"`.
