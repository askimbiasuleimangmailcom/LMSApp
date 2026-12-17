import { useEffect, useRef, useState } from 'react'
import api from '../services/api.js'
import { getUploadedAssetUrl } from '../utils/profile.js'
import { useAppearance } from '../context/useAppearance.js'

const errorMessage = (error, fallback) => error.response?.data?.message || fallback

function BrandingSettingsPanel() {
  const { branding, brandingError, refreshBranding } = useAppearance()
  const [globalColor, setGlobalColor] = useState('#3558c9')
  const [globalBackgroundColor, setGlobalBackgroundColor] = useState('')
  const [globalTextColor, setGlobalTextColor] = useState('')
  const [logoUrl, setLogoUrl] = useState('')
  const [accounts, setAccounts] = useState([])
  const [search, setSearch] = useState('')
  const [selectedAccount, setSelectedAccount] = useState('')
  const [accountColor, setAccountColor] = useState('')
  const [accountBackgroundColor, setAccountBackgroundColor] = useState('')
  const [accountTextColor, setAccountTextColor] = useState('')
  const [logoFile, setLogoFile] = useState(null)
  const logoInput = useRef(null)
  const [loading, setLoading] = useState(true)
  const [savingColor, setSavingColor] = useState(false)
  const [savingAccount, setSavingAccount] = useState(false)
  const [savingLogo, setSavingLogo] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    Promise.all([
      api.get('/branding'),
      api.get('/admin/users', { params: { page: 1, limit: 100 } }),
    ])
      .then(([brandingResponse, usersResponse]) => {
        if (!active) return
        setGlobalColor(brandingResponse.data.primaryColor || '#3558c9')
        setGlobalBackgroundColor(brandingResponse.data.backgroundColor || '')
        setGlobalTextColor(brandingResponse.data.textColor || '')
        setLogoUrl(brandingResponse.data.logoUrl || '')
        setAccounts(usersResponse.data.users)
        setError('')
      })
      .catch((requestError) => {
        if (active) setError(errorMessage(requestError, 'Unable to load branding settings'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!selectedAccount) return undefined

    let active = true
    api.get(`/branding/accounts/${selectedAccount}`)
      .then(({ data }) => {
        if (active) {
          setAccountColor(data.brandColor || '')
          setAccountBackgroundColor(data.backgroundColor || '')
          setAccountTextColor(data.textColor || '')
          setError('')
        }
      })
      .catch((requestError) => {
        if (active) setError(errorMessage(requestError, 'Unable to load this account’s color'))
      })
    return () => { active = false }
  }, [selectedAccount])

  const searchAccounts = async () => {
    setError('')
    try {
      const { data } = await api.get('/admin/users', {
        params: { page: 1, limit: 100, search: search.trim() },
      })
      setAccounts(data.users)
      setNotice(`${data.users.length} account(s) found${data.pagination.total > data.users.length ? `; refine the search to find others` : ''}.`)
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to search accounts'))
    }
  }

  const saveGlobalAppearance = async (event) => {
    event.preventDefault()
    setSavingColor(true)
    setError('')
    setNotice('')
    try {
      const { data } = await api.patch('/branding', {
        primaryColor: globalColor,
        backgroundColor: globalBackgroundColor || null,
        textColor: globalTextColor || null,
      })
      setGlobalColor(data.primaryColor)
      setGlobalBackgroundColor(data.backgroundColor || '')
      setGlobalTextColor(data.textColor || '')
      await refreshBranding()
      setNotice('Application colors updated.')
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to update application colors'))
    } finally {
      setSavingColor(false)
    }
  }

  const saveAccountAppearance = async (event) => {
    event.preventDefault()
    if (!selectedAccount) return
    setSavingAccount(true)
    setError('')
    setNotice('')
    try {
      const { data } = await api.patch(`/branding/accounts/${selectedAccount}`, {
        brandColor: accountColor || null,
        backgroundColor: accountBackgroundColor || null,
        textColor: accountTextColor || null,
      })
      setAccountColor(data.brandColor || '')
      setAccountBackgroundColor(data.backgroundColor || '')
      setAccountTextColor(data.textColor || '')
      await refreshBranding()
      setNotice(
        data.brandColor || data.backgroundColor || data.textColor
          ? 'Account appearance updated.'
          : 'Account now follows the application appearance.',
      )
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to update the account appearance'))
    } finally {
      setSavingAccount(false)
    }
  }

  const uploadLogo = async (event) => {
    event.preventDefault()
    if (!logoFile) {
      setError('Choose a JPG, PNG, or WEBP logo first.')
      return
    }
    const formData = new FormData()
    formData.append('logo', logoFile)
    setSavingLogo(true)
    setError('')
    setNotice('')
    try {
      const { data } = await api.post('/branding/logo', formData)
      setLogoUrl(data.logoUrl)
      setLogoFile(null)
      if (logoInput.current) logoInput.current.value = ''
      await refreshBranding()
      setNotice(data.warning || 'Application logo updated.')
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to upload the application logo'))
    } finally {
      setSavingLogo(false)
    }
  }

  const resetLogo = async () => {
    setSavingLogo(true)
    setError('')
    setNotice('')
    try {
      const { data } = await api.delete('/branding/logo')
      setLogoUrl(data.logoUrl)
      await refreshBranding()
      setNotice(data.warning || 'The default LMSApp logo is active.')
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to restore the default logo'))
    } finally {
      setSavingLogo(false)
    }
  }

  if (loading) return <div className="empty-state">Loading branding settings...</div>

  return (
    <section className="branding-settings" aria-label="Application branding">
      {error && <p className="alert" role="alert">{error}</p>}
      {notice && <p className="branding-notice" role="status">{notice}</p>}
      {brandingError && <p className="admin-permission-note" role="status">{brandingError}</p>}

      <form className="card branding-settings-card" onSubmit={saveGlobalAppearance}>
        <div className="users-panel-heading">
          <div>
            <h2>Application-wide appearance</h2>
            <p>These colors apply to every account unless an account has its own appearance overrides.</p>
          </div>
        </div>
        <label className="branding-color-field">
          <span>Primary application color</span>
          <input
            type="color"
            aria-label="Application-wide primary color"
            value={globalColor}
            onChange={(event) => setGlobalColor(event.target.value)}
          />
          <code>{globalColor}</code>
        </label>
        <label className="branding-color-field">
          <span>Application background color</span>
          <input
            type="color"
            aria-label="Application background color"
            value={globalBackgroundColor || '#f6f8fc'}
            onChange={(event) => setGlobalBackgroundColor(event.target.value)}
          />
          <code>{globalBackgroundColor || 'Using theme default'}</code>
        </label>
        <label className="branding-color-field">
          <span>Application text color</span>
          <input
            type="color"
            aria-label="Application text color"
            value={globalTextColor || '#172033'}
            onChange={(event) => setGlobalTextColor(event.target.value)}
          />
          <code>{globalTextColor || 'Using theme default'}</code>
        </label>
        <div className="branding-actions">
          <button className="btn btn-primary" type="submit" disabled={savingColor}>
            {savingColor ? 'Saving...' : 'Save application appearance'}
          </button>
          {(globalBackgroundColor || globalTextColor) && (
            <button
              className="btn btn-secondary"
              type="button"
              disabled={savingColor}
              onClick={() => {
                setGlobalBackgroundColor('')
                setGlobalTextColor('')
              }}
            >
              Use theme defaults
            </button>
          )}
        </div>
      </form>

      <form className="card branding-settings-card" onSubmit={uploadLogo}>
        <div className="users-panel-heading">
          <div>
            <h2>Application logo</h2>
            <p>Upload a JPG, PNG, or WEBP image up to 5 MB. It will appear on sign-in and registration screens.</p>
          </div>
        </div>
        <div className="branding-logo-preview">
          <img
            src={getUploadedAssetUrl(logoUrl) || '/Icons.png'}
            alt="Current application logo"
          />
          <span>{logoUrl ? 'Current custom logo' : 'Default LMSApp logo'}</span>
        </div>
        <label className="field">
          <span>Choose a new logo</span>
          <input
            className="input branding-file-input"
            type="file"
            ref={logoInput}
            accept="image/jpeg,image/png,image/webp"
            onChange={(event) => setLogoFile(event.target.files?.[0] || null)}
          />
        </label>
        <div className="branding-actions">
          <button className="btn btn-primary" type="submit" disabled={savingLogo}>
            {savingLogo ? 'Uploading...' : 'Upload logo'}
          </button>
          {logoUrl && (
            <button className="btn btn-secondary" type="button" disabled={savingLogo} onClick={resetLogo}>
              Restore default logo
            </button>
          )}
        </div>
      </form>

      <form className="card branding-settings-card" onSubmit={saveAccountAppearance}>
        <div className="users-panel-heading">
          <div>
            <h2>Individual account appearance</h2>
            <p>Choose an account to apply colors just for that person, or clear overrides to follow the application appearance.</p>
          </div>
        </div>
        <div className="branding-account-search">
          <label className="field">
            <span>Find accounts by name or email</span>
            <input
              className="input"
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search accounts"
            />
          </label>
          <button className="btn btn-secondary" type="button" onClick={searchAccounts}>Search</button>
        </div>
        <label className="field">
          <span>Account</span>
          <select
            className="select"
            value={selectedAccount}
            onChange={(event) => {
              setAccountColor('')
              setAccountBackgroundColor('')
              setAccountTextColor('')
              setSelectedAccount(event.target.value)
            }}
          >
            <option value="">Select an account</option>
            {accounts.map((account) => (
              <option value={account._id} key={account._id}>
                {account.name} · {account.email} · {account.role}
              </option>
            ))}
          </select>
        </label>
        <label className="branding-color-field">
          <span>Account color</span>
          <input
            type="color"
            aria-label="Individual account color"
            value={accountColor || globalColor}
            disabled={!selectedAccount}
            onChange={(event) => setAccountColor(event.target.value)}
          />
          <code>{accountColor || 'Using application color'}</code>
        </label>
        <label className="branding-color-field">
          <span>Account background color</span>
          <input
            type="color"
            aria-label="Individual account background color"
            value={accountBackgroundColor || globalBackgroundColor || '#f6f8fc'}
            disabled={!selectedAccount}
            onChange={(event) => setAccountBackgroundColor(event.target.value)}
          />
          <code>{accountBackgroundColor || 'Using application appearance'}</code>
        </label>
        <label className="branding-color-field">
          <span>Account text color</span>
          <input
            type="color"
            aria-label="Individual account text color"
            value={accountTextColor || globalTextColor || '#172033'}
            disabled={!selectedAccount}
            onChange={(event) => setAccountTextColor(event.target.value)}
          />
          <code>{accountTextColor || 'Using application appearance'}</code>
        </label>
        <div className="branding-actions">
          <button className="btn btn-primary" type="submit" disabled={!selectedAccount || savingAccount}>
            {savingAccount ? 'Saving...' : accountColor || accountBackgroundColor || accountTextColor ? 'Save account appearance' : 'Use application appearance'}
          </button>
          {(accountColor || accountBackgroundColor || accountTextColor) && (
            <button
              className="btn btn-secondary"
              type="button"
              disabled={!selectedAccount || savingAccount}
              onClick={() => {
                setAccountColor('')
                setAccountBackgroundColor('')
                setAccountTextColor('')
              }}
            >
              Clear account overrides
            </button>
          )}
        </div>
      </form>
      <span className="sr-only" aria-live="polite">
        Current account appearance: {branding.accountColor || branding.accountBackgroundColor || branding.accountTextColor ? 'custom overrides' : 'application-wide settings'}
      </span>
    </section>
  )
}

export default BrandingSettingsPanel
