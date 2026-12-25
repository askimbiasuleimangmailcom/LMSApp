import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/useAuth.js'
import { useAppearance } from '../context/useAppearance.js'
import { getUploadedAssetUrl } from '../utils/profile.js'
import AppSidebar from './AppSidebar.jsx'
import NotificationBell from './NotificationBell.jsx'
import ProfileMenu from './ProfileMenu.jsx'
import ThemeToggle from './ThemeToggle.jsx'

function Navbar() {
  const { isAuthenticated } = useAuth()
  const { branding } = useAppearance()
  const [sidebarOpen, setSidebarOpen] = useState(false)

  return (
    <header className="navbar">
      <div className="nav-inner">
        {isAuthenticated && (
          <button
            className="nav-icon-button nav-sidebar-toggle"
            type="button"
            aria-label={sidebarOpen ? 'Close side panel' : 'Open side panel'}
            aria-expanded={sidebarOpen}
            title={sidebarOpen ? 'Close side panel' : 'Open side panel'}
            onClick={() => setSidebarOpen((open) => !open)}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="3" y="4" width="18" height="16" rx="2" stroke="currentColor" strokeWidth="1.8" />
              <path d="M9 4v16" stroke="currentColor" strokeWidth="1.8" />
            </svg>
          </button>
        )}
        <Link className="brand navbar-brand" to="/" aria-label={`${branding.schoolName || 'LMS'} home`}>
          <img
            className="brand-mark"
            src={getUploadedAssetUrl(branding.logoUrl) || '/Icons.png'}
            alt=""
          />
          <span>{branding.schoolName || 'LMS'}</span>
        </Link>
        <nav className="navbar-links" aria-label="Public navigation">
          <Link className="nav-link" to="/contact">Contact us</Link>
        </nav>
        <div className="nav-quick-actions">
          <NotificationBell />
          <ThemeToggle />
          {isAuthenticated && <ProfileMenu />}
        </div>
      </div>
      <AppSidebar
        open={isAuthenticated && sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />
    </header>
  )
}

export default Navbar
