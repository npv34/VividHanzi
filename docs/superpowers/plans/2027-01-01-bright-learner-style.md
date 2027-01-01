# Bright Learner Style Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the learner app the approved style B: bright colours, raised buttons, motion on answers, a winding course path and a celebrating summary.

**Architecture:** Colours and button depth are CSS variables in `src/index.css`; admin puts the old values back in `admin/src/admin.css`. Motion is a handful of CSS classes in the same file, all inside one `prefers-reduced-motion: no-preference` block. The only logic changes are a run counter in the lesson session state and counting lesson questions for the day.

**Tech Stack:** React 19, Tailwind 4, Vitest + Testing Library. No new dependency.

**Spec:** `docs/superpowers/specs/2027-01-01-bright-learner-style-design.md`

## Global Constraints

- No new library, no font download, no XP, hearts, ranking or mascot.
- Text contrast 4.5:1 or more, light and dark.
- Admin looks as it does today; logo, icons and sounds do not change.
- All new motion is off under `prefers-reduced-motion`; content then shows in its final state. Write entrances as `from` keyframes only.
- Nothing waits for an animation: "Continue" works at once.
- Every new text goes in both `src/i18n/vi.ts` and `src/i18n/en.ts`. Code comments in English, in the style around them.
- Never run `prettier --write`: the repo has no prettier config.
- One branch and one PR per task, each branch started from updated `main` after the previous PR is merged. Before each PR: `npm run check`, `npm run build`, `npm run build:admin`.
- An existing test changes only when it checks exactly what the spec changes.

## Review Focus

1. Resuming a lesson: questions answered before leaving are not counted for the day again (Task 4).
2. A long lesson title at 320px wraps beside its node, never cut or overflowing (Task 3, by eye).
3. Undo in a review puts the run back too: no praise one answer early (Task 2).
4. Goal already passed: the ring is full and reads 26/20, `aria-valuenow` stays within the max (Task 4).
5. Admin preview of a lesson: the summary renders and writes nothing for the day (Task 4).

---

### Task 1: Colours, raised buttons, progress bar

**Files:**
- Create: `scripts/theme/contrast.test.ts`
- Modify: `src/index.css`, `admin/src/admin.css`, `index.html:39,77,83`, `public/manifest.webmanifest`, `src/components/ui/buttonStyles.ts`, `src/components/ui/ProgressBar.tsx`, `src/features/practice/components/ChoiceParts.tsx`, `src/features/practice/components/MatchQuestion.tsx`, `src/features/lessons/components/SentenceOrderQuestion.tsx`, `src/features/lessons/components/LessonFeedback.tsx`

**Interfaces:**
- Produces: colour tokens `gold`, `on-gold`, `gold-soft`, `accent-hover`, `accent-edge`, `success-edge`, `danger-edge`; class `raised`, whose edge colour is the variable `--edge`; variables `--btn-lip`, `--bar-height`, `--bar-shine`.

- [ ] **Step 1: Write the failing test** `scripts/theme/contrast.test.ts`. Read `src/index.css` with `readFileSync` (Vitest returns an empty string for `index.css?raw`; the test lives in `scripts/`, where Node types are available), parse the `@theme` block as light and the `html[data-theme='dark']` block as dark (dark falls back to light for missing tokens), and compute the WCAG ratio.

```ts
const PAIRS: [text: string, backgrounds: string[]][] = [
  ...['ink', 'ink-muted', 'tone-1', 'tone-2', 'tone-3', 'tone-4', 'tone-5'].map(
    (text): [string, string[]] => [text, ['paper', 'surface', 'accent-soft', 'success-soft', 'danger-soft']],
  ),
  ['accent-strong', ['paper', 'surface', 'accent-soft']],
  ['success', ['success-soft']],
  ['danger', ['danger-soft']],
  ['on-accent', ['accent', 'accent-hover', 'success', 'danger']],
  ['on-gold', ['gold']],
  ['ink', ['gold-soft']],
  ['ink-muted', ['gold-soft']],
]
// it.each over both themes and every pair:
expect(contrast(colors[text]!, colors[background]!)).toBeGreaterThanOrEqual(4.5)
```

