import { useCallback, useEffect, useState } from 'react'
import Navbar from '../components/Navbar.jsx'
import { useAuth } from '../context/useAuth.js'
import api from '../services/api.js'
import { confirmAction } from '../services/actionFeedback.js'
import { useAppearance } from '../context/useAppearance.js'

const audienceOptions = [
  ['all', 'Everyone', 'announcements.audience.all'],
  ['students', 'Students', 'announcements.audience.students'],
  ['instructors', 'Instructors', 'announcements.audience.instructors'],
  ['admins', 'Sub Admins', 'announcements.audience.admins'],
]

const errorMessage = (error, fallback) => error.response?.data?.message || fallback

const audienceLabel = (audiences) => audiences.includes('all')
  ? 'Everyone'
  : audiences.map((audience) => (
    audienceOptions.find(([value]) => value === audience)?.[1] || audience
  )).join(', ')

function Announcements() {
  const { user, can } = useAuth()
  const { branding } = useAppearance()
  const [announcements, setAnnouncements] = useState([])
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [audiences, setAudiences] = useState(['all'])
  const [editingId, setEditingId] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const canPublish = can('announcements.create')
  const availableAudiences = audienceOptions.filter(([, , permission]) => can(permission))
  const defaultAudiences = can('announcements.audience.all') ? ['all'] : []

  const loadAnnouncements = useCallback(async () => {
    try {
      const { data } = await api.get('/announcements', { params: { limit: 50 } })
      setAnnouncements(data.announcements)
      setError('')
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to load announcements'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    api.get('/announcements', { params: { limit: 50 } })
      .then(({ data }) => {
        if (!active) return
        setAnnouncements(data.announcements)
        setError('')
      })
      .catch((requestError) => {
        if (active) setError(errorMessage(requestError, 'Unable to load announcements'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [user?._id])

  const resetForm = () => {
    setTitle('')
    setBody('')
    setAudiences(defaultAudiences)
    setEditingId('')
  }

  const updateAudience = (audience, checked) => {
    setAudiences((current) => {
      if (audience === 'all') return checked ? ['all'] : []
      const selected = current.filter((value) => value !== 'all')
      return checked
        ? [...new Set([...selected, audience])]
        : selected.filter((value) => value !== audience)
    })
  }

  const submitAnnouncement = async (event) => {
    event.preventDefault()
    setSaving(true)
    setError('')
    setNotice('')
    const payload = { title, body, audiences }
    try {
      if (editingId) {
        await api.patch(`/announcements/${editingId}`, payload)
        setNotice('Announcement updated.')
      } else {
        await api.post('/announcements', payload)
        setNotice('Announcement published.')
      }
      resetForm()
      await loadAnnouncements()
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to save announcement'))
    } finally {
      setSaving(false)
    }
  }

  const editAnnouncement = (announcement) => {
    setEditingId(announcement._id)
    setTitle(announcement.title)
    setBody(announcement.body)
    setAudiences(announcement.audiences.filter((audience) => (
      availableAudiences.some(([value]) => value === audience)
    )))
    setError('')
    setNotice('')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const deleteAnnouncement = async (announcement) => {
    if (!await confirmAction(`Delete “${announcement.title}”?`, { confirmLabel: 'Delete', destructive: true })) return
    setError('')
    setNotice('')
    try {
      await api.delete(`/announcements/${announcement._id}`)
      setAnnouncements((current) => current.filter((item) => item._id !== announcement._id))
      if (editingId === announcement._id) resetForm()
      setNotice('Announcement deleted.')
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to delete announcement'))
    }
  }

  const markRead = async (announcementId) => {
    setError('')
    try {
      await api.post(`/announcements/${announcementId}/read`)
      setAnnouncements((current) => current.map((item) => (
        item._id === announcementId ? { ...item, read: true } : item
      )))
    } catch (requestError) {
      setError(errorMessage(requestError, 'Unable to update announcement status'))
    }
  }

  return (
    <div className="site-shell">
      <Navbar />
      <main className="page announcements-page">
        <div className="container">
          <div className="page-header">
            <div>
              <p className="eyebrow">Updates</p>
              <h1 className="page-title">Announcements</h1>
              <p className="page-subtitle">Important updates for your learning community.</p>
            </div>
          </div>
          {error && <p className="alert" role="alert">{error}</p>}
          {notice && <p className="announcement-notice" role="status">{notice}</p>}

          {canPublish && (
            <form className="card announcement-form" onSubmit={submitAnnouncement}>
              <div>
                <h2>{editingId ? 'Edit announcement' : 'Publish an announcement'}</h2>
                <p className="muted">Students can receive announcements but cannot publish them.</p>
              </div>
              <label className="field">
                <span>Title</span>
                <input className="input" type="text" maxLength={120} required value={title} onChange={(event) => setTitle(event.target.value)} />
              </label>
              <label className="field">
                <span>Message</span>
                <textarea className="textarea announcement-message" maxLength={5000} required value={body} onChange={(event) => setBody(event.target.value)} />
              </label>
              <fieldset className="announcement-audiences">
                <legend>Audience</legend>
                {availableAudiences.map(([value, label]) => (
                  <label className="announcement-audience-option" key={value}>
                    <input
                      type="checkbox"
                      checked={audiences.includes(value)}
                      onChange={(event) => updateAudience(value, event.target.checked)}
                    />
                    <span>{label}</span>
                  </label>
                ))}
                {availableAudiences.length === 0 && <p className="muted">No announcement audiences are enabled for your account.</p>}
              </fieldset>
              <div className="announcement-form-actions">
                {editingId && <button className="btn btn-secondary" type="button" onClick={resetForm}>Cancel editing</button>}
                <button className="btn btn-primary" type="submit" disabled={saving || !audiences.length || !availableAudiences.length}>
                  {saving ? 'Saving...' : editingId ? 'Save changes' : 'Publish announcement'}
                </button>
              </div>
            </form>
          )}

          <section className="announcement-feed" aria-label="Announcement feed">
            <h2>Latest announcements</h2>
            {loading && <div className="empty-state">Loading announcements...</div>}
            {!loading && announcements.length === 0 && (
              <div className="empty-state"><p>No announcements have been published yet.</p></div>
            )}
            {!loading && announcements.map((announcement) => (
              <article className={`card announcement-card${announcement.read ? '' : ' is-unread'}`} key={announcement._id}>
                <div className="announcement-card-heading">
                  <div>
                    <p className="eyebrow">{audienceLabel(announcement.audiences)}</p>
                    <h3>{announcement.title}</h3>
                  </div>
                  {!announcement.read && <span className="announcement-new">New</span>}
                </div>
                <p className="announcement-body">{announcement.body}</p>
                <div className="announcement-meta">
                  <span>{announcement.author?.name || `${branding.schoolName || 'LMS'} team`}{announcement.author?.role ? ` · ${announcement.author.role}` : ''}</span>
                  <time dateTime={announcement.createdAt}>{new Date(announcement.createdAt).toLocaleString()}</time>
                </div>
                <div className="announcement-card-actions">
                  {!announcement.read && (
                    <button className="text-button" type="button" onClick={() => markRead(announcement._id)}>Mark as read</button>
                  )}
                  {announcement.canEdit && (
                    <>
                      <button className="text-button" type="button" onClick={() => editAnnouncement(announcement)}>Edit</button>
                      <button className="text-button announcement-delete" type="button" onClick={() => deleteAnnouncement(announcement)}>Delete</button>
                    </>
                  )}
                </div>
              </article>
            ))}
          </section>
        </div>
      </main>
    </div>
  )
}

export default Announcements
