import { useState } from 'react'
import { Link } from 'react-router'
import { Card } from '../../components/ui/Card.tsx'
import { Loading } from '../../components/ui/Loading.tsx'
import { HanziText } from '../../components/ui/HanziText.tsx'
import { PageHeader } from '../../components/ui/PageHeader.tsx'
import { sentenceText } from '../../features/readings/reading.ts'
import { sortReadings, usePublishedReadings } from '../../features/readings/usePublishedReadings.ts'
import { t } from '../../i18n/index.ts'

/** The published readings, by HSK level, filtered by tag. */
export function ReadingsPage() {
  const { readings, status } = usePublishedReadings()
  const [selectedTag, setTag] = useState<string | null>(null)

  const listed = readings.filter((entry) => !entry.retired)
  const tags = [...new Set(listed.flatMap((entry) => entry.reading.tags ?? []))].sort()
  const tag = selectedTag !== null && tags.includes(selectedTag) ? selectedTag : null
  const shown = sortReadings(listed.filter((entry) => tag === null || entry.reading.tags?.includes(tag)))
  const levels = [...new Set(shown.map((entry) => entry.reading.level))]

  return (
    <>
      <PageHeader title={t('readings.title')} description={t('readings.description')} />
      <div className="flex flex-col gap-4 sm:gap-6">
        {listed.length === 0 && (status === 'ready' ? <p className="text-ink-muted">{t('readings.empty')}</p> : <Loading label={t('readings.loading')} shape="list" />)}
        {tags.length > 0 && (
          <div role="group" aria-label={t('readings.tagFilter')} className="flex flex-wrap gap-2">
            {[null, ...tags].map((value) => (
              <button
                key={value ?? ''}
                type="button"
                aria-pressed={tag === value}
                onClick={() => setTag(value)}
                className={`min-h-11 rounded-full border px-3 py-1 text-sm md:min-h-0 ${
                  tag === value ? 'border-accent-strong bg-accent-soft text-accent-strong' : 'border-line text-ink-muted hover:text-ink'
                }`}
              >
                {value ?? t('readings.allTags')}
              </button>
            ))}
          </div>
        )}
        {levels.map((level) => (
          <Card key={level ?? 'other'}>
            <h2 className="mb-3 text-lg font-semibold">
              {level === undefined ? t('readings.otherLevel') : t('sets.hsk.name', { level })}
            </h2>
            <ul className="flex flex-col">
              {shown
                .filter((entry) => entry.reading.level === level)
                .map(({ slug, reading }) => (
                  <li key={slug}>
                    <Link
                      to={`/readings/${slug}`}
                      className="-mx-2 flex flex-wrap items-baseline gap-x-3 rounded-lg px-2 py-2 hover:bg-paper"
                    >
                      <HanziText className="text-lg">{sentenceText(reading.title)}</HanziText>
                      <span className="text-sm text-ink-muted">{reading.title.translation}</span>
                      {reading.tags?.map((name) => (
                        <span key={name} className="rounded-full bg-paper px-2 py-0.5 text-xs text-ink-muted">
                          {name}
                        </span>
                      ))}
                    </Link>
                  </li>
                ))}
            </ul>
          </Card>
        ))}
      </div>
    </>
  )
}
