import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { KeyValueStorage } from '../../lib/storage.ts'
import { mergeMistakes, recordQuestionAnswer } from './mistakes.ts'
import { applyHskLevel, introduceItem, markCharactersTaught, markItemKnown, recordAnswer, recordLetters, recordStudy, recordWritingAnswer, resetProgress, restoreProgress, setItemExcluded } from './progress.ts'
import { EXERCISE_SKILLS } from './skills.ts'
import { ProgressContext, type ProgressContextValue } from './progressContext.ts'
import { loadProgress, PROGRESS_STORAGE_KEY, saveProgress } from './storage.ts'

type ProgressProviderProps = {
  children: ReactNode
  /** Where to save; localStorage by default. Tests pass an in-memory one. */
  storage?: KeyValueStorage
}

/**
 * Keeps progress in React state and syncs it with storage: it is loaded
 * once at startup and saved on every change.
 */
export function ProgressProvider({ children, storage }: ProgressProviderProps) {
  const [progress, setProgress] = useState(() => loadProgress(storage))

  useEffect(() => {
    saveProgress(progress, storage)
  }, [progress, storage])

  // Saved in another tab: take it over, or the next answer here would write the old progress back.
  // Removed (null) is a sign-out, after which the page reloads
  useEffect(() => {
    const takeOver = (event: StorageEvent) => {
      if (event.key !== PROGRESS_STORAGE_KEY || event.newValue === null) return
      const saved = loadProgress(storage)
      setProgress((current) => {
        if (saved.resetAt !== current.resetAt) return saved
        // A tab still running an app from before the book of mistakes saves without it. Nothing new
        // besides that: not saved again, or the two tabs would answer each other for ever
        const merged = { ...saved, mistakes: mergeMistakes(current.mistakes, saved.mistakes) }
        return JSON.stringify(merged) === JSON.stringify(current) ? current : merged
      })
    }
    window.addEventListener('storage', takeOver)
    return () => window.removeEventListener('storage', takeOver)
  }, [storage])

  const value = useMemo<ProgressContextValue>(
    () => ({
      progress,
      recordAnswer: (itemId, correct) => setProgress((current) => recordAnswer(current, itemId, correct, new Date())),
      recordResult: ({ itemId, exerciseType, correct, skills, retry }) => {
        const skill = EXERCISE_SKILLS[exerciseType]
        setProgress((current) =>
          skill === 'writing'
            ? recordWritingAnswer(current, itemId, correct, new Date(), retry)
            : recordAnswer(current, itemId, correct, new Date(), skills ?? { [skill]: correct }),
        )
      },
      recordStudy: (correct, language) => setProgress((current) => recordStudy(current, correct, new Date(), language)),
      recordLetters: (results) => setProgress((current) => recordLetters(current, results, new Date())),
      recordQuestion: (key, correct) =>
        setProgress((current) => ({ ...current, mistakes: recordQuestionAnswer(current.mistakes, key, correct, new Date()) })),
      introduceItem: (itemId) => setProgress((current) => introduceItem(current, itemId, new Date())),
      markCharactersTaught: (characters) =>
        setProgress((current) => markCharactersTaught(current, characters, new Date())),
      markItemKnown: (itemId) => setProgress((current) => markItemKnown(current, itemId, new Date())),
      setItemExcluded: (itemId, excluded) =>
        setProgress((current) => setItemExcluded(current, itemId, excluded, new Date())),
      restoreProgress: (before, itemIds, question) =>
        setProgress((current) => restoreProgress(current, before, itemIds, new Date(), question)),
      applyHskLevel: (items, level) => setProgress((current) => applyHskLevel(current, items, level, new Date())),
      resetProgress: () => setProgress((current) => resetProgress(new Date(), current)),
    }),
    [progress],
  )

  return <ProgressContext value={value}>{children}</ProgressContext>
}
