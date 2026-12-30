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

// בדיקה שהרכישה אושרה
function isConfirmed(result) {
  return (
    result?.paymentStatus === 'success' &&
    result?.orderStatus === 'confirmed'
  )
}

// בדיקת סטטוס ההחזר הכספי
function getRefundStatus(result) {
  const validStatuses = [
    'refunded',
    'refund_pending',
    'refund_failed',
  ]

  return validStatuses.includes(result?.refundStatus)
    ? result.refundStatus
    : null
}

// שמירת תוצאת הרכישה או ההחזר
function saveCompletion(purchase, completion) {
  try {
    sessionStorage.setItem(
      'pendingPurchase',
      JSON.stringify({
        ...purchase,
        completion,
      }),
    )
  } catch {
    // ניתן להציג את התוצאה גם ללא אחסון בדפדפן
  }
}

// תרגום סיבת הכישלון לעברית
function getFailureMessage(message) {
  switch (message) {
    case 'Not all seats are available':
    case 'Some seats are reserved by another customer':
    case 'Could not update all seats':
      return 'לצערנו, המושבים שבחרת אינם זמינים עוד.'

    case 'Payment amount mismatch':
      return 'התגלתה אי התאמה בסכום התשלום.'

    default:
      return 'לא ניתן היה להשלים את רכישת הכרטיסים.'
  }
}

