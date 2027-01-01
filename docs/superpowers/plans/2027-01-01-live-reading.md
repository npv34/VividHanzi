# Live Reading Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Learners tap once, read, see each character light up, and work on exactly the character they said wrong.

**Architecture:** The microphone stream also feeds 16 kHz samples to two pure modules: one decides when the learner has finished, one asks the existing on-device checker which words have been said. The recording itself, and the final verdict, keep their present path. `PronunciationPractice` shows the sentence as the result; a dialog looks at one character.

**Tech Stack:** React 19, Web Audio, Pronunciada (in its worker), Vitest. No new dependency.

**Spec:** `docs/superpowers/specs/2027-01-01-live-reading-design.md`

## Global Constraints

- The voice never leaves the device; nothing recorded is stored; the CSP is not widened.
- Speaking never affects passing, the daily goal or the reviews. "Continue" is always there.
- The verdict comes only from the full recording, with today's thresholds (`judge.ts` unchanged).
- Silence that ends a recording: 1.2 s; 2.5 s while the live pass works and the last word has not lit; 6 s without any voice ends it with a message. 15 s at most.
- Live pass: at least 0.25 s apart; only the run of words from the start with `omitted` false and `prob` ≥ 0.5; the next 6 words only; off until the app reloads once two passes in a row take over 1.5 s.
- Motion off under `prefers-reduced-motion`. Texts in both `vi.ts` and `en.ts`. Never `prettier --write`.
- One branch and PR per task; merged once `npm run check`, both builds and CI pass.

## Review Focus

1. A learner who hesitates mid-sentence is not cut off (Task 1, Task 2).
2. Steady background noise: speech is still found and its end still noticed (Task 1).
3. Leaving while recording: microphone, audio context and live pass all stop (Task 1, Task 2).
4. Leaving with "I can't speak now" does not mark the speaking part done (Task 1).
5. Two different wrong characters, or the same character twice in a sentence: each is fixed on its own (Task 3).

---

### Task 1: One tap to read, the sentence is the result

**Files:**
- Create: `src/features/speech/micSamples.ts` (samples from a stream), `src/features/speech/voiceEnd.ts` + test, `src/features/lessons/components/SaidSentence.tsx` (the coloured sentence), `src/features/lessons/components/VoiceMeter.tsx`
- Modify: `src/features/speech/recorder.ts`, `useVoiceRecording.ts`, `src/features/lessons/components/PronunciationPractice.tsx`, `SpeakStep.tsx`, `LessonStepView.tsx`, `src/i18n/*.ts`, and their tests

**Interfaces:**
- `startRecording(maxMs, onSamples?: (samples: Float32Array) => void): Promise<Recording>`; samples are mono, 16 kHz. Without Web Audio it records as before.
- `createVoiceEnd(): { push(samples: Float32Array): void; readonly level: number; readonly spoke: boolean; state(waitLonger?: boolean): 'listening' | 'ended' | 'nothing' }`
- `useVoiceRecording` also returns `level: number` (0 to 1), `heardNothing: boolean`, and accepts per recording `{ onSamples?, waitLonger?: () => boolean }`.
- `SaidSentence({ sentence, marks, hidePinyin, lit, onPick })`, `marks?: ('ok' | 'wrong' | 'fixed')[]` by character (Chinese) or word (Korean).
- `PronunciationPractice` gets `inBar?: { onContinue: () => void; onCannotSpeak?: () => void }`.

- [ ] **Step 1:** Failing tests for `voiceEnd`: a tone burst then 1.2 s of silence ends; 1.1 s does not; with `waitLonger` 2.4 s does not and 2.5 s does; two bursts 0.8 s apart do not end between; steady noise then speech over it then the same noise ends; 6 s of silence gives `nothing`, and steady noise too; a single click of 20 ms is not speech.
- [ ] **Step 2:** Implement with energy per 20 ms frame against an adapting noise floor. Tests pass.
- [ ] **Step 3:** "I can't speak now" leaves the speaking part (`onExit`), which is optional: failing test in `SpeakStep.test.tsx`, then implement.
- [ ] **Step 4:** Recorder and hook: failing tests that samples reach `onSamples`, that `ended` stops the recording by itself, that `nothing` sets `heardNothing` and gives no blob to check, and that leaving closes the audio context. Implement.
- [ ] **Step 5:** Rewrite `PronunciationPractice.test.tsx` to the spec's §1 to §3, keeping each case about downloads, stale results, blocked microphone, focus, the single live region and Korean. New: the characters carry ok or wrong in colour, an underline and words for screen readers; "Almost: 1 of 2 characters" (`lesson.speak.almostCount`); no percent. Implement.
- [ ] **Step 6:** `npm run check`, both builds. Look at it in Chrome with a fake microphone playing each test recording, 320 and 390px, light and dark. Commit, PR, merge.

