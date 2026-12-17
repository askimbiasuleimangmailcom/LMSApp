import api from '../services/api.js'

export const getUploadedAssetUrl = (assetUrl) => {
  if (typeof assetUrl !== 'string' || !assetUrl) return ''
  if (/^https?:\/\//i.test(assetUrl)) return assetUrl
  if (!assetUrl.startsWith('/uploads/')) return ''
  const apiBase = api.defaults.baseURL || 'http://localhost:5000/api'
  try {
    return new URL(assetUrl, new URL(apiBase, window.location.origin).origin).toString()
  } catch {
    return ''
  }
}

export const getAvatarUrl = (user) =>
  getUploadedAssetUrl(user?.profilePhoto || user?.avatar)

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