export default function PaymentResultPage({ cancelled = false }) {
  const { token } = useAuth()
  const [purchase] = useState(readPendingPurchase)

  const paymentId = purchase?.paymentId

  const cachedResult =
    isConfirmed(purchase?.completion) ||
    getRefundStatus(purchase?.completion)
      ? purchase.completion
      : null

  const [result, setResult] = useState(cachedResult)

  const [status, setStatus] = useState(() => {
    if (cancelled) return 'cancelled'
    if (!paymentId) return 'missing'
    if (isConfirmed(cachedResult)) return 'success'
    if (getRefundStatus(cachedResult)) {
      return getRefundStatus(cachedResult)
    }

    return 'checking'
  })

  const [error, setError] = useState('')

  const initialRequestRef = useRef(false)
  const inProgressRef = useRef(false)

  // השלמת הרכישה מתבצעת בשרת בלבד
  const handleCompletePurchase = useCallback(async () => {
    if (
      cancelled ||
      !paymentId ||
      !token ||
      inProgressRef.current
    ) {
      return
    }

    inProgressRef.current = true
    setStatus('checking')
    setError('')

    // טיפול בתוצאת החזר כספי
    const handleRefundResult = (data) => {
      const refundStatus = getRefundStatus(data)

      if (!refundStatus) return false

      const refundResult = {
        refundStatus,
        message: data.message,
      }

      setResult(refundResult)
      setStatus(refundStatus)

      saveCompletion(purchase, refundResult)

      return true
    }

    try {
      const data = await apiRequest('/payments/complete', {
        method: 'POST',
        token,
        body: { paymentId },
      })

      // רכישה מוצלחת
      if (isConfirmed(data)) {
        setResult(data)
        setStatus('success')

        saveCompletion(purchase, data)

        return
      }

      // טיפול בתוצאת החזר אם הוחזרה בתשובה רגילה
      if (handleRefundResult(data)) {
        return
      }

      // התשלום עדיין ממתין לאישור
      if (data?.message === 'Payment is still pending') {
        setStatus('pending')
        return
      }

      throw new Error('לא התקבל אישור סופי על הרכישה')

    } catch (err) {
      // טיפול בהחזר כספי שהוחזר כחלק מתשובת שגיאה
      if (handleRefundResult(err.data)) {
        return
      }

      setStatus('error')
      setError(getFailureMessage(err.data?.message))

    } finally {
      inProgressRef.current = false
    }
  }, [cancelled, paymentId, token, purchase])

  // בקשה אוטומטית בחזרה מ-Grow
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
  }, [
    cancelled,
    token,
    paymentId,
    cachedResult,
    handleCompletePurchase,
  ])

  return (
    <section className="payment-result-page" dir="rtl">
      <article className="payment-result-card">

        {/* בדיקת התשלום */}
        {status === 'checking' && (
          <>
            <div
              className="payment-result-spinner"
              aria-hidden="true"
            />

            <h1>בודקים את התשלום שלך</h1>

            <p role="status">
              אנא המתינו לאישור הרכישה מהשרת.
            </p>
          </>
        )}

        {/* רכישה מוצלחת */}
        {status === 'success' && (
          <>
            <div
              className="payment-result-symbol"
              aria-hidden="true"
            >
              ✓
            </div>

            <h1>הרכישה הושלמה בהצלחה!</h1>

            <p>
              הכרטיסים שלך מוכנים וזמינים באזור האישי.
            </p>

            {Array.isArray(result?.ticketIds) && (
              <div className="payment-result-summary">
                <span>כרטיסים שנרכשו</span>
                <strong>{result.ticketIds.length}</strong>
              </div>
            )}

            <Link
              className="payment-result-button payment-result-primary"
              to="/my-tickets"
            >
              מעבר לכרטיסים שלי
            </Link>
          </>
        )}

        {/* החזר כספי מוצלח */}
        {status === 'refunded' && (
          <>
            <h1>הרכישה לא הושלמה</h1>

            <p className="payment-result-error">
              {getFailureMessage(result?.message)}
            </p>

            <div className="payment-result-summary">
              <strong>ההחזר הכספי אושר ✓</strong>
            </div>

            <p role="status">
              סכום התשלום יוחזר לאמצעי התשלום שבו השתמשת.
            </p>

            <p>אנו מתנצלים על אי הנוחות.</p>

            <Link
              className="payment-result-button payment-result-primary"
              to="/events"
            >
              חזרה לקטלוג האירועים
            </Link>

            <Link
              className="payment-result-button payment-result-secondary"
              to="/my-tickets"
            >
              הכרטיסים שלי
            </Link>
          </>
        )}

        {/* החזר כספי שממתין לבירור */}
        {status === 'refund_pending' && (
          <>
            <h1>ההחזר הכספי ממתין לאישור</h1>

            <p className="payment-result-error">
              {getFailureMessage(result?.message)}
            </p>

            <p role="status">
              בבדיקה האחרונה טרם התקבל אישור סופי
              על ביצוע ההחזר הכספי.
            </p>

            <p>
              אין צורך לבצע תשלום נוסף.
              ניתן לפנות לשירות הלקוחות לבירור מצב ההחזר.
            </p>

            <Link
              className="payment-result-button payment-result-primary"
              to="/my-tickets"
            >
              הכרטיסים שלי
            </Link>
          </>
        )}

        {/* החזר כספי שנכשל */}
        {status === 'refund_failed' && (
          <>
            <h1>נדרשת בדיקה של ההחזר הכספי</h1>

            <p className="payment-result-error">
              {getFailureMessage(result?.message)}
            </p>

            <p role="alert">
              לא התקבל אישור על ביצוע ההחזר הכספי.
              יש לפנות לשירות הלקוחות להמשך טיפול.
            </p>

            <p>אין לבצע תשלום נוסף לפני בירור.</p>

            <Link
              className="payment-result-button payment-result-primary"
              to="/my-tickets"
            >
              הכרטיסים שלי
            </Link>
          </>
        )}

        {/* תשלום ממתין לאישור */}
        {status === 'pending' && (
          <>
            <h1>התשלום עדיין ממתין לאישור</h1>

            <p role="status">
              טרם התקבל אישור סופי.
              אין צורך לבצע תשלום נוסף; אפשר לבדוק שוב.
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

        {/* יציאה מעמוד התשלום */}
        {status === 'cancelled' && (
          <>
            <h1>התשלום לא הושלם בעמוד התשלום</h1>

            <p>
              לא התקבל במסך זה אישור רכישה.
              ניתן לבדוק את הכרטיסים שלי לפני רכישה נוספת.
            </p>

            <Link
              className="payment-result-button payment-result-primary"
              to="/events"
            >
              חזרה לקטלוג האירועים
            </Link>

            <Link
              className="payment-result-button payment-result-secondary"
              to="/my-tickets"
            >
              הכרטיסים שלי
            </Link>
          </>
        )}

        {/* פרטי תשלום חסרים */}
        {status === 'missing' && (
          <>
            <h1>לא נמצאו פרטי תשלום</h1>

            <p>
              אם ביצעת רכישה, בדקי את הכרטיסים באזור האישי.
            </p>

            <Link
              className="payment-result-button payment-result-primary"
              to="/my-tickets"
            >
              מעבר לכרטיסים שלי
            </Link>
          </>
        )}

        {/* שגיאה כללית */}
        {status === 'error' && (
          <>
            <h1>לא התקבל אישור להשלמת הרכישה</h1>

            <p
              className="payment-result-error"
              role="alert"
            >
              {error}
            </p>

            <p>
              בדקי את הכרטיסים שלי לפני ניסיון לשלם מחדש.
            </p>

            <button
              type="button"
              className="payment-result-button payment-result-primary"
              onClick={handleCompletePurchase}
              disabled={!token || !paymentId}
            >
              בדיקה נוספת
            </button>

            <Link
              className="payment-result-button payment-result-secondary"
              to="/my-tickets"
            >
              הכרטיסים שלי
            </Link>
          </>
        )}

      </article>
    </section>
  )
}