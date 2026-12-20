import type { LectureBlock } from '../../../../src/features/content/lecture.ts'
import { LECTURE_REQUEST_LIMITS, type DraftBlock, type LectureDraftRequest } from '../../../../supabase/functions/ai-fill/lecture.ts'

/** Cut to what the server accepts: a long lesson must not be refused. */
export function lectureRequest({ title, brief, words, grammar, language }: LectureDraftRequest): LectureDraftRequest {
  const max = LECTURE_REQUEST_LIMITS
  return {
    title: title.slice(0, max.title),
    brief: brief.trim().slice(0, max.brief),
    words: words.filter((word) => word.length <= max.word).slice(0, max.words),
    grammar: grammar.slice(0, max.grammar).map((name) => name.slice(0, max.grammarTitle)),
    // Chinese sends none, as before
    ...(language && language !== 'zh' && { language }),
  }
}

/** The AI writes Vietnamese only. */
export function toLectureBlocks(drafts: DraftBlock[]): LectureBlock[] {
  return drafts.map((draft) =>
    draft.type === 'say'
      ? {
          type: 'say',
          text: { vi: draft.text },
          examples: draft.examples.map(({ zh, pinyin, meaning, note }) => ({ zh, pinyin, ...(meaning && { meaning: { vi: meaning } }), ...(note && { note: { vi: note } }) })),
          ...(draft.repeat && { repeat: true as const }),
          ...(draft.strokes && { strokes: true as const }),
        }
      : {
          type: 'ask',
          question: { prompt: { vi: draft.prompt }, options: draft.options.map((vi) => ({ vi })), answer: draft.answer },
          ...(draft.listen && { listen: draft.listen }),
          ...(draft.explain && { explain: { vi: draft.explain } }),
        },
  )
}
