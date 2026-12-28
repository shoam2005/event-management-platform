
import { useState } from 'react'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import { apiRequest } from '../services/api.js'
import './RegisterPage.css'

export default function RegisterPage() {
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
            await apiRequest('/auth/register', {
                method: 'POST',
                body: formData,
            })

            navigate('/login', {
                state: { from },
                replace: true,
            })
        } catch (err) {
            setError(err.message || 'ההרשמה נכשלה')
        } finally {
            setIsSubmitting(false)
        }
    }

    return (
        <section className="register-page">
            <div className="register-card">
                <h1>יצירת חשבון</h1>
                <p>הצטרפי אלינו והתחילי לגלות אירועים</p>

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

                    {error && <p className="register-error">{error}</p>}

                    <button type="submit" disabled={isSubmitting}>
                        {isSubmitting ? 'נרשמת...' : 'יצירת חשבון'}
                    </button>
                </form>

                <p className="register-login-link">
                    כבר יש לך חשבון?{' '}
                    <Link to="/login" state={{ from }}>
                        להתחברות
                    </Link>
                </p>
            </div>
        </section>
    )
}
