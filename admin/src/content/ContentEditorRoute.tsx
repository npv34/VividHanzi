import { useEffect, useState } from 'react'
import { useParams, useSearchParams } from 'react-router'
import { Button } from '../../../src/components/ui/Button.tsx'
import type { ContentKind } from '../../../src/features/content/types.ts'
import { useAdminAuth } from '../auth/adminAuthContext.ts'
import { text } from '../text.ts'
import { getContentKind } from './contentApi.ts'
import { CourseEditorPage } from './course/CourseEditorPage.tsx'
import { NewCoursePage } from './course/NewCoursePage.tsx'
import { GrammarEditorPage, NewGrammarPage } from './grammar/GrammarEditorPage.tsx'
import { NewReadingPage, ReadingEditorPage } from './reading/ReadingEditorPage.tsx'
import { NewTopicSetPage, TopicSetEditorPage } from './topicSet/TopicSetEditorPage.tsx'

type Loaded = { state: 'loading' } | { state: 'error' } | { state: 'missing' } | { state: 'ready'; kind: ContentKind }

/**
 * `/content/new?kind=…` and `/content/:id`: opens the editor for the kind of
 * content. A new item without a kind is a topic set, as before grammar notes.
 */
export function ContentEditorRoute() {
  const { id } = useParams()
  const [params] = useSearchParams()
  if (id === undefined) {
    const kind = params.get('kind')
    if (kind === 'reading') return <NewReadingPage />
    if (kind === 'course') return <NewCoursePage />
    return kind === 'grammar' ? <NewGrammarPage /> : <NewTopicSetPage />
  }
  // A new key per id: never show the editor of the previous item's kind
  return <ExistingContentEditor key={id} id={id} />
}

function ExistingContentEditor({ id }: { id: string }) {
  const auth = useAdminAuth()
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' })
  const [loadCount, setLoadCount] = useState(0)
  const client = auth.status === 'ready' ? auth.client : null

  useEffect(() => {
    if (!client) return
    let cancelled = false
    getContentKind(client, id).then(
      (kind) => !cancelled && setLoaded(kind ? { state: 'ready', kind } : { state: 'missing' }),
      () => !cancelled && setLoaded({ state: 'error' }),
    )
    return () => {
      cancelled = true
    }
  }, [client, id, loadCount])

  if (!client) return null

  switch (loaded.state) {
    case 'loading':
      return (
        <p role="status" className="text-ink-muted">
          {text.loading}
        </p>
      )
    case 'error':
      return (
        <div className="flex items-center gap-3">
          <p role="alert" className="text-danger">
            {text.topicSet.loadError}
          </p>
          <Button
            onClick={() => {
              setLoaded({ state: 'loading' })
              setLoadCount((n) => n + 1)
            }}
          >
            {text.retry}
          </Button>
        </div>
      )
    case 'missing':
      return <p className="text-ink-muted">{text.topicSet.notFound}</p>
    case 'ready':
      switch (loaded.kind) {
        case 'topic_set':
          return <TopicSetEditorPage />
        case 'grammar':
          return <GrammarEditorPage />
        case 'reading':
          return <ReadingEditorPage />
        case 'course':
          return <CourseEditorPage />
      }
  }
}
