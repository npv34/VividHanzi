import { useEffect, useRef, useState } from 'react'
import { Button } from '../../../components/ui/Button.tsx'
import { t } from '../../../i18n/index.ts'
import { toReading, type ReadingContent } from '../../content/reading.ts'
import { useLoadText } from '../../dictionary/dictionaryContext.ts'
import { readingText } from '../../readings/reading.ts'
import { WordButton, WordDetails } from '../../readings/components/ReadingView.tsx'
import { useSettings } from '../../settings/settingsContext.ts'
import { SLOW_RATE, speakLines, stopSpeaking } from '../../speech/speech.ts'
import { SpeakerIcon } from '../../speech/SpeakerIcon.tsx'
import { useCanSpeak } from '../../speech/useCanSpeak.ts'
import { dialogueTurns, wordAt } from '../dialogueLayout.ts'

const SPEAKER_CLASSES = ['border-accent bg-accent-soft', 'border-success bg-success-soft', 'border-line bg-paper', 'border-danger bg-danger-soft']
const SPEAK_BUTTON = 'flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-line bg-surface px-3 text-xl hover:bg-accent-soft'

/** What is being read: a bubble (by turn index), and a word in it once the voice reports where it is. */
type Reading = { turn: number; word: number } | null

/** The lesson dialogue as chat bubbles: who says what, the line and the word being read highlighted. */
export function DialogueView({ content }: { content: ReadingContent }) {
  const { meaningLanguage } = useSettings().settings
  const canSpeak = useCanSpeak()
  const turns = dialogueTurns(content)
  const sentences = toReading(content, meaningLanguage).paragraphs.flatMap((p) => p.sentences)
  useLoadText(readingText(toReading(content, meaningLanguage)))
  const [showTranslations, setShowTranslations] = useState(false)
  const [selected, setSelected] = useState<{ turn: number; word: number } | null>(null)
  const [reading, setReading] = useState<Reading>(null)
  const [playingAll, setPlayingAll] = useState(false)
  const bubbles = useRef<(HTMLLIElement | null)[]>([])

  // Leaving stops the reading
  useEffect(() => () => stopSpeaking(), [])
  useEffect(() => {
    if (reading === null) return
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    bubbles.current[reading.turn]?.scrollIntoView?.({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' })
  }, [reading?.turn]) // eslint-disable-line react-hooks/exhaustive-deps -- scroll when the line changes, not on each word

  /** Reads turns from `first` on; `count` of them. */
  const read = (first: number, count: number, rate?: number) => {
    setReading(null)
    speakLines(
      turns.slice(first, first + count).map((turn) => ({ text: turn.text, speaker: turn.speakerName })),
      () => {
        setReading(null)
        setPlayingAll(false)
      },
      {
        rate,
        onLine: (i) => setReading({ turn: first + i, word: -1 }),
        onBoundary: (i, charIndex) => setReading({ turn: first + i, word: wordAt(turns[first + i]!.sentence.words, charIndex) }),
      },
    )
  }
  const toggleAll = () => {
    if (playingAll) {
      stopSpeaking()
      setPlayingAll(false)
      setReading(null)
      return
    }
    setPlayingAll(true)
    read(0, turns.length)
  }

  const selectedWord = selected && sentences[selected.turn]?.words[selected.word]
  return (
    <div className="flex flex-col gap-4">
      {selectedWord && (
        <div className="sticky top-0 z-[5] -mx-4 border-b border-line bg-surface px-4 py-3 shadow-sm sm:-mx-6 sm:px-6">
          <h2 className="text-xs font-medium tracking-wide text-ink-muted uppercase">{t('readings.wordMeaning')}</h2>
          <WordDetails word={selectedWord} sentence={sentences[selected.turn]} level={content.level ?? undefined} hsk5Words={[]} preview={false} />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {canSpeak && turns.length > 1 && (
          <Button variant="secondary" onClick={toggleAll}>
            <span aria-hidden="true">{playingAll ? '⏹' : '🔊'}</span> {t(playingAll ? 'lesson.stopListening' : 'lesson.listenDialogue')}
          </Button>
        )}
        <Button variant="secondary" onClick={() => setShowTranslations((shown) => !shown)}>
          {t(showTranslations ? 'lesson.hideTranslations' : 'lesson.showTranslations')}
        </Button>
      </div>
      <ol aria-label={t('lesson.dialogueLines')} className="flex flex-col gap-2">
        {turns.map((turn, index) => {
          const current = reading?.turn === index
          const sentence = sentences[index]!
          const colors = turn.speakerIndex >= 0 ? SPEAKER_CLASSES[turn.speakerIndex % SPEAKER_CLASSES.length] : 'border-line bg-surface'
          return (
            <li
              key={index}
              ref={(el) => {
                bubbles.current[index] = el
              }}
              aria-current={current ? 'true' : undefined}
              className={`flex max-w-[85%] flex-col gap-1 rounded-2xl border px-3 py-2 ${colors} ${turn.side === 'end' ? 'self-end' : 'self-start'} ${current ? 'ring-2 ring-accent' : ''}`}
            >
              {turn.showSpeaker && (
                <span data-speaker lang="zh-Hans" className="font-hanzi text-sm font-semibold text-ink-muted">
                  {turn.speakerName}
                  <span className="sr-only">:</span>
                </span>
              )}
              <div className="flex items-end justify-between gap-2">
                <p lang="zh-Hans" className="font-hanzi text-xl leading-[2.4]">
                  {sentence.words.map((word, w) => {
                    const highlighted = current && reading.word === w
                    const content = word.pinyin ? (
                      <WordButton
                        word={word}
                        level={undefined}
                        active={selected?.turn === index && selected.word === w}
                        showPinyin={selected?.turn === index && selected.word === w}
                        onSelect={() => setSelected({ turn: index, word: w })}
                      />
                    ) : (
                      word.text
                    )
                    return (
                      <span key={w} data-reading={highlighted ? 'true' : undefined} className={highlighted ? 'rounded-sm bg-accent-soft' : undefined}>
                        {content}
                      </span>
                    )
                  })}
                </p>
                {canSpeak && (
                  <div className="flex shrink-0 gap-1">
                    <button type="button" className={SPEAK_BUTTON} aria-label={t('lesson.listen')} onClick={() => read(index, 1)}>
                      <SpeakerIcon />
                    </button>
                    <button type="button" className={SPEAK_BUTTON} aria-label={t('lesson.listenSlow')} onClick={() => read(index, 1, SLOW_RATE)}>
                      <SpeakerIcon slow />
                    </button>
                  </div>
                )}
              </div>
              {showTranslations && <p className="text-ink-muted">{sentence.translation}</p>}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
