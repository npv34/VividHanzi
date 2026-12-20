import { describe, expect, it } from 'vitest'
import { validateCourse } from '../../../../../src/features/content/course.ts'
import type { ImportLesson } from '../../../../../supabase/functions/ai-fill/courseImport.ts'
import { assembleKoreanLesson } from './buildLesson.ts'

const reply = (extra: Partial<ImportLesson> = {}): ImportLesson => ({
  title: { vi: 'Chào hỏi' },
  dialogueTitle: '인사',
  vocabulary: [{ zh: '사과', vi: 'quả táo' }, { zh: '배', vi: 'quả lê' }, { zh: '배', vi: 'cái thuyền' }],
  dialogue: [{ speaker: '민수', zh: '사과를 먹어요.', vi: 'Ăn táo.' }],
  sentences: [{ zh: '사과를 먹어요.', vi: 'Ăn táo.' }],
  grammar: ['le-completion'],
  grammarUnmatched: ['-아요/어요'],
  questions: [{ prompt: 'Ai ăn táo?', options: ['Minsu', 'Jisu'], answer: 0 }],
  problems: [],
  ...extra,
})

describe('assembleKoreanLesson', () => {
  it('makes the vocabulary, keeps spaces and links bases, and has no grammar notes', () => {
    const { lesson } = assembleKoreanLesson(reply(), 'k1')
    expect(lesson.vocab).toEqual([{ text: '사과', meaning: { vi: 'quả táo' } }, { text: '배', meaning: { vi: 'quả lê' } }])
    expect(lesson.words).toEqual([])
    expect(lesson.grammar).toEqual([])
    expect(lesson.sentences[0]).toEqual({ words: [{ text: '사과를', base: '사과' }, { text: ' ' }, { text: '먹어요' }, { text: '.' }], translation: { vi: 'Ăn táo.' } })
    expect(lesson.dialogue?.title.words.map((w) => w.text)).toEqual(['인사'])
    expect(lesson.dialogue?.paragraphs[0]?.speaker?.words[0]?.text).toBe('민수')
    expect(lesson.questions).toEqual([{ prompt: { vi: 'Ai ăn táo?' }, options: [{ vi: 'Minsu' }, { vi: 'Jisu' }], answer: 0 }])
  })

  it('tells the teacher of a repeated word and of grammar to check, never as a Chinese grammar note to write', () => {
    const { review } = assembleKoreanLesson(reply(), 'k1')
    expect(review.map((r) => r.kind)).not.toContain('unmatched_grammar')
    expect(review).toContainEqual({ lessonId: 'k1', kind: 'ai_problem', detail: 'Từ "배" lặp lại trong bảng từ vựng: giữ nghĩa đầu' })
    expect(review).toContainEqual({ lessonId: 'k1', kind: 'ai_problem', detail: 'Ngữ pháp của bài: -아요/어요' })
  })

  it('leaves hanzi in a sentence for the checks to point out', () => {
    const { lesson } = assembleKoreanLesson(reply({ sentences: [{ zh: '學校에 가요.', vi: 'Đi học.' }] }), 'k1')
    const course = { title: { vi: 'K' }, description: { vi: '' }, level: null, language: 'ko' as const, chapters: [{ id: 'c', title: { vi: 'C' }, lessons: [lesson] }] }
    expect(validateCourse(course).errors.some((e) => e.includes('có chữ Hán'))).toBe(true)
  })
})
