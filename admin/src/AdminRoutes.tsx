import { Navigate, Route, Routes } from 'react-router'
import { useAdminAuth } from './auth/adminAuthContext.ts'
import { RequireAdmin } from './auth/RequireAdmin.tsx'
import { ClassDetailPage } from './classes/ClassDetailPage.tsx'
import { ClassesPage } from './classes/ClassesPage.tsx'
import { AiVoicePage } from './ai/AiVoicePage.tsx'
import { AiLearnersPage, AiProvidersPage, AiUsagePage } from './ai/AiProvidersPage.tsx'
import { SoundsPage } from './sounds/SoundsPage.tsx'
import { ContentEditorRoute } from './content/ContentEditorRoute.tsx'
import { ContentListPage } from './content/ContentListPage.tsx'
import { ReviewPage } from './content/ReviewPage.tsx'
import { AdminLayout } from './layout/AdminLayout.tsx'
import { DashboardPage } from './pages/DashboardPage.tsx'
import { LoadErrorPage } from './pages/LoadErrorPage.tsx'
import { NoAccessPage } from './pages/NoAccessPage.tsx'
import { NotFoundPage } from './pages/NotFoundPage.tsx'
import { SignInPage } from './pages/SignInPage.tsx'
import { ToastProvider } from './components/Toast.tsx'
import { text } from './text.ts'
import { UserDetailPage } from './users/UserDetailPage.tsx'
import { UsersPage } from './users/UsersPage.tsx'
import { LearnerStatsPage } from './usage/LearnerStatsPage.tsx'

/**
 * The admin app's screens. Nothing but sign-in is shown until the user is
 * known to be a teacher or an admin; admin-only pages also go in <RequireAdmin>.
 */
export function AdminRoutes() {
  const auth = useAdminAuth()
  switch (auth.status) {
    case 'unconfigured':
      return <Message>{text.unconfigured}</Message>
    case 'loading':
      return <Message>{text.loading}</Message>
    case 'signed-out':
      return <SignInPage />
    case 'error':
      return <LoadErrorPage />
    case 'no-access':
      return <NoAccessPage />
    case 'ready':
      return (
        <ToastProvider>
          <Routes>
            <Route element={<AdminLayout />}>
              <Route index element={<DashboardPage />} />
              <Route path="content" element={<ContentListPage />} />
              <Route path="courses" element={<ContentListPage key="course" kind="course" title={text.navCourses} />} />
              <Route path="topic-sets" element={<ContentListPage key="topic_set" kind="topic_set" title={text.navTopicSets} />} />
              <Route path="grammar" element={<ContentListPage key="grammar" kind="grammar" title={text.navGrammar} />} />
              <Route path="readings" element={<ContentListPage key="reading" kind="reading" title={text.navReadings} />} />
              <Route
                path="review-queue"
                element={
                  <RequireAdmin>
                    <ContentListPage key="review" status="in_review" title={text.navReviewQueue} />
                  </RequireAdmin>
                }
              />
              <Route path="content/new" element={<ContentEditorRoute />} />
              <Route path="content/:id" element={<ContentEditorRoute />} />
              <Route
                path="content/:id/review"
                element={
                  <RequireAdmin>
                    <ReviewPage />
                  </RequireAdmin>
                }
              />
              <Route path="classes" element={<ClassesPage />} />
              <Route path="learner-stats" element={<LearnerStatsPage />} />
              <Route path="classes/:classId" element={<ClassDetailPage />} />
              <Route
                path="users"
                element={
                  <RequireAdmin>
                    <UsersPage />
                  </RequireAdmin>
                }
              />
              <Route
                path="users/:userId"
                element={
                  <RequireAdmin>
                    <UserDetailPage />
                  </RequireAdmin>
                }
              />
              {/* Old address: the first part of Cấu hình AI */}
              <Route path="ai" element={<Navigate to="/ai/providers" replace />} />
              <Route path="ai/providers" element={<RequireAdmin><AiProvidersPage /></RequireAdmin>} />
              <Route path="ai/usage" element={<RequireAdmin><AiUsagePage /></RequireAdmin>} />
              <Route path="ai/learners" element={<RequireAdmin><AiLearnersPage /></RequireAdmin>} />
              <Route path="ai/voice" element={<RequireAdmin><AiVoicePage /></RequireAdmin>} />
              <Route
                path="sounds"
                element={
                  <RequireAdmin>
                    <SoundsPage />
                  </RequireAdmin>
                }
              />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Routes>
        </ToastProvider>
      )
  }
}

function Message({ children }: { children: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <p role="status" className="text-ink-muted">
        {children}
      </p>
    </main>
  )
}
