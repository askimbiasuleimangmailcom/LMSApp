import { useEffect, useMemo, useState } from 'react'
import api from '../services/api.js'

const configurableRoles = ['student', 'instructor', 'admin']
const roleLabel = (role) => role === 'admin' ? 'Sub Admin' : role
const errorMessage = (error, fallback) => error.response?.data?.message || fallback

const groupPermissions = (catalog, role) => {
  const grouped = new Map()
  catalog.filter((permission) => permission.roles.includes(role)).forEach((permission) => {
    if (!grouped.has(permission.category)) grouped.set(permission.category, [])
    grouped.get(permission.category).push(permission)
  })
  return [...grouped.entries()]
}

function PermissionGroups({ groups, values, onChange }) {
  return groups.map(([category, permissions]) => (
    <fieldset className="permission-group" key={category}>
      <legend>{category}</legend>
      {permissions.map((permission) => (
        <label className="permission-item" key={permission.key}>
          <input
            type="checkbox"
            checked={values[permission.key] === true}
            onChange={(event) => onChange(permission.key, event.target.checked)}
          />
          <span>{permission.label}</span>
        </label>
      ))}
    </fieldset>
  ))
}

function AdminPermissionsPanel() {
  const [settings, setSettings] = useState(null)
  const [role, setRole] = useState('student')
  const [roleDraft, setRoleDraft] = useState({})
  const [search, setSearch] = useState('')
  const [accounts, setAccounts] = useState([])
  const [selectedAccount, setSelectedAccount] = useState('')
  const [accountSettings, setAccountSettings] = useState(null)
  const [accountOverrides, setAccountOverrides] = useState({})
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [searching, setSearching] = useState(false)
  const [savingRole, setSavingRole] = useState(false)
  const [savingAccount, setSavingAccount] = useState(false)

  useEffect(() => {
    let active = true
    api.get('/admin/permissions')
      .then(({ data }) => {
        if (!active) return
        setSettings(data)
        setRoleDraft(data.roles.student)
      })
      .catch((requestError) => {
        if (active) setError(errorMessage(requestError, 'Unable to load permission settings'))
      })
    return () => { active = false }
  }, [])

  const roleGroups = useMemo(
    () => groupPermissions(settings?.catalog || [], role),
    [settings, role],
  )
  const accountGroups = useMemo(
    () => groupPermissions(settings?.catalog || [], accountSettings?.user.role || ''),
    [settings, accountSettings],
  )

  const changeRole = (nextRole) => {
    setRole(nextRole)
    setRoleDraft(settings.roles[nextRole])
    setNotice('')
  }

  const updateRoleDraft = (key, allowed) => {
    setRoleDraft((current) => ({ ...current, [key]: allowed }))
    setNotice('')
  }

  const toggleRoleGroup = (permissions, allowed) => {
    setRoleDraft((current) => ({
      ...current,
      ...Object.fromEntries(permissions.map(({ key }) => [key, allowed])),
    }))
    setNotice('')
  }

  const restoreRoleDefaults = () => {
    setRoleDraft(Object.fromEntries(
      settings.catalog
        .filter((permission) => permission.roles.includes(role))
        .map(({ key, defaultAllowed }) => [key, defaultAllowed !== false])
    ))
    setNotice('')
  }

  const saveRoleSettings = async (event) => {
    event.preventDefault()
    setSavingRole(true)
    setError('')
    setNotice('')
    try {
      const { data } = await api.patch(`/admin/permissions/roles/${role}`, {
        permissions: Object.fromEntries(
          settings.catalog
            .filter((permission) => permission.roles.includes(role))
            .map(({ key }) => [key, roleDraft[key]])
        ),
      })
      setSettings((current) => ({
        ...current,
        roles: { ...current.roles, [role]: data.permissions },
      }))
      setRoleDraft(data.permissions)
      setNotice(`${roleLabel(role)} permissions saved. API access updates immediately; affected users may reload to refresh visible actions.`)
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to save role permissions'))
    } finally {
      setSavingRole(false)
    }
  }

  const searchAccounts = async (event) => {
    event.preventDefault()
    setSearching(true)
    setError('')
    setAccountSettings(null)
    setSelectedAccount('')
    try {
      const { data } = await api.get('/admin/users', {
        params: { search: search.trim(), limit: 25 },
      })
      setAccounts(data.users.filter((user) => user.role !== 'superadmin'))
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to search accounts'))
    } finally {
      setSearching(false)
    }
  }

  const selectAccount = async (event) => {
    const userId = event.target.value
    setSelectedAccount(userId)
    setAccountSettings(null)
    setAccountOverrides({})
    setNotice('')
    if (!userId) return

    setError('')
    try {
      const { data } = await api.get(`/admin/users/${userId}/permissions`)
      setAccountSettings(data)
      setAccountOverrides(data.overrides)
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to load account permissions'))
    }
  }

  const saveAccountSettings = async (event) => {
    event.preventDefault()
    if (!accountSettings) return
    setSavingAccount(true)
    setError('')
    setNotice('')
    const overrides = Object.fromEntries(
      accountGroups.flatMap(([, permissions]) => permissions.map(({ key }) => [
        key,
        accountOverrides[key] === undefined ? null : accountOverrides[key],
      ]))
    )
    try {
      const { data } = await api.patch(`/admin/users/${accountSettings.user._id}/permissions`, {
        overrides,
      })
      setAccountOverrides(data.overrides)
      setAccountSettings((current) => ({ ...current, ...data }))
      setNotice(`Personal permission overrides saved for ${accountSettings.user.email}. API access updates immediately; the account may reload to refresh visible actions.`)
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to save account permissions'))
    } finally {
      setSavingAccount(false)
    }
  }

  const changeAccountOverride = (key, value) => {
    setAccountOverrides((current) => {
      const next = { ...current }
      if (value === 'inherit') delete next[key]
      else next[key] = value === 'allow'
      return next
    })
    setNotice('')
  }

  if (!settings && !error) return <div className="empty-state">Loading permission settings...</div>

  return (
    <section className="card permission-panel">
      <div className="users-panel-heading">
        <div>
          <h2>Role and account permissions</h2>
          <p>Super Admins always retain every permission. Role defaults and individual overrides control student, instructor, and Sub Admin access; individual grants stay within that account’s role.</p>
        </div>
      </div>
      {error && <p className="alert" role="alert">{error}</p>}
      {notice && <p className="admin-notice" role="status">{notice}</p>}

      {settings && (
        <>
          <form className="permission-editor" onSubmit={saveRoleSettings}>
            <div className="field">
              <label htmlFor="permission-role">Role defaults</label>
              <select id="permission-role" className="select" value={role} onChange={(event) => changeRole(event.target.value)}>
                {configurableRoles.map((item) => <option value={item} key={item}>{roleLabel(item)}</option>)}
              </select>
            </div>
            <p className="muted">Role defaults apply unless a Super Admin sets an account-specific override.</p>
            <div className="permission-groups">
              {roleGroups.map(([category, permissions]) => {
                const allEnabled = permissions.every(({ key }) => roleDraft[key] === true)
                return (
                  <section className="permission-category" key={category}>
                    <div className="permission-category-heading">
                      <h3>{category}</h3>
                      <button className="text-button" type="button" onClick={() => toggleRoleGroup(permissions, !allEnabled)}>
                        {allEnabled ? 'Disable all' : 'Enable all'}
                      </button>
                    </div>
                    <PermissionGroups groups={[[category, permissions]]} values={roleDraft} onChange={updateRoleDraft} />
                  </section>
                )
              })}
            </div>
            <div className="form-actions">
              <button className="btn btn-secondary" type="button" onClick={restoreRoleDefaults}>Restore role defaults</button>
              <button className="btn btn-primary" type="submit" disabled={savingRole}>
                {savingRole ? 'Saving...' : `Save ${roleLabel(role)} defaults`}
              </button>
            </div>
          </form>

          <section className="account-permission-editor">
            <div>
              <h3>Individual account overrides</h3>
              <p className="muted">Choose “Inherit role default” to remove a personal override. Overrides apply only to capabilities already available to that account’s role.</p>
            </div>
            <form className="account-search-form" onSubmit={searchAccounts}>
              <label className="field" htmlFor="permission-user-search">
                <span>Find a student, instructor, or Sub Admin</span>
                <input id="permission-user-search" className="input" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name or email" />
              </label>
              <button className="btn btn-secondary" type="submit" disabled={searching || !search.trim()}>
                {searching ? 'Searching...' : 'Search accounts'}
              </button>
            </form>
            {accounts.length > 0 && (
              <label className="field">
                <span>Select account</span>
                <select className="select" value={selectedAccount} onChange={selectAccount}>
                  <option value="">Choose an account</option>
                  {accounts.map((user) => (
                    <option value={user._id} key={user._id}>{user.name} · {user.email} · {roleLabel(user.role)}</option>
                  ))}
                </select>
              </label>
            )}
            {accountSettings && (
              <form className="permission-editor" onSubmit={saveAccountSettings}>
                <p className="permission-account-summary">
                  Overrides for <strong>{accountSettings.user.name}</strong> ({roleLabel(accountSettings.user.role)}).
                </p>
                <div className="permission-groups">
                  {accountGroups.map(([category, permissions]) => {
                    return (
                      <section className="permission-category" key={category}>
                        <div className="permission-category-heading">
                          <h3>{category}</h3>
                          <div>
                            <button className="text-button" type="button" onClick={() => {
                              setAccountOverrides((current) => ({
                                ...current,
                                ...Object.fromEntries(permissions.map(({ key }) => [key, true])),
                              }))
                              setNotice('')
                            }}>Allow all</button>
                            {' · '}
                            <button className="text-button" type="button" onClick={() => {
                              setAccountOverrides((current) => ({
                                ...current,
                                ...Object.fromEntries(permissions.map(({ key }) => [key, false])),
                              }))
                              setNotice('')
                            }}>Deny all</button>
                          </div>
                        </div>
                        <fieldset className="permission-group">
                          {permissions.map((permission) => (
                            <label className="permission-override-item" key={permission.key}>
                              <span>{permission.label}</span>
                              <select
                                className="select"
                                aria-label={`${permission.label} override`}
                                value={accountOverrides[permission.key] === undefined
                                  ? 'inherit'
                                  : accountOverrides[permission.key] ? 'allow' : 'deny'}
                                onChange={(event) => changeAccountOverride(permission.key, event.target.value)}
                              >
                                <option value="inherit">Inherit role default</option>
                                <option value="allow">Allow for this account</option>
                                <option value="deny">Deny for this account</option>
                              </select>
                            </label>
                          ))}
                        </fieldset>
                      </section>
                    )
                  })}
                </div>
                <button className="btn btn-primary" type="submit" disabled={savingAccount}>
                  {savingAccount ? 'Saving...' : 'Save account overrides'}
                </button>
              </form>
            )}
          </section>
        </>
      )}
    </section>
  )
}

export default AdminPermissionsPanel
