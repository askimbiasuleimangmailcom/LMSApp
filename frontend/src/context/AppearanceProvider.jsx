import { useCallback, useEffect, useState } from 'react'
import api from '../services/api.js'
import { useAuth } from './useAuth.js'
import { AppearanceContext } from './AppearanceContext.js'

const DEFAULT_BRAND_COLOR = '#3558c9'

const getInitialTheme = () => (
  localStorage.getItem('lms_theme') === 'dark' ? 'dark' : 'light'
)

const colorChannels = (color) => {
  const match = /^#([0-9a-f]{6})$/i.exec(color || '')
  if (!match) return null
  const value = match[1]
  return [
    Number.parseInt(value.slice(0, 2), 16),
    Number.parseInt(value.slice(2, 4), 16),
    Number.parseInt(value.slice(4, 6), 16),
  ]
}

const relativeLuminance = (channels) => {
  const [red, green, blue] = channels.map((channel) => {
    const value = channel / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

const contrastRatio = (first, second) => {
  const firstLuminance = relativeLuminance(first)
  const secondLuminance = relativeLuminance(second)
  return (Math.max(firstLuminance, secondLuminance) + 0.05) /
    (Math.min(firstLuminance, secondLuminance) + 0.05)
}

const readableColor = (channels, background, target) => {
  if (contrastRatio(channels, background) >= 4.5) return channels
  let low = 0
  let high = 1
  let result = target
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const amount = (low + high) / 2
    const candidate = channels.map((channel, index) =>
      Math.round(channel + (target[index] - channel) * amount))
    if (contrastRatio(candidate, background) >= 4.5) {
      result = candidate
      high = amount
    } else {
      low = amount
    }
  }
  return result
}

const toHex = (channels) => `#${channels
  .map((channel) => channel.toString(16).padStart(2, '0'))
  .join('')}`

const applyBrandingColors = ({ primaryColor, backgroundColor, textColor }) => {
  const color = primaryColor
  const channels = colorChannels(color) || colorChannels(DEFAULT_BRAND_COLOR)
  const [red, green, blue] = channels
  const luminance = relativeLuminance(channels)
  const lightText = readableColor(channels, [255, 255, 255], [0, 0, 0])
  const darkText = readableColor(channels, [24, 34, 49], [255, 255, 255])
  const root = document.documentElement
  const hoverColor = channels
    .map((channel) => Math.round(channel * 0.86).toString(16).padStart(2, '0'))
    .join('')
  root.style.setProperty('--brand', toHex(channels))
  root.style.setProperty('--brand-hover', `#${hoverColor}`)
  root.style.setProperty('--brand-rgb', `${red}, ${green}, ${blue}`)
  root.style.setProperty('--brand-soft', `rgba(${red}, ${green}, ${blue}, .1)`)
  root.style.setProperty('--brand-soft-strong', `rgba(${red}, ${green}, ${blue}, .18)`)
  root.style.setProperty('--brand-contrast', luminance > 0.179 ? '#172033' : '#ffffff')
  root.style.setProperty('--brand-text-light', toHex(lightText))
  root.style.setProperty('--brand-text-dark', toHex(darkText))
  root.style.setProperty('--focus-ring', `0 0 0 4px rgba(${red}, ${green}, ${blue}, .18)`)
  const backgroundChannels = colorChannels(backgroundColor)
  if (backgroundChannels) root.style.setProperty('--page-background', toHex(backgroundChannels))
  else root.style.removeProperty('--page-background')
  if (colorChannels(textColor)) root.style.setProperty('--ink', textColor)
  else root.style.removeProperty('--ink')
}

export function AppearanceProvider({ children }) {
  const { isAuthenticated, user } = useAuth()
  const [theme, setTheme] = useState(getInitialTheme)
  const [branding, setBranding] = useState({
    primaryColor: DEFAULT_BRAND_COLOR,
    accountColor: '',
    backgroundColor: '',
    accountBackgroundColor: '',
    textColor: '',
    accountTextColor: '',
    logoUrl: '',
    schoolName: 'LMS',
    schoolAddress: '',
    contactEmail: '',
    contactPhone: '',
    landingEyebrow: 'Learn without limits',
    landingTitle: 'Build skills that move your career forward.',
    landingDescription: 'Explore practical courses, learn from expert instructors, and track your progress-all in one focused learning workspace.',
    landingImageUrl: '',
  })
  const [brandingError, setBrandingError] = useState('')

  const refreshBranding = useCallback(async () => {
    const endpoint = isAuthenticated ? '/branding/me' : '/branding'
    const { data } = await api.get(endpoint)
    setBranding({
      primaryColor: data.primaryColor || DEFAULT_BRAND_COLOR,
      accountColor: data.accountColor || '',
      backgroundColor: data.backgroundColor || '',
      accountBackgroundColor: data.accountBackgroundColor || '',
      textColor: data.textColor || '',
      accountTextColor: data.accountTextColor || '',
      logoUrl: data.logoUrl || '',
      schoolName: data.schoolName || 'LMS',
      schoolAddress: data.schoolAddress || '',
      contactEmail: data.contactEmail || '',
      contactPhone: data.contactPhone || '',
      landingEyebrow: data.landingEyebrow || 'Learn without limits',
      landingTitle: data.landingTitle || 'Build skills that move your career forward.',
      landingDescription: data.landingDescription || 'Explore practical courses, learn from expert instructors, and track your progress-all in one focused learning workspace.',
      landingImageUrl: data.landingImageUrl || '',
    })
    setBrandingError('')
    return data
  }, [isAuthenticated])

  useEffect(() => {
    let active = true
    const endpoint = isAuthenticated ? '/branding/me' : '/branding'
    api.get(endpoint)
      .then(({ data }) => {
        if (!active) return
        setBranding({
          primaryColor: data.primaryColor || DEFAULT_BRAND_COLOR,
          accountColor: data.accountColor || '',
          backgroundColor: data.backgroundColor || '',
          accountBackgroundColor: data.accountBackgroundColor || '',
          textColor: data.textColor || '',
          accountTextColor: data.accountTextColor || '',
          logoUrl: data.logoUrl || '',
          schoolName: data.schoolName || 'LMS',
          schoolAddress: data.schoolAddress || '',
          contactEmail: data.contactEmail || '',
          contactPhone: data.contactPhone || '',
          landingEyebrow: data.landingEyebrow || 'Learn without limits',
          landingTitle: data.landingTitle || 'Build skills that move your career forward.',
          landingDescription: data.landingDescription || 'Explore practical courses, learn from expert instructors, and track your progress-all in one focused learning workspace.',
          landingImageUrl: data.landingImageUrl || '',
        })
        setBrandingError('')
      })
      .catch((error) => {
        if (!active) return
        const message = error.response?.data?.message || 'Unable to load application branding'
        setBrandingError(message)
        console.error(message, error)
      })
    return () => { active = false }
  }, [isAuthenticated, user?._id])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('lms_theme', theme)
  }, [theme])

  useEffect(() => {
    document.title = branding.schoolName
      ? `${branding.schoolName} | Learning Platform`
      : 'LMS | Learning Platform'
  }, [branding.schoolName])

  const { primaryColor, backgroundColor, textColor } = branding
  useEffect(() => {
    applyBrandingColors({ primaryColor, backgroundColor, textColor })
  }, [primaryColor, backgroundColor, textColor])

  const toggleTheme = () => setTheme((current) => current === 'dark' ? 'light' : 'dark')

  return (
    <AppearanceContext.Provider value={{ theme, toggleTheme, branding, brandingError, refreshBranding }}>
      {children}
    </AppearanceContext.Provider>
  )
}
