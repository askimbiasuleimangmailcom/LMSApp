import { useState } from 'react'
import api from '../services/api.js'
import Navbar from '../components/Navbar.jsx'

function ChangePassword() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const submit = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    const form = event.currentTarget
    const values = new FormData(form)
    try {
      const { data } = await api.post('/auth/change-password', Object.fromEntries(values))
      setNotice(data.message)
      form.reset()
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Unable to change password')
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
          <h1>Change password</h1>
          <p className="muted">Choose a new password with at least 8 characters.</p>
          {error && <p className="alert" role="alert">{error}</p>}
          {notice && <p className="admin-notice" role="status">{notice}</p>}
          <form className="lms-form" onSubmit={submit}>
            <label className="field"><span>Current password</span><input className="input" name="currentPassword" type="password" autoComplete="current-password" required /></label>
            <label className="field"><span>New password</span><input className="input" name="newPassword" type="password" autoComplete="new-password" minLength="8" required /></label>
            <label className="field"><span>Confirm new password</span><input className="input" name="confirmPassword" type="password" autoComplete="new-password" minLength="8" required /></label>
            <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Updating...' : 'Change password'}</button>
          </form>
        </section>
      </main>
    </div>
  )
}

export default ChangePassword