### Task 2: Characters light up while reading

**Files:** Create `src/features/speech/pronunciation/live.ts` + test. Modify `scorer.ts`, `useVoiceRecording.ts` callers, `PronunciationPractice.tsx`, tests.

**Interfaces:**
- `scorer.scoreSamples(samples: Float32Array, target): Promise<ScoreResult>`; `ScoreResult.words[]` and `.syllables[]` also have `start` and `end` (seconds).
- `createLiveReader({ target, score, now, onLit }): { push(samples): void; stop(): void; readonly lit: number; readonly working: boolean }`; `lit` counts words of the target.

- [ ] **Step 1:** Failing tests with a fake `score`: only the run from the start lights; a later word alone does not; `lit` never goes down; the next pass gets the words after the lit ones, at most 6, and the sound from just before the end of the last lit one; one pass at a time; two passes in a row over 1.5 s switch it off, one does not; nothing after `stop`.
- [ ] **Step 2:** Implement; wire to the screen (accent colour while recording) and to `waitLonger`.
- [ ] **Step 3:** Check the real checker in Node with synthetic voices, Chinese and Korean (Yuna): right order, nothing lit for another sentence. Korean stays off if it does not hold.
- [ ] **Step 4:** Checks, look, commit, PR, merge.

### Task 3: Look at one character

**Files:** Create `src/features/speech/pitch.ts` + test, `src/features/speech/playSlice.ts`, `src/features/lessons/components/ToneCurve.tsx`, `SyllableDialog.tsx` + test. Modify `judge.ts` (pass `start`/`end` through only), `PronunciationPractice.tsx`, `ModalDialog.tsx` only if a bottom sheet needs it.

**Interfaces:**
- `pitchTrack(samples: Float32Array): number[]` (Hz every 10 ms, 0 when none); `toneCurve(track, from, to): { at: number; semitones: number }[]` relative to the median of the whole track; `TONE_SHAPES: Record<number, [number, number][]>`.
- `sliceOf(syllables, index, duration): [from: number, to: number]`: half way into the gaps on both sides.

- [ ] **Step 1:** Failing tests: a 200 Hz tone reads 200 ± 3; a glide 300 to 150 falls; silence and noise give none; fewer than 5 points give no curve; `sliceOf` at the first, a middle and the last syllable.
- [ ] **Step 2:** Implement. **Step 3:** Failing dialog tests: what was heard, the tip, both buttons, redo right marks it fixed and goes on to the next wrong one, redo wrong stays, the same character twice; a character in a longer word redoes the word with the sentence's tones; one changed by its neighbour, a lone neutral tone and an unsplit long example offer the whole sentence instead. Implement.
- [ ] **Step 4:** Checks, look, commit, PR, merge.

### Task 4: The end of a speaking session

**Files:** Create `src/features/lessons/speakingRecap.ts` + test. Modify `SpeakingSession.tsx`, `LessonStepView.tsx`, `SpeakStep.tsx`, `PronunciationPractice.tsx` (`onVerdict`, `onFixed`), i18n, tests.

**Interfaces:** `recapOf(readings: Reading[]): { total: number; good: number; fixed: number; tones: { tone: number; right: number; total: number }[]; again: { char: string; pinyin: string }[] }`.

- [ ] **Step 1:** Failing tests: first reading of each sentence counts for tones; a tone said under 3 times is left out; `again` has at most 6, each once, without the fixed ones; nothing checked keeps today's summary. Implement.
- [ ] **Step 2:** Checks, look, commit, PR, merge. Then one fresh review of all four tasks.
