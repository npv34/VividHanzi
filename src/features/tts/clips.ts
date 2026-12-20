/**
 * Every clip the app reads aloud in a piece of published content, as it reads it (the same text,
 * voice and speed), so the files made from this list are the ones the app asks for.
 */
import type { Clip, ClipRole } from '../../../supabase/functions/tts/clipKey.ts'
import type { CourseContent } from '../content/course.ts'
import type { GrammarContent } from '../content/grammar.ts'
import type { LectureBlock } from '../content/lecture.ts'
import type { ReadingContent } from '../content/reading.ts'
import type { TopicSetContent } from '../content/topicSet.ts'
import { dialogueTurns, type DialogueTurn } from '../lessons/dialogueLayout.ts'
import { lectureSegments } from '../lessons/lectureSegments.ts'
import { hanziOfId } from '../practice/writing.ts'
import { STUDY_TEXT, textLanguage } from '../../languages/script.ts'

const HAN = STUDY_TEXT
const textOf = (words: { text: string }[]) => words.map((w) => w.text).join('')

/** The voice of a dialogue line: the gender the teacher chose for its speaker, else female and male in turn. */
export function speakerRole(dialogue: ReadingContent, turn: Pick<DialogueTurn, 'speakerName' | 'speakerIndex'>): ClipRole {
  if (turn.speakerIndex < 0) return 'zh'
  return dialogue.speakers?.[turn.speakerName] ?? (turn.speakerIndex % 2 === 0 ? 'female' : 'male')
}

/**
 * One file per text: a "slow" button plays the same file slower (pitch kept). ElevenLabs gave
 * the same audio for a slow request with eleven_v4, and the same file costs nothing more.
 */
const both = (text: string, role: ClipRole = 'zh'): Clip[] => [{ lang: textLanguage(text), text, role, slow: false }]

function lectureClips(blocks: readonly LectureBlock[]): Clip[] {
  return blocks.flatMap((block) => {
    if (block.type === 'ask') return block.listen ? both(block.listen) : []
    // Read by the teacher (Vietnamese and Chinese pieces); an example's buttons read it again, normal and slow
    return [
      ...lectureSegments(block, 'vi').map((s): Clip => ({ lang: s.lang, text: s.text, role: s.lang === 'vi' ? 'vi' : 'zh', slow: false })),
      ...block.examples.flatMap((e) => (HAN.test(e.zh) ? both(e.zh) : [])),
    ]
  })
}

export function dialogueClips(dialogue: ReadingContent): Clip[] {
  return dialogueTurns(dialogue).flatMap((turn) => (HAN.test(turn.text) ? both(turn.text, speakerRole(dialogue, turn)) : []))
}

export function courseClips(course: CourseContent): Clip[] {
  return course.chapters.flatMap((chapter) =>
    chapter.lessons.flatMap((lesson) => [
      ...lesson.words.flatMap((id) => both(hanziOfId(id))),
      // A Korean lesson's own vocabulary (Chinese lessons point at the dictionary)
      ...(lesson.vocab ?? []).flatMap((word) => both(word.text)),
      ...lesson.sentences.flatMap((sentence) => {
        const full = textOf(sentence.words)
        // A sentence to put in order reads its tiles too
        const tiles = sentence.words.filter((w) => HAN.test(w.text)).flatMap((w) => both(w.text))
        return [...(HAN.test(full) ? both(full) : []), ...tiles]
      }),
      ...(lesson.dialogue ? dialogueClips(lesson.dialogue) : []),
      ...lectureClips(lesson.lecture ?? []),
    ]),
  )
}

export const grammarClips = (grammar: GrammarContent): Clip[] => grammar.examples.flatMap((e) => (HAN.test(e.zh) ? both(e.zh) : []))

export const topicSetClips = (topic: TopicSetContent): Clip[] => topic.itemIds.flatMap((id) => both(hanziOfId(id)))

/** Each clip once. */
export function uniqueClips(clips: readonly Clip[]): Clip[] {
  const seen = new Set<string>()
  return clips.filter((clip) => {
    const id = JSON.stringify([clip.lang, clip.role, clip.slow, clip.text.trim()])
    if (seen.has(id) || clip.text.trim() === '') return false
    seen.add(id)
    return true
  })
}
