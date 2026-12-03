import { Route, Routes } from 'react-router-dom'
import Home from '../pages/Home.jsx'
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
import ProtectedRoute from '../components/ProtectedRoute.jsx'

function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/two-factor/verify" element={<TwoFactorChallenge />} />
      <Route path="/two-factor/setup" element={<TwoFactorSettings />} />
      <Route element={<ProtectedRoute roles={['student']} />}>
        <Route path="/courses" element={<CourseCatalog />} />
        <Route path="/courses/cart" element={<CourseCart />} />
      </Route>

      <Route element={<ProtectedRoute roles={['student', 'instructor', 'admin', 'superadmin']} />}>
        <Route path="/courses/:id" element={<CourseDetails />} />
        <Route path="/account/profile" element={<Profile />} />
        <Route path="/account/security" element={<TwoFactorSettings />} />
        <Route path="/account/password" element={<ChangePassword />} />
        <Route path="/workspace/:section" element={<LMSWorkspace />} />
      </Route>

      <Route element={<ProtectedRoute roles={['student']} />}>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/learning/:courseId" element={<LearningView />} />
      </Route>

      <Route element={<ProtectedRoute roles={['student', 'instructor', 'admin', 'superadmin']} />}>
        <Route path="/ai" element={<AIStudio />} />
      </Route>

      <Route element={<ProtectedRoute roles={['instructor', 'admin', 'superadmin']} />}>
        <Route path="/instructor" element={<InstructorDashboard />} />
        <Route path="/instructor/courses/new" element={<CreateCourse />} />
        <Route path="/instructor/courses/:id/edit" element={<CreateCourse />} />
      </Route>

      <Route element={<ProtectedRoute roles={['admin', 'superadmin']} />}>
        <Route path="/admin" element={<AdminDashboard />} />
        <Route path="/admin/ai-conversations" element={<AdminAIHistory />} />
      </Route>

      <Route path="*" element={<div>404 — Page not found</div>} />
    </Routes>
  )
}

export default AppRoutes
