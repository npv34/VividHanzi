# Answer Sounds Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Play a short synthesized sound when an answer is shown right or wrong, and a short jingle on the lesson and practice summary screens, with a setting to turn it off.

**Architecture:** `playSound(kind)` in a new `src/features/sounds/sounds.ts` synthesizes each sound with the Web Audio API on one shared `AudioContext`. The callers already run an effect when a verdict appears (`LessonFeedback` vibrates there). They add a `playSound` call in that effect, guarded by a new `soundEffects` setting.

**Tech Stack:** React 19, TypeScript, Web Audio API, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-13-answer-sounds-design.md`

## Global Constraints

- No audio files and no new dependency. Every sound is synthesized.
- Lengths: correct ≈ 0.3 s, wrong ≈ 0.3 s, finish ≈ 1 s. Peak gain about 0.15–0.2.
- `playSound` never throws: it swallows every error and does nothing without `AudioContext`.
- The setting `soundEffects: boolean` defaults to `true`. When it is off, no sound plays.
- Strings go in both `vi.ts` and `en.ts`:
  - `settings.soundEffects`: vi "Âm hiệu ứng", en "Sound effects";
  - `settings.soundEffectsHint`: vi "Phát âm báo khi trả lời đúng, sai và khi xong bài.", en "Plays a sound for right and wrong answers and when you finish."
- House style: single quotes, no semicolons. Never run `prettier --write`. `npm run check` passes with lint at 0 warnings.

## Review Focus

1. **Re-renders:** the feedback panel re-renders while it is shown, for example during a dictionary lookup. The sound plays once per verdict, not on every render. Owner: Task 2.
2. **Old browsers:** a browser without `AudioContext`, or one where `resume()` rejects, gets no sound and no error. Owner: Task 1.
3. **Setting off:** with `soundEffects` off, nothing plays anywhere, summaries included. Owner: Task 2.

---

### Task 1: The sound module and the setting

**Files:**
- Create: `src/features/sounds/sounds.ts`, test `src/features/sounds/sounds.test.ts`
- Modify: `src/features/settings/settings.ts` (type, default, parse) and its test
- Modify: `src/pages/SettingsPage.tsx`: a `ToggleSetting` for `soundEffects` right after the `autoSpeak` one
- Modify: `src/i18n/vi.ts`, `src/i18n/en.ts`

**Interfaces:**
- Produces:
  - `export type SoundKind = 'correct' | 'wrong' | 'finish'`
  - `export function playSound(kind: SoundKind): void`
  - `Settings.soundEffects: boolean`

- [ ] **Step 1: Write the failing tests.**
  - `sounds.test.ts`, with a fake `AudioContext` stubbed through `vi.stubGlobal`. The fake records `createOscillator`/`createGain` calls and `state`, and its oscillators record `start`/`stop`. Tests:
    - `plays correct as two rising notes`: two oscillators, the second frequency higher.
    - `plays wrong as one lower note`
    - `plays finish lasting about a second`: the last stop time minus the first start is between 0.8 and 1.3.
    - `reuses one AudioContext across calls`
    - `resumes a suspended context`
    - `does nothing without AudioContext`
    - `swallows errors from the context`: a constructor that throws, and a `resume` that rejects; no throw and no unhandled rejection.
  - Settings test: `soundEffects defaults to true and keeps a saved false`.

- [ ] **Step 2: Run them.** `npx vitest run src/features/sounds src/features/settings`. Expected: FAIL.

- [ ] **Step 3: Implement** `sounds.ts`, the setting, the toggle and the strings. The module keeps the context in a module variable. Export a `resetSoundsForTests()` only if the tests need it, and name it that way.

- [ ] **Step 4: Run them.** Same command. Expected: PASS.

- [ ] **Step 5: Commit.** Message: `Sounds: synthesized right/wrong/finish sounds and a setting to turn them off`.

### Task 2: Play the sounds when verdicts and summaries appear

**Files:**
- Modify: `src/features/lessons/components/LessonFeedback.tsx`, in the effect that vibrates.
- Modify: `src/features/practice/components/ChoiceParts.tsx`, `AnswerFeedback`: add a mount effect, keyed on `isCorrect`.
- Modify: `src/features/lessons/LessonSummary.tsx` and `src/features/practice/components/SessionSummary.tsx`: play `finish` once on mount.
- Tests: the existing tests of these four components.

**Interfaces:**
- Consumes: `playSound`, `Settings.soundEffects` (Task 1), read with `useSettings().settings`.

- [ ] **Step 1: Write the failing tests.** Mock `../../sounds/sounds.ts` (adjust the path per file) with `vi.mock` and a `playSound` spy.
  - LessonFeedback:
    - `plays correct once when a right answer shows`, and `plays wrong for a wrong one`;
    - `does not play again on re-render`: rerender with the same props, and the spy is still called once;
    - `plays nothing with soundEffects off`: render with settings where `soundEffects: false`, following the way existing tests provide settings.
  - AnswerFeedback: the same three cases.
  - LessonSummary and SessionSummary: `plays finish once on mount`, and `nothing with soundEffects off`.

- [ ] **Step 2: Run them.** `npx vitest run src/features/lessons src/features/practice`. Expected: the new tests FAIL.

- [ ] **Step 3: Implement the calls.** The effect dependencies must keep it to one call per verdict: `[correct]` or `[isCorrect]`. Do not add `soundEffects` to the dependencies, or turning the setting on while a panel is shown would play a sound. Read the setting through a ref, or accept the setting value at mount; your choice, but test it.

- [ ] **Step 4: Run the full check.** Run `npm run check`. Expected: pass, with lint at 0 warnings.

- [ ] **Step 5: Commit.** Message: `Answers and summaries play their sound`.
