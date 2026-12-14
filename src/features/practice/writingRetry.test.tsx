import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { parseCourseContent } from '../content/course.ts'
import { hskStudyItems } from '../dictionary/hskDictionary.ts'
import { createDictionary } from '../dictionary/dictionary.ts'
import { getStudyItemId } from '../dictionary/studyItem.ts'
import { testWords } from '../dictionary/testData.ts'
import { LessonPlayer } from '../lessons/LessonPlayer.tsx'
import { useProgress } from '../progress/progressContext.ts'
import { loadProgress } from '../progress/storage.ts'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { renderWithProviders } from '../../test/renderWithProviders.tsx'
import { PracticeSession } from './components/PracticeSession.tsx'
import { getWritingMistakeIds } from './writing.ts'

// jsdom can't draw strokes: writing is answered with two buttons
vi.mock('./components/WritingExercise.tsx', () => ({
  WritingExercise: ({ onAnswer }: { onAnswer: (correct: boolean) => void }) => (
    <div>
      <button onClick={() => onAnswer(false)}>Write wrong</button>
      <button onClick={() => onAnswer(true)}>Write right</button>
    </div>
  ),
}))

/** Wrong on the first attempt, right on every retry. */
async function writeWrongThenRight(user: ReturnType<typeof userEvent.setup>, writes: string[]) {
  const name = writes.length === 0 ? 'Write wrong' : 'Write right'
  writes.push(name)
  await user.click(screen.getByRole('button', { name }))
}

describe('a pass on an in-session retry keeps the word written wrong', () => {
  it('in a practice session', async () => {
    const user = userEvent.setup()
    const storage = memoryStorage()
    const entry = testWords[2]! // 谢谢
    function Session() {
      const { recordResult } = useProgress()
      return (
        <PracticeSession
          exercises={[{ type: 'writing', item: { kind: 'word', entry } }]}
          dictionary={createDictionary([], testWords)}
          onResult={recordResult}
          onRestart={() => {}}
          onExit={() => {}}
        />
      )
    }
    renderWithProviders(<Session />, { storage })
    const writes: string[] = []
    await writeWrongThenRight(user, writes)
    expect(screen.getByText('Once more: you missed this one earlier.')).toBeInTheDocument()
    await writeWrongThenRight(user, writes)

    expect(screen.getByRole('heading', { name: 'Session complete' })).toBeInTheDocument()
    expect(loadProgress(storage).writing[`word:${entry.hanzi}`]?.timesSeen).toBe(2)
    expect(getWritingMistakeIds(loadProgress(storage))).toEqual([`word:${entry.hanzi}`])
  })

  it('in a lesson writing step', async () => {
    const user = userEvent.setup()
    const storage = memoryStorage()
    const lesson = parseCourseContent({
      title: { vi: 'Khoá' },
      description: { vi: '' },
      level: 1,
      chapters: [{ id: 'c1', title: { vi: 'Chương' }, lessons: [{ id: 'l1', title: { vi: 'Bài' }, words: ['word:水'], meanings: { 'word:水': { vi: 'nước' } }, grammar: [], sentences: [], dialogue: null, questions: [] }] }],
    })!.chapters[0]!.lessons[0]!
    expect(hskStudyItems.some((item) => getStudyItemId(item) === 'word:水')).toBe(true)
    renderWithProviders(<LessonPlayer lesson={lesson} courseSlug="hsk1" persist onExit={() => {}} />, { storage })

    const writes: string[] = []
    for (;;) {
      const action = await waitFor(() => {
        if (screen.queryByRole('button', { name: 'Back to course' })) return 'done'
        if (screen.queryByRole('button', { name: 'Write wrong' })) return 'write'
        if (screen.queryByRole('button', { name: 'Skip this one' })) return 'skip'
        if (screen.queryByRole('button', { name: 'Continue' })) return 'continue'
        if (screen.queryByRole('list', { name: 'Options' })) return 'choose'
        throw new Error('waiting')
      })
      if (action === 'done') break
      if (action === 'write') await writeWrongThenRight(user, writes)
      else if (action === 'skip') await user.click(screen.getByRole('button', { name: 'Skip this one' }))
      else if (action === 'continue') await user.click(screen.getByRole('button', { name: 'Continue' }))
      else {
        await user.click(within(screen.getByRole('list', { name: 'Options' })).getAllByRole('button')[0]!)
        await user.click(screen.getByRole('button', { name: 'Check' }))
      }
    }

    expect(writes).toEqual(['Write wrong', 'Write right'])
    expect(getWritingMistakeIds(loadProgress(storage))).toEqual(['word:水'])
  })
})
