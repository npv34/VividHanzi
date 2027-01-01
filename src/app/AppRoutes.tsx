import { useEffect } from 'react'
import { Navigate, Route, Routes } from 'react-router'
import { DashboardPage } from '../pages/DashboardPage.tsx'
import { NotFoundPage } from '../pages/NotFoundPage.tsx'
import { ToastProvider } from '../components/ui/ToastProvider.tsx'
import { usePublishedContent } from '../features/content/contentContext.ts'
import { useDictionary, useDictionaryStore } from '../features/dictionary/dictionaryContext.ts'
import { StudyLanguageGate } from '../languages/StudyLanguageGate.tsx'
import { AppLayout } from './layout/AppLayout.tsx'
import { FeatureRoute } from './FeatureRoute.tsx'
import { loadAllPages, page } from './pages.ts'

/** The pages Home does not need, each in its own file: loaded when opened, and after the first screen (usePreloadPages). */
const DictionaryPage = page(() => import('../pages/DictionaryPage.tsx'), 'DictionaryPage')
const EntryDetailPage = page(() => import('../pages/EntryDetailPage.tsx'), 'EntryDetailPage')
const PracticePage = page(() => import('../pages/PracticePage.tsx'), 'PracticePage')
const ProfilePage = page(() => import('../pages/ProfilePage.tsx'), 'ProfilePage')
const ProfileLayout = page(() => import('../pages/ProfileLayout.tsx'), 'ProfileLayout')
const ProgressPage = page(() => import('../pages/ProgressPage.tsx'), 'ProgressPage')
const ReadingPage = page(() => import('../pages/readings/ReadingPage.tsx'), 'ReadingPage')
const ReadingsPage = page(() => import('../pages/readings/ReadingsPage.tsx'), 'ReadingsPage')
const StreakPage = page(() => import('../pages/StreakPage.tsx'), 'StreakPage')
const SettingsListPage = page(() => import('../pages/settings/SettingsListPage.tsx'), 'SettingsListPage')
const SettingsSectionPage = page(() => import('../pages/settings/SettingsSectionPage.tsx'), 'SettingsSectionPage')
const CoursePage = page(() => import('../pages/courses/CoursePage.tsx'), 'CoursePage')
const CoursesPage = page(() => import('../pages/courses/CoursesPage.tsx'), 'CoursesPage')
const PlacementPage = page(() => import('../pages/courses/PlacementPage.tsx'), 'PlacementPage')
const TestOutPage = page(() => import('../pages/courses/TestOutPage.tsx'), 'TestOutPage')
const LessonPage = page(() => import('../pages/courses/LessonPage.tsx'), 'LessonPage')
const CreateCustomSetPage = page(() => import('../pages/study/CreateCustomSetPage.tsx'), 'CreateCustomSetPage')
const CustomSetListPage = page(() => import('../pages/study/CustomSetListPage.tsx'), 'CustomSetListPage')
const HangulPage = page(() => import('../pages/study/HangulPage.tsx'), 'HangulPage')
const HangulGroupPage = page(() => import('../pages/study/HangulPage.tsx'), 'HangulGroupPage')
const ImportCustomSetPage = page(() => import('../pages/study/ImportCustomSetPage.tsx'), 'ImportCustomSetPage')
const MistakesPage = page(() => import('../pages/study/MistakesPage.tsx'), 'MistakesPage')
const SetDetailPage = page(() => import('../pages/study/SetDetailPage.tsx'), 'SetDetailPage')
const SetListPage = page(() => import('../pages/study/SetListPage.tsx'), 'SetListPage')
const StudyLayout = page(() => import('../pages/study/StudyLayout.tsx'), 'StudyLayout')
const StudyPage = page(() => import('../pages/study/StudyPage.tsx'), 'StudyPage')

/**
 * Loads every page in the background once the first screen has what it needs (the courses, the HSK data): the next
 * page then opens at once. Before that they would share a slow network with it.
 */
function usePreloadPages(): void {
  const contentReady = usePublishedContent().status === 'ready'
  const store = useDictionaryStore()
  useDictionary()
  const ready = contentReady && store.hasBase()
  useEffect(() => {
    if (ready) void loadAllPages()
  }, [ready])
}

/**
 * The app's route map. It is kept separate from <App> so tests can
 * exercise it with a MemoryRouter instead of the browser router.
 */
export function AppRoutes() {
  usePreloadPages()
  // Chinese-only pages (see FeatureRoute) tell a Korean learner so
  return (
    <ToastProvider>
      <StudyLanguageGate>
        <Routes>
          <Route element={<AppLayout />}>
            <Route index element={<DashboardPage />} />
            <Route path="study" element={<StudyPage />} />
            <Route element={<StudyLayout />}>
              <Route path="study/mistakes" element={<MistakesPage />} />
            <Route path="study/hsk" element={<FeatureRoute feature="hskStats"><SetListPage type="hsk" /></FeatureRoute>} />
              <Route path="study/topics" element={<FeatureRoute feature="topicSets"><SetListPage type="topic" /></FeatureRoute>} />
              <Route path="study/custom" element={<FeatureRoute feature="dictionary"><CustomSetListPage /></FeatureRoute>} />
              <Route path="readings" element={<FeatureRoute feature="readings"><ReadingsPage /></FeatureRoute>} />
            </Route>
            <Route path="study/custom/new" element={<FeatureRoute feature="dictionary"><CreateCustomSetPage /></FeatureRoute>} />
            <Route path="study/custom/import" element={<FeatureRoute feature="dictionary"><ImportCustomSetPage /></FeatureRoute>} />
            <Route path="study/sets/:setId" element={<FeatureRoute feature="dictionary"><SetDetailPage /></FeatureRoute>} />
            <Route path="study/hangul" element={<FeatureRoute feature="hangul"><HangulPage /></FeatureRoute>} />
            <Route path="study/hangul/:group" element={<FeatureRoute feature="hangul"><HangulGroupPage /></FeatureRoute>} />
            <Route path="study/practice" element={<PracticePage />} />
            <Route path="courses" element={<CoursesPage />} />
            <Route path="courses/:courseSlug" element={<CoursePage />} />
            <Route path="courses/:courseSlug/placement" element={<PlacementPage />} />
            <Route path="courses/:courseSlug/lessons/:lessonId" element={<LessonPage />} />
            <Route path="courses/:courseSlug/lessons/:lessonId/test" element={<TestOutPage />} />
            <Route path="dictionary" element={<FeatureRoute feature="dictionary"><DictionaryPage /></FeatureRoute>} />
            <Route path="vocabulary/:id" element={<EntryDetailPage kind="word" />} />
            <Route path="characters/:id" element={<EntryDetailPage kind="character" />} />
            <Route path="profile" element={<ProfileLayout />}>
              <Route index element={<ProfilePage />} />
              <Route path="stats" element={<ProgressPage />} />
            </Route>
            <Route path="streak" element={<StreakPage />} />
            <Route path="settings" element={<SettingsListPage />} />
            <Route path="settings/:section" element={<SettingsSectionPage />} />
            <Route path="readings/:readingId" element={<FeatureRoute feature="readings"><ReadingPage /></FeatureRoute>} />
            {/* Old URLs: they still work */}
            <Route path="practice" element={<Navigate to="/study/practice" replace />} />
            <Route path="progress" element={<Navigate to="/profile/stats" replace />} />
            <Route path="vocabulary" element={<Navigate to="/dictionary?kind=word" replace />} />
            <Route path="characters" element={<Navigate to="/dictionary?kind=character" replace />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </StudyLanguageGate>
    </ToastProvider>
  )
}
