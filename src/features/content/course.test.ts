import { describe, expect, it } from 'vitest'
import { courseLanguage, emptyCourse, newLessonId, parseCourseContent, validateCourse, validateCourseLocated, type CourseContent, type LessonContent } from './course.ts'
import { emptyReading } from './reading.ts'

function lesson(id: string, extra: Partial<LessonContent> = {}): LessonContent {
  return {
    id,
    title: { vi: 'Bài', en: 'Lesson' },
    words: ['word:你好'],
    meanings: { 'word:你好': { vi: 'xin chào' } },
    grammar: ['le-completion'],
    sentences: [{ words: [{ text: '你好', pinyin: 'nǐ hǎo' }, { text: '。' }], translation: { vi: 'Xin chào.' }, blank: 0 }],
    dialogue: null,
    questions: [],
    ...extra,
  }
}

function course(l: LessonContent = lesson('l1')): CourseContent {
  return { title: { vi: 'Khoá' }, description: { vi: 'Mô tả' }, level: 1, chapters: [{ id: 'c1', title: { vi: 'Chương' }, lessons: [l] }] }
}

describe('parseCourseContent', () => {
  it('omits lecture and intro when unset, keeps them when set', () => {
    const plain = parseCourseContent(JSON.parse(JSON.stringify(course())))!
    expect('lecture' in plain.chapters[0]!.lessons[0]!).toBe(false)
    expect('intro' in plain).toBe(false)
    const raw = JSON.parse(JSON.stringify(course(lesson('l1', { lecture: [{ type: 'say', text: { vi: 'Lời' }, examples: [] }] }))))
    expect(parseCourseContent({ ...raw, intro: true })).toEqual({ ...raw, intro: true })
    expect('intro' in parseCourseContent({ ...raw, intro: 'yes' })!).toBe(false)
    expect('intro' in parseCourseContent({ ...raw, intro: false })!).toBe(false)
    expect('requires' in plain).toBe(false)
    expect(parseCourseContent({ ...raw, requires: 'hsk1' })).toEqual({ ...raw, requires: 'hsk1' })
    for (const bad of ['', 'Khoá 1', 5]) expect('requires' in parseCourseContent({ ...raw, requires: bad })!).toBe(false)
  })
  it('keeps a full course unchanged', () => {
    const full = course(lesson('l1', { dialogue: { ...emptyReading(), title: { words: [], translation: { vi: 'T' } } }, questions: [{ prompt: { vi: 'Hỏi' }, options: [{ vi: 'A' }, { vi: 'B' }], answer: 1 }] }))
    expect(parseCourseContent(JSON.parse(JSON.stringify(full)))).toEqual(full)
  })
  it('parses without vi text', () => {
    expect(parseCourseContent(emptyCourse())).toEqual(emptyCourse())
  })
  it('rejects bad title or chapters', () => {
    expect(parseCourseContent({ ...course(), title: 'x' })).toBeNull()
    expect(parseCourseContent({ ...course(), chapters: {} })).toBeNull()
    expect(parseCourseContent(null)).toBeNull()
  })
  it('drops chapters and lessons without or with duplicate ids', () => {
    const data = {
      ...course(),
      chapters: [
        { id: 'c1', title: { vi: 'a' }, lessons: [lesson('l1'), lesson('l1'), { ...lesson('x'), id: 5 }] },
        { id: 'c1', title: { vi: 'b' }, lessons: [] },
        { title: { vi: 'c' }, lessons: [] },
        { id: 'c2', title: { vi: 'd' }, lessons: [lesson('l1'), lesson('l2')] },
      ],
    }
    const parsed = parseCourseContent(data)
    expect(parsed?.chapters.map((c) => c.id)).toEqual(['c1', 'c2'])
    expect(parsed?.chapters[0]?.lessons.map((l) => l.id)).toEqual(['l1'])
    expect(parsed?.chapters[1]?.lessons.map((l) => l.id)).toEqual(['l2'])
  })
  it('does not let a dropped chapter or a chapter-id clash claim ids', () => {
    const data = {
      ...course(),
      chapters: [
        { id: 'c1', title: { vi: 'a' }, lessons: [] },
        { id: 'c1', title: { vi: 'b' }, lessons: [lesson('l1')] },
        { id: 'c3', title: { vi: 'c' }, lessons: [lesson('l1'), lesson('c1')] },
      ],
    }
    const parsed = parseCourseContent(data)
    expect(parsed?.chapters.map((c) => c.id)).toEqual(['c1', 'c3'])
    expect(parsed?.chapters[1]?.lessons.map((l) => l.id)).toEqual(['l1'])
  })
  it('drops blank when an earlier word was dropped', () => {
    const l = lesson('l1', { sentences: [{ words: [{ text: '你' }, { text: '好' }], translation: { vi: 'x' }, blank: 1 }] })
    const data = JSON.parse(JSON.stringify(course(l)))
    data.chapters[0].lessons[0].sentences[0].words.unshift({ pinyin: 5 })
    data.chapters[0].lessons[0].sentences[0].blank = 2
    const sentence = parseCourseContent(data)?.chapters[0]?.lessons[0]?.sentences[0]
    expect(sentence?.words).toHaveLength(2)
    expect(sentence).not.toHaveProperty('blank')
  })
  it('keeps a question with duplicate or empty options, and drops duplicate words', () => {
    const dup = lesson('l1', {
      words: ['word:你', 'word:好', 'word:你'],
      questions: [
        { prompt: { vi: 'dup' }, options: [{ vi: 'Có' }, { vi: ' có ' }], answer: 0 },
        { prompt: { vi: 'ok' }, options: [{ vi: 'Có' }, { vi: 'Không' }], answer: 0 },
      ],
    })
    const parsed = parseCourseContent(course(dup))?.chapters[0]?.lessons[0]
    expect(parsed?.questions.map((q) => q.prompt.vi)).toEqual(['dup', 'ok'])
    expect(parsed?.words).toEqual(['word:你', 'word:好'])
    const half = lesson('l1', { questions: [{ prompt: { vi: '' }, options: [{ vi: '' }, { vi: '' }], answer: 0 }] })
    expect(parseCourseContent(course(half))?.chapters[0]?.lessons[0]?.questions).toHaveLength(1)
    expect(validateCourse(parseCourseContent(course(dup))!).errors).toContain('Chương 1 bài 1 câu hỏi 1: hai lựa chọn trùng nhau')
  })
  it('drops bad questions, blanks, words, grammar; a bad dialogue becomes null and keeps the lesson', () => {
    const bad = lesson('l1', {
      questions: [
        { prompt: { vi: 'a' }, options: [{ vi: 'A' }, { vi: 'B' }], answer: 2 },
        { prompt: { vi: 'a' }, options: [{ vi: 'A' }, { vi: 'B' }], answer: 0.5 },
        { prompt: { vi: 'a' }, options: [{ vi: 'A' }], answer: 0 },
        { prompt: { vi: 'ok' }, options: [{ vi: 'A' }, { vi: 'B' }], answer: 0 },
      ],
      sentences: [{ words: [{ text: '你' }], translation: { vi: 'x' }, blank: 3 }],
      words: ['word:你', 'x:bad', 'char:好'] as never,
      grammar: ['ok-slug', 'Bad Slug'],
    })
    const parsed = parseCourseContent(course(bad))?.chapters[0]?.lessons[0]
    expect(parsed?.questions.map((q) => q.prompt.vi)).toEqual(['ok'])
    expect(parsed?.sentences[0]).not.toHaveProperty('blank')
    expect(parsed?.words).toEqual(['word:你', 'char:好'])
    expect(parsed?.grammar).toEqual(['ok-slug'])
    expect(parseCourseContent(course(lesson('l1', { dialogue: 5 as never })))?.chapters[0]?.lessons[0]?.dialogue).toBeNull()
  })
})

