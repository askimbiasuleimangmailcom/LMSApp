import { useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import Navbar from '../components/Navbar.jsx'
import { useAuth } from '../context/useAuth.js'
import api from '../services/api.js'

function TwoFactorChallenge() {
  const { state } = useLocation()
  const navigate = useNavigate()
  const { completeLogin } = useAuth()
  const methods = state?.methods || []
  const [method, setMethod] = useState(methods.includes('totp') ? 'totp' : 'email')
  const [code, setCode] = useState('')
  const [emailSent, setEmailSent] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [restartSignIn, setRestartSignIn] = useState(false)
  const verificationInProgress = useRef(false)

  if (!state?.challengeToken || !methods.length) {
    return <Navigate to="/login" replace />
  }

  const explainChallengeError = (requestError) => {
    const message = requestError.response?.data?.message || ''
    const status = requestError.response?.status
    const challengeExpired = status === 401 &&
      /challenge|token|too many verification attempts/i.test(message)
    setRestartSignIn(challengeExpired)
    if (challengeExpired) {
      return 'This sign-in session expired. Start a new sign-in to get a fresh verification request.'
    }
    if (status === 401 && /code is invalid or expired/i.test(message)) {
      return method === 'totp'
        ? 'That code was not accepted. Enter the latest 6-digit code from your authenticator app; it refreshes about every 30 seconds.'
        : 'That email code was not accepted or has expired. Request another email code and enter the newest one.'
    }
    return message || 'Unable to verify your code. Please try again.'
  }

  const sendEmailCode = async () => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const { data } = await api.post('/auth/2fa/email-code', {
        challengeToken: state.challengeToken,
      })
      setEmailSent(true)
      setNotice(data.message)
    } catch (requestError) {
      setError(explainChallengeError(requestError))
    } finally {
      setBusy(false)
    }
  }

  const verify = async (submittedCode) => {
    if (submittedCode.length !== 6 ||
        (method === 'email' && !emailSent) ||
        restartSignIn ||
        verificationInProgress.current) return
    verificationInProgress.current = true
    setBusy(true)
    setError('')
    try {
      const { data } = await api.post('/auth/2fa/verify', {
        challengeToken: state.challengeToken,
        method,
        code: submittedCode,
      })
      completeLogin(data)
      navigate(state.returnTo || '/dashboard', { replace: true })
    } catch (requestError) {
      setError(explainChallengeError(requestError))
      if (requestError.response?.status === 401 &&
          /code is invalid or expired/i.test(requestError.response?.data?.message || '')) {
        setCode('')
      }
    } finally {
      verificationInProgress.current = false
      setBusy(false)
    }
  }

  const submitForm = (event) => {
    event.preventDefault()
    void verify(code)
  }

  const updateCode = (event) => {
    const nextCode = event.target.value.replace(/\D/g, '').slice(0, 6)
    setCode(nextCode)
    setError('')
    if (nextCode.length === 6 && (method !== 'email' || emailSent)) void verify(nextCode)
  }

  return (
    <div className="site-shell">
      <Navbar />
      <main className="page two-factor-page">
        <section className="card two-factor-card">
          <p className="eyebrow">Account security</p>
          <h1>Verify it’s you</h1>
          <p className="muted">Complete your second verification step to sign in. Authenticator codes refresh about every 30 seconds; if one expires, enter the next code. This sign-in challenge expires after five minutes, so return to sign in if it expires.</p>
          {error && <p className="alert" role="alert">{error}</p>}
          {restartSignIn && (
            <p className="muted">
              <Link to="/login" replace>Start a new sign-in</Link> to get a fresh verification challenge.
            </p>
          )}
          {notice && <p className="admin-notice" role="status">{notice}</p>}
          <form className="auth-form" onSubmit={submitForm}>
            <label className="field">
              <span>Verification method</span>
              <select className="select" value={method} onChange={(event) => {
                setMethod(event.target.value)
                setEmailSent(false)
                setCode('')
                setError('')
                setNotice('')
              }} disabled={busy || restartSignIn}>
                {methods.includes('totp') && <option value="totp">Authenticator app</option>}
                {methods.includes('email') && <option value="email">Email code</option>}
              </select>
            </label>
            {method === 'email' && (
              <button className="btn btn-secondary" type="button" disabled={busy || restartSignIn} onClick={sendEmailCode}>
                {busy ? 'Sending...' : emailSent ? 'Send another code' : 'Send email code'}
              </button>
            )}
            <label className="field">
              <span>{method === 'totp' ? '6-digit authenticator code' : '6-digit email code'}</span>
              <input
                className="input"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength="6"
                required
                value={code}
                onChange={updateCode}
                disabled={busy || restartSignIn}
              />
            </label>
            <button className="btn btn-primary auth-submit" type="submit" disabled={busy || restartSignIn || code.length !== 6 || (method === 'email' && !emailSent)}>
              {busy ? 'Verifying...' : 'Verify and sign in'}
            </button>
          </form>
          <p className="auth-switch"><Link to="/login">Return to sign in</Link></p>
        </section>
      </main>
    </div>
  )
}

export default TwoFactorChallenge
