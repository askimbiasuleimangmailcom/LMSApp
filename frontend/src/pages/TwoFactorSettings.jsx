import { useEffect, useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import api from '../services/api.js'
import Navbar from '../components/Navbar.jsx'
import { useAuth } from '../context/useAuth.js'

const methodLabels = { totp: 'Authenticator app', email: 'Email code' }
const defaultRoute = (role) => ['admin', 'superadmin'].includes(role)
  ? '/admin'
  : role === 'instructor' ? '/instructor' : '/dashboard'

function TwoFactorSettings() {
  const { state } = useLocation()
  const navigate = useNavigate()
  const { user, completeLogin } = useAuth()
  const setupToken = state?.setupToken || ''
  const [methods, setMethods] = useState(state?.user?.twoFactorMethods || [])
  const [required, setRequired] = useState(Boolean(state?.user?.twoFactorRequired))
  const [loading, setLoading] = useState(!setupToken)
  const [pendingMethod, setPendingMethod] = useState('')
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState('')
  const [code, setCode] = useState('')
  const [emailSent, setEmailSent] = useState(false)
  const [removingMethod, setRemovingMethod] = useState('')
  const [removalPassword, setRemovalPassword] = useState('')
  const [removalCode, setRemovalCode] = useState('')
  const [removalEmailSent, setRemovalEmailSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    if (setupToken) return undefined
    let active = true
    api.get('/auth/2fa/status')
      .then(({ data }) => {
        if (!active) return
        setMethods(data.methods)
        setRequired(data.required)
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || 'Unable to load security settings')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [setupToken])

  if (setupToken && !state?.user) return <Navigate to="/login" replace />

  const challengeData = setupToken ? { challengeToken: setupToken } : {}
  const startSetup = async (method) => {
    setBusy(true)
    setError('')
    setNotice('')
    setCode('')
    try {
      const { data } = await api.post('/auth/2fa/setup', { ...challengeData, method })
      setPendingMethod(method)
      setQrCodeDataUrl(data.qrCodeDataUrl || '')
      setEmailSent(method === 'email')
      setNotice(data.message)
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to start two-factor setup')
    } finally {
      setBusy(false)
    }
  }

  const sendEmailCode = async (purpose) => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const { data } = await api.post('/auth/2fa/email-code', {
        ...challengeData,
        purpose,
      })
      if (purpose === 'remove') setRemovalEmailSent(true)
      else setEmailSent(true)
      setNotice(data.message)
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to send the verification code')
    } finally {
      setBusy(false)
    }
  }

  const verifySetup = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const { data } = await api.post('/auth/2fa/verify', {
        ...challengeData,
        method: pendingMethod,
        code,
      })
      if (setupToken) {
        completeLogin(data)
        navigate(defaultRoute(data.user.role), { replace: true })
        return
      }
      setMethods(data.methods)
      setRequired(data.required)
      setPendingMethod('')
      setQrCodeDataUrl('')
      setCode('')
      setEmailSent(false)
      setNotice(data.message)
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to verify the setup code')
    } finally {
      setBusy(false)
    }
  }

  const removeMethod = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const { data } = await api.post('/auth/2fa/remove', {
        method: removingMethod,
        password: removalPassword,
        code: removalCode,
      })
      setMethods(data.methods)
      setRemovingMethod('')
      setRemovalPassword('')
      setRemovalCode('')
      setRemovalEmailSent(false)
      setNotice(data.message)
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to remove the two-factor method')
    } finally {
      setBusy(false)
    }
  }

  const beginRemove = (method) => {
    setRemovingMethod(method)
    setRemovalPassword('')
    setRemovalCode('')
    setRemovalEmailSent(false)
    setError('')
    setNotice('')
  }

  return (
    <div className="site-shell">
      <Navbar />
      <main className="page two-factor-page">
        <section className="card two-factor-card">
          <p className="eyebrow">Account security</p>
          <h1>{setupToken ? 'Secure your account' : 'Two-factor authentication'}</h1>
          {setupToken ? (
            <p className="muted">Set up at least one verification method before continuing to your account.</p>
          ) : (
            <>
              <p className="muted">
                {required
                  ? 'Administrator accounts must keep at least one second factor enabled.'
                  : 'Add an authenticator app or email verification to protect your account.'}
              </p>
              {user && <p className="muted">Signed in as {user.email}</p>}
            </>
          )}
          {error && <p className="alert" role="alert">{error}</p>}
          {notice && <p className="admin-notice" role="status">{notice}</p>}
          {loading ? <div className="empty-state">Loading security settings...</div> : (
            <>
              {!setupToken && (
                <div className="two-factor-method-list">
                  <h2>Enabled methods</h2>
                  {methods.length ? methods.map((method) => (
                    <div className="two-factor-method" key={method}>
                      <span>{methodLabels[method] || method}</span>
                      <button
                        className="btn btn-secondary"
                        type="button"
                        disabled={busy || (required && methods.length <= 1)}
                        onClick={() => beginRemove(method)}
                      >
                        Remove
                      </button>
                    </div>
                  )) : <p className="muted">No methods enabled.</p>}
                </div>
              )}
              {pendingMethod ? (
                <form className="two-factor-setup-form" onSubmit={verifySetup}>
                  {pendingMethod === 'totp' && qrCodeDataUrl && (
                    <img className="two-factor-qr" src={qrCodeDataUrl} alt="Authenticator app setup QR code" />
                  )}
                  {pendingMethod === 'totp' ? (
                    <p className="muted">Scan this QR code with your authenticator app, then enter the current 6-digit code.</p>
                  ) : (
                    <>
                      <p className="muted">Enter the code sent to your account email.</p>
                      {!emailSent && <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => sendEmailCode('setup')}>Send email code</button>}
                      {emailSent && <button className="text-button" type="button" disabled={busy} onClick={() => sendEmailCode('setup')}>Resend code</button>}
                    </>
                  )}
                  <label className="field">
                    <span>6-digit verification code</span>
                    <input className="input" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,8}" maxLength="8" required value={code} onChange={(event) => setCode(event.target.value)} />
                  </label>
                  <div className="two-factor-actions">
                    <button className="btn btn-primary" type="submit" disabled={busy || (pendingMethod === 'email' && !emailSent)}>{busy ? 'Verifying...' : 'Verify and enable'}</button>
                    <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => { setPendingMethod(''); setQrCodeDataUrl(''); setCode(''); setNotice('') }}>Cancel</button>
                  </div>
                </form>
              ) : null}
              {!setupToken && removingMethod && (
                <form className="two-factor-setup-form" onSubmit={removeMethod}>
                  <h2>Remove {methodLabels[removingMethod]}</h2>
                  <label className="field"><span>Current password</span><input className="input" type="password" autoComplete="current-password" required value={removalPassword} onChange={(event) => setRemovalPassword(event.target.value)} /></label>
                  {removingMethod === 'email' && !removalEmailSent && (
                    <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => sendEmailCode('remove')}>Send email code</button>
                  )}
                  {removingMethod === 'email' && removalEmailSent && (
                    <button className="text-button" type="button" disabled={busy} onClick={() => sendEmailCode('remove')}>Resend code</button>
                  )}
                  <label className="field">
                    <span>{removingMethod === 'totp' ? 'Authenticator code' : 'Email code'}</span>
                    <input className="input" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,8}" maxLength="8" required value={removalCode} onChange={(event) => setRemovalCode(event.target.value)} />
                  </label>
                  <div className="two-factor-actions">
                    <button className="btn btn-danger" type="submit" disabled={busy || (removingMethod === 'email' && !removalEmailSent)}>{busy ? 'Removing...' : 'Confirm removal'}</button>
                    <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => setRemovingMethod('')}>Cancel</button>
                  </div>
                </form>
              )}
              {!pendingMethod && !setupToken && (
                <div className="two-factor-actions">
                  {!methods.includes('totp') && <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => startSetup('totp')}>Add authenticator app</button>}
                  {!methods.includes('email') && <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => startSetup('email')}>Add email verification</button>}
                </div>
              )}
              {setupToken && !pendingMethod && (
                <div className="two-factor-actions">
                  <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => startSetup('totp')}>Set up authenticator app</button>
                  <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => startSetup('email')}>Set up email verification</button>
                </div>
              )}
            </>
          )}
        </section>
      </main>
    </div>
  )
}

export default TwoFactorSettings
