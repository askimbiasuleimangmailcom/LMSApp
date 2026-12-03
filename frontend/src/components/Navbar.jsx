import { useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { useAuth } from '../context/useAuth.js'
import UserAvatar from './UserAvatar.jsx'

const workspaceLinks = [
  ['assignments', 'Assignments'],
  ['discussions', 'Group discussion'],
  ['schedule', 'Schedule'],
  ['grades', 'Grades'],
  ['resources', 'Resources'],
]

function Navbar() {
  const { isAuthenticated, user, logout } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const closeMenu = () => setMenuOpen(false)
  const navLinkClass = ({ isActive }) => `nav-link${isActive ? ' nav-link-active' : ''}`

  return (
    <nav className="navbar">
      <div className="nav-inner">
        <Link className="brand" to="/" aria-label="LMS home" onClick={closeMenu}>
          <img className="brand-mark" src="/Icons.png" alt="" />
          LMS
        </Link>
        <button
          className="nav-menu-toggle"
          type="button"
          aria-expanded={menuOpen}
          aria-controls="primary-navigation"
          onClick={() => setMenuOpen((open) => !open)}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            {menuOpen
              ? <path d="m6 6 12 12M18 6 6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              : <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />}
          </svg>
          <span>{menuOpen ? 'Close' : 'Menu'}</span>
        </button>
        <div id="primary-navigation" className={`nav-links ${menuOpen ? 'nav-links-open' : ''}`} aria-label="Primary navigation">
        {(!isAuthenticated || user?.role === 'student') && (
          <NavLink className={navLinkClass} to="/courses" onClick={closeMenu}>Courses</NavLink>
        )}
        {user?.role === 'student' && (
          <NavLink className={navLinkClass} to="/courses/cart" onClick={closeMenu}>Course cart</NavLink>
        )}
        {isAuthenticated ? (
          <>
            <NavLink className={navLinkClass} to="/account/security" onClick={closeMenu}>Security</NavLink>
            <NavLink className={navLinkClass} to="/ai" onClick={closeMenu}>
              {user?.role === 'student' ? 'AI tools' : 'AI assistant'}
            </NavLink>
            <details className="nav-workspace-menu">
              <summary className="nav-link">Workspace</summary>
              <div className="nav-workspace-dropdown">
                {workspaceLinks.map(([section, label]) => (
                  <NavLink
                    className={navLinkClass}
                    to={`/workspace/${section}`}
                    key={section}
                    onClick={closeMenu}
                  >
                    {label}
                  </NavLink>
                ))}
                <NavLink className={navLinkClass} to="/account/password" onClick={closeMenu}>Change password</NavLink>
              </div>
            </details>
            {['admin', 'superadmin'].includes(user?.role)
              ? <>
                <NavLink className={navLinkClass} to="/admin" onClick={closeMenu}>{user.role === 'superadmin' ? 'Super Admin' : 'Sub Admin'}</NavLink>
                <NavLink className={navLinkClass} to="/admin/ai-conversations" onClick={closeMenu}>AI history</NavLink>
              </>
              : user?.role === 'instructor'
                ? <NavLink className={navLinkClass} to="/instructor" onClick={closeMenu}>Dashboard</NavLink>
                : <NavLink className={navLinkClass} to="/dashboard" onClick={closeMenu}>My learning</NavLink>}
            <div className="nav-user">
              <Link
                className="nav-avatar-link"
                to="/account/profile"
                aria-label="View your profile"
                title="View your profile"
                onClick={closeMenu}
              >
                <UserAvatar user={user} />
              </Link>
              <button className="btn btn-ghost nav-user-name" type="button" onClick={() => { closeMenu(); logout() }}>Log out</button>
            </div>
          </>
        ) : (
          <>
            <NavLink className={navLinkClass} to="/login" onClick={closeMenu}>Log in</NavLink>
            <Link className="btn btn-primary" to="/register" onClick={closeMenu}>Get started</Link>
          </>
        )}
        </div>
      </div>
    </nav>
  )
}

export default Navbar
