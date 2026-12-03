import api from '../services/api.js'

export const getAvatarUrl = (user) => {
  const photo = user?.profilePhoto || user?.avatar
  if (typeof photo !== 'string' || !photo) return ''
  if (/^https?:\/\//i.test(photo)) return photo
  if (!photo.startsWith('/uploads/')) return ''

  const apiBase = api.defaults.baseURL || 'http://localhost:5000/api'
  try {
    return new URL(photo, new URL(apiBase, window.location.origin).origin).toString()
  } catch {
    return ''
  }
}

export const getUserInitials = (user) => {
  const profile = user?.profile || {}
  const parts = [profile.firstName, profile.lastName]
    .map((part) => typeof part === 'string' ? part.trim() : '')
    .filter(Boolean)
  const nameParts = parts.length ? parts : (user?.name || '').trim().split(/\s+/).filter(Boolean)
  if (!nameParts.length) return 'U'
  const initials = nameParts.length > 1
    ? `${nameParts[0][0]}${nameParts[nameParts.length - 1][0]}`
    : nameParts[0].slice(0, 2)
  return initials.toUpperCase()
}
