import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import AuthAside from '../components/AuthAside.jsx'
import AuthBrand from '../components/AuthBrand.jsx'
import { useAuth } from '../context/useAuth.js'

function Login() {
  const { login, loading } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [form, setForm] = useState({ role: 'student', email: '', password: '' })
  const [error, setError] = useState('')

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    try {
      const result = await login(form)
      const user = result.user
      const defaultRoute = ['admin', 'superadmin'].includes(user.role)
        ? '/admin'
        : user.role === 'instructor' ? '/instructor' : '/dashboard'
      const requestedPath = location.state?.from?.pathname
      const allowedPrefixes = user.role === 'superadmin' || user.role === 'admin'
        ? ['/admin', '/instructor', '/courses']
        : user.role === 'instructor'
          ? ['/instructor', '/courses']
          : ['/dashboard', '/learning/', '/courses']
      const canReturnToRequestedPath = requestedPath && allowedPrefixes.some((prefix) =>
        prefix.endsWith('/')
          ? requestedPath.startsWith(prefix)
          : requestedPath === prefix || requestedPath.startsWith(`${prefix}/`)
      )
      const returnTo = canReturnToRequestedPath ? requestedPath : defaultRoute
      if (result.requiresTwoFactorSetup) {
        navigate('/two-factor/setup', {
          replace: true,
          state: { setupToken: result.challengeToken, user: result.user },
        })
      } else if (result.requiresTwoFactor) {
        navigate('/two-factor/verify', {
          replace: true,
          state: {
            challengeToken: result.challengeToken,
            methods: result.methods,
            returnTo,
          },
        })
      } else {
        navigate(returnTo, { replace: true })
      }
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to log in')
    }
  }

  return (
    <main className="auth-page">
      <AuthAside
        eyebrow="WELCOME BACK"
        title="Keep learning. Keep growing."
        description="Return to your courses and continue building the skills that matter."
        features={[
          { title: 'Your learning, organized', description: 'Courses and progress in one clear workspace.' },
          { title: 'Pick up where you left off', description: 'Continue learning at a pace that works for you.' },
          { title: 'Tools matched to your role', description: 'A workspace shaped around your account access.' },
        ]}
      />
      <section className="auth-panel">
        <div className="auth-card">
          <AuthBrand />
          <h1>Welcome back</h1>
          <p>Choose your account type to continue to the right workspace.</p>
          {error && <p className="alert" role="alert">{error}</p>}
          <form className="auth-form" onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="login-role">Sign in as</label>
              <select
                id="login-role"
                className="select"
                value={form.role}
                onChange={(event) => setForm({ ...form, role: event.target.value })}
              >
                <option value="student">Student</option>
                <option value="instructor">Instructor</option>
                <option value="admin">Sub Admin</option>
                <option value="superadmin">Super Admin</option>
              </select>
            </div>
            <div className="field"><label htmlFor="login-email">Email address</label><input id="login-email" className="input" type="email" autoComplete="email" autoCapitalize="none" spellCheck="false" required value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></div>
            <div className="field"><label htmlFor="login-password">Password</label><input id="login-password" className="input" type="password" autoComplete="current-password" required value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /></div>
            <button className="btn btn-primary auth-submit" type="submit" disabled={loading}>{loading ? 'Signing in...' : 'Sign in'}</button>
          </form>
          <p className="auth-switch">New to LMS? <Link to="/register">Create an account</Link></p>
        </div>
      </section>
    </main>
  )
}

export default Login
