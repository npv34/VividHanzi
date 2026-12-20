import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { LessonWord } from '../../../../src/features/content/course.ts'
import { LessonVocab } from './LessonVocab.tsx'

function Harness({ start = [], spy }: { start?: LessonWord[]; spy: (next: LessonWord[]) => void }) {
  const [vocab, setVocab] = useState<LessonWord[]>(start)
  return (
    <LessonVocab
      vocab={vocab}
      onChange={(next) => {
        setVocab(next)
        spy(next)
      }}
    />
  )
}

describe('LessonVocab', () => {
  it('adds a word with its meaning, leaving empty optional fields out', async () => {
    const user = userEvent.setup()
    const spy = vi.fn()
    render(<Harness spy={spy} />)
    await user.click(screen.getByRole('button', { name: 'Thêm từ' }))
    await user.type(screen.getByLabelText('Từ 1: từ'), '사과')
    await user.type(screen.getByLabelText('Từ 1: nghĩa tiếng Việt'), 'quả táo')
    expect(spy).toHaveBeenLastCalledWith([{ text: '사과', meaning: { vi: 'quả táo' } }])
  })

  it('keeps English, example and hanja when given, and removes a word', async () => {
    const user = userEvent.setup()
    const spy = vi.fn()
    render(<Harness spy={spy} start={[{ text: '학교', meaning: { vi: 'trường' } }]} />)
    await user.type(screen.getByLabelText('Từ 1: nghĩa tiếng Anh'), 'school')
    await user.type(screen.getByLabelText('Từ 1: ví dụ'), '학교에 가요.')
    await user.type(screen.getByLabelText('Từ 1: Hán-Hàn'), '學校')
    expect(spy).toHaveBeenLastCalledWith([{ text: '학교', meaning: { vi: 'trường', en: 'school' }, example: '학교에 가요.', hanja: '學校' }])
    await user.click(screen.getByRole('button', { name: 'Xoá từ 1' }))
    expect(spy).toHaveBeenLastCalledWith([])
  })
})
