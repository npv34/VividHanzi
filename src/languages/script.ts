/** Korean letters. */
export const HANGUL = /\p{Script=Hangul}/u

/**
 * Text written in the language studied: hanzi or Hangul. A Chinese lesson has no Hangul and course validation
 * keeps hanzi out of Korean sentences, so one test serves both languages.
 */
export const STUDY_TEXT = /[\p{Script=Han}\p{Script=Hangul}]/u
export const STUDY_WORD = /^[\p{Script=Han}\p{Script=Hangul}]+$/u
