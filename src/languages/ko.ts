import type { LanguagePack } from './types.ts'

const HAN = /\p{Script=Han}/u

export const koPack: LanguagePack = {
  code: 'ko',
  name: { vi: 'Tiếng Hàn', en: 'Korean' },
  levelName: 'TOPIK',
  exerciseTypes: ['flashcard', 'meaning-choice', 'hanzi-choice', 'match-meaning', 'writing'],
  // Hangul strokes are made in features/dictionary/hangulStrokes.ts
  features: new Set(['writing', 'hangul']),
  // Latin and digits are ordinary in Korean text (KTX를, 3시); hanja in a sentence is not
  wordProblem: (word) => (HAN.test(word.text) ? `"${word.text}" có chữ Hán; khoá tiếng Hàn viết bằng Hangul` : null),
}
