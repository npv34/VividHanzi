import { describe, expect, it } from 'vitest'
import { emptyCourse, type CourseContent, type LessonContent } from '../../../../src/features/content/course.ts'
import { courseKind } from '../kinds.tsx'
import { diffCourse } from './courseDiff.ts'

const lesson = (id: string, vi: string, words: LessonContent['words'] = ['word:你好']): LessonContent => ({
  id,
  title: { vi },
  words,
  grammar: [],
  sentences: [],
  dialogue: null,
  questions: [],
})

const base: CourseContent = {
  title: { vi: 'HSK 1' },
  description: { vi: 'Mô tả' },
  level: 1,
  chapters: [
    { id: 'c1', title: { vi: 'Chương một' }, lessons: [lesson('l1', 'Chào hỏi'), lesson('l2', 'Số đếm')] },
    { id: 'c2', title: { vi: 'Chương hai' }, lessons: [lesson('l3', 'Gia đình')] },
  ],
}

describe('diffCourse', () => {
  it('labels a new course', () => expect(diffCourse(null, base)).toEqual(['Khoá học mới']))
  it('has no labels without changes', () => expect(diffCourse(base, structuredClone(base))).toEqual([]))

  it('labels course fields', () => {
    expect(diffCourse(base, { ...base, title: { vi: 'HSK 2' }, description: { vi: 'x' }, level: 2 })).toEqual([
      'Tên khoá học đổi',
      'Mô tả khoá học đổi',
      'Cấp độ đổi',
    ])
  })

  it('labels a lecture change and the intro flag', () => {
    const withLecture = (vi: string): CourseContent => ({ ...base, chapters: [{ ...base.chapters[0]!, lessons: [{ ...lesson('l1', 'Chào hỏi'), lecture: [{ type: 'say', text: { vi }, examples: [] }] }] }] })
    expect(diffCourse(withLecture('a'), withLecture('b'))).toEqual(['Bài «Chào hỏi» đổi nội dung'])
    const noted = withLecture('a')
    noted.chapters[0]!.lessons[0]!.lecture = [{ type: 'say', text: { vi: 'a' }, examples: [{ zh: '马', pinyin: 'mǎ', note: { vi: 'x' } }] }]
    const changed = structuredClone(noted)
    expect(diffCourse(noted, changed)).toEqual([])
    changed.chapters[0]!.lessons[0]!.lecture = [{ type: 'say', text: { vi: 'a' }, examples: [{ zh: '马', pinyin: 'mǎ', note: { vi: 'y' } }] }]
    expect(diffCourse(noted, changed)).toEqual(['Bài «Chào hỏi» đổi nội dung'])
    expect(diffCourse(base, { ...base, intro: true })).toEqual(['Đổi đánh dấu khoá nhập môn'])
    expect(diffCourse(base, { ...base, requires: 'hsk1' })).toEqual(['Đổi khoá phải học xong trước'])
  })

  it('labels chapters added, removed and renamed', () => {
    const draft = { ...base, chapters: [{ ...base.chapters[0]!, title: { vi: 'Mới' } }, { id: 'c9', title: { vi: 'Chín' }, lessons: [] }] }
    expect(diffCourse(base, draft)).toEqual(['Chương «Chương một» đổi tên thành «Mới»', 'Thêm chương «Chín»', 'Bỏ chương «Chương hai»', 'Bỏ bài «Gia đình»'])
  })

  it('labels a lesson added and removed', () => {
    const draft = { ...base, chapters: [{ ...base.chapters[0]!, lessons: [base.chapters[0]!.lessons[0]!, lesson('l9', 'Mới')] }, base.chapters[1]!] }
    expect(diffCourse(base, draft)).toEqual(['Thêm bài «Mới»', 'Bỏ bài «Số đếm»'])
  })

  it('labels a lesson renamed', () => {
    const draft = structuredClone(base)
    draft.chapters[0]!.lessons[0]!.title = { vi: 'Xin chào' }
    expect(diffCourse(base, draft)).toEqual(['Bài «Chào hỏi» đổi tên thành «Xin chào»'])
  })

  it('labels a lesson moved to another chapter', () => {
    const draft = structuredClone(base)
    const [moved] = draft.chapters[0]!.lessons.splice(1, 1)
    draft.chapters[1]!.lessons.push(moved!)
    expect(diffCourse(base, draft)).toEqual(['Bài «Số đếm» đổi vị trí'])
  })

  it('labels changed lesson content once', () => {
    const draft = structuredClone(base)
    draft.chapters[0]!.lessons[0]!.words = ['word:你好', 'word:谢谢']
    draft.chapters[0]!.lessons[0]!.grammar = ['le']
    expect(diffCourse(base, draft)).toEqual(['Bài «Chào hỏi» đổi nội dung'])
  })
})

describe('courseKind', () => {
  it('dedupes item ids across lessons', () => {
    const course = structuredClone(base)
    course.chapters[1]!.lessons[0]!.words = ['word:你好', 'word:龘']
    expect(courseKind.itemIds(course)).toEqual(['word:你好', 'word:龘'])
  })

  it('reports words missing from the dictionary', () => {
    const course = structuredClone(base)
    course.chapters[1]!.lessons[0]!.words = ['word:龘']
    const { errors } = courseKind.validate(course, (id) => id !== 'word:龘')
    expect(errors).toContain('Bài «Gia đình»: từ "word:龘" không có trong từ điển')
  })

  it('has an empty course', () => expect(courseKind.empty()).toEqual(emptyCourse()))

  it('labels a change of language, but not unset to Chinese', () => {
    expect(diffCourse(base, { ...base, language: 'ko' })).toContain('Đổi ngôn ngữ khoá học')
    expect(diffCourse(base, { ...base, language: 'zh' })).toEqual([])
  })
})
