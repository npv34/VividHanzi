import { useState, type ReactNode } from 'react'
import { Button } from '../../../components/ui/Button.tsx'
import { Card } from '../../../components/ui/Card.tsx'
import { Kbd } from '../../../components/ui/Kbd.tsx'
import { t } from '../../../i18n/index.ts'
import { StatusBadge } from '../../progress/components/StatusBadge.tsx'
import { useProgress } from '../../progress/progressContext.ts'
import type { ProgressData } from '../../progress/types.ts'
import { EntryDetails } from '../../dictionary/components/EntryDetails.tsx'
import { EntryLabel } from '../../dictionary/components/EntryLabel.tsx'
import type { Dictionary } from '../../dictionary/dictionary.ts'
import { getStudyItemId, type StudyItem } from '../../dictionary/studyItem.ts'
import { useMeaning } from '../../meanings/meaningContext.ts'
import { setMeaningOf } from '../../meanings/resolveMeaning.ts'
import { ActionBar } from './ActionBar.tsx'
import { SessionFrame } from './SessionFrame.tsx'
import { useSessionShortcuts } from '../shortcuts.ts'

type LearnSessionProps = {
  /** New items the session introduces, in order. */
  items: readonly StudyItem[]
  dictionary: Dictionary
  /** Called when an item is confirmed as learned, to save it right away. */
  onLearned: (item: StudyItem) => void
  /** Called when the user already knew the item: it comes back in Study only very occasionally. */
  onKnown: (item: StudyItem) => void
  /** Called when the user doesn't want to learn the item: Learn stops offering it. */
  onExcluded: (item: StudyItem) => void
  /** The ✕ button: leaves the session. */
  onExit: () => void
  /** Actions of the final summary (e.g. review what was learned). */
  summaryActions: ReactNode
  /** Extra content below the entry, e.g. the user's notes in a custom set. */
  renderExtra?: (item: StudyItem) => ReactNode
  /** `renderExtra` already shows the learner's notes: a note is not repeated as the set meaning. */
  extraShowsNotes?: boolean
}

/**
 * Learn session: introduces new items one by one with their full entry
 * (the same as in the dictionary) and the user confirms which ones they have
 * learned. There are no questions: that is Study.
 *
 * Undo undoes the last choice: the item shows again and its progress goes
 * back to how it was before choosing.
 */
export function LearnSession({
  items,
  dictionary,
  onLearned,
  onKnown,
  onExcluded,
  onExit,
  summaryActions,
  renderExtra,
  extraShowsNotes = false,
}: LearnSessionProps) {
  const { progress, restoreProgress } = useProgress()
  const meanings = useMeaning()
  // What the user chose for each item so far, in order, with the progress from before choosing
  const [choices, setChoices] = useState<readonly { item: StudyItem; choice: LearnChoice; progress: ProgressData }[]>([])
  const currentIndex = choices.length
  const item = items[currentIndex]
  const learned = choices.filter(({ choice }) => choice !== 'exclude')
  const excluded = choices.filter(({ choice }) => choice === 'exclude')

  const lastChoice = choices.at(-1)
  const undo =
    lastChoice &&
    (() => {
      restoreProgress(lastChoice.progress, [getStudyItemId(lastChoice.item)])
      setChoices(choices.slice(0, -1))
    })

  if (!item) {
    const total = items.length
    return (
      <SessionFrame progressText={t('learn.progress', { current: total, total })} value={total} max={total} onExit={onExit} onUndo={undo}>
        {() => (
          <Card className="mx-auto flex max-w-xl flex-col gap-4 sm:gap-6">
            <div className="text-center">
              <h2 className="text-2xl font-semibold tracking-tight">{t('learn.summary.title')}</h2>
              <p className="mt-2 text-lg text-ink-muted">
                {t('learn.summary.count', { learned: learned.length, total: items.length })}
              </p>
            </div>
            {learned.length + excluded.length > 0 && (
              <ul className="divide-y divide-line">
                {learned.map(({ item: learnedItem, choice }) => (
                  <li key={getStudyItemId(learnedItem)} className="flex items-center justify-between gap-3 py-2">
                    <EntryLabel entry={learnedItem.entry} withMeaning meaning={setMeaningOf(learnedItem, meanings)} />
                    {choice === 'known' && <StatusBadge status="mastered" />}
                  </li>
                ))}
                {excluded.map(({ item: excludedItem }) => (
                  <li key={getStudyItemId(excludedItem)} className="flex items-center justify-between gap-3 py-2">
                    <EntryLabel entry={excludedItem.entry} withMeaning meaning={setMeaningOf(excludedItem, meanings)} />
                    <StatusBadge status="excluded" />
                  </li>
                ))}
              </ul>
            )}
            <ActionBar>
              <div className="grid gap-3 sm:grid-cols-2">{summaryActions}</div>
            </ActionBar>
          </Card>
        )}
      </SessionFrame>
    )
  }

  const next = (choice: LearnChoice) => {
    if (choice === 'exclude') onExcluded(item)
    else if (choice === 'learned') onLearned(item)
    else onKnown(item)
    setChoices([...choices, { item, choice, progress }])
  }

  const progressText = t('learn.progress', { current: currentIndex + 1, total: items.length })
  return (
    <SessionFrame
      progressText={progressText}
      value={currentIndex}
      max={items.length}
      onExit={onExit}
      onUndo={undo}
    >
      {(lookUp) => (
        <>
          <p className="text-center text-sm font-medium tracking-wide text-ink-muted uppercase">
            {t(item.kind === 'word' ? 'learn.newWord' : 'learn.newCharacter')}
          </p>
          {/* key: each item starts with its entry scrolled to the top */}
          <EntryDetails
            key={getStudyItemId(item)}
            item={item}
            dictionary={dictionary}
            opener={{ onOpen: lookUp }}
            setMeaning={extraShowsNotes && meanings(item).lang === 'note' ? undefined : setMeaningOf(item, meanings)}
          />
          {renderExtra?.(item)}
          <LearnActions onChoice={next} />
        </>
      )}
    </SessionFrame>
  )
}

type LearnChoice = 'exclude' | 'learned' | 'known'

/** The three Learn buttons, also with the keys 1, 2 and 3. */
function LearnActions({ onChoice }: { onChoice: (choice: LearnChoice) => void }) {
  useSessionShortcuts({ '1': () => onChoice('exclude'), '2': () => onChoice('known'), '3': () => onChoice('learned') })

  return (
    // On mobile "I already know it" takes its own row above the other two
    <ActionBar>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Button variant="secondary" aria-keyshortcuts="1" onClick={() => onChoice('exclude')}>
          {t('learn.dontLearn')} <Kbd>1</Kbd>
        </Button>
        <Button
          variant="secondary"
          aria-keyshortcuts="2"
          className="order-first col-span-2 sm:order-none sm:col-span-1"
          onClick={() => onChoice('known')}
        >
          {t('learn.alreadyKnown')} <Kbd>2</Kbd>
        </Button>
        <Button aria-keyshortcuts="3" onClick={() => onChoice('learned')}>
          {t('learn.gotIt')} <Kbd>3</Kbd>
        </Button>
      </div>
    </ActionBar>
  )
}
