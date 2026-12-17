import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { emptyReading, type ReadingContent } from '../../../../src/features/content/reading.ts'
import { SpeakerVoices } from './SpeakerVoices.tsx'

const said = (text: string) => ({ words: [{ text }], translation: { vi: '' } })
const dialogue: ReadingContent = { ...emptyReading(), paragraphs: [{ speaker: said('妈妈'), sentences: [said('你好')] }, { speaker: said('小明'), sentences: [said('好')] }, { speaker: said('妈妈'), sentences: [said('走吧')] }], speakers: { 小明: 'female' } }

it('lists each speaker once, says what Auto gives, and saves a choice or its removal', async () => {
  const user = userEvent.setup()
  const onChange = vi.fn()
  render(<SpeakerVoices dialogue={dialogue} onChange={onChange} />)
  const mom = screen.getByLabelText('妈妈')
  expect(screen.getAllByRole('combobox')).toHaveLength(2)
  expect(mom).toHaveValue('')
  expect(screen.getByRole('option', { name: 'Tự động (Nữ)' })).toBeInTheDocument()
  expect(screen.getByLabelText('小明')).toHaveValue('female')
  await user.selectOptions(mom, 'male')
  expect(onChange).toHaveBeenLastCalledWith({ 小明: 'female', 妈妈: 'male' })
  await user.selectOptions(screen.getByLabelText('小明'), '')
  expect(onChange).toHaveBeenLastCalledWith(undefined)
})

it('shows nothing for a dialogue without speakers', () => {
  const { container } = render(<SpeakerVoices dialogue={{ ...emptyReading(), paragraphs: [{ sentences: [said('你好')] }] }} onChange={() => {}} />)
  expect(container).toBeEmptyDOMElement()
})
