import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import { apiRequest } from '../../services/api.js'
import './PaymentResultPage.css'

// קבלת מזהה התשלום שנשמר לפני המעבר ל-Grow
function readPendingPurchase() {
  try {
    const raw = sessionStorage.getItem('pendingPurchase')
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

// הצלחה מוצגת רק לאחר תשובת הצלחה מפורשת מהשרת
function isConfirmed(result) {
  return (
    result?.paymentStatus === 'success' &&
    result?.orderStatus === 'confirmed'
  )
}

export default function PaymentResultPage({ cancelled = false }) {
  const { token } = useAuth()
  const [purchase] = useState(readPendingPurchase)

  const paymentId = purchase?.paymentId
  const cachedResult = isConfirmed(purchase?.completion)
    ? purchase.completion
    : null

  const [result, setResult] = useState(cachedResult)
  const [status, setStatus] = useState(() => {
    if (cancelled) return 'cancelled'
    if (!paymentId) return 'missing'
    if (cachedResult) return 'success'
    return 'checking'
  })
  const [error, setError] = useState('')

  const initialRequestRef = useRef(false)
  const inProgressRef = useRef(false)

  // השלמת הרכישה מתבצעת בשרת בלבד
  const handleCompletePurchase = useCallback(async () => {
    if (cancelled || !paymentId || !token || inProgressRef.current) {
      return
    }

    inProgressRef.current = true
    setStatus('checking')
    setError('')

    try {
      const data = await apiRequest('/payments/complete', {
        method: 'POST',
        token,
        body: { paymentId },
      })

      if (isConfirmed(data)) {
        setResult(data)
        setStatus('success')

        // שמירת תשובת ההצלחה כדי למנוע בקשה נוספת ברענון רגיל
        try {
          sessionStorage.setItem(
            'pendingPurchase',
            JSON.stringify({
              ...purchase,
              completion: data,
            })
          )
        } catch {
          // התוצאה עדיין מוצגת גם אם אחסון הדפדפן אינו זמין
        }

        return
      }

      // apiRequest מחזירה גם תשובת HTTP 202 ללא זריקת שגיאה
      if (data?.message === 'Payment is still pending') {
        setStatus('pending')
        return
      }

      throw new Error('לא התקבל אישור סופי על הרכישה')
    } catch (err) {
      setStatus('error')
      setError(err.message || 'אירעה שגיאה בהשלמת הרכישה')
    } finally {
      inProgressRef.current = false
    }
  }, [cancelled, paymentId, token, purchase])

  // בקשה אחת אוטומטית בחזרה מ-Grow, גם ב-React StrictMode
  useEffect(() => {
    if (
      cancelled ||
      !token ||
      !paymentId ||
      cachedResult ||
      initialRequestRef.current
    ) {
      return
    }

    initialRequestRef.current = true
    handleCompletePurchase()
  }, [cancelled, token, paymentId, cachedResult, handleCompletePurchase])

  return (
    <section className="payment-result-page" dir="rtl">
      <article className="payment-result-card">

        {status === 'checking' && (
          <>
            <div className="payment-result-spinner" aria-hidden="true" />
            <h1>בודקים את התשלום שלך</h1>
            <p role="status">אנא המתינו לאישור הרכישה מהשרת.</p>
          </>
        )}

        {status === 'success' && (
          <>
            <div className="payment-result-symbol" aria-hidden="true">✓</div>
            <h1>הרכישה הושלמה בהצלחה!</h1>
            <p>הכרטיסים שלך מוכנים וזמינים באזור האישי.</p>

            {Array.isArray(result?.ticketIds) && (
              <div className="payment-result-summary">
                <span>כרטיסים שנרכשו</span>
                <strong>{result.ticketIds.length}</strong>
              </div>
            )}

            <Link className="payment-result-button payment-result-primary" to="/my-tickets">
              מעבר לכרטיסים שלי
            </Link>
          </>
        )}

        {status === 'pending' && (
          <>
            <h1>התשלום עדיין ממתין לאישור</h1>
            <p role="status">
              טרם התקבל אישור סופי. אין צורך לבצע תשלום נוסף; אפשר לבדוק שוב.
            </p>

            <button
              type="button"
              className="payment-result-button payment-result-primary"
              onClick={handleCompletePurchase}
            >
              בדיקה חוזרת של התשלום
            </button>
          </>
        )}

        {status === 'cancelled' && (
          <>
            <h1>התשלום לא הושלם בעמוד התשלום</h1>
            <p>לא התקבל במסך זה אישור רכישה. ניתן לבדוק את הכרטיסים שלי לפני רכישה נוספת.</p>

            <Link className="payment-result-button payment-result-primary" to="/events">
              חזרה לקטלוג האירועים
            </Link>

            <Link className="payment-result-button payment-result-secondary" to="/my-tickets">
              הכרטיסים שלי
            </Link>
          </>
        )}

        {status === 'missing' && (
          <>
            <h1>לא נמצאו פרטי תשלום</h1>
            <p>אם ביצעת רכישה, בדקי את הכרטיסים באזור האישי.</p>
            <Link className="payment-result-button payment-result-primary" to="/my-tickets">
              מעבר לכרטיסים שלי
            </Link>
          </>
        )}

        {status === 'error' && (
          <>
            <h1>לא התקבל אישור להשלמת הרכישה</h1>
            <p className="payment-result-error" role="alert">{error}</p>
            <p>בדקי את הכרטיסים שלי לפני ניסיון לשלם מחדש.</p>

            <button
              type="button"
              className="payment-result-button payment-result-primary"
              onClick={handleCompletePurchase}
              disabled={!token || !paymentId}
            >
              בדיקה נוספת
            </button>

            <Link className="payment-result-button payment-result-secondary" to="/my-tickets">
              הכרטיסים שלי
            </Link>
          </>
        )}

      </article>
    </section>
  )
}
