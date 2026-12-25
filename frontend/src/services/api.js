import axios from 'axios'
import { getActionAnchor, notifyUser } from './actionFeedback.js'

const configuredApiUrl = import.meta.env.VITE_API_URL?.trim().replace(/\/+$/, '')
const apiBaseUrl = configuredApiUrl
  ? `${configuredApiUrl}${/\/api$/i.test(configuredApiUrl) ? '' : '/api'}`
  : 'http://localhost:5000/api'

const api = axios.create({
  baseURL: apiBaseUrl,
  timeout: 15000,
})

const actionLabel = (url = '') => {
  const path = url.split('?')[0].toLowerCase()
  if (path.includes('/auth/login') || path.includes('/auth/google')) return 'Sign-in'
  if (path.includes('/auth/register')) return 'Registration'
  if (path.includes('/auth/2fa') || path.includes('/auth/two-factor')) return 'Two-factor security'
  if (path.includes('/school/students')) return 'Student record'
  if (path.includes('/school/classes')) return 'Class'
  if (path.includes('/school/attendance')) return 'Attendance'
  if (path.includes('/school/fees')) return 'Fee payment'
  if (path.includes('/school/results')) return 'Examination result'
  if (path.includes('/school/timetable')) return 'Class timetable'
  if (path.includes('/school/')) return 'School record'
  if (path.includes('/admin/users')) return 'Account'
  if (path.includes('/admin/permissions')) return 'Permission settings'
  if (path.includes('/branding')) return 'Branding settings'
  if (path.includes('/ai/generate')) return 'AI response'
  if (path.includes('/admin/courses') || path.includes('/courses/')) return 'Course'
  if (path.includes('/admin/enrollments') || path.includes('/enrollments')) return 'Enrollment'
  if (path.includes('/announcements')) return 'Announcement'
  if (path.includes('/ai/conversations')) return 'AI conversation'
  if (path.includes('/learning-tools/assignments')) return 'Assignment'
  if (path.includes('/learning-tools/discussions')) return 'Discussion post'
  if (path.includes('/learning-tools/schedule')) return 'Schedule event'
  if (path.includes('/learning-tools/resources')) return 'Learning resource'
  if (path.includes('/learning-tools/')) return 'Learning record'
  if (path.includes('/auth/profile')) return 'Profile'
  if (path.includes('/auth/password')) return 'Password'
  if (path.includes('/payments')) return 'Payment'
  return ''
}

const successMessage = (config, responseData) => {
  if (typeof responseData?.message === 'string' && responseData.message.trim()) {
    return responseData.message
  }
  const method = config.method?.toLowerCase()
  const label = actionLabel(config.url)
  if (label === 'Sign-in') return 'Signed in successfully.'
  if (label === 'Registration') return 'Account created successfully.'
  if (config.url?.includes('/announcements/') && config.url.endsWith('/read')) return 'Announcement marked as read.'
  if (label === 'AI response') return 'AI response generated successfully.'
  if (!label) return 'Action completed successfully.'
  if (method === 'delete') return `${label} removed successfully.`
  if (method === 'patch' || method === 'put') return `${label} updated successfully.`
  if (method === 'post') return `${label} saved successfully.`
  return 'Action completed successfully.'
}

api.interceptors.request.use((config) => {
  config.feedbackAnchor = getActionAnchor()
  const token = localStorage.getItem('lms_token')
  if (token) {
    config.headers.set('Authorization', `Bearer ${token}`)
  }
  return config
})

api.interceptors.response.use(
  (response) => {
    const method = response.config.method?.toLowerCase()
    if (
      response.config.feedback !== false &&
      ['post', 'put', 'patch', 'delete'].includes(method)
    ) {
      notifyUser(successMessage(response.config, response.data), 'success', response.config.feedbackAnchor)
    }
    return response
  },
  (error) => {
    const authorization = error.config?.headers?.get?.('Authorization') ||
      error.config?.headers?.Authorization
    const failedToken = typeof authorization === 'string' && authorization.startsWith('Bearer ')
      ? authorization.slice(7)
      : ''
    const currentToken = localStorage.getItem('lms_token')
    const isProfileUpdate = error.config?.method?.toLowerCase() === 'patch' &&
      error.config?.url === '/auth/profile'
    if (
      error.response?.status === 401 &&
      !error.config?.url?.startsWith('/auth/2fa/') &&
      !error.config?.url?.startsWith('/auth/email-login') &&
      !isProfileUpdate &&
      ((failedToken && currentToken === failedToken) || !currentToken)
    ) {
      localStorage.removeItem('lms_token')
      localStorage.removeItem('lms_user')
      window.dispatchEvent(new Event('lms:unauthorized'))
    }
    if (error.config?.feedback !== false && error.code !== 'ERR_CANCELED') {
      const message = error.response?.data?.message ||
        (error.code === 'ECONNABORTED' ? 'The request timed out. Please try again.' : 'The request failed. Please try again.')
      notifyUser(message, 'error', error.config?.feedbackAnchor)
    }
    return Promise.reject(error)
  },
)

export default api
