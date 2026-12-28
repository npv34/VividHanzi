import { useState } from 'react'
import { Button } from '../../../components/ui/Button.tsx'
import { ButtonLink } from '../../../components/ui/ButtonLink.tsx'
import { Card } from '../../../components/ui/Card.tsx'
import { t } from '../../../i18n/index.ts'
import { readJson, writeJson } from '../../../lib/storage.ts'
import { useCourseProgress } from '../../courses/courseProgressContext.ts'
import { useAccount } from '../accountContext.ts'

const DISMISSED_KEY = 'hanzivocab.signInNudgeDismissed'

/** On Home, once a first part is finished signed out: the progress is only in this browser. Dismissed, it doesn't come back. */
export function SignInNudge() {
  const { enabled, loading, user } = useAccount()
  const { progress } = useCourseProgress()
  const [dismissed, setDismissed] = useState(() => readJson(DISMISSED_KEY) === true)
  const finishedSomething = Object.values(progress).some((course) => Object.keys(course.lessons).length > 0)
  if (!enabled || loading || user || dismissed || !finishedSomething) return null
  return (
    <Card className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">{t('account.nudgeTitle')}</h2>
      <p className="text-ink-muted">{t('account.nudgeText')}</p>
      <div className="flex flex-wrap gap-2">
        <ButtonLink to="/profile">{t('account.nudgeAction')}</ButtonLink>
        <Button
          variant="secondary"
          onClick={() => {
            writeJson(DISMISSED_KEY, true)
            setDismissed(true)
          }}
        >
          {t('install.notNow')}
        </Button>
      </div>
    </Card>
  )
}
