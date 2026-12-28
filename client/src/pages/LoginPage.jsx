
import { useState } from 'react'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import { getHomePathByRole } from '../utils/roleRoutes.js'
import './LoginPage.css'

// הטקסטים של כל סוג כניסה. הטופס והלוגיקה משותפים לשני המצבים
const LOGIN_TEXTS = {
  customer: {
    title: 'התחברות',
    subtitle: 'התחברי לחשבון שלך כדי להמשיך',
    registerPrompt: 'עדיין אין לך חשבון?',
    registerLabel: 'להרשמה',
    registerPath: '/register',
  },
  organizer: {
    title: 'כניסת מפיק',
    subtitle: 'התחברות לניהול האירועים שלך',
    registerPrompt: 'מפיק חדש? עדיין אין לך חשבון?',
    registerLabel: 'הירשם כאן',
    registerPath: '/organizer/register',
  },
}

// הודעת שגיאה ברורה בעברית לפי קוד התשובה מהשרת
function getLoginErrorMessage(err) {
  if (err.status === 401) {
    return 'אימייל או סיסמה שגויים'
  }
  if (err.status === 400) {
    return 'יש למלא אימייל וסיסמה'
  }
  return 'ההתחברות נכשלה. נסו שוב בעוד רגע'
}

export default function LoginPage({ variant = 'customer' }) {
  const texts = LOGIN_TEXTS[variant] || LOGIN_TEXTS.customer

  // state של הניווט: הודעת הצלחה מדף ההרשמה, וכתובת היעד (from)
  // שאליה המשתמש ניסה להגיע לפני שהועבר להתחברות
  const location = useLocation()
  const from = location.state?.from
  const successMessage = location.state?.registered
    ? 'החשבון נוצר בהצלחה. אפשר להתחבר עכשיו'
    : ''

  // ניהול השדות והודעות השגיאה בטופס
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const { login } = useAuth()
  const navigate = useNavigate()

  // שליחת פרטי ההתחברות לשרת
  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setIsSubmitting(true)

    try {
      const data = await login({ email, password })

      const pathname = from?.pathname

      // רק נתיב פנימי באתר (לא כתובת חיצונית) נחשב יעד חוקי
      const isInternalPath =
        typeof pathname === 'string' &&
        pathname.startsWith('/') &&
        !pathname.startsWith('//') &&
        !pathname.includes('\\')

      // חזרה לעמוד שהמשתמש ניסה להגיע אליו; אחרת – עמוד הבית של התפקיד
      // שהשרת החזיר. עמוד שאינו מותר לתפקיד יופנה שוב ב-ProtectedRoute
      navigate(
        isInternalPath
          ? {
            pathname,
            search: from.search || '',
            hash: from.hash || '',
          }
          : getHomePathByRole(data.user?.role),
        { replace: true }
      )
    } catch (err) {
      setError(getLoginErrorMessage(err))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <section className="login-page">
      <div className="login-card">
        <h1>{texts.title}</h1>
        <p>{texts.subtitle}</p>

        {successMessage && !error && (
          <p className="login-success" role="status">{successMessage}</p>
        )}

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

          {error && <p className="login-error" role="alert">{error}</p>}

          <button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'מתחבר...' : 'התחברות'}
          </button>
        </form>

        <p className="login-register-link">
          {texts.registerPrompt}{' '}
          <Link to={texts.registerPath} state={{ from }}>
            {texts.registerLabel}
          </Link>
        </p>
      </div>
    </section>
  )
}
