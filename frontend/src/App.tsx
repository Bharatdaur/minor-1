import { lazy } from 'react'
import { Link, Route, Routes } from 'react-router'
import { Layout } from './components/Layout'
import { RequireRole } from './features/auth/RequireRole'
import LandingPage from './features/landing/LandingPage'

const ActivitiesPage = lazy(() => import('./features/activities/ActivitiesPage'))
const ActivityPage = lazy(() => import('./features/activities/ActivityPage'))
const DashboardPage = lazy(() => import('./features/student/DashboardPage'))
const QuizPage = lazy(() => import('./features/student/QuizPage'))
const TeacherPage = lazy(() => import('./features/teacher/TeacherPage'))
const NewActivityPage = lazy(() => import('./features/teacher/NewActivityPage'))
const EditActivityPage = lazy(() => import('./features/teacher/EditActivityPage'))
const LeaderboardPage = lazy(() => import('./features/leaderboard/LeaderboardPage'))
const SubmissionsPage = lazy(() => import('./features/teacher/SubmissionsPage'))
const AdminPage = lazy(() => import('./features/admin/AdminPage'))
const LoginPage = lazy(() => import('./features/auth/LoginPage'))

const NotFound = () => (
  <div className="wrap py-20">
    <h1 className="text-5xl">Nothing grows here</h1>
    <p className="mt-4 text-lg">This page does not exist.</p>
    <Link to="/" className="btn mt-6">Go to the home page</Link>
  </div>
)

export const App = () => (
  <Routes>
    <Route element={<Layout />}>
      <Route index element={<LandingPage />} />
      <Route path="activities" element={<ActivitiesPage />} />
      <Route path="activities/:slug" element={<ActivityPage />} />
      <Route path="activities/:slug/quiz" element={<RequireRole type="student"><QuizPage /></RequireRole>} />
      <Route path="dashboard" element={<RequireRole type="student"><DashboardPage /></RequireRole>} />
      <Route path="teacher" element={<RequireRole type="teacher"><TeacherPage /></RequireRole>} />
      <Route path="teacher/new" element={<RequireRole type="teacher"><NewActivityPage /></RequireRole>} />
      <Route path="teacher/activities/:slug" element={<RequireRole type="teacher"><SubmissionsPage /></RequireRole>} />
      <Route path="teacher/activities/:slug/edit" element={<RequireRole type="teacher"><EditActivityPage /></RequireRole>} />
      <Route path="leaderboard" element={<RequireRole><LeaderboardPage /></RequireRole>} />
      <Route path="admin" element={<RequireRole type="admin"><AdminPage /></RequireRole>} />
      <Route path="login" element={<LoginPage />} />
      <Route path="*" element={<NotFound />} />
    </Route>
  </Routes>
)
