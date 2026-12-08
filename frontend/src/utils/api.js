import axios from 'axios'

// Use localhost only during local development. In production, default to the
// frontend's origin so the deployed app never tries to reach the visitor's PC.
export const API_URL =
  import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:8000' : '')

const api = axios.create({ baseURL: API_URL })

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('saarthi_access_token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

export default api
