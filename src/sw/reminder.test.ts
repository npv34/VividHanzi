import { describe, expect, it } from 'vitest'
import { reminderKey, reminderText, type SavedReminder } from './reminder.ts'

const saved: SavedReminder = { title: 'Bút Son', streakText: 'Chuỗi 6 ngày', generalText: 'Học vài phút nhé', studiedText: 'Đã học rồi', studiedOn: '2027-01-05', aliveUntil: '2027-01-07' }
const at = (day: number, hour = 19) => new Date(2027, 0, day, hour)

describe('reminderText', () => {
  it('names the streak while it can still be kept', () => {
    expect(reminderText(saved, at(6))).toEqual({ title: 'Bút Son', body: 'Chuỗi 6 ngày' })
    expect(reminderText(saved, at(7)).body).toBe('Chuỗi 6 ngày')
  })
  it('later, or without a streak, only invites', () => {
    expect(reminderText(saved, at(8)).body).toBe('Học vài phút nhé')
    expect(reminderText({ ...saved, studiedOn: null, aliveUntil: null }, at(6)).body).toBe('Học vài phút nhé')
  })
  it('studied today after all (the server was not told): says well done', () => {
    expect(reminderText(saved, at(5)).body).toBe('Đã học rồi')
  })
  it('with nothing saved still has something to show: a push must show a notification', () => {
    expect(reminderText(undefined, at(5))).toEqual({ title: 'Bút Son', body: 'Dành vài phút học hôm nay nhé.' })
  })
})

it('the app and the service worker mean the same place, whatever page is open', () => {
  expect(reminderKey('https://npv34.github.io/VividHanzi/')).toBe('https://npv34.github.io/VividHanzi/reminder.json')
})