describe('validateCourse', () => {
  it('accepts a valid course', () => {
    expect(validateCourse(course())).toEqual({ errors: [], warnings: [] })
  })
  it('reports comprehension questions without a dialogue', () => {
    expect(validateCourse(course(lesson('l1', { questions: [{ prompt: { vi: 'Hỏi' }, options: [{ vi: 'A' }, { vi: 'B' }], answer: 1 }] }))).errors).toEqual(['Chương 1 bài 1 có câu hỏi đọc hiểu nhưng chưa có hội thoại'])
  })
  it('reports missing course parts', () => {
    expect(validateCourse(emptyCourse()).errors).toEqual(['Thiếu tên khoá học tiếng Việt', 'Cần ít nhất một chương'])
  })
  it('reports chapter and lesson errors', () => {
    const c = course(lesson('l1', { title: { vi: ' ' }, words: [], meanings: undefined }))
    c.chapters[0]!.title = { vi: '' }
    c.chapters.push({ id: 'c2', title: { vi: 'x' }, lessons: [] })
    expect(validateCourse(c).errors).toEqual([
      'Chương 1 thiếu tên tiếng Việt',
      'Chương 1 bài 1 thiếu tên tiếng Việt',
      'Chương 1 bài 1 chưa có từ mới nào',
      'Chương 2 chưa có bài nào',
    ])
  })
  it('reports sentence, question and dialogue errors', () => {
    const l = lesson('l1', {
      sentences: [{ words: [{ text: '你好' }], translation: { vi: '' } }],
      questions: [{ prompt: { vi: 'a' }, options: [{ vi: 'A' }, { vi: '' }], answer: 0 }],
      dialogue: emptyReading(),
    })
    const errors = validateCourse(course(l)).errors
    expect(errors).toContain('Chương 1 bài 1 câu mẫu 1 thiếu bản dịch tiếng Việt')
    expect(errors).toContain('Chương 1 bài 1 câu mẫu 1: "你好" thiếu pinyin')
    expect(errors).toContain('Chương 1 bài 1 câu hỏi 1 thiếu nội dung tiếng Việt')
    expect(errors).toContain('Chương 1 bài 1 hội thoại: Cần ít nhất một đoạn')
  })
  it('reports a pinyin mismatch', () => {
    const l = lesson('l1', { sentences: [{ words: [{ text: '你好', pinyin: 'nǐ' }], translation: { vi: 'x' } }] })
    expect(validateCourse(course(l)).errors).toEqual(['Chương 1 bài 1 câu mẫu 1: "你好" có 2 chữ Hán nhưng pinyin có 1 âm tiết'])
  })
  it('warns about words without Vietnamese meaning', () => {
    const l = lesson('l1', { words: ['word:你好', 'char:我'], meanings: { 'word:你好': { vi: '' } } })
    expect(validateCourse(course(l)).warnings).toEqual(['2 từ chưa có nghĩa tiếng Việt'])
  })
})

