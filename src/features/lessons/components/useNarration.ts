import { useEffect, useRef, useState } from 'react'
import { speakMixed, stopSpeaking } from '../../speech/speech.ts'
import { useCanSpeak, useCanSpeakVietnamese } from '../../speech/useCanSpeak.ts'
import { wordRange, type LectureSegment } from '../lectureSegments.ts'

type Progress = {
  /** The block it belongs to: another block starts over. */
  of: readonly LectureSegment[]
  phase: 'idle' | 'playing' | 'stopped' | 'done'
  /** The segment being read, or cut. */
  index: number
  /** The word being read, once the voice says where it is. */
  word?: { from: number; to: number }
}

/** The teacher presenting a block: reads its segments, says where it is, and can be stopped and resumed. `segments` must be stable for a block. */
export function useNarration(segments: readonly LectureSegment[], auto: boolean) {
  const canChinese = useCanSpeak()
  const canVietnamese = useCanSpeakVietnamese()
  const [progress, setProgress] = useState<Progress>({ of: segments, phase: 'idle', index: 0 })
  const now: Progress = progress.of === segments ? progress : { of: segments, phase: 'idle', index: 0 }
  // Each play() gets a number: callbacks of an earlier reading (late events) are ignored
  const generation = useRef(0)
  /** The block the learner took the sound in: a voice that arrives late must not talk over that. */
  const held = useRef<readonly LectureSegment[]>(undefined)

  const hold = (on = true) => {
    held.current = on ? segments : undefined
  }

  /** `asked`: by a tap, so it shows as playing before it is heard. */
  const play = (from: number, asked = false) => {
    const mine = ++generation.current
    const live = () => generation.current === mine
    const list = segments.map((segment, index) => ({ segment, index })).filter(({ segment, index }) => index >= from && (segment.lang === 'zh' ? canChinese : canVietnamese))
    if (asked) setProgress({ of: segments, phase: 'playing', index: list[0]?.index ?? from })
    speakMixed(
      list.map(({ segment }) => segment),
      (completed) => {
        if (!live()) return
        if (completed) hold() // a list of voices that changes later must not start it over
        // Nothing heard yet (the page waits for the first tap, say): there is nothing to resume
        setProgress((p) => (completed ? { of: segments, phase: 'done', index: 0 } : p.phase === 'playing' ? { of: segments, phase: 'stopped', index: p.index } : p))
      },
      {
        onLine: (i) => live() && setProgress({ of: segments, phase: 'playing', index: list[i]!.index }),
        onBoundary: (i, charIndex, charLength) => {
          const { segment, index } = list[i]!
          const word = wordRange(segment, charIndex, charLength)
          if (live() && word) setProgress({ of: segments, phase: 'playing', index, word })
        },
      },
    )
  }

  useEffect(() => {
    if (auto && held.current !== segments) play(0)
  }, [auto, segments, canChinese, canVietnamese]) // eslint-disable-line react-hooks/exhaustive-deps -- play only reads these
  // Another block, or leaving
  useEffect(
    () => () => {
      generation.current++
      stopSpeaking()
    },
    [segments],
  )

  return {
    ...now,
    playing: now.phase === 'playing',
    segment: now.phase === 'playing' ? segments[now.index] : undefined,
    canRead: segments.some(({ lang }) => (lang === 'zh' ? canChinese : canVietnamese)),
    hold,
    /** On demand: from the start, or from the segment that was cut. */
    start: () => {
      hold()
      play(now.phase === 'stopped' ? now.index : 0, true)
    },
    stop: () => {
      hold()
      stopSpeaking()
    },
  }
}