Add `'the browser bar and the splash use the paper colour'`: `index.html` contains the light `paper` twice and the dark `paper` once; the manifest's `background_color` and `theme_color` equal the light `paper`.

- [ ] **Step 2:** `npx vitest run scripts/theme/contrast.test.ts`. Expected: FAIL (`gold` is undefined).

- [ ] **Step 3: Set the tokens** in `src/index.css`. The 13 existing names and `gold`/`on-gold` take the values of the spec's table (§1). The rest:

| Token | Light | Dark |
|---|---|---|
| gold-soft | `#ffe9bd` | `#3d3019` |
| accent-hover | `#c4331b` | `#ff9078` |
| accent-edge | `#aa2a14` | `#b8452b` |
| success-edge | `#0a5340` | `#2b8d6c` |
| danger-edge | `#8d1536` | `#b84f69` |
| tone-2 | `#a94c07` | unchanged |
| tone-3 | `#2b7630` | unchanged |
| tone-5 | `#636a77` | unchanged |

Update the comments that describe the old palette. Put the two `paper` values in `index.html` and the manifest.

- [ ] **Step 4: Add the depth** to `src/index.css`:

```css
:root {
  --btn-lip: 4px;
  --bar-height: 0.75rem;
  --bar-shine: 0.3;
}
@layer components {
  /* A block with a thick lower edge that sinks when pressed; --edge is the edge's colour */
  .raised {
    box-shadow: 0 var(--btn-lip) 0 var(--edge, var(--color-line));
  }
  .raised:active:not(:disabled) {
    translate: 0 var(--btn-lip);
    box-shadow: none;
  }
  .raised:disabled {
    box-shadow: none;
  }
}
```

- [ ] **Step 5: Use it.**
  - `buttonStyles.ts`: primary, secondary and danger get `raised` with edge `accent-edge`, `line` and `danger-edge`; `danger-quiet` stays flat. Primary hovers to `accent-hover`, secondary to `accent-soft`. `transition-colors` becomes `transition`.
  - `OptionButton`, `PairButton`, the word tiles of `SentenceOrderQuestion`: `raised`, edge `line`; edge `accent`, `success` or `danger` in those states. An `OptionButton` is `disabled` once checked, so the right and wrong options are flat by then: accepted.
  - The "Continue" button of `LessonFeedback`: `raised`, edge `success-edge` or `danger-edge`.
  - `ProgressBar`: height `var(--bar-height)`; the fill gets a white strip over its upper part with opacity `var(--bar-shine)`.

- [ ] **Step 6: Keep admin as it is.** In `admin/src/admin.css`, a `@theme` block after the import restates the old light value of every colour changed in Step 3 (copy them from `git show main:src/index.css`), with `accent-hover: #8f3222`; and `:root { --btn-lip: 0px; --bar-height: 0.5rem; --bar-shine: 0; }`. Secondary buttons there now hover to `accent-soft` instead of `paper`: accepted. Admin has no dark theme.

- [ ] **Step 7:** `npx vitest run scripts/theme/contrast.test.ts`. Expected: PASS. Then `npm run check` and both builds: all pass.

- [ ] **Step 8: Look.** Learner app (`npm run dev`) at 320, 390 and 1280px, light and dark: Home, a course, a choice question, Dictionary, Profile, Settings. No button edge is cut off, and a button on an accent card still stands out. Admin (`npm run dev:admin`): compare the sign-in page with `main`; the pages behind sign-in need the owner's account, so say so in the PR if they were not seen.

- [ ] **Step 9: Commit** `feat(learner): brighter colors and raised buttons; admin keeps its look`, with the spec and this plan.

---

### Task 2: Motion on answers and praise for a run

