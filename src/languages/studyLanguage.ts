import { createContext, use } from 'react'
import { courseLanguage, type CourseContent } from '../features/content/course.ts'
import type { CourseProgress } from '../features/courses/progress.ts'
import type { StudyItemId } from '../features/dictionary/studyItem.ts'
import type { ProgressData } from '../features/progress/types.ts'
import { getUiLocale } from '../i18n/index.ts'
import type { AccountLanguageNotice } from './accountLanguage.ts'
import { getLanguagePack } from './index.ts'
import { itemLanguage } from './koreanWords.ts'
import type { LanguageCode } from './types.ts'

export interface StudyLanguage {
  /** The language the app shows: the chosen one; nothing chosen, the only one with courses, else Chinese. */
  code: LanguageCode
  /** What the learner chose; null until then (see StudyLanguageGate). */
  chosen: LanguageCode | null
  /** The languages with a published course. */
  offered: readonly LanguageCode[]
  set: (code: LanguageCode) => void
  /** What signing in found out about the account's language, until dealt with. */
  accountNotice: AccountLanguageNotice | null
  clearAccountNotice: () => void
}

export const StudyLanguageContext = createContext<StudyLanguage>({ code: 'zh', chosen: null, offered: [], set: () => {}, accountNotice: null, clearAccountNotice: () => {} })

/** The language being studied, and how to change it (saved in the settings). */
export const useStudyLanguage = (): StudyLanguage => use(StudyLanguageContext)

export const otherLanguage = (code: LanguageCode): LanguageCode => (code === 'ko' ? 'zh' : 'ko')

/** The language's name in the interface's one, as it reads inside a sentence: "tiếng Hàn", "Korean". */
export function languageName(code: LanguageCode): string {
  const { name } = getLanguagePack(code)
  if (getUiLocale() === 'en') return name.en ?? name.vi
  return name.vi.charAt(0).toLowerCase() + name.vi.slice(1)
}

/** The same name standing on its own: "Tiếng Hàn". */
export function languageTitle(code: LanguageCode): string {
  const name = languageName(code)
  return name.charAt(0).toUpperCase() + name.slice(1)
}

/** The one language of the learner's class courses; null without any, or with both. */
export function classLanguage(courses: readonly CourseContent[]): LanguageCode | null {
  const [first, ...rest] = new Set(courses.map(courseLanguage))
  return first !== undefined && rest.length === 0 ? first : null
}

/** The language studied last, for a learner from before there was a choice; null when nothing was studied. */
export function languageOfProgress(
  progress: ProgressData,
  courseProgress: CourseProgress,
  courses: readonly { slug: string; course: CourseContent }[],
): LanguageCode | null {
  let best: { code: LanguageCode; at: string } | null = null
  const saw = (code: LanguageCode, at: string) => {
    if (!best || at > best.at) best = { code, at }
  }
  for (const [id, item] of [...Object.entries(progress.items), ...Object.entries(progress.writing)]) if (item) saw(itemLanguage(id as StudyItemId), item.lastReviewedAt)
  for (const { slug, course } of courses) {
    const state = courseProgress[slug]
    if (!state) continue
    for (const at of [state.current?.updatedAt ?? '', ...Object.values(state.lessons).map((lesson) => lesson.at)]) saw(courseLanguage(course), at)
  }
  return (best as { code: LanguageCode } | null)?.code ?? null
}
