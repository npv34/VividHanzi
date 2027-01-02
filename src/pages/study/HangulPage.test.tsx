import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppRoutes } from '../../app/AppRoutes.tsx'
import { loadCourseProgress, saveCourseProgress } from '../../features/courses/progress.ts'
import { HANGUL_PROGRESS } from '../../features/hangul/groups.ts'
import { compose, latinOf, LETTERS } from '../../features/hangul/hangul.ts'
import { createEmptyProgress } from '../../features/progress/progress.ts'
import { loadProgress, saveProgress } from '../../features/progress/storage.ts'
import { DEFAULT_SETTINGS, saveSettings } from '../../features/settings/settings.ts'
import { memoryStorage } from '../../test/memoryStorage.ts'
import { seededRandom } from '../../lib/random.ts'
import { renderWithProviders } from '../../test/renderWithProviders.tsx'

vi.mock('hanzi-writer', () => ({ default: { create: () => ({ quiz: () => {}, animateStroke: () => {}, highlightStroke: () => {}, showOutline: () => {}, hideOutline: () => {}, cancelQuiz: () => {} }) } }))
vi.mock('../../features/sounds/sounds.ts', () => ({ playSound: vi.fn() }))

let storage: ReturnType<typeof memoryStorage>
const open = (path: string, studyLanguage: 'ko' | 'zh' = 'ko') => {
  saveSettings({ ...DEFAULT_SETTINGS, studyLanguage }, storage)
  renderWithProviders(<AppRoutes />, { path, storage })
}
beforeEach(() => (storage = memoryStorage()) && undefined)