**Files:**
- Create: `src/features/lessons/runContext.ts`
- Modify: `src/index.css`, `src/features/lessons/session.ts`, `src/features/lessons/LessonPlayer.tsx`, `src/features/lessons/ReviewSession.tsx`, `src/features/lessons/components/LessonStepView.tsx`, `src/features/lessons/components/LessonFeedback.tsx`, `src/features/practice/components/ChoiceParts.tsx`, `src/features/practice/components/MatchQuestion.tsx`, `src/i18n/vi.ts`, `src/i18n/en.ts`
- Test: `session.test.ts`, `ReviewSession.test.tsx`, `components/LessonFeedback.test.tsx` (all under `src/features/lessons/`)

**Interfaces:**
- Produces: `LessonSessionState.run: number`; `RunContext: Context<number | undefined>` (right answers in a row before the current step; `undefined` means no praise); optional prop `run?: number` of `LessonStepView`, which provides the context; CSS classes `anim-up`, `anim-pop`, `anim-hop`, `anim-shake`.

- [ ] **Step 1: Write the failing tests.**

`session.test.ts` (there, `drill` is a flashcard and `order` a graded question):

```ts
describe('the run of right answers', () => {
  it('grows with each right answer, also a redone one, and a wrong one ends it', () => {
    let s = answerStep(startLessonSession([order, order, order]), true)
    expect(s.run).toBe(1)
    s = answerStep(s, false)
    expect(s.run).toBe(0)
    s = answerStep(s, true)
    s = answerStep(s, true) // the redone question
    expect(s.run).toBe(2)
  })

  it('a step without a grade and a flashcard leave it as it is', () => {
    let s = answerStep(startLessonSession([order, intro, drill('a'), drill('b')]), true)
    s = continueStep(s)
    s = answerStep(s, true)
    s = answerStep(s, false)
    expect(s.run).toBe(1)
  })
})
```

`LessonFeedback.test.tsx`, rendering inside `<RunContext value={run}>`:

```ts
it.each([[4, '5 in a row!'], [9, '10 in a row!']])('after %i right answers, one more is praised', ...)
  // expect(screen.getByText(text)).toBeInTheDocument()
it.each([0, 3, 5])('no praise between the marks (%i before)', ...)   // queryByText(/in a row!/) is null
it('a wrong answer is never praised', ...)                           // run 4, correct={false}
it('no praise outside lessons and reviews', ...)                     // no provider, correct
```

`ReviewSession.test.tsx`: `'undo takes the praise back'`: six two-option questions; answer five right (the fifth shows "5 in a row!"), press Undo, answer the fifth wrong, then the sixth right: "in a row!" is not shown.

- [ ] **Step 2:** `npx vitest run src/features/lessons`. Expected: the new tests FAIL.

- [ ] **Step 3: Implement the run.** `startLessonSession` starts at 0. In `answerStep`, a graded step that is not a flashcard (`kind: 'practice'`, `exercise.type: 'flashcard'`) sets `run` to `correct ? run + 1 : 0`. It is not saved with the lesson. `LessonPlayer` and `ReviewSession` pass `run={state.run}`; `QuizPlayer` passes nothing.

- [ ] **Step 4: Show it.** The feedback appears before the answer reaches the session, so `LessonFeedback` counts `run + 1` when `correct`, and at a multiple of 5 shows a `bg-gold text-on-gold` pill above the title, inside the element with `feedbackId` so it is read out. Messages: `'lesson.run'`: `'{count} câu đúng liền!'` and `'{count} in a row!'`.

- [ ] **Step 5: Add the motion** to `src/index.css`, in one `@media (prefers-reduced-motion: no-preference)` block:

| Class | Motion | Where |
|---|---|---|
| `anim-up` | from 70% lower, 250ms | the content of the feedback panel |
| `anim-pop` | from scale 0.4 and transparent, 400ms, slight overshoot | the ✓/✗ icon and the pill |
| `anim-hop` | up 8px and back, 400ms | the right option, a matched pair |
| `anim-shake` | 6px left and right, 350ms | the wrong option, a wrong pair |

