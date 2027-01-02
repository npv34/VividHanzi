import { useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router'
import { ButtonLink } from '../../components/ui/ButtonLink.tsx'
import { Card } from '../../components/ui/Card.tsx'
import { HanziText } from '../../components/ui/HanziText.tsx'
import { ModalDialog } from '../../components/ui/ModalDialog.tsx'
import { Button } from '../../components/ui/Button.tsx'
import { PageHeader } from '../../components/ui/PageHeader.tsx'
import { ProgressBar } from '../../components/ui/ProgressBar.tsx'
import { pickLocalized } from '../../features/content/localized.ts'
import { useCourseProgress } from '../../features/courses/courseProgressContext.ts'
import { GROUPS, HANGUL_PROGRESS, letterText } from '../../features/hangul/groups.ts'
import { latinOf, LETTERS } from '../../features/hangul/hangul.ts'
import { HangulGroupSession, LetterReviewSession, useLetterLevels } from '../../features/hangul/HangulGroupSession.tsx'
import { MAX_LETTER_LEVEL } from '../../features/hangul/letterLevels.ts'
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
  const { levels, weak } = useLetterLevels()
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
        {weak.length > 0 && (
          <ButtonLink to="/study/hangul/review" variant="secondary" className="self-start">
            {t('hangul.practiseWeak')} <HanziText>{weak.slice(0, 4).map(letterText).join(' ')}</HanziText>
          </ButtonLink>
        )}
        <ol className="grid gap-3 sm:grid-cols-2">
          {GROUPS.map((group, index) => (
            <li key={group.id}>
              <Card className={`flex h-full flex-col gap-3 ${group === next ? 'border-accent!' : ''}`}>
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-semibold">{`${index + 1}. ${pickLocalized(group.title, language)}`}</h2>
                  {done[group.id] && <span className="shrink-0 rounded-full bg-success-soft px-3 py-0.5 text-sm font-semibold text-success">✓ {t('courses.done')}</span>}
                </div>
                <p className="text-3xl">
                  <HanziText>{group.letters.map(letterText).join(' ')}</HanziText>
                </p>
                {/* Every group stays open: many come knowing some letters */}
                <ButtonLink to={`/study/hangul/${group.id}`} variant={group === next ? 'primary' : 'secondary'} className="mt-auto" aria-label={`${t(done[group.id] ? 'hangul.again' : 'hangul.learn')}: ${pickLocalized(group.title, language)}`}>
                  {t(done[group.id] ? 'hangul.again' : 'hangul.learn')}
                </ButtonLink>
              </Card>
            </li>
          ))}
        </ol>
        {(['consonant', 'vowel', 'final'] as const).map((kind) => (
          <section key={kind} aria-label={t(`hangul.${kind}s`)}>
            <h2 className="mb-3 text-lg font-semibold">{t(`hangul.${kind}s`)}</h2>
            <ul className="grid grid-cols-5 gap-2 sm:grid-cols-7 lg:grid-cols-10">
              {Object.keys(LETTERS)
                .filter((letter) => LETTERS[letter]!.kind === kind)
                .map((letter) => {
                  const level = levels.get(letter)
                  return (
                  <li key={letter}>
                    <button type="button" onClick={() => setOpen(letter)} className="raised flex min-h-16 w-full flex-col items-center justify-center rounded-xl border border-line bg-surface hover:bg-accent-soft">
                      <HanziText className="text-2xl">{letterText(letter)}</HanziText>
                      <span className="text-sm text-ink-muted">{latinOf(letter)}</span>
                      <span aria-hidden="true" className="mt-1 flex w-3/5 gap-0.5">
                        {Array.from({ length: MAX_LETTER_LEVEL }, (_, at) => (
                          <span key={at} className={`h-1 flex-1 rounded-full ${at < (level ?? 0) ? (level === MAX_LETTER_LEVEL ? 'bg-gold' : 'bg-success') : 'bg-line'}`} />
                        ))}
                      </span>
                      {level !== undefined && <span className="sr-only">{t('hangul.level', { level, max: MAX_LETTER_LEVEL })}</span>}
                    </button>
                  </li>
                  )
                })}
            </ul>
          </section>
        ))}
      </div>
      {open && (
        <ModalDialog sheet title={t(LETTERS[open]!.kind === 'final' ? 'hangul.finalLetter' : 'hangul.letter', { letter: letterText(open) })} onClose={() => setOpen(undefined)}>
          <LetterCard letter={open} />
          <Button variant="secondary" onClick={() => setOpen(undefined)}>
            {t('lesson.speak.close')}
          </Button>
        </ModalDialog>
      )}
    </>
  )
}

/** Learning one group: /study/hangul/vowels-1; /study/hangul/review goes over the weak letters. */
export function HangulGroupPage() {
  const { group: id } = useParams()
  const navigate = useNavigate()
  const group = GROUPS.find((one) => one.id === id)
  const [round, setRound] = useState(0)
  const { weak } = useLetterLevels()
  // Once begun it goes on, though its own answers leave no letter weak
  const [started] = useState(id === 'review' && weak.length > 0)
  const exit = () => navigate('/study/hangul')
  const back = (primary: boolean) => (
    <Button variant={primary ? 'primary' : 'secondary'} onClick={exit}>
      {t('hangul.back')}
    </Button>
  )
  if (id === 'review' && started) {
    return (
      <WaitForVoices onExit={exit}>
        <LetterReviewSession
          key={round}
          onExit={exit}
          actions={
            <>
              {weak.length > 0 && <Button onClick={() => setRound(round + 1)}>{t('practice.again')}</Button>}
              {back(weak.length === 0)}
            </>
          }
        />
      </WaitForVoices>
    )
  }
  if (id === 'review') return <Navigate to="/study/hangul" replace />
  if (!group) return <NotFoundPage />
  const following = GROUPS[GROUPS.indexOf(group) + 1]
  return (
    <WaitForVoices onExit={exit}>
      <HangulGroupSession
        key={group.id}
        group={group}
        onExit={exit}
        title={t(following ? 'hangul.done' : 'hangul.allDone')}
        actions={
          <>
            {following && <Button onClick={() => navigate(`/study/hangul/${following.id}`)}>{t('hangul.next')}</Button>}
            {back(!following)}
          </>
        }
      />
    </WaitForVoices>
  )
}
