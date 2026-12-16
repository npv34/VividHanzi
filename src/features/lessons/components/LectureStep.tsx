import { useEffect, useMemo, useRef } from 'react'
import { Button } from '../../../components/ui/Button.tsx'
import { Card } from '../../../components/ui/Card.tsx'
import { HanziText } from '../../../components/ui/HanziText.tsx'
import { t } from '../../../i18n/index.ts'
import type { LessonSentence } from '../../content/course.ts'
import type { LectureExample, SayBlock } from '../../content/lecture.ts'
import { pickLocalized, pickLocalizedWithLanguage } from '../../content/localized.ts'
import { PinyinText } from '../../dictionary/components/PinyinText.tsx'
import { StrokeOrder } from '../../dictionary/components/StrokeOrder.tsx'
import { useDictionary } from '../../dictionary/dictionaryContext.ts'
import { getCharacter } from '../../dictionary/dictionary.ts'
import { AskTeacher } from '../../lectureAsk/AskTeacher.tsx'
import { ActionBar } from '../../practice/components/ActionBar.tsx'
import { useSettings } from '../../settings/settingsContext.ts'
import { canRecord } from '../../speech/recorder.ts'
import { speakVietnamese, stopSpeaking } from '../../speech/speech.ts'
import { SpeakerIcon } from '../../speech/SpeakerIcon.tsx'
import { useCanSpeakVietnamese } from '../../speech/useCanSpeak.ts'
import { PronunciationPractice } from './PronunciationPractice.tsx'
import { SpeakButtons } from './SpeakButtons.tsx'
import { useOwnVoice } from './useOwnVoice.tsx'

const HAN = /\p{Script=Han}/gu
/** Longer examples are judged as a sentence: the word threshold is too strict for them. */
const MAX_WORD_LENGTH = 4

/** A piece of the lecture: the talk, read aloud in Vietnamese, its examples, and what to do with the first one. */
export function LectureStep({ block, onContinue }: { block: SayBlock; onContinue: () => void }) {
  const { settings, updateSettings } = useSettings()
  const voiceOn = settings.lectureVoice ?? settings.autoSpeak
  const canRead = useCanSpeakVietnamese()
  const own = useOwnVoice()
  const shown = pickLocalizedWithLanguage(block.text, settings.meaningLanguage)
  const readable = shown?.language === 'vi' ? shown.text : undefined
  // Set once the learner listens or records: a voice that arrives late must not talk over that
  const hold = useRef(false)
  useEffect(() => {
    if (voiceOn && canRead && readable !== undefined && !hold.current) speakVietnamese(readable)
  }, [voiceOn, canRead, readable])
  useEffect(() => stopSpeaking, [])

  const toggleVoice = () => {
    hold.current = own.rec.phase !== 'idle'
    if (voiceOn) stopSpeaking()
    else own.pause()
    updateSettings({ lectureVoice: !voiceOn })
  }
  const voiceText = t(voiceOn ? 'lesson.lecture.voiceOn' : 'lesson.lecture.voiceOff')
  const first = block.examples[0]

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">
          <span aria-hidden="true">👩‍🏫 </span>
          {t('lesson.lecture.teacher')}
        </h2>
        {canRead && readable !== undefined && (
          <Button
            variant="secondary"
            className="min-h-11 px-3 py-1.5 text-sm"
            aria-label={`${t('lesson.lecture.voice')} ${voiceText}`}
            onClick={toggleVoice}
          >
            <SpeakerIcon />
            {voiceText}
          </Button>
        )}
      </div>
      <p className="whitespace-pre-line text-lg">{shown?.text}</p>
      <div className="flex flex-col gap-4" onClickCapture={() => (hold.current = true)}>
        {block.examples.length > 0 && (
          <ul aria-label={t('lesson.examples')} className="flex flex-col gap-3">
            {block.examples.map((example, i) => (
              <li key={i} className="flex items-center justify-between gap-3 rounded-xl bg-paper p-3">
                <div className="min-w-0">
                  <HanziText className="text-3xl">{example.zh}</HanziText>
                  <p>
                    <PinyinText pinyin={example.pinyin} className="text-accent-strong" />
                  </p>
                  {example.meaning && <p className="text-ink-muted">{pickLocalized(example.meaning, settings.meaningLanguage)}</p>}
                </div>
                <SpeakButtons text={example.zh} />
              </li>
            ))}
          </ul>
        )}
        {block.repeat && first && canRecord() && <Repeat example={first} own={own} />}
        {block.strokes && first && <Strokes zh={first.zh} />}
        <AskTeacher block={block} />
      </div>
      <ActionBar>
        <Button className="min-h-11 w-full" onClick={onContinue}>
          {t('practice.continue')}
        </Button>
      </ActionBar>
    </Card>
  )
}

function Repeat({ example, own }: { example: LectureExample; own: ReturnType<typeof useOwnVoice> }) {
  const { zh, pinyin } = example
  const sentence = useMemo<LessonSentence>(() => ({ words: [{ text: zh, pinyin }], translation: { vi: '' } }), [zh, pinyin])
  return <PronunciationPractice word={(zh.match(HAN)?.length ?? 0) <= MAX_WORD_LENGTH} sentence={sentence} rec={own.rec} ownVoice={own.ownVoice} />
}

function Strokes({ zh }: { zh: string }) {
  const dictionary = useDictionary()
  const character = zh.match(HAN)?.[0]
  return character && <StrokeOrder hanzi={character} hasLocalCopy={getCharacter(dictionary, character)?.hskLevel !== undefined} />
}
