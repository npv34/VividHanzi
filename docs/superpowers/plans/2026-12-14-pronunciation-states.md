# Pronunciation Practice in Five States — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The word card and "Say this sentence" both move through ready → recording → analysing → correct / try again, with the result inside the card, a tone tip and a target to fix.

**Architecture:**
- **`PronunciationPractice`** is a shared component that shows the mic, the status line and the result frame. It takes the recording from its parent (`useVoiceRecording`) and runs the scorer itself, as `ToneCheck` does.
- **The parent** (`IntroStep` / `SpeakStep`) keeps the recording hook, the blob URL and the playback buttons, passed in as `ownVoice`.
- **`toneTip`** is a pure function that gives the tip and the target.

**Tech Stack:** React 19, TypeScript, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-14-pronunciation-states-design.md`

## Global Constraints

- **Optional practice.** The Continue button in the bottom bar is never covered or disabled by practice.
- **No changes to:** scoring, thresholds (`judgeTones`, word vs sentence mode), recording (`recorder.ts`, `useVoiceRecording`), or model download.
- **State, from data plus two local flags:**
  - `stopping` is set on the Stop tap and cleared when a new blob arrives.
  - `dismissed` is set by "Làm lại sau" / "Đọc lại" and cleared by a new recording.
  - The states are:
    - `ready`: no blob, or `dismissed`, or `sentenceTarget` is null, or the model is not ready;
    - `recording`: `phase === 'recording'` and not `stopping`;
    - `analysing`: `stopping`, or a blob with the model ready and no verdict yet;
    - then `good`, `mistakes`, `unclear` or `error` from the verdict.
  - While `phase === 'starting'` the mic button is disabled.
- **`ownVoice`** (the parent's playback buttons) shows whenever a blob exists and the state is neither `recording` nor `analysing`.
- **Model offer, download progress and failure** stay as today, shown in the result area. On the word card they appear only after the first recording.
- **Tips** (`toneTip(tone)` → message key):
  - 1 → `lesson.speak.tip.1`
  - 2 → `.2`
  - 3 → `.3`
  - 4 → `.4`
  - 5 or 0 → `.neutral`
  - The ready tip on the word card uses the first syllable of the first reading (`getSyllableTone`); if there is no tone, show no tip. On "Say this sentence" it is `lesson.speak.sentenceTip`.
  - The target in `mistakes` uses the first wrong char's `expected`. When `chars` is undefined it is `lesson.speak.genericTarget`.
- **Word card** shows no ✓/✗ row. **Say this sentence** keeps the ✓/✗ row. Both keep the "(đổi thanh)" sandhi note on wrong-character lines.
- **Kept:** the blocked-microphone alert, the private note (under the result area), and one `aria-live="polite"` region for status, result and loading text.
- **Texts** (vi / en, add to `src/i18n/vi.ts` and `en.ts`):
  - `lesson.speak.tapToStart`: 'Chạm để bắt đầu' / 'Tap to start'
  - `lesson.speak.listening`: 'Đang nghe… chạm để dừng' / 'Listening… tap to stop'. This replaces `lesson.speak.recording`; remove the old key.
  - `lesson.speak.analysing`: 'Đang phân tích phát âm của bạn…' / 'Checking your pronunciation…'
  - `lesson.speak.correct`: 'Chính xác!' / 'Correct!'
  - `lesson.speak.correctSub`: 'Bạn đã giữ đúng thanh điệu.' / 'You kept the tones right.'
  - `lesson.speak.almost`: 'Gần đúng rồi, thử lại nhé!' / 'Almost — try again!'
  - `lesson.speak.heardAs`: '{char} {pinyin}: nghe như {heard}' / '{char} {pinyin}: sounded like {heard}'
  - `lesson.speak.target`: 'Mục tiêu: {tip}' / 'Target: {tip}'
  - `lesson.speak.tipPrefix`: 'Mẹo: {tip}' / 'Tip: {tip}'
  - `lesson.speak.sentenceTip`: 'Nghe mẫu trước, rồi đọc cả câu.' / 'Listen to the model first, then say the whole sentence.'
  - `lesson.speak.genericTarget`: 'Nghe mẫu rồi đọc chậm từng chữ.' / 'Listen to the model, then say each character slowly.'
  - `lesson.speak.tryAgain`: 'Thử lại' / 'Try again'
  - `lesson.speak.later`: 'Làm lại sau' / 'Later'
  - `lesson.speak.again`: 'Đọc lại' / 'Say it again'
  - `lesson.speak.tip.1`: 'Giữ giọng cao và đều từ đầu đến cuối.' / 'Keep your voice high and level all the way.'
  - `lesson.speak.tip.2`: 'Lên giọng từ giữa lên cao, như khi hỏi.' / 'Rise from mid to high, like asking a question.'
  - `lesson.speak.tip.3`: 'Hạ giọng xuống thấp rồi lên nhẹ.' / 'Dip low, then come up a little.'
  - `lesson.speak.tip.4`: 'Xuống giọng nhanh và dứt khoát.' / 'Fall quickly and firmly.'
  - `lesson.speak.tip.neutral`: 'Đọc nhẹ và ngắn.' / 'Say it light and short.'
- **Prettier:** do not run `prettier --write`. `npm run check` must pass with 0 warnings.

## Review Focus

1. **Tapping Stop then quickly Continue:** leaving mid-analysis must not throw or set state after unmount. `ToneCheck`'s `stale` guard pattern must stay. Pinned in Task 1.
2. **Recording again after a verdict:** the new attempt must not flash the old verdict, so `dismissed` and `stopping` reset correctly. Pinned in Task 1.
3. **A sentence the scorer cannot read** (`sentenceTarget` null) stays `ready` and still offers ▶ after recording. It must never sit in `analysing` forever. Pinned in Task 1.
4. **Model downloading after a recording:** the mic stays usable, progress shows, and once ready the verdict appears. Pinned in Task 1.
5. **Blocked microphone:** the alert still shows and the mic returns to ready. Pinned in Task 2.

---

### Task 1: `toneTip` and `PronunciationPractice`

**Files:**
- Create: `src/features/speech/pronunciation/tips.ts` (+ `tips.test.ts`), `src/features/lessons/components/PronunciationPractice.tsx` (+ `PronunciationPractice.test.tsx`)
- Modify: `src/i18n/vi.ts`, `src/i18n/en.ts`

**Interfaces (produces):**
- `toneTip(tone: number): MessageKey`
- `PronunciationPractice(props: { sentence: LessonSentence; word?: boolean; rec: ReturnType<typeof useVoiceRecording>; ownVoice?: ReactNode; readyTip?: string })`

- [ ] **Step 1: Write the failing tests.**
  - **`tips.test.ts`:** tones 1–4, 5 and 0.
  - **`PronunciationPractice.test.tsx`:** mock the scorer and `judgeTones` input the way `ToneCheck.test.tsx` does. Drive `rec` with a small fake object (phase, blob, record, stop).
    - **ready:** shows the tip and "Tap to start".
    - **recording:** shows "Listening…" and a Stop button.
    - **analysing:** after Stop, shows "Checking your pronunciation…" and a disabled mic.
    - **good:** shows "Correct!", `ownVoice` and "Say it again", which returns to ready.
    - **mistakes:** shows the heardAs line with the sandhi note when it applies, "Target: <tip of expected>", "Try again" (calls `rec.record`) and "Later" (returns to ready, with `ownVoice` still shown).
    - **chars undefined:** gives the generic target.
    - **unclear** and **error:** show their texts and "Try again".
    - **unsupported sentence:** stays ready with `ownVoice`.
    - **model idle after recording:** shows the download offer and the mic stays enabled.
    - **word mode:** has no ✓/✗ row; sentence mode has it.
    - **unmount mid-analysis:** a late verdict sets no state (no act warning).
    - **new recording after a verdict:** the old verdict is not shown.
- [ ] **Step 2: Run them and see them fail.**
  Run `npx vitest run src/features/speech/pronunciation/tips.test.ts src/features/lessons/components/PronunciationPractice.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Reuse `RecordButton` styling (`ROUND`, sizes) or fold it in.
  - Reuse `ToneCheck`'s scoring effect with its `stale` guard.
