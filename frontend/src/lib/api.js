import axios from 'axios';


const api = axios.create({
  baseURL: window.location.origin,
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: true,
  xsrfCookieName: 'csrftoken',  // Django's default CSRF cookie name
  xsrfHeaderName: 'X-CSRFToken',  // Django's default CSRF header name
})

// Helper function to get CSRF token from cookie
function getCookie(name) {
  let cookieValue = null
  if (document.cookie && document.cookie !== '') {
    const cookies = document.cookie.split(';')
    for (let i = 0; i < cookies.length; i++) {
      const cookie = cookies[i].trim()
      if (cookie.substring(0, name.length + 1) === (name + '=')) {
        cookieValue = decodeURIComponent(cookie.substring(name.length + 1))
        break
      }
    }
  }
  return cookieValue
}

// Request interceptor
api.interceptors.request.use(
  (config) => {
    // Add CSRF token to request headers for POST, PUT, DELETE, PATCH
    if (['post', 'put', 'delete', 'patch'].includes(config.method.toLowerCase())) {
      const csrfToken = getCookie('csrftoken')
      if (csrfToken) {
        config.headers['X-CSRFToken'] = csrfToken
      }
    }

    const token = localStorage.getItem('sessionToken')
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
    return config
  },
  (error) => {
    return Promise.reject(error)
  }
)

// Response interceptor
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const { status, data } = error.response || {}
    if (status === 403 && data?.code === 'password_change_required') {
      window.__authPasswordRequired?.()
    }
    // DRF answers 403, not 401, when the session has ended
    if (status === 401 || (status === 403 && data?.detail === 'Authentication credentials were not provided.')) {
      localStorage.removeItem('sessionToken')
      // Call auth context logout if available (set by AuthProvider)
      if (typeof window.__authLogout === 'function') {
        window.__authLogout()
      }
    }
    return Promise.reject(error)
  }
)

export default api
