import { useState } from 'react'
import api from '../services/api.js'
import Navbar from '../components/Navbar.jsx'
import PasswordInput from '../components/PasswordInput.jsx'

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
            <PasswordInput id="current-password" label="Current password" name="currentPassword" autoComplete="current-password" required />
            <PasswordInput id="new-password" label="New password" name="newPassword" autoComplete="new-password" minLength="8" required />
            <PasswordInput id="confirm-new-password" label="Confirm new password" name="confirmPassword" autoComplete="new-password" minLength="8" required />
            <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Updating...' : 'Change password'}</button>
          </form>
        </section>
      </main>
    </div>
  )
}

export default ChangePassword