describe('validateCourseLocated', () => {
  it('locates each error on its chapter and lesson', () => {
    const c: CourseContent = {
      ...course(),
      chapters: [
        { id: 'c1', title: { vi: 'Một' }, lessons: [] },
        { id: 'c2', title: { vi: 'Hai' }, lessons: [lesson('l9', { title: { vi: '' } })] },
      ],
    }
    c.title = { vi: '' }
    const { errors } = validateCourseLocated(c)
    expect(errors).toContainEqual({ message: 'Thiếu tên khoá học tiếng Việt' })
    expect(errors).toContainEqual({ message: 'Chương 1 chưa có bài nào', chapterId: 'c1' })
    expect(errors).toContainEqual({ message: 'Chương 2 bài 1 thiếu tên tiếng Việt', chapterId: 'c2', lessonId: 'l9' })
  })
  it('two lessons with the same title keep their own ids', () => {
    const c = course()
    c.chapters[0]!.lessons = [lesson('a', { title: { vi: 'Trùng' }, words: [] }), lesson('b', { title: { vi: 'Trùng' }, words: [] })]
    const ids = validateCourseLocated(c).errors.filter((e) => e.message.endsWith('chưa có từ mới nào')).map((e) => e.lessonId)
    expect(ids).toEqual(['a', 'b'])
  })
  it('validateCourse returns the same messages', () => {
    const c = course(lesson('l1', { title: { vi: '' }, words: [], questions: [{ prompt: { vi: '' }, options: [{ vi: 'A' }, { vi: 'A' }], answer: 0 }] }))
    c.chapters.push({ id: 'c2', title: { vi: '' }, lessons: [] })
    expect(validateCourse(c).errors).toEqual(validateCourseLocated(c).errors.map((e) => e.message))
    expect(validateCourse(c).errors.length).toBeGreaterThan(3)
  })
})

