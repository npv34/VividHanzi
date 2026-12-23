import { useEffect, useMemo, useRef } from 'react'
import { Button } from '../../../components/ui/Button.tsx'
import { Card } from '../../../components/ui/Card.tsx'
import { HanziText } from '../../../components/ui/HanziText.tsx'
import { t } from '../../../i18n/index.ts'
import type { LessonSentence } from '../../content/course.ts'
import type { LectureExample, SayBlock } from '../../content/lecture.ts'
import { pickLocalized } from '../../content/localized.ts'
import { PinyinText } from '../../dictionary/components/PinyinText.tsx'
import { StrokeOrder } from '../../dictionary/components/StrokeOrder.tsx'
import { useDictionary } from '../../dictionary/dictionaryContext.ts'
import { getCharacter } from '../../dictionary/dictionary.ts'
import { AskTeacher } from '../../lectureAsk/AskTeacher.tsx'
import { ActionBar } from '../../practice/components/ActionBar.tsx'
import { useSettings } from '../../settings/settingsContext.ts'
import { canRecord } from '../../speech/recorder.ts'
import { PlayIcon, StopIcon } from '../../speech/icons.tsx'
import { lectureSegments, type LectureSegment } from '../lectureSegments.ts'
import { PronunciationPractice } from './PronunciationPractice.tsx'
import { SpeakButtons } from './SpeakButtons.tsx'
import { useNarration } from './useNarration.ts'
import { TeacherIcon } from '../../../components/ui/icons.tsx'
import { useOwnVoice } from './useOwnVoice.tsx'

// The syllables said: a Han character or a Hangul block
const SAID = /[\p{Script=Han}\p{Script=Hangul}]/gu
/** Longer examples are judged as a sentence: the word threshold is too strict for them. */
const MAX_WORD_LENGTH = 4

const PLAY_LABEL = { idle: 'lesson.lecture.start', playing: 'lesson.lecture.stop', stopped: 'lesson.lecture.resume', done: 'lesson.lecture.again' } as const

