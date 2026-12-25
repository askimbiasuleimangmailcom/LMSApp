import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import AuthAside from '../components/AuthAside.jsx'
import AuthBrand from '../components/AuthBrand.jsx'
import PasswordInput from '../components/PasswordInput.jsx'
import ThemeToggle from '../components/ThemeToggle.jsx'
import api from '../services/api.js'
import { useAuth } from '../context/useAuth.js'
import { useAppearance } from '../context/useAppearance.js'

function Login() {
  const { login, loginWithGoogle, completeLogin, loading } = useAuth()
  const { branding } = useAppearance()
  const navigate = useNavigate()
  const location = useLocation()
  const [form, setForm] = useState({ role: 'student', email: '', password: '' })
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [emailLoginMode, setEmailLoginMode] = useState(false)
  const [emailCodeSent, setEmailCodeSent] = useState(false)
  const [emailChallengeToken, setEmailChallengeToken] = useState('')
  const [emailCode, setEmailCode] = useState('')
  const [emailBusy, setEmailBusy] = useState(false)
  const googleButton = useRef(null)
  const googleResponseHandler = useRef(null)
  const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID

  const finishSignIn = useCallback((result) => {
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
          user,
        },
      })
    } else {
      navigate(returnTo, { replace: true })
    }
  }, [location.state?.from?.pathname, navigate])

  const handleGoogleCredential = useCallback(async (credential) => {
    try {
      setError('')
      finishSignIn(await loginWithGoogle(credential, form.role))
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to sign in with Google')
    }
  }, [finishSignIn, form.role, loginWithGoogle])

  const requestEmailLoginCode = async () => {
    setEmailBusy(true)
    setError('')
    setNotice('')
    setEmailCode('')
    try {
      const { data } = await api.post('/auth/email-login', { email: form.email })
      setEmailChallengeToken(data.challengeToken)
      setEmailCodeSent(true)
      setNotice(data.message)
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to send a sign-in code')
    } finally {
      setEmailBusy(false)
    }
  }

  useEffect(() => {
    googleResponseHandler.current = handleGoogleCredential
  }, [handleGoogleCredential])

  useEffect(() => {
    if (!googleClientId || !googleButton.current) return undefined

    const scriptId = 'google-identity-services'
    let script = document.getElementById(scriptId)
    const shouldAppendScript = !script
    if (!script) {
      script = document.createElement('script')
      script.id = scriptId
      script.src = 'https://accounts.google.com/gsi/client'
      script.async = true
      script.defer = true
    }

    const renderGoogleButton = () => {
      if (!window.google?.accounts?.id || !googleButton.current) {
        setError('Google sign-in could not be loaded. Please try again later.')
        return
      }
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: (response) => googleResponseHandler.current?.(response.credential),
      })
      window.google.accounts.id.renderButton(googleButton.current, {
        theme: 'outline',
        size: 'large',
        text: 'continue_with',
        shape: 'rectangular',
        width: 400,
      })
    }
    const handleScriptError = () => {
      setError('Google sign-in could not be loaded. Please try again later.')
    }

    if (window.google?.accounts?.id) renderGoogleButton()
    else {
      script.addEventListener('load', renderGoogleButton)
      script.addEventListener('error', handleScriptError)
      if (shouldAppendScript) document.head.appendChild(script)
    }
    return () => {
      script.removeEventListener('load', renderGoogleButton)
      script.removeEventListener('error', handleScriptError)
    }
  }, [googleClientId])

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setNotice('')
    if (emailLoginMode) {
      if (!emailCodeSent) {
        await requestEmailLoginCode()
        return
      }

      setEmailBusy(true)
      try {
        const { data } = await api.post('/auth/email-login/verify', {
          challengeToken: emailChallengeToken,
          code: emailCode,
        })
        if (data.token) completeLogin(data)
        finishSignIn(data)
      } catch (requestError) {
        setError(requestError.response?.data?.message || 'Unable to verify the sign-in code')
      } finally {
        setEmailBusy(false)
      }
      return
    }

    try {
      finishSignIn(await login(form))
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to log in')
    }
  }

  const switchEmailLoginMode = (enabled) => {
    setEmailLoginMode(enabled)
    setEmailCodeSent(false)
    setEmailChallengeToken('')
    setEmailCode('')
    setError('')
    setNotice('')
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
        <ThemeToggle className="auth-theme-toggle" />
        <div className="auth-card">
          <AuthBrand />
          <h1>Welcome back</h1>
          <p>{emailLoginMode ? 'Sign in to a student account using a one-time email code.' : 'Choose your account type to continue to the right workspace.'}</p>
          {error && <p className="alert" role="alert">{error}</p>}
          {notice && <p className="admin-notice" role="status">{notice}</p>}
          <form className="auth-form" onSubmit={handleSubmit}>
            {!emailLoginMode && (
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
            )}
            <div className="field"><label htmlFor="login-email">Email address</label><input id="login-email" className="input" type="email" autoComplete="email" autoCapitalize="none" spellCheck="false" required value={form.email} disabled={emailLoginMode && emailCodeSent} onChange={(event) => setForm({ ...form, email: event.target.value })} /></div>
            {!emailLoginMode && <PasswordInput id="login-password" label="Password" autoComplete="current-password" required value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} />}
            {emailLoginMode && emailCodeSent && (
              <div className="field">
                <label htmlFor="login-email-code">6-digit email code</label>
                <input
                  id="login-email-code"
                  className="input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength="6"
                  required
                  value={emailCode}
                  onChange={(event) => setEmailCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                />
              </div>
            )}
            <button className="btn btn-primary auth-submit" type="submit" disabled={emailLoginMode ? emailBusy || (emailCodeSent && emailCode.length !== 6) : loading}>
              {emailLoginMode
                ? emailBusy ? 'Please wait...' : emailCodeSent ? 'Verify and sign in' : 'Send email code'
                : loading ? 'Signing in...' : 'Sign in'}
            </button>
          </form>
          {emailLoginMode && emailCodeSent && (
            <>
              <button className="text-button" type="button" disabled={emailBusy} onClick={requestEmailLoginCode}>
                Resend sign-in code
              </button>
              <button className="text-button" type="button" disabled={emailBusy} onClick={() => {
                setEmailCodeSent(false)
                setEmailChallengeToken('')
                setEmailCode('')
                setError('')
                setNotice('')
              }}>
                Use a different email address
              </button>
            </>
          )}
          {form.role === 'student' && (
            <p className="auth-switch">
              {emailLoginMode
                ? <>Prefer your password? <button className="text-button" type="button" onClick={() => switchEmailLoginMode(false)}>Sign in with password</button></>
                : <>Student? <button className="text-button" type="button" onClick={() => switchEmailLoginMode(true)}>Sign in with an email code</button></>}
            </p>
          )}
          {googleClientId && (
            <div className="google-sign-in">
              <span className="google-divider">or continue with</span>
              <div ref={googleButton} className="google-button" />
            </div>
          )}
          <p className="auth-switch">New to {branding.schoolName || 'LMS'}? <Link to="/register">Create an account</Link></p>
        </div>
      </section>
    </main>
  )
}

export default Login