describe('validateCourse lecture', () => {
  const lectureOnly = (extra: Partial<LessonContent> = {}) => lesson('l1', { words: [], meanings: undefined, lecture: [{ type: 'say', text: { vi: 'Lời' }, examples: [] }], ...extra })
  it('needs no words when there is a lecture', () => {
    expect(validateCourse(course(lectureOnly())).errors).toEqual([])
    expect(validateCourse(course(lesson('l1', { words: [] }))).errors).toContain('Chương 1 bài 1 chưa có từ mới nào')
  })
  it('prefixes lecture errors and locates them', () => {
    const bad = course(lectureOnly({ lecture: [{ type: 'say', text: { vi: '' }, examples: [] }] }))
    expect(validateCourse(bad).errors).toEqual(['Chương 1 bài 1 bài giảng khối 1: thiếu lời giảng tiếng Việt'])
    expect(validateCourseLocated(bad).errors[0]).toMatchObject({ chapterId: 'c1', lessonId: 'l1' })
  })
})

describe('newLessonId', () => {
  it('is 8 chars of [a-z0-9] and avoids existing ids', () => {
    const seen = new Set<string>()
    for (let i = 0; i < 50; i++) {
      const id = newLessonId(seen)
      expect(id).toMatch(/^[a-z0-9]{8}$/)
      expect(seen.has(id)).toBe(false)
      seen.add(id)
    }
  })
})

describe('course language', () => {
  it('defaults to zh when unset and keeps a known one', () => {
    const plain = parseCourseContent(JSON.parse(JSON.stringify(course())))!
    expect('language' in plain).toBe(false)
    expect(courseLanguage(plain)).toBe('zh')
    const zh = parseCourseContent({ ...JSON.parse(JSON.stringify(course())), language: 'zh' })!
    expect(zh.language).toBe('zh')
    expect(parseCourseContent(JSON.parse(JSON.stringify(zh)))).toEqual(zh)
  })
  it('skips a course in a language this app does not know', () => {
    expect(parseCourseContent({ ...JSON.parse(JSON.stringify(course())), language: 'ja' })).toBeNull()
  })
  it('still reports Chinese pinyin problems word for word', () => {
    const bad = lesson('l1', { sentences: [{ words: [{ text: '你好', pinyin: 'nǐ' }], translation: { vi: 'Xin chào.' } }] })
    expect(validateCourse(course(bad)).errors.some((e) => e.includes('"你好" có 2 chữ Hán nhưng pinyin có 1 âm tiết'))).toBe(true)
  })
})

