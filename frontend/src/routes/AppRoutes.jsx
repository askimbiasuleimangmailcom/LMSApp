import { Route, Routes } from 'react-router-dom'
import Home from '../pages/Home.jsx'
import Contact from '../pages/Contact.jsx'
import Login from '../pages/Login.jsx'
import Register from '../pages/Register.jsx'
import Dashboard from '../pages/Dashboard.jsx'
import CourseCatalog from '../pages/CourseCatalog.jsx'
import CourseCart from '../pages/CourseCart.jsx'
import CourseDetails from '../pages/CourseDetails.jsx'
import LearningView from '../pages/LearningView.jsx'
import InstructorDashboard from '../pages/InstructorDashboard.jsx'
import CreateCourse from '../pages/CreateCourse.jsx'
import AdminDashboard from '../pages/AdminDashboard.jsx'
import AdminAIHistory from '../pages/AdminAIHistory.jsx'
import AIStudio from '../pages/AIStudio.jsx'
import TwoFactorChallenge from '../pages/TwoFactorChallenge.jsx'
import TwoFactorSettings from '../pages/TwoFactorSettings.jsx'
import Profile from '../pages/Profile.jsx'
import LMSWorkspace from '../pages/LMSWorkspace.jsx'
import ChangePassword from '../pages/ChangePassword.jsx'
import Announcements from '../pages/Announcements.jsx'
import SchoolManagement from '../pages/SchoolManagement.jsx'
import SpreadsheetWorkspace from '../pages/SpreadsheetWorkspace.jsx'
import ProtectedRoute from '../components/ProtectedRoute.jsx'

function AppRoutes() {
  return (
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
  )
}

export default AppRoutes