The bottom bar scrolls its overflow: check that `anim-up` shows no scrollbar while it plays.

- [ ] **Step 6:** `npx vitest run src/features/lessons src/features/practice`. Expected: PASS. Then `npm run check` and both builds.

- [ ] **Step 7: Look** at a lesson at 390px, light and dark: right, wrong, five in a row, a matching exercise; then with "reduce motion" on.

- [ ] **Step 8: Commit** `feat(learner): answers move, and five right in a row are praised`.

---

### Task 3: The winding course path

**Files:**
- Create: `src/features/courses/components/LessonPath.tsx`
- Modify: `src/pages/courses/CoursePage.tsx` (the `<ol>` and the chapter heading), `src/index.css`
- Test: `src/pages/courses/CoursePages.test.tsx`

**Interfaces:**
- Produces: `LessonPath({ base, course, groups, firstNumber, state, next, language })`, the `<ol>` of one chapter, moved out of `CoursePage`. `firstNumber` is the number of its first lesson in the whole course.

- [ ] **Step 1: Write the failing tests** in the `CoursePage` describe:
  - `'the nodes of a chapter are joined by a line that is not read out'`: in a chapter of n lessons, `getAllByTestId('path-line')` has n − 1 elements, each with `aria-hidden="true"`.
  - `'the chapter heading shows where the chapter stands'`: the heading of the chapter being studied has class `bg-accent`, a finished one `bg-success`, a later one neither.

- [ ] **Step 2:** `npx vitest run src/pages/courses/CoursePages.test.tsx`. Expected: the two new tests FAIL.

- [ ] **Step 3: Move the list** to `LessonPath` unchanged; the existing tests still pass. Links, texts for screen readers, the card of the current lesson ("You are here", part bars, Continue, test out) and lesson numbers all stay.

- [ ] **Step 4: Lay it out.**
  - The centre of node *i* of a chapter is at `[38, 18, 38, 62][i % 4]` percent of the list's width. Each row starts with a 72px slot that holds the node, centred.
  - The title is beside the node: right of it, or left for 62%. It fills the space to the edge, wraps without a line limit and is centred on the slot while it fits; a longer one makes the row taller. Node and title stay one link.
  - Nodes are `raised`, edge `success-edge`, `accent-edge`, or `line` for locked and open ones. The current one moves gently up and down: class `anim-bob`, 5px, 1.8s, endless, in the reduced-motion block.
  - The card of the current lesson is under its node, full width, above the line.
  - The line: in every row but the last, an SVG from this node's centre to the next one's, behind the nodes, `preserveAspectRatio="none"`, a 14px `line` stroke with `vector-effect: non-scaling-stroke`, curve `M x1 0 C x1 50 x2 50 x2 100`. It is absolutely placed from 36px below the top of its row to 36px below the top of the next, so any row height works.
  - Chapter heading: `raised`; `bg-accent text-on-accent` while studied, `bg-success text-on-accent` when finished, `bg-paper` for later ones.

- [ ] **Step 5:** `npx vitest run src/pages/courses`. Expected: PASS. Then `npm run check` and both builds.

- [ ] **Step 6: Look** at 320, 390 and 1280px, light and dark: a course just begun, one mid-way, one finished; a folded chapter opened; a title of 40 characters or more; the same with "reduce motion" on. No sideways scroll.

- [ ] **Step 7: Commit** `feat(learner): the course path winds, and chapters show where they stand`.

---

### Task 4: The summary celebrates, and lesson questions count for the day

