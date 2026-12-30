const RAW_BASE = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '')
const API_BASE = RAW_BASE ? (RAW_BASE.endsWith('/api') ? RAW_BASE : `${RAW_BASE}/api`) : '/api'

export async function apiRequest(path, { method = 'GET', token, body } = {}) {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  const res = await fetch(`${API_BASE}${normalizedPath}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  })

  const data = await res.json().catch(() => ({}))

  if (!res.ok) {
    const error = new Error(data.message || `Request failed with status ${res.status}`)
    error.status = res.status
    error.data = data
    throw error
  }

  return data
}

export function fetchEventAvailability(eventId, token) {
  return apiRequest(`/events/${eventId}/availability`, {
    token,
  })
}
// שליפת קטלוג האירועים הציבורי
export function fetchEvents() {
  return apiRequest('/events')
}

// שליפת פרטי אירוע למשתמש מחובר
export function fetchEventById(eventId, token) {
  return apiRequest(`/events/${eventId}`, {
    token,
  })
}

export function createSeatHold({ eventId, seatIds, releaseSeatIds = [] }, token) {
  return apiRequest('/holds', {
    method: 'POST',
    token,
    body: {
      eventId,
      seatIds,
      releaseSeatIds,
    },
  })
}

export function deleteSeatHold(holdId, token) {
  return apiRequest(`/holds/${holdId}`, {
    method: 'DELETE',
    token,
  })
}
