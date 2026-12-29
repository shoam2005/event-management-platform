
import { useState } from 'react'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import { apiRequest } from '../services/api.js'
import './RegisterPage.css'

// ההגדרות של כל סוג הרשמה. התפקיד עצמו נקבע בשרת לפי הנתיב, לא בטופס
const REGISTER_CONFIG = {
  customer: {
    endpoint: '/auth/register',
    title: 'יצירת חשבון',
    subtitle: 'הצטרפי אלינו והתחילי לגלות אירועים',
    loginPrompt: 'כבר יש לך חשבון?',
    loginPath: '/login',
  },
  organizer: {
    endpoint: '/auth/register/organizer',
    title: 'הרשמת מפיק',
    subtitle: 'פתיחת חשבון מפיק ליצירה וניהול של אירועים',
    loginPrompt: 'כבר יש לך חשבון מפיק?',
    loginPath: '/organizer/login',
  },
}

// הודעת שגיאה ברורה בעברית לפי קוד התשובה מהשרת
function getRegisterErrorMessage(err) {
  if (err.status === 409) {
    return 'כתובת האימייל כבר רשומה במערכת'
  }
  if (err.status === 400) {
    return 'יש למלא את כל השדות. הסיסמה חייבת להכיל לפחות 6 תווים'
  }
  return 'ההרשמה נכשלה. נסו שוב בעוד רגע'
}

export default function RegisterPage({ variant = 'customer' }) {
    const config = REGISTER_CONFIG[variant] || REGISTER_CONFIG.customer

    // ניהול פרטי ההרשמה והודעות המערכת
    const [formData, setFormData] = useState({
        firstName: '',
        lastName: '',
        email: '',
        password: '',
        phone: '',
    })

    const [error, setError] = useState('')
    const [isSubmitting, setIsSubmitting] = useState(false)

    const navigate = useNavigate()
    const location = useLocation()
    const from = location.state?.from

    // עדכון השדה שהמשתמש שינה
    const handleChange = (event) => {
        const { name, value } = event.target

        setFormData((prev) => ({
            ...prev,
            [name]: value,
        }))
    }

    // שליחת פרטי ההרשמה לשרת
    const handleSubmit = async (event) => {
        event.preventDefault()
        setError('')
        setIsSubmitting(true)

        try {
            await apiRequest(config.endpoint, {
                method: 'POST',
                body: formData,
            })

            // מעבר לדף ההתחברות המתאים עם הודעת הצלחה,
            // תוך שמירת כתובת היעד המקורית (from) לאחר ההתחברות
            navigate(config.loginPath, {
                state: { registered: true, from },
                replace: true,
            })
        } catch (err) {
            setError(getRegisterErrorMessage(err))
        } finally {
            setIsSubmitting(false)
        }
    }

    return (
        <section className="register-page">
            <div className="register-card">
                <h1>{config.title}</h1>
                <p>{config.subtitle}</p>

                <form onSubmit={handleSubmit}>
                    <label htmlFor="firstName">שם פרטי</label>
                    <input
                        id="firstName"
                        name="firstName"
                        type="text"
                        value={formData.firstName}
                        onChange={handleChange}
                        required
                    />

                    <label htmlFor="lastName">שם משפחה</label>
                    <input
                        id="lastName"
                        name="lastName"
                        type="text"
                        value={formData.lastName}
                        onChange={handleChange}
                        required
                    />

                    <label htmlFor="email">אימייל</label>
                    <input
                        id="email"
                        name="email"
                        type="email"
                        value={formData.email}
                        onChange={handleChange}
                        required
                    />

                    <label htmlFor="password">סיסמה</label>
                    <input
                        id="password"
                        name="password"
                        type="password"
                        value={formData.password}
                        onChange={handleChange}
                        minLength={6}
                        required
                    />

                    <label htmlFor="phone">טלפון</label>
                    <input
                        id="phone"
                        name="phone"
                        type="tel"
                        value={formData.phone}
                        onChange={handleChange}
                        required
                    />

                    {error && <p className="register-error" role="alert">{error}</p>}

                    <button type="submit" disabled={isSubmitting}>
                        {isSubmitting ? 'נרשמת...' : 'יצירת חשבון'}
                    </button>
                </form>

                <p className="register-login-link">
                    {config.loginPrompt}{' '}
                    <Link to={config.loginPath} state={{ from }}>
                        להתחברות
                    </Link>
                </p>
            </div>
        </section>
    )
}
