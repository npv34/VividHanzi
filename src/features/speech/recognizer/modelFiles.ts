import type { ScorerLanguage } from '../pronunciation/scorer.ts'

// A fixed revision: the .wasm in this folder (TinyASR 10, commit 388ffb2 of github.com/dkaraush/tinyasr) reads these files
const MODELS = 'https://huggingface.co/TelegramMessenger/TinyASR/resolve/0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239/models/'

export const modelOf = (lang: ScorerLanguage) => `${MODELS}${lang}.tzf.gz`
/** Finds the voice in the recording; shared by the languages. */
export const VOICE_MODEL = `${MODELS}silero_vad.onnx.gz`
/** What the recognizer calls each language. */
export const LANGUAGE_CODES: Record<ScorerLanguage, string> = { zh: 'zh-Hans', ko: 'ko' }
