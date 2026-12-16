import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { LecturePreview } from './LecturePreview.tsx'

it('shows everything a learner will see, in both languages', () => {
  render(
    <LecturePreview
      blocks={[
        { type: 'say', text: { vi: 'Lời giảng', en: 'The talk' }, examples: [{ zh: '马', pinyin: 'mǎ', meaning: { vi: 'ngựa', en: 'horse' }, note: { vi: 'Nhớ bốn chân', en: 'Mind the four legs' } }], repeat: true, strokes: true },
        {
          type: 'ask',
          question: { prompt: { vi: 'Thanh mấy?', en: 'Which tone?' }, options: [{ vi: 'Thanh 3', en: 'Third' }, { vi: 'Thanh 4', en: 'Fourth' }], answer: 1 },
          listen: '骂',
          explain: { vi: 'Đi xuống', en: 'It falls' },
        },
      ]}
    />,
  )
  for (const shown of ['Lời giảng', 'The talk', '马', 'mǎ', 'ngựa', 'horse', 'Lời giảng của ví dụ:', 'Nhớ bốn chân', 'Mind the four legs', 'Thanh mấy?', 'Which tone?', 'Third', 'Fourth', '骂', 'Đi xuống', 'It falls'])
    expect(screen.getByText(shown)).toBeInTheDocument()
  expect(screen.getByText('Có đọc theo ví dụ đầu')).toBeInTheDocument()
  expect(screen.getByText('Có cách viết ví dụ đầu')).toBeInTheDocument()
  const right = screen.getByText('Đáp án đúng').closest('li')
  expect(right).toHaveTextContent('Thanh 4')
  expect(right).not.toHaveTextContent('Thanh 3')
})
