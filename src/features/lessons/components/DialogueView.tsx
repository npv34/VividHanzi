import { Fragment, useEffect, useRef, useState } from 'react'
import { Button } from '../../../components/ui/Button.tsx'
import { ActionBar } from '../../practice/components/ActionBar.tsx'
import { t } from '../../../i18n/index.ts'
import { toReading, type ReadingContent } from '../../content/reading.ts'
import { useDictionaryStore, useLoadText } from '../../dictionary/dictionaryContext.ts'
import { displayPinyin, groupWords, readingText } from '../../readings/reading.ts'
import { getWordHskLevel } from '../../readings/wordEntry.ts'
import { WordButton, WordDetails } from '../../readings/components/ReadingView.tsx'
import { useSettings } from '../../settings/settingsContext.ts'
import { SLOW_RATE, speakLines, stopSpeaking } from '../../speech/speech.ts'
import { StopIcon } from '../../speech/icons.tsx'
import { SpeakerIcon } from '../../speech/SpeakerIcon.tsx'
import { useCanSpeak } from '../../speech/useCanSpeak.ts'
import { dialogueTurns, wordAt } from '../dialogueLayout.ts'
import { romanizeKorean } from '../../speech/pronunciation/koreanTarget.ts'
import { speakerRole } from '../../tts/clips.ts'
import { HANGUL } from '../../../languages/script.ts'

// Four clearly different tints; the 3rd and 4th borrow the HSK blue and purple (the soft ones alone were too alike)
const SPEAKER_CLASSES = ['border-accent bg-accent-soft', 'border-success bg-success-soft', 'border-hsk-4 bg-hsk-4/10', 'border-hsk-5 bg-hsk-5/10']
const SPEAK_BUTTON = 'flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-line bg-surface px-3 text-xl hover:bg-accent-soft'

/** What is being read: a bubble (by turn index), and a word in it once the voice reports where it is. */
type Reading = { turn: number; word: number } | null

