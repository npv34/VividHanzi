import { Link } from 'react-router'
import { ProgressBar } from '../../../components/ui/ProgressBar.tsx'
import { t } from '../../../i18n/index.ts'
import type { Quest, QuestId } from '../quests.ts'
import { useQuests } from '../useQuests.ts'

const WHERE: Record<QuestId, string> = {
  correct: '/study/practice?focus=daily',
  lesson: '/courses',
  words: '/study/practice?focus=review',
  mistakes: '/study/practice?focus=mistakes',
  writing: '/study/practice?focus=writing',
}

/** The day's quests, each with how far it is. `links`: an unfinished one leads to where it is done (not from inside a session). */
export function DailyQuests({ now, links = false, className = '' }: { now: Date; links?: boolean; className?: string }) {
  const quests = useQuests(now)
  if (quests.length === 0) return null
  const done = quests.filter(isDone).length
  return (
    <section aria-labelledby="daily-quests" className={`w-full text-left ${className}`}>
      <div className="mb-1 flex items-baseline justify-between gap-4">
        <h2 id="daily-quests" className="text-lg font-semibold">
          {t('quests.title')}
        </h2>
        <p className="text-sm text-ink-muted tabular-nums">{t('quests.count', { done, total: quests.length })}</p>
      </div>
      <ul className="divide-y divide-line">
        {quests.map((quest) => (
          <li key={quest.id}>
            {links && !isDone(quest) ? (
              <Link to={WHERE[quest.id]} className="-mx-2 block rounded-xl px-2 hover:bg-accent-soft">
                <Row quest={quest} />
              </Link>
            ) : (
              <Row quest={quest} />
            )}
          </li>
        ))}
      </ul>
      {done === quests.length && <p className="anim-pop mx-auto mt-2 w-fit rounded-full bg-gold px-4 py-1 font-semibold text-on-gold">{t('quests.allDone')}</p>}
    </section>
  )
}

const isDone = ({ done, target }: Quest) => done >= target

function Row({ quest }: { quest: Quest }) {
  const { id, done, target } = quest
  const text = t(`quests.${id}`, { count: target })
  return (
    <div className="flex items-center gap-3 py-3">
      <span aria-hidden="true" className={`flex size-9 shrink-0 items-center justify-center rounded-full ${isDone(quest) ? 'anim-pop bg-success text-on-accent' : 'border-2 border-dashed border-line'}`}>
        {isDone(quest) && (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" className="size-5">
            <path d="m5 13 4 4L19 7" />
          </svg>
        )}
      </span>
      <div className="min-w-0 flex-1">
        <div className="mb-1.5 flex items-baseline justify-between gap-3">
          <p className="font-medium">{text}</p>
          <p aria-hidden="true" className="text-sm text-ink-muted tabular-nums">
            {done}/{target}
          </p>
        </div>
        <ProgressBar value={done} max={target} label={text} />
      </div>
    </div>
  )
}
