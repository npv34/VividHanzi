import { createModel, decodeRecording, onVisibility, wasInstalled, type ScorerClient, type ScorerLanguage, type WorkerLike } from '../pronunciation/scorer.ts'

// By language: each is its own download, which the learner agrees to
const installedKey = (lang: ScorerLanguage) => `hanzivocab.recognizer.installed.${lang}`

/** What the learner said, as text: TinyASR, on this device. It tells words, not tones; the checker (scorer.ts) tells tones but needs the sentence. */
export const recognizer: ScorerClient<null, string> = createModel<null, string>({
  makeWorker: () => new Worker(new URL('./recognizer.worker.ts', import.meta.url), { type: 'module' }) as unknown as WorkerLike,
  storage: localStorage,
  keys: { installed: installedKey, loading: 'hanzivocab.recognizer.loading' },
  decode: decodeRecording,
  onVisibility,
})

export const recognizerInstalled = (lang: ScorerLanguage) => wasInstalled(localStorage, installedKey(lang))
