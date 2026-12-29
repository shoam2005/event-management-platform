import { useCallback, useEffect, useState } from 'react'
import { apiRequest } from '../services/api.js'

// Hook לטעינת נתונים מנתיב מנהל, עם מצב טעינה, שגיאה וטעינה מחדש.
// הדגל active מונע עדכון מצב מתשובה שהגיעה אחרי שהרכיב כבר לא מוצג.
// משותף ללוח המנהל ולעמוד ניהול האולם
export function useAdminRequest(path, token) {
  const [state, setState] = useState({ data: null, loading: true, error: '' })
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true

    apiRequest(path, { token })
      .then((data) => {
        if (active) {
          setState({ data, loading: false, error: '' })
        }
      })
      .catch(() => {
        if (active) {
          setState({ data: null, loading: false, error: 'שגיאה בטעינת הנתונים' })
        }
      })

    return () => {
      active = false
    }
  }, [path, token, reloadKey])

  const reload = useCallback(() => {
    setState((prev) => ({ ...prev, loading: true, error: '' }))
    setReloadKey((key) => key + 1)
  }, [])

  return { ...state, reload }
}
