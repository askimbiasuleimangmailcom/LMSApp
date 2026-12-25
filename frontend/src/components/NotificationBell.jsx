import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../services/api.js'
import { useAuth } from '../context/useAuth.js'
import { useAppearance } from '../context/useAppearance.js'

const errorMessage = (error) => error.response?.data?.message || 'Unable to load announcements'

function NotificationBell() {
  const { isAuthenticated, user, can } = useAuth()
  const { branding } = useAppearance()
  const [open, setOpen] = useState(false)
  const [announcements, setAnnouncements] = useState([])
  const [error, setError] = useState('')

  const loadAnnouncements = useCallback(async () => {
    try {
      const { data } = await api.get('/announcements', { params: { limit: 50 } })
      setAnnouncements(data.announcements)
      setError('')
    } catch (requestError) {
      setError(errorMessage(requestError))
    }
  }, [])

  useEffect(() => {
    if (!isAuthenticated || !can('announcements.read')) return undefined
    let active = true
    api.get('/announcements', { params: { limit: 50 } })
      .then(({ data }) => {
        if (!active) return
        setAnnouncements(data.announcements)
        setError('')
      })
      .catch((requestError) => {
        if (active) setError(errorMessage(requestError))
      })
    return () => { active = false }
  }, [isAuthenticated, user?._id, can])

  const toggleOpen = () => {
    const shouldOpen = !open
    setOpen(shouldOpen)
    if (shouldOpen) loadAnnouncements()
  }

  const markRead = async (announcementId) => {
    try {
      await api.post(`/announcements/${announcementId}/read`)
      setAnnouncements((current) => current.map((item) => (
        item._id === announcementId ? { ...item, read: true } : item
      )))
    } catch (requestError) {
      setError(errorMessage(requestError))
    }
  }

  if (!isAuthenticated || !can('announcements.read')) return null

  const unreadCount = announcements.filter((announcement) => !announcement.read).length

  return (
    <div className="notification-bell-wrap">
      <button
        className="nav-icon-button notification-bell"
        type="button"
        aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
        aria-expanded={open}
        aria-controls="notification-panel"
        title="Notifications"
        onClick={toggleOpen}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M10 21h4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
        {unreadCount > 0 && <span className="notification-count">{unreadCount > 9 ? '9+' : unreadCount}</span>}
      </button>
      {open && (
        <section className="notification-panel" id="notification-panel" aria-label="Recent announcements">
          <div className="notification-panel-heading">
            <div>
              <h2>Notifications</h2>
              <p>{unreadCount ? `${unreadCount} unread announcement${unreadCount === 1 ? '' : 's'}` : 'You’re all caught up'}</p>
            </div>
            <button type="button" className="notification-close" aria-label="Close notifications" onClick={() => setOpen(false)}>×</button>
          </div>
          {error && <p className="notification-error" role="alert">{error}</p>}
          {!error && announcements.length === 0 && <p className="notification-empty">No announcements yet.</p>}
          <div className="notification-list">
            {announcements.slice(0, 8).map((announcement) => (
              <article className={`notification-item${announcement.read ? '' : ' is-unread'}`} key={announcement._id}>
                <div className="notification-item-heading">
                  <strong>{announcement.title}</strong>
                  {!announcement.read && <span className="notification-unread-dot" aria-label="Unread" />}
                </div>
                <p>{announcement.body}</p>
                <small>
                  {announcement.author?.name || `${branding.schoolName || 'LMS'} team`} · {new Date(announcement.createdAt).toLocaleDateString()}
                </small>
                {!announcement.read && (
                  <button className="text-button notification-mark-read" type="button" onClick={() => markRead(announcement._id)}>
                    Mark as read
                  </button>
                )}
              </article>
            ))}
          </div>
          <Link className="notification-view-all" to="/announcements" onClick={() => setOpen(false)}>
            View all announcements
          </Link>
        </section>
      )}
    </div>
  )
}

export default NotificationBell
