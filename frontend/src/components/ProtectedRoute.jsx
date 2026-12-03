import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../context/useAuth.js'

function ProtectedRoute({ roles }) {
  const { authReady, isAuthenticated, user } = useAuth()
  const location = useLocation()

  if (!authReady) {
    return <main className="page"><div className="container"><div className="empty-state" role="status">Checking your session...</div></div></main>
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  if (roles && !roles.includes(user?.role)) {
    return <Navigate to="/" replace />
  }

  return <Outlet />
}

export default ProtectedRoute
