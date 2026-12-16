import { Link, useParams } from 'react-router'
import { Loading } from '../../components/ui/Loading.tsx'
import { ReadingView } from '../../features/readings/components/ReadingView.tsx'
import { sentenceText } from '../../features/readings/reading.ts'
import { usePublishedReadings } from '../../features/readings/usePublishedReadings.ts'
import { t } from '../../i18n/index.ts'
import { NotFoundPage } from '../NotFoundPage.tsx'

/** One published reading (a retired one too, if it is cached), to read word by word. */
export function ReadingPage() {
  const { readingId = '' } = useParams()
  const { readings, status } = usePublishedReadings()
  const found = readings.find((entry) => entry.slug === readingId)

  if (!found && status !== 'ready') {
    // The reading may be published content that has not arrived yet
    return <Loading label={t('readings.loading')} shape="reading" />
  }
  if (!found) return <NotFoundPage />

  const { reading } = found
  return (
    <>
      <title>{`${sentenceText(reading.title)} · ${t('app.name')}`}</title>
      <div className="mb-3 text-sm text-ink-muted">
        <Link to="/readings" className="hover:text-accent-strong">
          ← {t('readings.back')}
        </Link>
      </div>
      <ReadingView reading={reading} />
    </>
  )
}
