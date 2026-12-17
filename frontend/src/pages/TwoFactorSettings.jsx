import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import PasswordInput from '../components/PasswordInput.jsx'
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
  const { user, completeLogin, can } = useAuth()
  const setupToken = state?.setupToken || ''
  const canManageSecurity = can('account.security.manage') || Boolean(setupToken)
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
  const [restartSignIn, setRestartSignIn] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const verificationInProgress = useRef(false)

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
  const handleChallengeError = (requestError) => {
    const message = requestError.response?.data?.message || ''
    const alreadyEnabled = requestError.response?.status === 409 && /already enabled/i.test(message)
    const challengeExpired = requestError.response?.status === 401 && /challenge|token/i.test(message)
    setRestartSignIn(alreadyEnabled || challengeExpired)
    if (alreadyEnabled && setupToken) {
      return 'This method is already active. Sign in again and verify with its current code.'
    }
    if (challengeExpired) {
      return 'This setup session expired. Sign in again to get a fresh setup session.'
    }
    if (requestError.response?.status === 401 &&
        /verification code is invalid or expired/i.test(message)) {
      return pendingMethod === 'totp'
        ? 'That code changed or was not accepted. Enter the latest 6-digit code from your authenticator app; you do not need a new QR while this setup session is active.'
        : 'That email code was not accepted or has expired. Request another email code and enter the newest one.'
    }
    return message || (!requestError.response
      ? 'Could not reach the server. Check your connection and try again.'
      : '')
  }
  const startSetup = async (method) => {
    setBusy(true)
    setError('')
    setRestartSignIn(false)
    setNotice('')
    setCode('')
    try {
      const { data } = await api.post('/auth/2fa/setup', { ...challengeData, method })
      if (data.requiresTwoFactor && data.challengeToken && data.methods?.length) {
        navigate('/two-factor/verify', {
          replace: true,
          state: {
            challengeToken: data.challengeToken,
            methods: data.methods,
            returnTo: defaultRoute(state.user.role),
          },
        })
        return
      }
      setPendingMethod(method)
      setQrCodeDataUrl(data.qrCodeDataUrl || '')
      setEmailSent(method === 'email')
      setNotice(data.message)
    } catch (requestError) {
      setError(handleChallengeError(requestError) || 'Unable to start two-factor setup')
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
      setError(handleChallengeError(requestError) || 'Unable to send the verification code')
    } finally {
      setBusy(false)
    }
  }

  const verifySetup = async (submittedCode) => {
    if (submittedCode.length !== 6 ||
        (pendingMethod === 'email' && !emailSent) ||
        restartSignIn ||
        verificationInProgress.current) return
    verificationInProgress.current = true
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const { data } = await api.post('/auth/2fa/verify', {
        ...challengeData,
        method: pendingMethod,
        code: submittedCode,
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
      setError(handleChallengeError(requestError) || 'Unable to verify the setup code')
      if (requestError.response?.status === 401 &&
          /verification code is invalid or expired/i.test(requestError.response?.data?.message || '')) {
        setCode('')
      }
    } finally {
      verificationInProgress.current = false
      setBusy(false)
    }
  }

  const submitSetupForm = (event) => {
    event.preventDefault()
    void verifySetup(code)
  }

  const updateSetupCode = (event) => {
    const nextCode = event.target.value.replace(/\D/g, '').slice(0, 6)
    setCode(nextCode)
    setError('')
    if (nextCode.length === 6 && (pendingMethod !== 'email' || emailSent)) {
      void verifySetup(nextCode)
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
            <p className="muted">Set up at least one verification method before continuing. You can choose an authenticator app or email, then add the other later in Security.</p>
          ) : (
            <>
              <p className="muted">
                {required
                  ? 'Non-student accounts must keep at least one second factor enabled. Enable another method before disabling your only active method.'
                  : 'Enable an authenticator app or email verification to protect your account. You can disable either method later.'}
              </p>
              {user && <p className="muted">Signed in as {user.email}</p>}
            </>
          )}
          {error && <p className="alert" role="alert">{error}</p>}
          {restartSignIn && setupToken && (
            <p className="muted">
              This setup session can’t continue. Sign in again to get a fresh challenge.
              {' '}
              <Link to="/login" replace>Sign in again</Link>
            </p>
          )}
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
                        disabled={!canManageSecurity || busy || (required && methods.length <= 1)}
                        onClick={() => beginRemove(method)}
                      >
                        Disable
                      </button>
                    </div>
                  )) : <p className="muted">No methods enabled.</p>}
                </div>
              )}
              {pendingMethod ? (
                <form className="two-factor-setup-form" onSubmit={submitSetupForm}>
                  {pendingMethod === 'totp' && qrCodeDataUrl && (
                    <img className="two-factor-qr" src={qrCodeDataUrl} alt="Authenticator app setup QR code" />
                  )}
                  {pendingMethod === 'totp' ? (
                    <p className="muted">Scan this QR code with your authenticator app, then enter its current 6-digit code. Codes refresh about every 30 seconds; if one expires, enter the next code.</p>
                  ) : (
                    <>
                      <p className="muted">Enter the code sent to your account email.</p>
                      {!emailSent && <button className="btn btn-secondary" type="button" disabled={!canManageSecurity || busy || restartSignIn} onClick={() => sendEmailCode('setup')}>Send email code</button>}
                      {emailSent && <button className="text-button" type="button" disabled={!canManageSecurity || busy || restartSignIn} onClick={() => sendEmailCode('setup')}>Resend code</button>}
                    </>
                  )}
                  <label className="field">
                    <span>6-digit verification code</span>
                    <input className="input" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength="6" required value={code} onChange={updateSetupCode} disabled={busy || restartSignIn} />
                  </label>
                  <div className="two-factor-actions">
                    <button className="btn btn-primary" type="submit" disabled={!canManageSecurity || busy || restartSignIn || code.length !== 6 || (pendingMethod === 'email' && !emailSent)}>{busy ? 'Verifying...' : 'Verify and enable'}</button>
                    <button className="btn btn-secondary" type="button" disabled={busy || restartSignIn} onClick={() => { setPendingMethod(''); setQrCodeDataUrl(''); setCode(''); setNotice('') }}>Cancel</button>
                  </div>
                </form>
              ) : null}
              {!setupToken && removingMethod && (
                <form className="two-factor-setup-form" onSubmit={removeMethod}>
                  <h2>Disable {methodLabels[removingMethod]}</h2>
                  <PasswordInput id="remove-two-factor-password" label="Current password" autoComplete="current-password" required value={removalPassword} onChange={(event) => setRemovalPassword(event.target.value)} />
                  {canManageSecurity && removingMethod === 'email' && !removalEmailSent && (
                    <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => sendEmailCode('remove')}>Send email code</button>
                  )}
                  {canManageSecurity && removingMethod === 'email' && removalEmailSent && (
                    <button className="text-button" type="button" disabled={busy} onClick={() => sendEmailCode('remove')}>Resend code</button>
                  )}
                  <label className="field">
                    <span>{removingMethod === 'totp' ? 'Authenticator code' : 'Email code'}</span>
                    <input className="input" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,8}" maxLength="8" required value={removalCode} onChange={(event) => setRemovalCode(event.target.value)} />
                  </label>
                  <div className="two-factor-actions">
                    <button className="btn btn-danger" type="submit" disabled={!canManageSecurity || busy || (removingMethod === 'email' && !removalEmailSent)}>{busy ? 'Disabling...' : 'Confirm disable'}</button>
                    <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => setRemovingMethod('')}>Cancel</button>
                  </div>
                </form>
              )}
              {!pendingMethod && !setupToken && (
                <div className="two-factor-actions">
                  {!methods.includes('totp') && <button className="btn btn-secondary" type="button" disabled={!canManageSecurity || busy} onClick={() => startSetup('totp')}>Enable authenticator app</button>}
                  {!methods.includes('email') && <button className="btn btn-secondary" type="button" disabled={!canManageSecurity || busy} onClick={() => startSetup('email')}>Enable email verification</button>}
                </div>
              )}
              {setupToken && !pendingMethod && (
                <div className="two-factor-actions">
                  <button className="btn btn-secondary" type="button" disabled={!canManageSecurity || busy} onClick={() => startSetup('totp')}>Set up authenticator app</button>
                  <button className="btn btn-secondary" type="button" disabled={!canManageSecurity || busy} onClick={() => startSetup('email')}>Set up email verification</button>
                </div>
              )}
              {!canManageSecurity && <p className="muted" role="status">Two-factor changes are disabled for your account.</p>}
            </>
          )}
        </section>
      </main>
    </div>
  )
}

export default TwoFactorSettings
