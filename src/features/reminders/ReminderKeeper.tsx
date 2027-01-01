import { useEffect } from 'react'
import { reminders } from './reminders.ts'
import { useReminderWords } from './useReminderWords.ts'

/** Shows nothing: after each first study of a day, or a change of language, the reminder follows. */
export function ReminderKeeper() {
  const { words, studiedOn } = useReminderWords()
  const key = JSON.stringify([words, studiedOn])
  useEffect(() => {
    void reminders?.keepUp(words, studiedOn)
    // The words are new objects at each render: only what they say counts
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return null
}
