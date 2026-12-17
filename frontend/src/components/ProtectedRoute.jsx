import { Link, Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../context/useAuth.js'

function ProtectedRoute({ roles, permission }) {
  const { authReady, isAuthenticated, user, can } = useAuth()
  const location = useLocation()

  if (!authReady) {
    return <main className="page"><div className="container"><div className="empty-state" role="status">Checking your session...</div></div></main>
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  if (roles && user?.role !== 'superadmin' && !roles.includes(user?.role)) {
    return <Navigate to="/" replace />
  }

  if (permission && !can(permission)) {
    return (
      <main className="page">
        <div className="container">
          <p className="alert" role="alert">This feature is disabled for your account. Contact a Super Admin if access is needed.</p>
          <Link className="btn btn-secondary" to="/">Return home</Link>
        </div>
      </main>
    )
  }

  return <Outlet />
}

export default ProtectedRoute
