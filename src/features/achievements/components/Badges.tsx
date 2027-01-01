import { ProgressBar } from '../../../components/ui/ProgressBar.tsx'
import { t } from '../../../i18n/index.ts'
import { useLanguagePack } from '../../../languages/LanguagePackContext.ts'
import { useCourseProgress } from '../../courses/courseProgressContext.ts'
import { useProgress } from '../../progress/progressContext.ts'
import { getBadges } from '../badges.ts'
import { BadgeMedal, badgeText } from './BadgeMedal.tsx'

/** Every badge, earned or not, with the step to come. */
export function Badges() {
  const { progress } = useProgress()
  const { progress: courses } = useCourseProgress()
  const { features } = useLanguagePack()
  // The alphabet means nothing to those who study Chinese only
  const badges = getBadges(progress, courses).filter(({ id, value }) => id !== 'hangul' || value > 0 || features.has('hangul'))
  return (
    <section aria-labelledby="badges">
      <h2 id="badges" className="mb-3 text-lg font-semibold">
        {t('badges.title')}
      </h2>
      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {badges.map((badge) => {
          const { id, value, level, reached, next } = badge
          return (
            <li key={id} className="flex flex-col items-center gap-2 rounded-2xl border border-line bg-surface p-4 text-center shadow-sm">
              <BadgeMedal badge={badge} />
              <p className={`font-semibold ${level > 0 ? '' : 'text-ink-muted'}`}>{badgeText(id, reached ?? next!)}</p>
              {next === undefined ? (
                <p className="text-sm text-ink-muted">{t('badges.complete')}</p>
              ) : (
                <div className="mt-auto flex w-full flex-col gap-1">
                  <ProgressBar value={Math.min(value, next)} max={next} label={badgeText(id, next)} />
                  <p className="text-sm text-ink-muted tabular-nums">
                    {t(level > 0 ? 'badges.next' : 'badges.locked', { value, next })}
                  </p>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
