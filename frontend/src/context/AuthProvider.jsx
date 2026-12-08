import { useMemo, useState } from 'react'

import AuthContext from './AuthContext'

const ACCESS_TOKEN_KEY = 'saarthi_access_token'
const USER_KEY = 'saarthi_user'

function getStoredUser() {
  const token = localStorage.getItem(ACCESS_TOKEN_KEY)
  const serializedUser = localStorage.getItem(USER_KEY)
  if (!token || !serializedUser) return null

  try {
    return JSON.parse(serializedUser)
  } catch {
    localStorage.removeItem(ACCESS_TOKEN_KEY)
    localStorage.removeItem(USER_KEY)
    return null
  }
}

export default function AuthProvider({ children }) {
  const [user, setUser] = useState(getStoredUser)

  function signIn(authResponse) {
    localStorage.setItem(ACCESS_TOKEN_KEY, authResponse.access_token)
    localStorage.setItem(USER_KEY, JSON.stringify(authResponse.user))
    setUser(authResponse.user)
  }

  function signOut() {
    localStorage.removeItem(ACCESS_TOKEN_KEY)
    localStorage.removeItem(USER_KEY)
    setUser(null)
  }

  const value = useMemo(() => ({ user, signIn, signOut }), [user])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