/** A piece of the lecture: the talk and its examples, presented aloud word by word, and what to do with the first example. */
export function LectureStep({ block, onContinue }: { block: SayBlock; onContinue: () => void }) {
  const { settings, updateSettings } = useSettings()
  const { meaningLanguage } = settings
  const voiceOn = settings.lectureVoice ?? settings.autoSpeak
  const own = useOwnVoice()
  const segments = useMemo(() => lectureSegments(block, meaningLanguage), [block, meaningLanguage])
  const { phase, playing, segment, word, canRead, hold, start, stop } = useNarration(segments, voiceOn)
  const recording = own.rec.phase !== 'idle'

  // What is being read stays in view
  const current = useRef<HTMLElement>(null)
  const setCurrent = (on: boolean) => (on ? (el: HTMLElement | null) => void (current.current = el) : undefined)
  useEffect(() => {
    if (!playing) return
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    current.current?.scrollIntoView?.({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' })
  }, [playing, segment?.example])

  const toggleVoice = () => {
    hold(recording || playing)
    if (voiceOn) stop()
    else if (!playing) own.pause()
    updateSettings({ lectureVoice: !voiceOn })
  }
  const toggleReading = () => {
    if (playing) return stop()
    own.pause()
    start()
  }
  const first = block.examples[0]

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">
          <TeacherIcon />{' '}
          {t('lesson.lecture.teacher')}
        </h2>
        {canRead && (
          <button type="button" role="switch" aria-checked={voiceOn} className="flex min-h-11 items-center gap-2 text-sm text-ink-muted" onClick={toggleVoice}>
            {t('lesson.lecture.autoRead')}
            <span aria-hidden="true" className={`flex h-6 w-10 rounded-full p-0.5 ${voiceOn ? 'justify-end bg-accent' : 'justify-start bg-ink-muted'}`}>
              <span className="size-5 rounded-full bg-surface" />
            </span>
          </button>
        )}
      </div>
      <p ref={setCurrent(segment?.part === 'text')} className="scroll-my-4 whitespace-pre-line text-lg">
        <Spoken text={pickLocalized(block.text, meaningLanguage)} part="text" segment={segment} word={word} />
      </p>
      <div className="flex flex-col gap-4" onClickCapture={() => hold()}>
        {block.examples.length > 0 && (
          <ul aria-label={t('lesson.examples')} className="flex flex-col gap-3">
            {block.examples.map((example, i) => {
              const here = segment?.example === i ? { segment, word } : {}
              return (
                <li
                  key={i}
                  ref={setCurrent(segment?.example === i)}
                  aria-current={segment?.example === i ? 'true' : undefined}
                  className={`flex scroll-my-4 flex-col gap-2 rounded-xl bg-paper p-3 ${segment?.example === i ? 'ring-2 ring-accent' : ''}`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <HanziText className="text-3xl">
                        <Spoken text={example.zh} part="zh" {...here} />
                      </HanziText>
                      {example.pinyin.trim() !== '' && (
                        <p>
                          <PinyinText pinyin={example.pinyin} className="text-accent-strong" />
                        </p>
                      )}
                      {example.meaning && (
                        <p className="text-ink-muted">
                          <Spoken text={pickLocalized(example.meaning, meaningLanguage)} part="meaning" {...here} />
                        </p>
                      )}
                    </div>
                    <SpeakButtons text={example.zh} />
                  </div>
                  {example.note && (
                    <p className="whitespace-pre-line">
                      <Spoken text={pickLocalized(example.note, meaningLanguage)} part="note" {...here} />
                    </p>
                  )}
                </li>
              )
            })}
          </ul>
        )}
        {block.repeat && first && canRecord() && <Repeat example={first} own={own} />}
        {block.strokes && first && <Strokes zh={first.zh} />}
        <AskTeacher block={block} />
      </div>
      <ActionBar>
        <div className="flex gap-3">
          {canRead && (
            <Button variant="secondary" className="min-h-11 flex-1 px-3" disabled={recording} onClick={toggleReading}>
              {playing ? <StopIcon /> : <PlayIcon />}
              {t(PLAY_LABEL[phase])}
            </Button>
          )}
          <Button className="min-h-11 flex-1 px-3" onClick={onContinue}>
            {t('practice.continue')}
          </Button>
        </div>
      </ActionBar>
    </Card>
  )
}

type SpokenProps = { text: string; part: LectureSegment['part']; segment?: LectureSegment | undefined; word?: { from: number; to: number } | undefined }

/** A text with the word being read on the accent, not on green: green is right answers and tone 3; all of what is being read until the voice says which word. Colours only, so nothing moves. */
function Spoken({ text, part, segment, word }: SpokenProps) {
  if (segment?.part !== part) return text
  const { from, to } = word ?? { from: segment.at, to: segment.at + segment.text.length }
  return (
    <>
      {text.slice(0, from)}
      {/* A voice that tells the words says the first one within 0.3 s: waiting that long, the whole text does not flash before it */}
      <span key={word ? 'word' : from} data-reading className={`rounded-sm bg-accent-soft box-decoration-clone text-accent-strong ${word ? '' : 'transition-colors delay-300 duration-0 starting:bg-transparent starting:text-inherit'}`}>
        {text.slice(from, to)}
      </span>
      {text.slice(to)}
    </>
  )
}

function Repeat({ example, own }: { example: LectureExample; own: ReturnType<typeof useOwnVoice> }) {
  const { zh, pinyin } = example
  const sentence = useMemo<LessonSentence>(() => ({ words: [{ text: zh, pinyin }], translation: { vi: '' } }), [zh, pinyin])
  return <PronunciationPractice word={(zh.match(SAID)?.length ?? 0) <= MAX_WORD_LENGTH} sentence={sentence} rec={own.rec} ownVoice={own.ownVoice} />
}

function Strokes({ zh }: { zh: string }) {
  const dictionary = useDictionary()
  // The first Chinese character or Hangul block (its strokes are made in hangulStrokes.ts)
  const character = zh.match(/[\p{Script=Han}\uac00-\ud7a3\u3131-\u3163]/u)?.[0]
  return character && <StrokeOrder hanzi={character} hasLocalCopy={getCharacter(dictionary, character)?.hskLevel !== undefined} />
}
