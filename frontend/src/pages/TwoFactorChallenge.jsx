import { useEffect, useRef, useState } from 'react'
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
  const [recoveryEmailSent, setRecoveryEmailSent] = useState(false)
  const [recoveryCode, setRecoveryCode] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [restartSignIn, setRestartSignIn] = useState(false)
  const verificationInProgress = useRef(false)
  const recoveryVerificationInProgress = useRef(false)
  const emailCodeInput = useRef(null)
  const canRecoverAuthenticator = state?.user?.role === 'superadmin' &&
    methods.includes('totp') &&
    !methods.includes('email')

  useEffect(() => {
    if (method === 'email' && emailSent && !busy) {
      emailCodeInput.current?.focus()
    }
  }, [busy, emailSent, method])

  if (!state?.challengeToken || !methods.length) {
    return <Navigate to="/login" replace />
  }

  const explainChallengeError = (requestError) => {
    const message = requestError.response?.data?.message || ''
    const status = requestError.response?.status
    const invalidChallenge = status === 401 && /challenge token is invalid/i.test(message)
    const challengeExpired = status === 401 &&
      /challenge|token|too many verification attempts/i.test(message)
    setRestartSignIn(challengeExpired)
    if (invalidChallenge) {
      return 'The sign-in challenge was rejected. Start a new sign-in. If this happens immediately again, contact the deployment operator to check the backend authentication configuration.'
    }
    if (challengeExpired) {
      return 'This sign-in session expired. Start a new sign-in to get a fresh verification request.'
    }
    if (status === 401 && /recovery code is invalid or expired/i.test(message)) {
      return 'That recovery code was not accepted or has expired. Request a new code and use the latest one.'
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

  const sendRecoveryEmailCode = async () => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const { data } = await api.post('/auth/2fa/recovery-email', {
        challengeToken: state.challengeToken,
      })
      setRecoveryEmailSent(true)
      setRecoveryCode('')
      setNotice(data.message)
    } catch (requestError) {
      setError(explainChallengeError(requestError))
    } finally {
      setBusy(false)
    }
  }

  const verifyRecoveryCode = async (event) => {
    event.preventDefault()
    if (recoveryCode.length !== 6 ||
        !recoveryEmailSent ||
        restartSignIn ||
        recoveryVerificationInProgress.current) return
    recoveryVerificationInProgress.current = true
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const { data } = await api.post('/auth/2fa/recovery-email/verify', {
        challengeToken: state.challengeToken,
        code: recoveryCode,
      })
      navigate('/two-factor/setup', {
        replace: true,
        state: { setupToken: data.challengeToken, user: data.user },
      })
    } catch (requestError) {
      setError(explainChallengeError(requestError))
      if (requestError.response?.status === 401 &&
          /recovery code is invalid or expired/i.test(requestError.response?.data?.message || '')) {
        setRecoveryCode('')
      }
    } finally {
      recoveryVerificationInProgress.current = false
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
          {methods.includes('totp') && !methods.includes('email') && !canRecoverAuthenticator && (
            <p className="muted">Email verification is not enabled for this account yet. Sign in with your authenticator, then add email verification in Security to use it as an alternative.</p>
          )}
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
                placeholder={method === 'email' ? 'Enter the code from your email' : 'Enter your authenticator code'}
                pattern="[0-9]{6}"
                maxLength="6"
                required
                ref={emailCodeInput}
                value={code}
                onChange={updateCode}
                disabled={busy || restartSignIn}
              />
              {method === 'email' && emailSent && (
                <small className="muted">Enter the latest 6-digit code. It verifies automatically when complete.</small>
              )}
            </label>
            <button className="btn btn-primary auth-submit" type="submit" disabled={busy || restartSignIn || code.length !== 6 || (method === 'email' && !emailSent)}>
              {busy ? 'Verifying...' : 'Verify and sign in'}
            </button>
          </form>
          {canRecoverAuthenticator && (
            <section className="two-factor-setup-form">
              <h2>Lost access to your authenticator?</h2>
              <p className="muted">
                This uses the password you just entered and a code sent to your account email. It resets your current 2FA methods, and you must scan a new QR code before you can finish signing in.
              </p>
              <button
                className="btn btn-secondary"
                type="button"
                disabled={busy || restartSignIn}
                onClick={sendRecoveryEmailCode}
              >
                {busy ? 'Sending...' : recoveryEmailSent ? 'Resend recovery code' : 'Send recovery code to account email'}
              </button>
              {recoveryEmailSent && (
                <form className="auth-form" onSubmit={verifyRecoveryCode}>
                  <label className="field">
                    <span>6-digit email recovery code</span>
                    <input
                      className="input"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      pattern="[0-9]{6}"
                      maxLength="6"
                      required
                      value={recoveryCode}
                      onChange={(event) => setRecoveryCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                      disabled={busy || restartSignIn}
                    />
                  </label>
                  <button
                    className="btn btn-primary auth-submit"
                    type="submit"
                    disabled={busy || restartSignIn || recoveryCode.length !== 6}
                  >
                    {busy ? 'Verifying...' : 'Verify and reset authenticator'}
                  </button>
                </form>
              )}
            </section>
          )}
          <p className="auth-switch"><Link to="/login">Return to sign in</Link></p>
        </section>
      </main>
    </div>
  )
}

export default TwoFactorChallenge
