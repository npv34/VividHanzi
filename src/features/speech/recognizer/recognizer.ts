import { createScorerClient, decodeRecording, onVisibility, wasInstalled, type ScorerClient, type WorkerLike } from '../pronunciation/scorer.ts'

const KEYS = { installed: 'hanzivocab.recognizer.installed', loading: 'hanzivocab.recognizer.loading' }

/** What the learner said, as text: TinyASR, on this device. It tells words, not tones; the checker (scorer.ts) tells tones but needs the sentence. */
export const recognizer: ScorerClient<null, string> = createScorerClient<null, string>({
  makeWorker: () => new Worker(new URL('./recognizer.worker.ts', import.meta.url), { type: 'module' }) as unknown as WorkerLike,
  storage: localStorage,
  keys: KEYS,
  decode: decodeRecording,
  onVisibility,
})

export const recognizerInstalled = () => wasInstalled(localStorage, KEYS.installed)
