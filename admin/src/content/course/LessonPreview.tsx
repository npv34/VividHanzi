import { useEffect, useState, type ReactNode } from 'react'
import { Button } from '../../../../src/components/ui/Button.tsx'
import type { LessonContent } from '../../../../src/features/content/course.ts'
import { ContentProvider } from '../../../../src/features/content/ContentProvider.tsx'
import { CourseProgressProvider } from '../../../../src/features/courses/CourseProgressProvider.tsx'
import { CustomSetsProvider } from '../../../../src/features/customSets/CustomSetsProvider.tsx'
import { MyStudiesProvider } from '../../../../src/features/myStudies/MyStudiesProvider.tsx'
import { ProgressProvider } from '../../../../src/features/progress/ProgressProvider.tsx'
import { SettingsProvider } from '../../../../src/features/settings/SettingsProvider.tsx'
import { LessonPlayer } from '../../../../src/features/lessons/LessonPlayer.tsx'
import { createMemoryStorage } from '../../../../src/lib/storage.ts'
import { text } from '../../text.ts'

/** The learner's providers on throwaway in-memory storage: a preview never touches the author's own data. */
function PreviewProviders({ children }: { children: ReactNode }) {
  const [storage] = useState(() => createMemoryStorage())
  return (
    <ContentProvider>
      <SettingsProvider storage={storage}>
        <ProgressProvider storage={storage}>
          <MyStudiesProvider storage={storage}>
            <CustomSetsProvider storage={storage}>
              <CourseProgressProvider storage={storage}>{children}</CourseProgressProvider>
            </CustomSetsProvider>
          </MyStudiesProvider>
        </ProgressProvider>
      </SettingsProvider>
    </ContentProvider>
  )
}

/** Plays the lesson as a learner would, without saving anything. */
export function LessonPreview({ lesson }: { lesson: LessonContent }) {
  const [session, setSession] = useState<number | null>(null)
  useEffect(() => {
    if (session === null) return
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && !event.defaultPrevented && setSession(null)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [session])

  if (lesson.words.length === 0 && !lesson.lecture) return <p className="text-ink-muted">{text.course.previewEmpty}</p>
  if (session === null) return <Button variant="secondary" onClick={() => setSession(Date.now())}>{text.course.preview}</Button>
  return (
    <div className="rounded-xl border border-line p-4">
      <PreviewProviders key={session}>
        <LessonPlayer lesson={lesson} persist={false} onExit={() => setSession(null)} />
      </PreviewProviders>
    </div>
  )
}
