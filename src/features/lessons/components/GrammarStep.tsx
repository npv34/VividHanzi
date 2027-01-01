import { Button } from '../../../components/ui/Button.tsx'
import { ActionBar } from '../../practice/components/ActionBar.tsx'
import { Card } from '../../../components/ui/Card.tsx'
import { HanziText } from '../../../components/ui/HanziText.tsx'
import { t } from '../../../i18n/index.ts'
import { ExampleText } from '../../dictionary/components/ExampleSentences.tsx'
import type { GrammarNote } from '../../grammar/types.ts'
import { QuestionTitle } from '../../practice/components/QuestionHead.tsx'
import { SpeakButtons } from './SpeakButtons.tsx'

const MAX_EXAMPLES = 2

export function GrammarStep({ note, onContinue }: { note: GrammarNote; onContinue: () => void }) {
  return (
    <Card className="flex flex-col gap-4">
      <QuestionTitle>{note.title}</QuestionTitle>
      <p>
        <span className="text-sm text-ink-muted">{t('lesson.pattern')}</span>
        <br />
        <HanziText className="text-2xl">{note.pattern}</HanziText>
      </p>
      <p>{note.explanation}</p>
      <ul aria-label={t('lesson.examples')} className="flex flex-col gap-3">
        {note.examples.slice(0, MAX_EXAMPLES).map((example) => (
          <li key={example.zh} className="flex items-center justify-between gap-3 rounded-xl bg-paper p-3">
            <div>
              <ExampleText chinese={example.zh} />
              <p className="text-ink-muted">{example.translation}</p>
            </div>
            <SpeakButtons text={example.zh} compact className="shrink-0 flex-nowrap" />
          </li>
        ))}
      </ul>
      <ActionBar>
        <Button className="min-h-11 w-full" onClick={onContinue}>
          {t('practice.continue')}
        </Button>
      </ActionBar>
    </Card>
  )
}
