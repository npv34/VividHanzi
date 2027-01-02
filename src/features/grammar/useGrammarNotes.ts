import { useMemo } from 'react'
import { grammarPoints } from '../../data/grammar.ts'
import { useSettings } from '../settings/settingsContext.ts'
import { usePublishedContent } from '../content/contentContext.ts'
import type { ContentLanguage } from '../content/types.ts'
import { fromBundledPoint } from './grammar.ts'
import { mergeGrammarNotes } from './mergeGrammarNotes.ts'
import type { GrammarNote } from './types.ts'

const bundledNotes: Record<ContentLanguage, readonly GrammarNote[]> = {
  vi: grammarPoints.map((point) => fromBundledPoint(point, 'vi')),
  en: grammarPoints.map((point) => fromBundledPoint(point)),
}

/** The bundled grammar notes with the published ones merged in. */
export function useGrammarNotes(): readonly GrammarNote[] {
  const { items } = usePublishedContent()
  const { settings } = useSettings()
  const language = settings.meaningLanguage
  return useMemo(() => mergeGrammarNotes(bundledNotes[language], items, language), [items, language])
}