- [ ] **Step 4: Run them and see them pass,** then `npm run check`.
- [ ] **Step 5: Commit:** `git commit -m "Pronunciation: five-state practice component and tone tips"`.

### Task 2: Use it on the word card and in "Say this sentence"

**Files:**
- Modify: `src/features/lessons/components/IntroStep.tsx`, `src/features/lessons/components/SpeakStep.tsx`
- Remove: `ToneCheck.tsx` and `RecordButton.tsx`, but only if nothing else imports them; otherwise leave them
- Test: `IntroStep.test.tsx`, `SpeakStep.test.tsx`

- [ ] **Step 1: Write the failing tests.**
  - **`IntroStep`:**
    - the ready state shows "Tip: <tone tip of the first syllable>" and "Tap to start";
    - after recording, a "Play my voice" button exists;
    - Continue is enabled in every state.
  - **`SpeakStep`:**
    - the existing tests pass, updated where they pinned `Record`/`Stop` names or the old status line;
    - the ready tip is the sentence tip;
    - "Play my voice" and "Model, then me" still work after recording;
    - the blocked-microphone alert still shows;
    - the private note is still there.
- [ ] **Step 2: Run them and see them fail.**
  Run `npx vitest run src/features/lessons`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Each parent keeps `useVoiceRecording` (SpeakStep with `beforeRecord` pausing playback), the `audioUrl` memo, and its playback buttons passed as `ownVoice`.
- [ ] **Step 4: Run them and see them pass,** then `npm run check`.
- [ ] **Step 5: Look at it in the browser at 375px.**
  - Use the dev server with the local seed course.
  - Check the word card in the ready state, and the speak step while the model offer shows.
  - Fix spacing in the same task.
- [ ] **Step 6: Commit:** `git commit -m "Word card and say-this: practice in five states, result inside the card"`.
