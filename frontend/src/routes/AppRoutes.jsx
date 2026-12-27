import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import Home from '../pages/Home.jsx'
import Login from '../pages/Login.jsx'
import Register from '../pages/Register.jsx'
import ProtectedRoute from '../components/ProtectedRoute.jsx'

const Contact = lazy(() => import('../pages/Contact.jsx'))
const Dashboard = lazy(() => import('../pages/Dashboard.jsx'))
const CourseCatalog = lazy(() => import('../pages/CourseCatalog.jsx'))
const CourseCart = lazy(() => import('../pages/CourseCart.jsx'))
const CourseDetails = lazy(() => import('../pages/CourseDetails.jsx'))
const LearningView = lazy(() => import('../pages/LearningView.jsx'))
const InstructorDashboard = lazy(() => import('../pages/InstructorDashboard.jsx'))
const CreateCourse = lazy(() => import('../pages/CreateCourse.jsx'))
const AdminDashboard = lazy(() => import('../pages/AdminDashboard.jsx'))
const AdminAIHistory = lazy(() => import('../pages/AdminAIHistory.jsx'))
const AIStudio = lazy(() => import('../pages/AIStudio.jsx'))
const TwoFactorChallenge = lazy(() => import('../pages/TwoFactorChallenge.jsx'))
const TwoFactorSettings = lazy(() => import('../pages/TwoFactorSettings.jsx'))
const Profile = lazy(() => import('../pages/Profile.jsx'))
const LMSWorkspace = lazy(() => import('../pages/LMSWorkspace.jsx'))
const ChangePassword = lazy(() => import('../pages/ChangePassword.jsx'))
const Announcements = lazy(() => import('../pages/Announcements.jsx'))
const SchoolManagement = lazy(() => import('../pages/SchoolManagement.jsx'))
const SpreadsheetWorkspace = lazy(() => import('../pages/SpreadsheetWorkspace.jsx'))

function AppRoutes() {
  return (
    <Suspense fallback={<main className="page"><div className="container"><div className="empty-state" role="status">Loading page…</div></div></main>}>
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/contact" element={<Contact />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/two-factor/verify" element={<TwoFactorChallenge />} />
      <Route path="/two-factor/setup" element={<TwoFactorSettings />} />
      <Route element={<ProtectedRoute roles={['student']} permission="courses.list" />}>
        <Route path="/courses" element={<CourseCatalog />} />
      </Route>
      <Route element={<ProtectedRoute roles={['student']} permission="payments.create" />}>
        <Route path="/courses/cart" element={<CourseCart />} />
      </Route>

      <Route element={<ProtectedRoute roles={['student', 'instructor', 'admin', 'superadmin']} />}>
        <Route path="/account/profile" element={<Profile />} />
        <Route path="/workspace/:section" element={<LMSWorkspace />} />
      </Route>
      <Route element={<ProtectedRoute roles={['student', 'instructor', 'admin', 'superadmin']} permission="courses.view" />}>
        <Route path="/courses/:id" element={<CourseDetails />} />
      </Route>
      <Route element={<ProtectedRoute roles={['student', 'instructor', 'admin', 'superadmin']} permission="account.security.read" />}>
        <Route path="/account/security" element={<TwoFactorSettings />} />
      </Route>
      <Route element={<ProtectedRoute roles={['student', 'instructor', 'admin', 'superadmin']} permission="account.password.change" />}>
        <Route path="/account/password" element={<ChangePassword />} />
      </Route>
      <Route element={<ProtectedRoute roles={['student', 'instructor', 'admin', 'superadmin']} permission="announcements.read" />}>
        <Route path="/announcements" element={<Announcements />} />
      </Route>
      <Route element={<ProtectedRoute roles={['student', 'instructor', 'admin', 'superadmin']} />}>
        <Route path="/school" element={<SchoolManagement />} />
        <Route path="/spreadsheets" element={<SpreadsheetWorkspace />} />
      </Route>

      <Route element={<ProtectedRoute roles={['student']} permission="enrollments.mine.read" />}>
        <Route path="/dashboard" element={<Dashboard />} />
      </Route>
      <Route element={<ProtectedRoute roles={['student']} permission="learning.progress.read" />}>
        <Route path="/learning/:courseId" element={<LearningView />} />
      </Route>

      <Route element={<ProtectedRoute roles={['student', 'instructor', 'admin', 'superadmin']} permission="ai.generate" />}>
        <Route path="/ai" element={<AIStudio />} />
      </Route>

      <Route element={<ProtectedRoute roles={['instructor', 'admin', 'superadmin']} />}>
        <Route path="/instructor" element={<InstructorDashboard />} />
      </Route>
      <Route element={<ProtectedRoute roles={['instructor', 'admin', 'superadmin']} permission="courses.create" />}>
        <Route path="/instructor/courses/new" element={<CreateCourse />} />
      </Route>
      <Route element={<ProtectedRoute roles={['instructor', 'admin', 'superadmin']} permission="courses.update" />}>
        <Route path="/instructor/courses/:id/edit" element={<CreateCourse />} />
      </Route>

      <Route element={<ProtectedRoute roles={['admin', 'superadmin']} />}>
        <Route path="/admin" element={<AdminDashboard />} />
      </Route>
      <Route element={<ProtectedRoute roles={['admin', 'superadmin']} permission="ai.history.read" />}>
        <Route path="/admin/ai-conversations" element={<AdminAIHistory />} />
      </Route>

      <Route path="*" element={<div>404 — Page not found</div>} />
    </Routes>
    </Suspense>
  )
}

export default AppRoutes
