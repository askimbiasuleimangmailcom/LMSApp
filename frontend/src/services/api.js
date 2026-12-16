import axios from 'axios'

const configuredApiUrl = import.meta.env.VITE_API_URL?.trim().replace(/\/+$/, '')
const apiBaseUrl = configuredApiUrl
  ? `${configuredApiUrl}${/\/api$/i.test(configuredApiUrl) ? '' : '/api'}`
  : 'http://localhost:5000/api'

const api = axios.create({
  baseURL: apiBaseUrl,
  timeout: 15000,
})

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('lms_token')
  if (token) {
    config.headers.set('Authorization', `Bearer ${token}`)
  }
  return config
})

api.interceptors.response.use(
  (response) => response,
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
    return Promise.reject(error)
  },
)

export default api
