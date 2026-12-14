import { useEffect, useState } from 'react'
import { Button } from '../../../components/ui/Button.tsx'
import { ProgressBar } from '../../../components/ui/ProgressBar.tsx'
import { t } from '../../../i18n/index.ts'
import type { LessonSentence } from '../../content/course.ts'
import { judgeTones, type ToneVerdict } from '../../speech/pronunciation/judge.ts'
import { scorer, wasInstalled } from '../../speech/pronunciation/scorer.ts'
import { sentenceTarget } from '../../speech/pronunciation/target.ts'
import { useScorer } from '../../speech/pronunciation/useScorer.ts'
import { speak } from '../../speech/speech.ts'
import { SpeakerIcon } from '../../speech/SpeakerIcon.tsx'

type Outcome = { recording: Blob; verdict: ToneVerdict | 'error' }

const tone = (n: number) => (n === 5 || n === 0 ? t('lesson.speak.toneNeutral') : t('lesson.speak.tone', { n }))

/** Checks the tones of a recording on the device, one verdict per character. `word`: a single word, judged with the word threshold and without the ✓/✗ row. */
export function ToneCheck({ sentence, recording, word = false }: { sentence: LessonSentence; recording: Blob | undefined; word?: boolean }) {
  const state = useScorer()
  const [outcome, setOutcome] = useState<Outcome>()
  const supported = sentenceTarget(sentence) !== null
  const ready = state.status === 'ready'

  useEffect(() => {
    if (supported && wasInstalled(localStorage) && scorer.getState().status === 'idle') void scorer.load().catch(() => {})
  }, [supported])

  useEffect(() => {
    const target = sentenceTarget(sentence)
    if (!ready || !recording || !target) return
    // A newer recording, or leaving, makes this result stale
    let stale = false
    scorer
      .score(recording, target)
      .then((result) => (stale ? undefined : judgeTones(result, sentence, word ? 'word' : 'sentence')))
      .catch(() => (stale ? undefined : ('error' as const)))
      .then((verdict) => {
        if (verdict) setOutcome({ recording, verdict })
      })
    return () => {
      stale = true
    }
  }, [ready, recording, sentence, word])

  if (!supported) return null

  const retry = () => void scorer.load().catch(() => {})
  const current = outcome && outcome.recording === recording ? outcome.verdict : undefined
  let body = null
  let progress = null
  if (state.status === 'idle') {
    body = (
      <>
        <p>{t('lesson.speak.scorer.offer')}</p>
        <Button className="min-h-11" variant="secondary" onClick={retry}>
          {t('lesson.speak.scorer.download')}
        </Button>
      </>
    )
  } else if (state.status === 'downloading') {
    // A cache hit stays at 0 of 0 until ready: no percentage to divide
    const percent = state.total > 0 ? Math.round((state.loaded / state.total) * 100) : 0
    progress =
      state.total > 0 ? (
        <>
          <p>{t('lesson.speak.scorer.downloading', { percent })}</p>
          <ProgressBar value={percent} max={100} label={t('lesson.speak.scorer.downloading', { percent })} />
        </>
      ) : (
        <p>{t('lesson.speak.scorer.loading')}</p>
      )
  } else if (state.status === 'failed') {
    body =
      state.reason === 'unsupported' ? (
        <p>{t('lesson.speak.scorer.unsupported')}</p>
      ) : (
        <>
          <p className="text-danger">{t(state.reason === 'memory' ? 'lesson.speak.scorer.memory' : 'lesson.speak.scorer.failed')}</p>
          <Button className="min-h-11" variant="secondary" onClick={retry}>
            {t('lesson.speak.scorer.retry')}
          </Button>
        </>
      )
  } else if (recording && !current) {
    body = <p className="text-ink-muted">{t('lesson.speak.scoring')}</p>
  } else if (current === 'error') {
    body = <p>{t('lesson.speak.scoreError')}</p>
  } else if (current?.status === 'unclear') {
    body = <p>{t(word ? 'lesson.speak.unclearWord' : 'lesson.speak.unclear')}</p>
  } else if (current) {
    const wrong = current.chars?.filter((c) => !c.ok) ?? []
    body = (
      <>
        {current.chars && !word && (
          <ul className="flex flex-wrap justify-center gap-3 text-2xl">
            {current.chars.map((c, i) => (
              <li key={i} aria-label={`${c.char} ${t(c.ok ? 'lesson.speak.charOk' : 'lesson.speak.charWrong')}`}>
                <span aria-hidden="true">{c.char}</span>
                <span aria-hidden="true" className={`block text-center text-base ${c.ok ? 'text-success' : 'text-danger'}`}>
                  {c.ok ? '✓' : '✗'}
                </span>
              </li>
            ))}
          </ul>
        )}
        {current.status === 'good' && <p className="text-success">{t('lesson.speak.good')}</p>}
        {wrong.map((c, i) => (
          <div key={i} className="flex items-center gap-2">
            <p>{t('lesson.speak.wrongTone', { char: c.char, pinyin: c.pinyin, heard: tone(c.heard), expected: tone(c.expected) }) + (c.written !== undefined && c.written !== (c.expected || 5) ? ` (${t('lesson.speak.toneChange')})` : '')}</p>
            <button
              type="button"
              className="flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-line bg-surface hover:bg-accent-soft"
              aria-label={t('lesson.speak.listenChar', { char: c.char })}
              onClick={() => speak(c.char)}
            >
              <SpeakerIcon />
            </button>
          </div>
        ))}
      </>
    )
  }

  return (
    <div className="flex flex-col items-center gap-2 border-t border-line pt-4 text-center">
      {progress}
      <div aria-live="polite" className="flex flex-col items-center gap-2">
        {body}
      </div>
    </div>
  )
}
