import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { ButtonLink } from '../../components/ui/ButtonLink.tsx'
import { Card } from '../../components/ui/Card.tsx'
import { HanziText } from '../../components/ui/HanziText.tsx'
import { ModalDialog } from '../../components/ui/ModalDialog.tsx'
import { Button } from '../../components/ui/Button.tsx'
import { PageHeader } from '../../components/ui/PageHeader.tsx'
import { ProgressBar } from '../../components/ui/ProgressBar.tsx'
import { pickLocalized } from '../../features/content/localized.ts'
import { useCourseProgress } from '../../features/courses/courseProgressContext.ts'
import { GROUPS, HANGUL_PROGRESS, latinOf, LETTERS } from '../../features/hangul/hangul.ts'
import { HangulSession } from '../../features/hangul/HangulSession.tsx'
import { LetterCard } from '../../features/hangul/LetterCard.tsx'
import { WaitForVoices } from '../../features/lessons/LessonPlayer.tsx'
import { useMeaningLanguage } from '../../features/settings/settingsContext.ts'
import { t } from '../../i18n/index.ts'
import { NotFoundPage } from '../NotFoundPage.tsx'

/** The Korean alphabet: its groups to learn one after the other, and the whole table to look things up. */
export function HangulPage() {
  const language = useMeaningLanguage()
  const done = useCourseProgress().progress[HANGUL_PROGRESS]?.lessons ?? {}
  const [open, setOpen] = useState<string>()
  const next = GROUPS.find(({ id }) => !done[id])
  const finished = GROUPS.filter(({ id }) => done[id]).length
  return (
    <>
      <PageHeader title={t('hangul.title')} description={t('hangul.description')} />
      <div className="flex flex-col gap-6">
        <div className="flex items-center gap-3">
          <div className="flex-1">
            <ProgressBar value={finished} max={GROUPS.length} label={t('hangul.progress')} />
          </div>
          <span className="text-sm text-ink-muted">{t('hangul.groups', { done: finished, total: GROUPS.length })}</span>
        </div>
        <ol className="grid gap-3 sm:grid-cols-2">
          {GROUPS.map((group, index) => (
            <li key={group.id}>
              <Card className={`flex h-full flex-col gap-3 ${group === next ? 'border-accent!' : ''}`}>
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-semibold">{`${index + 1}. ${pickLocalized(group.title, language)}`}</h2>
                  {done[group.id] && <span className="shrink-0 rounded-full bg-success-soft px-3 py-0.5 text-sm font-semibold text-success">✓ {t('courses.done')}</span>}
                </div>
                <p className="text-3xl">
                  <HanziText>{group.letters.join(' ')}</HanziText>
                </p>
                {/* Every group stays open: many come knowing some letters */}
                <ButtonLink to={`/study/hangul/${group.id}`} variant={group === next ? 'primary' : 'secondary'} className="mt-auto" aria-label={`${t(done[group.id] ? 'hangul.again' : 'hangul.learn')}: ${pickLocalized(group.title, language)}`}>
                  {t(done[group.id] ? 'hangul.again' : 'hangul.learn')}
                </ButtonLink>
              </Card>
            </li>
          ))}
        </ol>
        {(['consonant', 'vowel'] as const).map((kind) => (
          <section key={kind} aria-label={t(`hangul.${kind}s`)}>
            <h2 className="mb-3 text-lg font-semibold">{t(`hangul.${kind}s`)}</h2>
            <ul className="grid grid-cols-5 gap-2 sm:grid-cols-7 lg:grid-cols-10">
              {Object.keys(LETTERS)
                .filter((letter) => LETTERS[letter]!.kind === kind)
                .map((letter) => (
                  <li key={letter}>
                    <button type="button" onClick={() => setOpen(letter)} className="raised flex min-h-16 w-full flex-col items-center justify-center rounded-xl border border-line bg-surface hover:bg-accent-soft">
                      <HanziText className="text-2xl">{letter}</HanziText>
                      <span className="text-sm text-ink-muted">{latinOf(letter)}</span>
                    </button>
                  </li>
                ))}
            </ul>
          </section>
        ))}
      </div>
      {open && (
        <ModalDialog sheet title={t('hangul.letter', { letter: open })} onClose={() => setOpen(undefined)}>
          <LetterCard letter={open} />
          <Button variant="secondary" onClick={() => setOpen(undefined)}>
            {t('lesson.speak.close')}
          </Button>
        </ModalDialog>
      )}
    </>
  )
}

/** Learning one group: /study/hangul/vowels-1. */
export function HangulGroupPage() {
  const { group: id } = useParams()
  const navigate = useNavigate()
  const group = GROUPS.find((one) => one.id === id)
  const exit = () => navigate('/study/hangul')
  if (!group) return <NotFoundPage />
  return (
    <WaitForVoices onExit={exit}>
      <HangulSession key={group.id} group={group} onExit={exit} />
    </WaitForVoices>
  )
}