describe('the Korean alphabet', () => {
  it('shows the groups, the next one first to learn, and the whole table; a letter opens', async () => {
    saveCourseProgress({ [HANGUL_PROGRESS]: { lessons: { 'vowels-1': { status: 'done', score: 1, at: '2026-12-30T00:00:00.000Z' } } } }, storage)
    open('/study/hangul')
    expect(await screen.findByRole('link', { name: 'Practise again: Basic vowels' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Learn: Consonants 1' })).toHaveAttribute('data-variant', 'primary')
    expect(screen.getByText('1/9 groups')).toBeInTheDocument()
    const consonants = screen.getByRole('region', { name: 'Consonants' })
    expect(within(consonants).getAllByRole('button')).toHaveLength(19)
    await userEvent.setup().click(within(consonants).getByRole('button', { name: /ㄴ/ }))
    expect(screen.getByRole('dialog', { name: 'Letter ㄴ' })).toHaveTextContent('Like "n".')
  })

  it('a group: each letter, writing can be skipped, a missed question comes back, and it is saved as done', async () => {
    const user = userEvent.setup()
    // Syllables are guessed below: with real chance, now and then the guesses never end
    const chance = vi.spyOn(Math, 'random').mockImplementation(seededRandom(1))
    open('/study/hangul/consonants-2')
    let missed = 0
    for (let i = 0; i < 60 && !screen.queryByRole('heading', { name: 'Well done!' }); i++) {
      const button = await waitFor(() => {
        const found = screen.queryByRole('button', { name: 'Continue' }) ?? screen.queryByRole('button', { name: 'Skip this one' }) ?? screen.queryByRole('list', { name: 'Options' }) ?? screen.queryByRole('list', { name: 'Letters to use' }) ?? screen.queryByRole('list', { name: 'Letters' })
        if (!found && !screen.queryByRole('heading', { name: 'Well done!' })) throw new Error('waiting')
        return found
      })
      if (!button) break
      if (button.tagName === 'BUTTON') {
        await user.click(button)
        continue
      }
      if (button.getAttribute('aria-label') === 'Letters') {
        // Each letter with its sound
        for (const letter of within(button).getAllByRole('button')) {
          const name = Object.keys(LETTERS).find((one) => letter.textContent?.includes(one))!
          await user.click(letter)
          await user.click(within(screen.getByRole('list', { name: 'Sounds' })).getAllByRole('button').find((one) => one.textContent?.replace(/^\d/, '') === latinOf(name))!)
        }
        continue
      }
      if (button.getAttribute('aria-label') === 'Letters to use') {
        // By its Latin letters: try each pair of tiles until it reads so
        const wanted = screen.getByText(/^[a-z]+$/, { selector: '.text-5xl' }).textContent
        const tiles = within(button).getAllByRole('button')
        const [first, second] = tiles.flatMap((_, i) => tiles.map((__, j): [number, number] => [i, j])).find(([i, j]) => i !== j && latinOf(compose([tiles[i]!.textContent!, tiles[j]!.textContent!])) === wanted)!
        await user.click(tiles[first]!)
        await user.click(tiles[second]!)
        await user.click(screen.getByRole('button', { name: 'Check' }))
        continue
      }
      // No voice here: a letter to say, or a syllable to find by its sound
      const options = within(button).getAllByRole('button')
      const big = Object.keys(LETTERS).find((letter) => screen.queryAllByText(letter).some((el) => !button.contains(el)))
      const wanted = big ? LETTERS[big]!.sound || '–' : undefined
      const right = options.find((option) => wanted !== undefined && option.textContent?.replace(/^\d/, '') === wanted)
      const wrong = wanted && missed === 0 ? options.find((option) => option !== right) : undefined
      if (wrong) missed++
      await user.click(wrong ?? right ?? options[0]!)
      await user.click(screen.getByRole('button', { name: 'Check' }))
    }
    chance.mockRestore()
    expect(screen.getByRole('heading', { name: 'Well done!' })).toBeInTheDocument()
    expect(missed).toBe(1)
    expect(loadCourseProgress(storage)[HANGUL_PROGRESS]?.lessons['consonants-2']?.status).toBe('done')
    // Nine questions, counted once each however often they came back
    expect(Object.values(loadProgress(storage).activity)).toEqual([expect.objectContaining({ answers: 9, ko: expect.objectContaining({ answers: 9 }) })])
    expect(loadProgress(storage).items).toEqual({})
    expect(Object.keys(loadProgress(storage).letters!)).toEqual(expect.arrayContaining(['ㅂ', 'ㅅ', 'ㅇ', 'ㅈ']))
    await user.click(screen.getByRole('button', { name: 'Next letters' }))
    expect(await screen.findByText('ㅑ', { selector: '.text-8xl' })).toBeInTheDocument()
  })

  it('the letters known least are practised apart, and the table shows how well each is known', async () => {
    const user = userEvent.setup()
    storage = memoryStorage()
    const at = new Date().toISOString()
    saveProgress({ ...createEmptyProgress(), letters: { ㄱ: { level: 4, at }, ㄴ: { level: 0, at }, ㅏ: { level: 1, at }, ㅗ: { level: 2, at } } }, storage)
    open('/study/hangul')
    const consonants = screen.getByRole('region', { name: 'Consonants' })
    expect(within(consonants).getByRole('button', { name: /ㄱ.*known 4\/4/ })).toBeInTheDocument()
    expect(within(consonants).getByRole('button', { name: /^ㄷ/ })).not.toHaveTextContent('known')
    const link = screen.getByRole('link', { name: /Practise weak letters/ })
    expect(link).toHaveTextContent('ㄴ ㅏ ㅗ')
    await user.click(link)
    // Questions at once: no letter to see or write
    expect(await screen.findByRole('button', { name: /Check/ }).catch(() => screen.getByRole('list', { name: 'Letters' }))).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Skip this one' })).not.toBeInTheDocument()
  })

  it('is for those studying Korean', async () => {
    open('/study/hangul', 'zh')
    expect(await screen.findByRole('heading', { level: 1 })).not.toHaveTextContent('alphabet')
  })

  it('Study offers it from the start, before any lesson', async () => {
    open('/study')
    expect(await screen.findByRole('link', { name: /Korean alphabet/ })).toHaveAttribute('href', '/study/hangul')
  })
})
