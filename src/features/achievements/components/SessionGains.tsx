import { useEffect, useState } from 'react'
import { t } from '../../../i18n/index.ts'
import { useCourseProgress } from '../../courses/courseProgressContext.ts'
import { GoalRing } from '../../progress/components/GoalRing.tsx'
import { useProgress } from '../../progress/progressContext.ts'
import { getBadges, keepSeen, readSeen } from '../badges.ts'
import { BadgeMedal, badgeText } from './BadgeMedal.tsx'
import { DailyQuests } from './DailyQuests.tsx'

/** What a session brought, at its end: today's goal, the badges just earned, the day's quests. */
export function SessionGains({ now }: { now: Date }) {
  return (
    <>
      <NewBadges />
      <GoalRing now={now} />
      <DailyQuests now={now} />
    </>
  )
}

function NewBadges() {
  const { progress } = useProgress()
  const { progress: courses } = useCourseProgress()
  const badges = getBadges(progress, courses)
  // As it was when the screen opened: a badge stays while it is shown, and is kept as seen for the next time
  const [seen] = useState(() => readSeen())
  const earned = badges.filter(({ id, level }) => level > (seen[id] ?? 0))
  const levels = badges.map(({ level }) => level).join()
  useEffect(() => {
    keepSeen(badges)
  }, [levels]) // eslint-disable-line react-hooks/exhaustive-deps -- the levels are all that is kept
  if (earned.length === 0) return null
  return (
    <section aria-labelledby="new-badges" className="rounded-2xl bg-gold-soft p-4 text-center">
      <h2 id="new-badges" className="mb-3 text-lg font-bold">
        {t(earned.length === 1 ? 'badges.newOne' : 'badges.new')}
      </h2>
      <ul className="flex flex-wrap justify-center gap-4">
        {earned.map((badge, index) => (
          <li key={badge.id} style={{ animationDelay: `${300 + index * 150}ms` }} className="anim-pop flex w-28 flex-col items-center gap-2">
            <BadgeMedal badge={badge} className="bg-surface" />
            <span className="text-sm font-semibold">{badgeText(badge.id, badge.reached!)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
