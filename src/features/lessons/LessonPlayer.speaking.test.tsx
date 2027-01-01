import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { renderWithProviders } from '../../test/renderWithProviders.tsx'
import type { LessonContent } from '../content/course.ts'
import { loadProgress } from '../progress/storage.ts'
import { LessonPlayer } from './LessonPlayer.tsx'

const fake = vi.hoisted(() => ({ score: vi.fn() }))
vi.mock('../speech/pronunciation/scorer.ts', () => ({
  scorer: { getState: () => state, subscribe: () => () => {}, load: vi.fn(async () => {}), score: fake.score, scoreSamples: () => new Promise(() => {}) },
  wasInstalled: () => false,
  decodeRecording: () => new Promise(() => {}),
}))
const state = { status: 'ready', lang: 'zh' }
vi.mock('../speech/recorder.ts', () => ({ canRecord: () => true, startRecording: async () => ({ stop: async () => new Blob(['a']), ended: new Promise<Blob>(() => {}) }) }))
vi.mock('../sounds/sounds.ts', () => ({ playSound: vi.fn() }))

const lesson = { id: 'l1~s', title: { vi: 'Bài 1' }, words: [], grammar: [], sentences: [{ words: [{ text: '我', pinyin: 'wǒ' }], translation: { vi: 'Tôi' } }], dialogue: null, questions: [] } as unknown as LessonContent
const heard = (tone: number) => ({ prob: 0.9, words: [{ text: '我', prob: 0.9, omitted: false, start: 0, end: 0.1, syllables: [{ text: '我', tone_expected: 3, tone_heard: tone, tone_prob: tone === 3 ? 0.9 : 0.01, start: 0, end: 0.1 }] }] })

beforeEach(() => {
  fake.score.mockReset()
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }))
})

it.each([
  ['a lesson', true, [{ answers: 1, correct: 0 }]],
  ['a preview', false, []],
] as const)('a sentence read in the speaking part of %s', async (_, persist, activity) => {
  const user = userEvent.setup()
  const storage = memoryStorage()
  renderWithProviders(<LessonPlayer lesson={lesson} courseSlug="c" persist={persist} onExit={() => {}} />, { storage })
  for (const [button, tone] of [['Tap to speak', 1], ['Say the sentence again', 3]] as const) {
    fake.score.mockResolvedValueOnce(heard(tone))
    await user.click(await screen.findByRole('button', { name: button }))
    await user.click(await screen.findByRole('button', { name: 'Stop' }))
  }
  await screen.findAllByText('The whole sentence is right!')
  expect(Object.values(loadProgress(storage).activity)).toEqual(activity)
})
