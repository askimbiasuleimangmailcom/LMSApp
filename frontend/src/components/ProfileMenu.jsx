import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/useAuth.js'
import UserAvatar from './UserAvatar.jsx'

function ProfileMenu() {
  const { user, can, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const menuRef = useRef(null)

  const closeMenu = () => {
    setOpen(false)
  }

  const handleToggle = (event) => {
    setOpen(event.currentTarget.open)
  }

  const handleLogout = () => {
    closeMenu()
    logout()
  }

  useEffect(() => {
    if (!open) return undefined
    const closeOnOutsideClick = (event) => {
      if (!menuRef.current?.contains(event.target)) setOpen(false)
    }
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  return (
    <details className="nav-profile-menu" ref={menuRef} open={open} onToggle={handleToggle}>
      <summary
        className="nav-profile-trigger"
        aria-label={`Profile menu for ${user?.name || 'your account'}`}
        title="Profile and account options"
      >
        <UserAvatar user={user} />
      </summary>
      {open && (
        <div className="nav-profile-dropdown" aria-label="Profile and account options">
          <div className="nav-profile-identity">
            <strong>{user?.name}</strong>
            <span>{user?.email}</span>
          </div>
          <Link to="/account/profile" onClick={closeMenu}>View profile</Link>
          {can('account.security.read') && <Link to="/account/security" onClick={closeMenu}>Security settings</Link>}
          {can('account.password.change') && <Link to="/account/password" onClick={closeMenu}>Change password</Link>}
          <button type="button" onClick={handleLogout}>Log out</button>
        </div>
      )}
    </details>
  )
}

export default ProfileMenu
