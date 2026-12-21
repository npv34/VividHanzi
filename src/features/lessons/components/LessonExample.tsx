import { useMemo } from 'react'
import { HanziText } from '../../../components/ui/HanziText.tsx'
import { t } from '../../../i18n/index.ts'
import { pickLocalized } from '../../content/localized.ts'
import { usePublishedCourses } from '../../courses/usePublishedCourses.ts'
import { PinyinText } from '../../dictionary/components/PinyinText.tsx'
import type { StudyItem } from '../../dictionary/studyItem.ts'
import { displayPinyin } from '../../readings/reading.ts'
import { useMeaningLanguage } from '../../settings/settingsContext.ts'
import { lessonExample } from '../lessonExample.ts'
import { SpeakButtons } from './SpeakButtons.tsx'

/** The word in a sentence of its courses, to hear and read once the answer is known; nothing when no lesson uses it. */
export function LessonExample({ item }: { item: StudyItem }) {
  const { courses } = usePublishedCourses({ anyLanguage: true })
  const language = useMeaningLanguage()
  const sentence = useMemo(() => lessonExample(item, courses), [item, courses])
  if (!sentence) return null
  const text = sentence.words.map((word) => word.text).join('')
  return (
    <section aria-label={t('practice.example')} className="flex w-full flex-col items-center gap-2 rounded-xl bg-paper p-3 text-center">
      <HanziText className="text-xl">{text}</HanziText>
      <PinyinText pinyin={displayPinyin(sentence.words.flatMap((word) => word.pinyin ?? []).join(' '))} className="text-sm text-ink-muted" />
      <p className="text-ink-muted">{pickLocalized(sentence.translation, language)}</p>
      <SpeakButtons text={text} />
    </section>
  )
}