describe('Korean courses', () => {
  const koLesson = (extra: Partial<LessonContent> = {}): LessonContent => ({
    id: 'k1',
    title: { vi: 'Bài' },
    words: [],
    vocab: [{ text: '사과', meaning: { vi: 'quả táo' } }],
    grammar: [],
    sentences: [{ words: [{ text: '사과를', base: '사과' }, { text: '먹어요' }, { text: '.' }], translation: { vi: 'Ăn táo.' } }],
    dialogue: null,
    questions: [],
    ...extra,
  })
  const koCourse = (l: LessonContent = koLesson()): CourseContent => ({ ...course(l), language: 'ko' })
  const errorsOf = (l: LessonContent) => validateCourse(koCourse(l)).errors

  it('keeps vocabulary and word bases through a round trip', () => {
    const raw = JSON.parse(JSON.stringify(koCourse()))
    expect(parseCourseContent(raw)).toEqual(raw)
  })
  it('accepts a complete Korean lesson', () => {
    expect(validateCourse(koCourse())).toEqual({ errors: [], warnings: [] })
  })
  it('needs vocabulary or a lecture', () => {
    expect(errorsOf(koLesson({ vocab: [], sentences: [] })).some((e) => e.includes('chưa có từ mới nào'))).toBe(true)
  })
  it('reports a vocabulary word with no Vietnamese meaning', () => {
    expect(errorsOf(koLesson({ vocab: [{ text: '사과', meaning: { vi: ' ' } }] }))).toContain('Chương 1 bài 1: từ "사과" thiếu nghĩa tiếng Việt')
  })
  it('refuses Chinese characters in a vocabulary word', () => {
    expect(errorsOf(koLesson({ vocab: [{ text: '學校에', meaning: { vi: 'ở trường' } }], sentences: [] })).some((e) => e.includes('có chữ Hán'))).toBe(true)
  })
  it('wants Hangul in a vocabulary word', () => {
    expect(errorsOf(koLesson({ vocab: [{ text: 'KTX', meaning: { vi: 'tàu' } }], sentences: [] }))).toContain('Chương 1 bài 1: từ "KTX" không có chữ Hàn')
  })
  it('reports a repeated vocabulary word', () => {
    const vocab = [{ text: '사과', meaning: { vi: 'táo' } }, { text: '사과', meaning: { vi: 'xin lỗi' } }]
    expect(errorsOf(koLesson({ vocab }))).toContain('Chương 1 bài 1: từ "사과" bị lặp')
  })
  it('reports a word pointing at a base that is not in the vocabulary', () => {
    const sentences = [{ words: [{ text: '사과를', base: '배' }], translation: { vi: 'x' } }]
    expect(errorsOf(koLesson({ sentences }))).toContain('Chương 1 bài 1 câu mẫu 1: "사과를" trỏ tới từ gốc "배" không có trong từ vựng')
  })
  it('reports Chinese characters in a Korean sentence', () => {
    const sentences = [{ words: [{ text: '學校' }], translation: { vi: 'x' } }]
    expect(errorsOf(koLesson({ sentences })).some((e) => e.includes('có chữ Hán'))).toBe(true)
  })
  it('accepts a Korean dialogue', () => {
    const dialogue = { ...emptyReading(), title: { words: [{ text: '인사' }], translation: { vi: 'Chào hỏi' } }, paragraphs: [{ sentences: [{ words: [{ text: '안녕하세요', base: '사과' }], translation: { vi: 'Xin chào' } }] }] }
    expect(errorsOf(koLesson({ dialogue }))).toEqual([])
    const dangling = { ...dialogue, paragraphs: [{ sentences: [{ words: [{ text: '안녕', base: '배' }], translation: { vi: 'Chào' } }] }] }
    expect(errorsOf(koLesson({ dialogue: dangling }))).toContain('Chương 1 bài 1 hội thoại: "안녕" trỏ tới từ gốc "배" không có trong từ vựng')
  })
  it('still asks Chinese words for pinyin', () => {
    const bad = lesson('l1', { sentences: [{ words: [{ text: '你好' }], translation: { vi: 'Xin chào.' } }] })
    expect(validateCourse(course(bad)).errors.some((e) => e.includes('thiếu pinyin'))).toBe(true)
  })
  it('makes an empty course in a given language', () => {
    expect(emptyCourse('ko').language).toBe('ko')
    expect('language' in emptyCourse()).toBe(false)
  })
})
