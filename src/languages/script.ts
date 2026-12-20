/** Korean letters. */
export const HANGUL = /\p{Script=Hangul}/u

/** The language a text is written in: Hangul is Korean, anything else Chinese. */
export const textLanguage = (text: string): 'zh' | 'ko' => (HANGUL.test(text) ? 'ko' : 'zh')

/**
 * Text written in the language studied: hanzi or Hangul. A Chinese lesson has no Hangul and course validation
 * keeps hanzi out of Korean sentences, so one test serves both languages.
 */
export const STUDY_TEXT = /[\p{Script=Han}\p{Script=Hangul}]/u
export const STUDY_WORD = /^[\p{Script=Han}\p{Script=Hangul}]+$/u
