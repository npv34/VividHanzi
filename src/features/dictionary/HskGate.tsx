import { useEffect, useState, type ReactNode } from 'react'
import { Button } from '../../components/ui/Button.tsx'
import { Card } from '../../components/ui/Card.tsx'
import { Loading } from '../../components/ui/Loading.tsx'
import { t } from '../../i18n/index.ts'
import { useDictionary, useDictionaryStore } from './dictionaryContext.ts'
import { loadHsk } from './hskData.ts'

/**
 * The pages, once the HSK 1-4 dataset is in (<DictionaryProvider> starts loading it). The app's frame and the
 * language chooser show without it.
 */
export function HskGate({ children }: { children: ReactNode }) {
  const store = useDictionaryStore()
  // Renders again when the dataset arrives
  useDictionary()
  const [failed, setFailed] = useState(false)
  const ready = store.hasBase()

  useEffect(() => {
    if (ready || failed) return
    let active = true
    // The same request as the provider's (loadHsk asks once); a new one after a failure
    loadHsk().then(
      ({ hskDictionary }) => store.setBase(hskDictionary),
      () => active && setFailed(true),
    )
    return () => {
      active = false
    }
  }, [store, ready, failed])

  if (ready) return children
  if (failed) {
    return (
      <Card className="flex flex-col items-start gap-3">
        <p>{t('hsk.loadFailed')}</p>
        <Button onClick={() => setFailed(false)}>{t('lesson.speak.tryAgain')}</Button>
      </Card>
    )
  }
  return <Loading label={t('courses.loading')} shape="courses" />
}