/** The lesson dialogue as chat bubbles: who says what, the line and the word being read highlighted. */
export function DialogueView({ content, allLines = false, onContinue }: { content: ReadingContent; /** Already read once: every line is there from the start. */ allLines?: boolean; /** Leaves the dialogue; with it, the bottom bar has the next line on its main button, then Continue. */ onContinue?: () => void }) {
  const { meaningLanguage, autoSpeak } = useSettings().settings
  const canSpeak = useCanSpeak()
  const turns = dialogueTurns(content)
  // Korean has no pinyin to show
  const korean = turns.some((turn) => HANGUL.test(turn.text))
  const asReading = toReading(content, meaningLanguage)
  const sentences = asReading.paragraphs.flatMap((p) => p.sentences)
  useLoadText(readingText(asReading))
  const store = useDictionaryStore()
  const [allPinyin, setAllPinyin] = useState(false)
  // shortcut: on for every Korean dialogue, as the only Korean course is the beginners' one; off by default in a later course
  const [showLatin, setShowLatin] = useState(true)
  // Shown from the start in Korean: its words have no reading or meaning to tap, so a beginner has nothing else to go by
  const [showTranslations, setShowTranslations] = useState(korean)
  const [selected, setSelected] = useState<{ turn: number; word: number } | null>(null)
  const [reading, setReading] = useState<Reading>(null)
  const [playingAll, setPlayingAll] = useState(false)
  // Lines appear as they are spoken (or with Next line): the newest one is always the one being said
  const [visible, setVisible] = useState(allLines ? turns.length : 1)
  const bubbles = useRef<(HTMLLIElement | null)[]>([])
  // Each read() gets a number: callbacks of an earlier reading (late cancel events) are ignored
  const generation = useRef(0)

  // Leaving stops the reading
  useEffect(() => () => stopSpeaking(), [])
  useEffect(() => {
    if (reading === null) return
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    bubbles.current[reading.turn]?.scrollIntoView?.({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' })
  }, [reading?.turn]) // eslint-disable-line react-hooks/exhaustive-deps -- scroll when the line changes, not on each word

  /** Reads turns from `first` on; `count` of them. */
  const read = (first: number, count: number, rate?: number) => {
    const mine = ++generation.current
    const live = () => generation.current === mine
    setReading(null)
    setPlayingAll(count > 1)
    speakLines(
      turns.slice(first, first + count).map((turn) => ({ text: turn.text, speaker: turn.speakerName, role: speakerRole(content, turn) })),
      () => {
        if (!live()) return
        setReading(null)
        setPlayingAll(false)
      },
      {
        rate,
        onLine: (i) => {
          if (!live()) return
          setVisible((v) => Math.max(v, first + i + 1))
          setReading({ turn: first + i, word: -1 })
        },
        onBoundary: (i, charIndex) => live() && setReading({ turn: first + i, word: wordAt(turns[first + i]!.sentence.words, charIndex) }),
      },
    )
  }
  const toggleAll = () => {
    if (playingAll) {
      generation.current++
      stopSpeaking()
      setPlayingAll(false)
      setReading(null)
      return
    }
    setVisible(0)
    read(0, turns.length)
  }
  const nextLine = () => {
    const index = visible
    setVisible(index + 1)
    if (canSpeak) read(index, 1)
    else {
      generation.current++
      setReading(null)
    }
  }

  // The first line is there, and said, from the start
  useEffect(() => {
    if (!allLines && canSpeak && autoSpeak) read(0, 1)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps -- once, when the dialogue opens

  const selectedWord = selected && sentences[selected.turn]?.words[selected.word]
  return (
    <div className="flex flex-col gap-4">
      {selectedWord && (
        <div className="sticky top-0 z-[5] -mx-4 border-b border-line bg-surface px-4 py-3 shadow-sm sm:-mx-6 sm:px-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-medium tracking-wide text-ink-muted uppercase">{t('readings.wordMeaning')}</h2>
            {/* On a phone it covers a third of the screen: let it go */}
            <button type="button" className="-my-2 -mr-2 flex size-11 items-center justify-center rounded-xl text-xl text-ink-muted hover:bg-paper" aria-label={t('readings.closeWordMeaning')} title={t('readings.closeWordMeaning')} onClick={() => setSelected(null)}>
              <span aria-hidden="true">✕</span>
            </button>
          </div>
          <WordDetails word={selectedWord} sentence={sentences[selected.turn]} level={content.level ?? undefined} hsk5Words={[]} preview={false} />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {canSpeak && turns.length > 1 && (
          <Button
            variant="secondary"
            className="min-w-11"
            aria-label={t(playingAll ? 'lesson.stopListening' : 'lesson.listenFromStart')}
            title={t(playingAll ? 'lesson.stopListening' : 'lesson.listenFromStart')}
            onClick={toggleAll}
          >
            {playingAll ? <StopIcon /> : <SpeakerIcon />}
          </Button>
        )}
        {visible < turns.length && (
          <Button variant="secondary" onClick={() => setVisible(turns.length)}>
            {t('lesson.showAllLines')}
          </Button>
        )}
        <Button variant="secondary" onClick={() => setShowTranslations((shown) => !shown)}>
          {t(showTranslations ? 'lesson.hideTranslations' : 'lesson.showTranslations')}
        </Button>
        <label className="flex min-h-11 items-center gap-2 text-sm text-ink-muted">
          <input type="checkbox" checked={korean ? showLatin : allPinyin} onChange={(event) => (korean ? setShowLatin : setAllPinyin)(event.target.checked)} />
          {t(korean ? 'lesson.showLatin' : 'readings.showAllPinyin')}
        </label>
      </div>
      <ol aria-label={t('lesson.dialogueLines')} aria-live="polite" className="flex flex-col gap-2">
        {turns.slice(0, visible).map((turn, index) => {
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
              className={`flex max-w-[85%] scroll-my-24 flex-col gap-1 rounded-2xl border px-3 py-2 ${colors} ${turn.side === 'end' ? 'self-end' : 'self-start'} ${current ? 'ring-2 ring-accent' : ''}`}
            >
              {turn.showSpeaker && turn.speaker && (
                <span data-speaker lang="zh-Hans" className="font-hanzi text-sm font-semibold text-ink-muted">
                  {turn.speaker.words.map((word, w) =>
                    word.pinyin ? (
                      // A long pinyin would otherwise spread the hanzi apart (王 老 师)
                      <ruby key={w} className="[ruby-align:center]">
                        {word.text}
                        <rt className="font-sans text-xs font-normal">{displayPinyin(word.pinyin)}</rt>
                      </ruby>
                    ) : (
                      <span key={w}>{word.text}</span>
                    ),
                  )}
                  <span className="sr-only">:</span>
                </span>
              )}
              <div className="flex items-end justify-between gap-2">
                <p lang={korean ? 'ko' : 'zh-Hans'} className={`font-hanzi text-xl ${korean ? 'leading-relaxed break-keep' : 'leading-[2.4]'}`}>
                  {/* Punctuation stays with its word: a line never starts with a comma. Korean wraps at its spaces */}
                  {(korean ? sentence.words.map((word, index) => [{ word, index }]) : groupWords(sentence.words)).map((group) => (
                    <Fragment key={group[0]!.index}>
                      {!korean && <wbr />}
                      <span className={korean ? undefined : 'whitespace-nowrap'}>
                        {group.map(({ word, index: w }) => {
                          const highlighted = current && reading.word === w
                          const active = selected?.turn === index && selected.word === w
                          // Strong colour: the bubbles already use the soft ones
                          return (
                            <span key={w} data-reading={highlighted ? 'true' : undefined} className={highlighted ? 'rounded-sm bg-accent text-on-accent [&_button]:text-on-accent [&_button]:hover:bg-transparent [&_rt]:text-on-accent' : undefined}>
                              {word.pinyin ? (
                                <WordButton
                                  word={word}
                                  level={getWordHskLevel(store.wordIndex, word, [])}
                                  active={active}
                                  showPinyin={allPinyin || active}
                                  onSelect={() => setSelected({ turn: index, word: w })}
                                />
                              ) : (
                                word.text
                              )}
                            </span>
                          )
                        })}
                      </span>
                    </Fragment>
                  ))}
                </p>
                {canSpeak && (
                  <div className="flex shrink-0 gap-1">
                    <button type="button" className={SPEAK_BUTTON} aria-label={t('lesson.listen')} onClick={() => read(index, 1)}>
                      <SpeakerIcon />
                    </button>
                    <button type="button" className={SPEAK_BUTTON} aria-label={t('lesson.listenSlow')} onClick={() => read(index, 1, SLOW_RATE)}>
                      <SpeakerIcon slow />
                      <span className="ml-1 text-sm font-semibold">0.6×</span>
                    </button>
                  </div>
                )}
              </div>
              {korean && showLatin && (
                <p lang="ko-Latn" className="text-sm text-ink-muted">
                  {romanizeKorean(turn.text)}
                </p>
              )}
              {showTranslations && <p className="text-ink-muted">{sentence.translation}</p>}
            </li>
          )
        })}
      </ol>
      {visible < turns.length && <p className="text-sm text-ink-muted">{t('lesson.linesLeft', { n: turns.length - visible })}</p>}
      {onContinue && (
        <ActionBar>
          <div className="flex flex-col gap-2">
            {visible < turns.length && (
              <Button className="min-h-11 w-full" onClick={nextLine}>
                {t('lesson.nextLine')}
              </Button>
            )}
            <Button variant={visible < turns.length ? 'secondary' : 'primary'} className="min-h-11 w-full" onClick={onContinue}>
              {t(visible < turns.length ? 'lesson.skipDialogue' : 'practice.continue')}
            </Button>
          </div>
        </ActionBar>
      )}
    </div>
  )
}
