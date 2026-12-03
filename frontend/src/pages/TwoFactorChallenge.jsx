import { useState } from 'react'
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

  if (!state?.challengeToken || !methods.length) {
    return <Navigate to="/login" replace />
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
      setError(requestError.response?.data?.message || 'Unable to send the verification code')
    } finally {
      setBusy(false)
    }
  }

  const verify = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const { data } = await api.post('/auth/2fa/verify', {
        challengeToken: state.challengeToken,
        method,
        code,
      })
      completeLogin(data)
      navigate(state.returnTo || '/dashboard', { replace: true })
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to verify your code')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="site-shell">
      <Navbar />
      <main className="page two-factor-page">
        <section className="card two-factor-card">
          <p className="eyebrow">Account security</p>
          <h1>Verify it’s you</h1>
          <p className="muted">Complete your second verification step to sign in.</p>
          {error && <p className="alert" role="alert">{error}</p>}
          {notice && <p className="admin-notice" role="status">{notice}</p>}
          <form className="auth-form" onSubmit={verify}>
            <label className="field">
              <span>Verification method</span>
              <select className="select" value={method} onChange={(event) => {
                setMethod(event.target.value)
                setEmailSent(false)
                setCode('')
                setError('')
                setNotice('')
              }}>
                {methods.includes('totp') && <option value="totp">Authenticator app</option>}
                {methods.includes('email') && <option value="email">Email code</option>}
              </select>
            </label>
            {method === 'email' && (
              <button className="btn btn-secondary" type="button" disabled={busy} onClick={sendEmailCode}>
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
                pattern="[0-9 ]{6,8}"
                maxLength="8"
                required
                value={code}
                onChange={(event) => setCode(event.target.value)}
              />
            </label>
            <button className="btn btn-primary auth-submit" type="submit" disabled={busy || (method === 'email' && !emailSent)}>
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
