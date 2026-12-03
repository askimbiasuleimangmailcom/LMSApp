import { useState } from 'react'
import { getAvatarUrl, getUserInitials } from '../utils/profile.js'

function UserAvatar({ user, className = 'avatar' }) {
  const photoUrl = getAvatarUrl(user)
  const [failedUrl, setFailedUrl] = useState('')

  if (photoUrl && failedUrl !== photoUrl) {
    return (
      <img
        className={`${className} avatar-photo`}
        src={photoUrl}
        alt={`${user?.name || 'User'} profile`}
        onError={() => setFailedUrl(photoUrl)}
      />
    )
  }

  return (
    <span className={className} title={user?.name || 'User'}>
      {getUserInitials(user)}
    </span>
  )
}

export default UserAvatar
