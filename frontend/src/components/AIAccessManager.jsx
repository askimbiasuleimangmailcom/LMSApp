import { useCallback, useEffect, useState } from 'react'
import api from '../services/api.js'

const permissionLabels = {
  'ai.generate': 'Enable AI for this account',
  'ai.feature.tutor': 'AI course tutor',
  'ai.feature.quiz': 'AI practice quizzes',
  'ai.feature.summary': 'AI lesson summaries',
  'ai.feature.recommendations': 'AI course recommendations',
  'ai.feature.instructor_draft': 'AI instructor drafts',
  'ai.feature.timetable_draft': 'AI timetable drafts',
  'ai.feature.admin_assistant': 'AI admin assistant',
}
const errorMessage = (error, fallback) => error.response?.data?.message || fallback

function AIAccessManager() {
  const [search, setSearch] = useState('')
  const [users, setUsers] = useState([])
  const [selectedId, setSelectedId] = useState('')
  const [settings, setSettings] = useState(null)
  const [draft, setDraft] = useState({})
  const [loadingUsers, setLoadingUsers] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const loadUsers = useCallback(async (term = '') => {
    setLoadingUsers(true)
    setError('')
    try {
      const { data } = await api.get('/ai/controls/users', { params: { search: term } })
      setUsers(data.users)
      setSelectedId('')
      setSettings(null)
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to load manageable accounts'))
    } finally {
      setLoadingUsers(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    api.get('/ai/controls/users')
      .then(({ data }) => {
        if (!active) return
        setUsers(data.users)
        setSelectedId('')
        setSettings(null)
      })
      .catch((requestError) => {
        if (active) setError(errorMessage(requestError, 'Unable to load manageable accounts'))
      })
      .finally(() => {
        if (active) setLoadingUsers(false)
      })
    return () => {
      active = false
    }
  }, [])

  const selectUser = async (userId) => {
    setSelectedId(userId)
    setSettings(null)
    setDraft({})
    setNotice('')
    setError('')
    if (!userId) return
    try {
      const { data } = await api.get(`/ai/controls/users/${userId}`)
      setSettings(data)
      setDraft(data.permissions)
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to load AI access settings'))
    }
  }

  const save = async (event) => {
    event.preventDefault()
    if (!settings) return
    const changed = Object.fromEntries(
      Object.entries(draft).filter(([key, value]) => value !== settings.permissions[key])
    )
    if (!Object.keys(changed).length) {
      setNotice('No AI access changes to save.')
      return
    }
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const { data } = await api.patch(`/ai/controls/users/${settings.user._id}`, {
        permissions: changed,
      })
      setSettings(data)
      setDraft(data.permissions)
      setNotice(`AI access updated for ${data.user.email}.`)
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to save AI access settings'))
    } finally {
      setSaving(false)
    }
  }

  const restoreRoleDefaults = async () => {
    if (!settings) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const { data } = await api.patch(`/ai/controls/users/${settings.user._id}`, {
        permissions: Object.fromEntries(Object.keys(draft).map((key) => [key, null])),
      })
      setSettings(data)
      setDraft(data.permissions)
      setNotice(`AI settings now inherit the ${settings.user.role} role defaults.`)
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to restore role defaults'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="card permission-panel">
      <div className="users-panel-heading">
        <div>
          <h2>AI access for accounts below you</h2>
          <p>Disable AI entirely or choose which role-appropriate AI tasks an account can use. Super Admin role restrictions cannot be overridden here.</p>
        </div>
      </div>
      {error && <p className="alert" role="alert">{error}</p>}
      {notice && <p className="admin-notice" role="status">{notice}</p>}
      <form className="account-search-form" onSubmit={(event) => { event.preventDefault(); void loadUsers(search.trim()) }}>
        <label className="field" htmlFor="ai-access-search">
          <span>Search manageable accounts</span>
          <input id="ai-access-search" className="input" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name or email" />
        </label>
        <button className="btn btn-secondary" type="submit" disabled={loadingUsers}>
          {loadingUsers ? 'Searching…' : 'Search accounts'}
        </button>
      </form>
      <div className="field">
        <label htmlFor="ai-access-user">Account</label>
        <select id="ai-access-user" className="select" value={selectedId} disabled={loadingUsers} onChange={(event) => void selectUser(event.target.value)}>
          <option value="">Select an account</option>
          {users.map((user) => (
            <option key={user._id} value={user._id}>{user.name} · {user.email}</option>
          ))}
        </select>
      </div>
      {!loadingUsers && users.length === 0 && <p className="muted">No accounts are available within your control scope.</p>}
      {settings && (
        <form className="permission-editor" onSubmit={save}>
          <h3>{settings.user.name} · {settings.user.role}</h3>
          <div className="permission-groups">
            {Object.entries(settings.permissions).map(([key, enabled]) => {
              const roleAllows = settings.roleDefaults[key] === true
              return (
                <label className="permission-item" key={key}>
                  <input
                    type="checkbox"
                    checked={draft[key] === true}
                    disabled={saving || (!roleAllows && draft[key] !== true)}
                    onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.checked }))}
                  />
                  <span>{permissionLabels[key] || key}</span>
                  {!roleAllows && <small>Disabled by Super Admin</small>}
                  {enabled && key === 'ai.generate' && <small>AI is enabled for this account</small>}
                </label>
              )
            })}
          </div>
          <div className="form-actions">
            <button className="btn btn-secondary" type="button" disabled={saving} onClick={() => void restoreRoleDefaults()}>
              Restore role defaults
            </button>
            <button className="btn btn-primary" type="submit" disabled={saving}>
              {saving ? 'Saving…' : 'Save AI settings'}
            </button>
          </div>
        </form>
      )}
    </section>
  )
}

export default AIAccessManager
