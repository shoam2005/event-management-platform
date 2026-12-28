
import { useState } from 'react'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import './LoginPage.css'

export default function LoginPage() {
  // ניהול השדות והודעות השגיאה בטופס
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const from = location.state?.from

  // שליחת פרטי ההתחברות לשרת
  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setIsSubmitting(true)

    try {
      await login({ email, password })

      const pathname = from?.pathname

      const isInternalPath =
        typeof pathname === 'string' &&
        pathname.startsWith('/') &&
        !pathname.startsWith('//') &&
        !pathname.includes('\\')

      navigate(
        isInternalPath
          ? {
            pathname,
            search: from.search || '',
            hash: from.hash || '',
          }
          : '/',
        { replace: true }
      )
    } catch (err) {
      setError(err.message || 'ההתחברות נכשלה')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <section className="login-page">
      <div className="login-card">
        <h1>התחברות</h1>
        <p>התחברי לחשבון שלך כדי להמשיך</p>

        <form onSubmit={handleSubmit}>
          <label htmlFor="email">אימייל</label>
          <input
            id="email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="הכניסי כתובת אימייל"
            required
          />

          <label htmlFor="password">סיסמה</label>
          <input
            id="password"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="הכניסי סיסמה"
            required
          />

          {error && <p className="login-error">{error}</p>}

          <button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'מתחבר...' : 'התחברות'}
          </button>
        </form>

        <p className="login-register-link">
          עדיין אין לך חשבון?{' '}
          <Link to="/register" state={{ from }}>
            להרשמה
          </Link>
        </p>
      </div>
    </section>
  )
}
