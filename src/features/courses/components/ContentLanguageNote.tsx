import { t } from '../../../i18n/index.ts'
import type { LocalizedText } from '../../content/types.ts'
import { useSettings } from '../../settings/settingsContext.ts'

/** In the English interface, says that a course written only in Vietnamese is shown in Vietnamese. */
export function ContentLanguageNote({ text, className = '' }: { text: LocalizedText; className?: string }) {
  const { uiLanguage } = useSettings().settings
  if (uiLanguage !== 'en' || text.en?.trim()) return null
  return <p className={`text-sm text-ink-muted ${className}`}>{t('courses.contentInVietnamese')}</p>
}
