import { useCallback, useEffect, useMemo, useState } from 'react'
import api from '../services/api.js'
import { AuthContext } from './AuthContext.js'

export function AuthProvider({ children }) {
  const [authReady, setAuthReady] = useState(() => !localStorage.getItem('lms_token'))
  const [user, setUser] = useState(() => {
    if (!localStorage.getItem('lms_token')) return null

    try {
      return JSON.parse(localStorage.getItem('lms_user'))
    } catch {
      return null
    }
  })
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    let active = true
    const handleUnauthorized = () => {
      localStorage.removeItem('lms_token')
      localStorage.removeItem('lms_user')
      setUser(null)
      setAuthReady(true)
    }
    window.addEventListener('lms:unauthorized', handleUnauthorized)

    const token = localStorage.getItem('lms_token')
    if (!token) {
      return () => window.removeEventListener('lms:unauthorized', handleUnauthorized)
    }

    api.get('/auth/me')
      .then(({ data }) => {
        if (active && localStorage.getItem('lms_token') === token) {
          setUser(data.user)
          localStorage.setItem('lms_user', JSON.stringify(data.user))
        }
      })
      .catch(() => {
        if (active && localStorage.getItem('lms_token') === token) {
          setUser(null)
          localStorage.removeItem('lms_user')
          localStorage.removeItem('lms_token')
        }
      })
      .finally(() => {
        if (active) setAuthReady(true)
      })

    return () => {
      active = false
      window.removeEventListener('lms:unauthorized', handleUnauthorized)
    }
  }, [])

  const updateUser = useCallback((updatedUser) => {
    setUser((current) => {
      const nextUser = {
        ...updatedUser,
        permissions: updatedUser.permissions || current?.permissions || {},
      }
      localStorage.setItem('lms_user', JSON.stringify(nextUser))
      return nextUser
    })
  }, [])

  const completeLogin = useCallback((data) => {
    localStorage.setItem('lms_token', data.token)
    setAuthReady(false)
    updateUser(data.user)
    api.get('/auth/me')
      .then(({ data: response }) => updateUser(response.user))
      .catch(() => {
        setUser(null)
        localStorage.removeItem('lms_user')
        localStorage.removeItem('lms_token')
      })
      .finally(() => setAuthReady(true))
  }, [updateUser])

  const can = useCallback((permission) => user?.permissions?.[permission] === true, [user])

  const login = useCallback(async (credentials) => {
    setLoading(true)
    try {
      const { data } = await api.post('/auth/login', credentials)
      if (data.token) completeLogin(data)
      return data
    } finally {
      setLoading(false)
    }
  }, [completeLogin])

  const loginWithGoogle = useCallback(async (credential, role) => {
    setLoading(true)
    try {
      const { data } = await api.post('/auth/google', { credential, role })
      if (data.token) completeLogin(data)
      return data
    } finally {
      setLoading(false)
    }
  }, [completeLogin])

  const register = useCallback(async (details) => {
    setLoading(true)
    try {
      const { data } = await api.post('/auth/register', details)
      completeLogin(data)
      return data.user
    } finally {
      setLoading(false)
    }
  }, [completeLogin])

  const logout = useCallback(() => {
    setUser(null)
    setAuthReady(true)
    localStorage.removeItem('lms_user')
    localStorage.removeItem('lms_token')
  }, [])

  const value = useMemo(
    () => ({ user, loading, authReady, login, loginWithGoogle, completeLogin, updateUser, can, register, logout, isAuthenticated: Boolean(user) }),
    [user, loading, authReady, login, loginWithGoogle, completeLogin, updateUser, can, register, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

