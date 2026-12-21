import { Navigate, Route, Routes } from 'react-router'
import { DashboardPage } from '../pages/DashboardPage.tsx'
import { DictionaryPage } from '../pages/DictionaryPage.tsx'
import { EntryDetailPage } from '../pages/EntryDetailPage.tsx'
import { NotFoundPage } from '../pages/NotFoundPage.tsx'
import { PracticePage } from '../pages/PracticePage.tsx'
import { ProfilePage } from '../pages/ProfilePage.tsx'
import { ProfileLayout } from '../pages/ProfileLayout.tsx'
import { ProgressPage } from '../pages/ProgressPage.tsx'
import { ReadingPage } from '../pages/readings/ReadingPage.tsx'
import { ReadingsPage } from '../pages/readings/ReadingsPage.tsx'
import { StreakPage } from '../pages/StreakPage.tsx'
import { SettingsListPage } from '../pages/settings/SettingsListPage.tsx'
import { SettingsSectionPage } from '../pages/settings/SettingsSectionPage.tsx'
import { CoursePage } from '../pages/courses/CoursePage.tsx'
import { CoursesPage } from '../pages/courses/CoursesPage.tsx'
import { PlacementPage } from '../pages/courses/PlacementPage.tsx'
import { TestOutPage } from '../pages/courses/TestOutPage.tsx'
import { LessonPage } from '../pages/courses/LessonPage.tsx'
import { CreateCustomSetPage } from '../pages/study/CreateCustomSetPage.tsx'
import { CustomSetListPage } from '../pages/study/CustomSetListPage.tsx'
import { ImportCustomSetPage } from '../pages/study/ImportCustomSetPage.tsx'
import { MistakesPage } from '../pages/study/MistakesPage.tsx'
import { SetDetailPage } from '../pages/study/SetDetailPage.tsx'
import { SetListPage } from '../pages/study/SetListPage.tsx'
import { StudyLayout } from '../pages/study/StudyLayout.tsx'
import { StudyPage } from '../pages/study/StudyPage.tsx'
import { ToastProvider } from '../components/ui/ToastProvider.tsx'
import { StudyLanguageGate } from '../languages/StudyLanguageGate.tsx'
import { AppLayout } from './layout/AppLayout.tsx'
import { FeatureRoute } from './FeatureRoute.tsx'

/**
 * The app's route map. It is kept separate from <App> so tests can
 * exercise it with a MemoryRouter instead of the browser router.
 */
export function AppRoutes() {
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
