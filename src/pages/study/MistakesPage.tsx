import { useState } from 'react'
import { Link } from 'react-router'
import { Button } from '../../components/ui/Button.tsx'
import { ButtonLink } from '../../components/ui/ButtonLink.tsx'
import { HanziText } from '../../components/ui/HanziText.tsx'
import { Loading } from '../../components/ui/Loading.tsx'
import { PageHeader } from '../../components/ui/PageHeader.tsx'
import { usePublishedCourses } from '../../features/courses/usePublishedCourses.ts'
import { EntryLabel } from '../../features/dictionary/components/EntryLabel.tsx'
import { useDictionary, useLoadItems } from '../../features/dictionary/dictionaryContext.ts'
import { getStudyItem } from '../../features/dictionary/studyItem.ts'
import { describeQuestion } from '../../features/lessons/questions.ts'
import { setMeaningOf } from '../../features/meanings/resolveMeaning.ts'
import { useCurrentMeaningResolver } from '../../features/meanings/useMeaningResolver.ts'
import { getBook, getMistakesToReview } from '../../features/progress/mistakes.ts'
import { getDifficultItems } from '../../features/progress/stats.ts'
import { useMeaningLanguage } from '../../features/settings/settingsContext.ts'
import { Mascot } from '../../components/ui/Mascot.tsx'
import { t, tCount } from '../../i18n/index.ts'
import { useStudyProgress } from '../../languages/useStudyProgress.ts'

/** Entries of each list shown at once. */
const PAGE_SIZE = 20

/** The book of mistakes to read: lesson questions not yet right on two days, and the words missed most. */
export function MistakesPage() {
  const progress = useStudyProgress()
  const { courses, status } = usePublishedCourses()
  const language = useMeaningLanguage()
  const dictionary = useDictionary()
  const meanings = useCurrentMeaningResolver(null)
  const questions = getBook(progress.mistakes).flatMap((key) => {
    const text = describeQuestion(key, courses, language)
    return text ? [{ key, text, mistake: progress.mistakes[key]! }] : []
  })
  const difficult = getDifficultItems(progress)
  useLoadItems([...questions.flatMap(({ text }) => text.word ?? []), ...difficult.map((item) => item.itemId)])
  const words = difficult.flatMap((record) => {
    const item = getStudyItem(dictionary, record.itemId)
    return item ? [{ record, item }] : []
  })
  const canReview = getMistakesToReview(progress.mistakes, new Date()).some((key) => questions.some((question) => question.key === key))
  const loading = status !== 'ready' && courses.length === 0

  return (
    <>
      <PageHeader title={t('mistakes.title')} description={t('mistakes.description')} />
      <div className="flex max-w-3xl flex-col gap-6">
        {loading && <Loading label={t('courses.loading')} shape="list" />}
        {!loading && questions.length === 0 && words.length === 0 && (
          <div className="flex flex-col items-center gap-4 py-8 text-center">
            <Mascot pose="happy" className="w-28" />
            <p className="text-ink-muted">{t('mistakes.empty')}</p>
          </div>
        )}
        {questions.length > 0 && (
          <section aria-labelledby="mistake-questions" className="flex flex-col gap-3">
            <h2 id="mistake-questions" className="text-lg font-semibold">
              {t('mistakes.questions', { count: questions.length })}
            </h2>
            {canReview ? (
              <ButtonLink to="/study/practice?focus=mistakes" className="self-start">
                {t('mistakes.review')}
              </ButtonLink>
            ) : (
              <p className="text-ink-muted">{t('mistakes.doneToday')}</p>
            )}
            <Paged items={questions}>
              {({ key, text, mistake }) => {
                const item = text.word && getStudyItem(dictionary, text.word)
                return (
                  <li key={key} className="flex flex-col gap-1 px-4 py-3">
                    <p className="flex flex-wrap justify-between gap-x-3 text-sm text-ink-muted">
                      <span>{t(`mistakes.kind.${text.kind}`)}</span>
                      <span>{tCount(mistake.wrong, 'mistakes.wrongOne', 'mistakes.wrong')}</span>
                    </p>
                    {item ? <EntryLabel entry={item.entry} withMeaning meaning={setMeaningOf(item, meanings)} /> : <p className="text-lg"><Studied text={text.prompt} /></p>}
                    {text.translation && <p className="text-ink-muted">{text.translation}</p>}
                    {text.answer && (
                      <p>
                        {t('lesson.correctAnswer')}: <span className="font-medium text-success"><Studied text={text.answer} /></span>
                      </p>
                    )}
                    {text.lesson && (
                      <Link to={`/courses/${text.lesson.slug}/lessons/${text.lesson.id}`} className="inline-flex min-h-11 items-center self-start text-sm text-accent-strong underline underline-offset-2">
                        {text.lesson.title}
                      </Link>
                    )}
                    {mistake.rightOn && <p className="text-sm text-success">{t('mistakes.oneMoreDay')}</p>}
                  </li>
                )
              }}
            </Paged>
          </section>
        )}
        {words.length > 0 && (
          <section aria-labelledby="mistake-words" className="flex flex-col gap-3">
            <h2 id="mistake-words" className="text-lg font-semibold">
              {t('mistakes.words', { count: words.length })}
            </h2>
            <ButtonLink to="/study/practice?focus=difficult" variant="secondary" className="self-start">
              {t('mistakes.reviewWords')}
            </ButtonLink>
            <Paged items={words}>
              {({ record, item }) => (
                <li key={record.itemId} className="flex items-center justify-between gap-3 px-4 py-3">
                  <EntryLabel entry={item.entry} withMeaning meaning={setMeaningOf(item, meanings)} />
                  <span className="shrink-0 text-sm text-ink-muted">{t('mistakes.wordWrong', { wrong: record.timesWrong, total: record.timesSeen })}</span>
                </li>
              )}
            </Paged>
          </section>
        )}
      </div>
    </>
  )
}

/** Vietnamese in the interface's font, Chinese and Korean in theirs. */
const Studied = ({ text }: { text: string }) => (/[\p{Script=Han}\p{Script=Hangul}]/u.test(text) ? <HanziText>{text}</HanziText> : text)

function Paged<T>({ items, children }: { items: readonly T[]; children: (item: T) => React.ReactNode }) {
  const [shown, setShown] = useState(PAGE_SIZE)
  return (
    <>
      <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">{items.slice(0, shown).map(children)}</ul>
      {shown < items.length && (
        <Button variant="secondary" className="self-start" onClick={() => setShown(shown + PAGE_SIZE)}>
          {t('sets.showMore')}
        </Button>
      )}
    </>
  )
}
