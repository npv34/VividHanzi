import type { ReadingContent, ReadingContentSentence } from '../content/reading.ts'

import { STUDY_TEXT } from '../../languages/script.ts'

const HAN = STUDY_TEXT

/** One line of the dialogue as a chat bubble. */
export interface DialogueTurn {
  sentence: ReadingContentSentence
  speaker: ReadingContentSentence | null
  /** Text of the speaker, '' without one. */
  speakerName: string
  /** Order in which the speaker first appears, -1 without one. */
  speakerIndex: number
  /** The name is shown on a paragraph's first line only. */
  showSpeaker: boolean
  /** 'end' only for the second of exactly two speakers, like a chat. */
  side: 'start' | 'end'
  text: string
}

const textOf = (s: { words: { text: string }[] }) => s.words.map((w) => w.text).join('')

export function dialogueTurns(content: ReadingContent): DialogueTurn[] {
  const speakers: string[] = []
  for (const p of content.paragraphs) {
    const name = p.speaker ? textOf(p.speaker) : ''
    if (name !== '' && !speakers.includes(name)) speakers.push(name)
  }
  return content.paragraphs.flatMap((p) => {
    const speakerName = p.speaker ? textOf(p.speaker) : ''
    const speakerIndex = speakerName === '' ? -1 : speakers.indexOf(speakerName)
    const side = speakers.length === 2 && speakerIndex === 1 ? 'end' : 'start'
    return p.sentences.map((sentence, s) => ({
      sentence,
      speaker: p.speaker ?? null,
      speakerName,
      speakerIndex,
      showSpeaker: speakerName !== '' && s === 0,
      side,
      text: textOf(sentence),
    }))
  })
}

/** The word holding the `charIndex`-th character (as speech `boundary` reports it); -1 outside the line or on a word without hanzi. */
export function wordAt(words: readonly { text: string }[], charIndex: number): number {
  if (charIndex < 0) return -1
  let start = 0
  for (const [index, word] of words.entries()) {
    const length = word.text.length // UTF-16 units, like the boundary event's charIndex
    if (charIndex < start + length) return HAN.test(word.text) ? index : -1
    start += length
  }
  return -1
}