**Files:**
- Create: `src/features/progress/components/GoalRing.tsx`, `src/features/progress/components/GoalRing.test.tsx`, `src/components/ui/Confetti.tsx`
- Modify: `src/features/lessons/LessonPlayer.tsx:275-281`, `src/features/lessons/LessonSummary.tsx`, `src/features/practice/components/SessionSummary.tsx`, `src/index.css`, `src/i18n/vi.ts`, `src/i18n/en.ts`
- Test: `LessonPlayer.test.tsx`, `LessonSummary.test.tsx` (under `src/features/lessons/`), `src/features/practice/components/PracticeSession.test.tsx`

**Interfaces:**
- Produces: `GoalRing({ now }: { now: Date })`, which reads today's answers and the goal as `DailyGoal` does; `Confetti()`.

- [ ] **Step 1: Write the failing tests for counting** in `LessonPlayer.test.tsx`, with the two-question `text` lesson of the describe "a part passes once every missed question is redone right":

```ts
it('a question of a lesson counts for the day once: the first answer, right or wrong', ...)
  // Sai, Đúng, then the redone one Đúng → today(storage) equals [{ answers: 2, correct: 1 }]
it('resumed, it does not count the earlier answers again', ...)
  // answer one, unmount, play again with the same storage, answer the other → answers: 2
it('a preview counts no question', ...)
  // persist false → today(storage) equals []
```

- [ ] **Step 2:** `npx vitest run src/features/lessons/LessonPlayer.test.tsx`. Expected: the first two FAIL.

- [ ] **Step 3: Count them.** In `answer`, `recordStudy` runs for `step.kind === 'lesson'` as it does for `'lecture-ask'`: with `persist`, and not for a redone question. `practice` and `writing` steps are already counted by `recordResult`: do not count them twice.

- [ ] **Step 4:** Run it again. Expected: PASS.

- [ ] **Step 5: Write the failing tests for the summary.**
  - `GoalRing.test.tsx`, with saved activity for today and a goal of 20: 18 answers show `18/20` and "2 more to reach it"; 26 show `26/20` and "Goal reached for today. Nice work!", with `aria-valuenow="20"` on the progressbar; 0 show `0/20`.
  - `LessonSummary.test.tsx`: `getByTestId('confetti')` when passed, none when not; the progressbar "Daily goal" is there in both cases.
  - `PracticeSession.test.tsx`: the end of a session shows the ring and the confetti, also with a wrong answer.

- [ ] **Step 6:** `npx vitest run src/features/progress src/features/lessons src/features/practice`. Expected: the new tests FAIL.

- [ ] **Step 7: Implement.**
  - `GoalRing`: a full circle of about 10rem, `line` track, `gold` arc with a round end, `role="progressbar"` labelled as in `DailyGoal`, its value capped at the goal. In the middle the true `{answers}/{goal}` and the new message `'goal.answersToday'`: `'câu hôm nay'` / `'answers today'`. Below it, `goal.met` or `goal.remaining`. The arc grows from 0 in 1s. No arc at 0 answers.
  - `Confetti`: 32 pieces with position, delay and colour (`accent`, `gold`, `success`, `tone-4`) taken from their index; `data-testid="confetti"`, `aria-hidden`, fixed over the screen, `pointer-events-none`, overflow hidden. They fall once, within 2.2s delays included, and end transparent. Not displayed under reduced motion.
  - `LessonSummary`: the ring replaces the trophy and the arm, whose icons are deleted; `Confetti` when `passed`. Tiles are `bg-success-soft`, `bg-gold-soft`, `bg-accent-soft` in order, each with `anim-pop`, 0.15s apart.
  - `SessionSummary`: the ring under the title, and `Confetti` always.

- [ ] **Step 8:** Run Step 6's command. Expected: PASS. Then `npm run check` and both builds.

- [ ] **Step 9: Look** at 320 and 390px, light and dark: a passed part, a failed one, a review, the check-in that follows, the lesson preview in admin; then with "reduce motion" on.

- [ ] **Step 10: Commit** `feat(learner): the summary celebrates and shows the daily goal; lesson questions count for the day`.
