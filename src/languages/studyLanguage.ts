import { createContext, use } from 'react'
import { courseLanguage, type CourseContent } from '../features/content/course.ts'
import type { LanguageCode } from './types.ts'

/** With nothing chosen: Korean when every course of the learner's classes is Korean, else Chinese. */
export function defaultStudyLanguage(classCourses: readonly CourseContent[]): LanguageCode {
  return classCourses.length > 0 && classCourses.every((course) => courseLanguage(course) === 'ko') ? 'ko' : 'zh'
}

export interface StudyLanguage {
  code: LanguageCode
  set: (code: LanguageCode) => void
}

export const StudyLanguageContext = createContext<StudyLanguage>({ code: 'zh', set: () => {} })

/** The language being studied, and how to change it (saved in the settings). */
export const useStudyLanguage = (): StudyLanguage => use(StudyLanguageContext)
