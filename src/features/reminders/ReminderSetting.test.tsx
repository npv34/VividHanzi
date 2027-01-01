import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../test/renderWithProviders.tsx'
import { ReminderSetting } from './ReminderSetting.tsx'

const fake = vi.hoisted(() => ({ hour: undefined as number | undefined, support: 'ready', turnOn: vi.fn(), turnOff: vi.fn(async () => {}) }))
vi.mock('./reminders.ts', () => ({ reminders: { hour: () => fake.hour, turnOn: fake.turnOn, turnOff: fake.turnOff, keepUp: vi.fn() }, reminderSupport: () => fake.support, hourLabel: (hour: number) => `${hour}:00` }))

beforeEach(() => {
  fake.hour = undefined
  fake.support = 'ready'
  fake.turnOn.mockReset().mockResolvedValue('on')
  fake.turnOff.mockClear()
})
const box = () => screen.getByRole('checkbox', { name: /Remind me to study/ })

describe('ReminderSetting', () => {
  it('off until ticked; then at seven in the evening, or another hour', async () => {
    const user = userEvent.setup()
    renderWithProviders(<ReminderSetting />)
    expect(box()).not.toBeChecked()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    await user.click(box())
    expect(fake.turnOn).toHaveBeenLastCalledWith(19, expect.objectContaining({ generalText: expect.any(String) }), null)
    expect(box()).toBeChecked()
    await user.selectOptions(screen.getByRole('combobox', { name: 'Time' }), '7:00')
    expect(fake.turnOn).toHaveBeenLastCalledWith(7, expect.anything(), null)
    expect(screen.getByRole('combobox', { name: 'Time' })).toHaveValue('7')
    await user.click(box())
    expect(fake.turnOff).toHaveBeenCalledOnce()
    expect(box()).not.toBeChecked()
  })

  it.each([['denied', /blocked/], ['failed', /could not/i]] as const)('%s: says why and stays off', async (result, text) => {
    fake.turnOn.mockResolvedValue(result)
    renderWithProviders(<ReminderSetting />)
    await userEvent.setup().click(box())
    expect(await screen.findByText(text)).toBeInTheDocument()
    expect(box()).not.toBeChecked()
  })

  it('on an iPhone the app goes on the home screen first', () => {
    fake.support = 'install'
    renderWithProviders(<ReminderSetting />)
    expect(screen.getByText(/home screen first/i)).toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })
})
