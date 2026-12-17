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
const workspacePermissions = {
  assignments: 'learning.assignments.read',
  discussions: 'learning.discussions.read',
  schedule: 'learning.schedule.read',
  grades: 'learning.grades.read',
  resources: 'learning.resources.read',
}

function Navbar() {
  const { isAuthenticated, user, logout, can } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const closeMenu = () => setMenuOpen(false)
  const navLinkClass = ({ isActive }) => `nav-link${isActive ? ' nav-link-active' : ''}`
  const visibleWorkspaceLinks = workspaceLinks.filter(([section]) => can(workspacePermissions[section]))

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
        {(!isAuthenticated || (['student', 'superadmin'].includes(user?.role) && can('courses.list'))) && (
          <NavLink className={navLinkClass} to="/courses" onClick={closeMenu}>Courses</NavLink>
        )}
        {can('payments.create') && (
          <NavLink className={navLinkClass} to="/courses/cart" onClick={closeMenu}>Course cart</NavLink>
        )}
        {isAuthenticated ? (
          <>
            {can('account.security.read') && <NavLink className={navLinkClass} to="/account/security" onClick={closeMenu}>Security</NavLink>}
            {can('ai.generate') && <NavLink className={navLinkClass} to="/ai" onClick={closeMenu}>
              {user?.role === 'student' ? 'AI tools' : 'AI assistant'}
            </NavLink>}
            {visibleWorkspaceLinks.length > 0 && <details className="nav-workspace-menu">
              <summary className="nav-link">Workspace</summary>
              <div className="nav-workspace-dropdown">
                {visibleWorkspaceLinks.map(([section, label]) => (
                  <NavLink
                    className={navLinkClass}
                    to={`/workspace/${section}`}
                    key={section}
                    onClick={closeMenu}
                  >
                    {label}
                  </NavLink>
                ))}
                {can('account.password.change') && <NavLink className={navLinkClass} to="/account/password" onClick={closeMenu}>Change password</NavLink>}
              </div>
            </details>}
            {['admin', 'superadmin'].includes(user?.role)
              ? <>
                {(user.role === 'superadmin' || can('admin.metrics.read') || can('admin.users.read')) && <NavLink className={navLinkClass} to="/admin" onClick={closeMenu}>{user.role === 'superadmin' ? 'Super Admin' : 'Sub Admin'}</NavLink>}
                {(can('courses.list') || can('courses.create')) && <NavLink className={navLinkClass} to="/instructor" onClick={closeMenu}>Course management</NavLink>}
                {can('ai.history.read') && <NavLink className={navLinkClass} to="/admin/ai-conversations" onClick={closeMenu}>AI history</NavLink>}
              </>
              : user?.role === 'instructor' && (can('courses.list') || can('courses.create'))
                ? <NavLink className={navLinkClass} to="/instructor" onClick={closeMenu}>Dashboard</NavLink>
                : user?.role === 'student' && can('enrollments.mine.read')
                  ? <NavLink className={navLinkClass} to="/dashboard" onClick={closeMenu}>My learning</NavLink>
                  : null}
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
