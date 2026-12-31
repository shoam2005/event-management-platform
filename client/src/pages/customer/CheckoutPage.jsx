import React, { useState, useEffect, useRef } from 'react'
import { useParams, useLocation, useNavigate, Link } from 'react-router-dom'
import { Timer, Clock, CalendarDays, Armchair, Receipt, Lock, ArrowRight } from 'lucide-react'
import { useAuth } from '../../context/AuthContext.jsx'
import { apiRequest, createSeatHold } from '../../services/api.js'
import './CheckoutPage.css'
import LoadingSpinner from '../../common/LoadingSpinner.jsx'

const checkoutEventImage = '/images/noble-hall-ticket.png'

// עיצוב תאריך האירוע
function formatEventDate(value) {
  const rawDate = value?.$date ?? value

  if (!rawDate) return ''

  const date = new Date(rawDate)

  if (Number.isNaN(date.getTime())) return ''

  return date.toLocaleDateString('he-IL', {
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
    timeZone: 'Asia/Jerusalem',
  })
}

// בדיקה האם קיים מחיר תקין
function hasPrice(price) {
  return (
    price !== null &&
    price !== undefined &&
    price !== '' &&
    Number.isFinite(Number(price)) &&
    Number(price) >= 0
  )
}

// עיצוב מחיר
function formatPrice(price) {
  return hasPrice(price) ? `${Number(price).toLocaleString('he-IL')} ₪` : 'טרם נקבע'
}

function Price({ value, className = '' }) {
  return <bdi className={className}>{formatPrice(value)}</bdi>
}

// קומפוננטה להצגת מושב
function SeatRow({ seat }) {
  return (
    <li className="checkout-seat-row">
      <div className="checkout-seat-info">
        <span className="checkout-seat-icon">
          <Armchair />
        </span>

        <div className="checkout-seat-details">
          <div className="checkout-seat-heading">
            {seat.tierLabel && <span className="checkout-tier-badge">{seat.tierLabel}</span>}

            <strong>אזור: {seat.zoneName}</strong>
          </div>

          <div className="checkout-seat-meta">
            <span>
              שורה: <strong>{seat.rowNumber}</strong>
            </span>

            <span>•</span>

            <span>
              מושב: <strong>{seat.seatNumber}</strong>
            </span>
          </div>
        </div>
      </div>

      <div className="checkout-seat-price">
        <span>מחיר</span>
        <Price value={seat.price} />
      </div>
    </li>
  )
}

// מועד תפוגת הנעילה המוקדם ביותר, לפי הנתונים שהוחזרו מהשרת
function getDeadline(reservations) {
  if (!reservations.length) return 0

  return Math.min(
    ...reservations.map((reservation) =>
      new Date(reservation.expiresAt?.$date ?? reservation.expiresAt).getTime(),
    ),
  )
}

// חישוב מקומי של הזמן שנותר, ללא בקשה נוספת לשרת
function getRemainingSeconds(deadline) {
  return Number.isFinite(deadline) ? Math.max(0, Math.ceil((deadline - Date.now()) / 1000)) : 0
}

export default function CheckoutPage() {
  const { eventId } = useParams()
  const { state } = useLocation()
  const navigate = useNavigate()
  const { token } = useAuth()

  // קבלת הנתונים מהעמוד הקודם
  const event = state?.event
  const selectedSeats = state?.selectedSeats || []

  const [reservations, setReservations] = useState(state?.reservations || [])

  // זמן התפוגה נקבע בשרת; הטיימר המקומי מתחיל מהזמן שנותר בפועל
  const deadline = getDeadline(reservations)

  const [remainingSeconds, setRemainingSeconds] = useState(() => getRemainingSeconds(deadline))

  const [isRenewing, setIsRenewing] = useState(false)
  const [renewError, setRenewError] = useState('')

  // ניהול הבקשה ליצירת ההזמנה והתשלום
  const [isPurchasing, setIsPurchasing] = useState(false)
  const [purchaseError, setPurchaseError] = useState('')
  const purchaseInProgressRef = useRef(false)

  const expiredDialogRef = useRef(null)

  // עדכון התצוגה בכל שנייה, ללא בקשות לשרת
  useEffect(() => {
    const interval = setInterval(() => {
      const seconds = getRemainingSeconds(deadline)

      setRemainingSeconds(seconds)

      if (seconds === 0) {
        clearInterval(interval)
      }
    }, 1000)

    return () => clearInterval(interval)
  }, [deadline])

  // המרת השניות לדקות ושניות
  const minutes = Math.floor(remainingSeconds / 60)
  const seconds = remainingSeconds % 60

  const countdown = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`

  const isExpired = remainingSeconds === 0

  // פתיחת החלון כאשר הזמן מסתיים
  useEffect(() => {
    if (isExpired && expiredDialogRef.current && !expiredDialogRef.current.open) {
      expiredDialogRef.current.showModal()
    }
  }, [isExpired])

  // נעילת המושבים מחדש
  const handleRenewHold = async () => {
    if (isRenewing) return

    setIsRenewing(true)
    setRenewError('')

    try {
      const seatIds = selectedSeats.map((seat) => seat.seatId)
      const result = await createSeatHold({ eventId, seatIds }, token)

      if (
        !Array.isArray(result.reservations) ||
        result.reservations.length !== selectedSeats.length
      ) {
        throw new Error('לא התקבלו כל נעילות המושבים')
      }

      const renewedDeadline = getDeadline(result.reservations)
      const renewedSeconds = getRemainingSeconds(renewedDeadline)

      if (renewedSeconds === 0) {
        throw new Error('לא התקבל זמן תפוגה תקין לנעילות החדשות')
      }

      setReservations(result.reservations)

      // חידוש הטיימר לפי זמן התפוגה האמיתי שהתקבל מהשרת
      setRemainingSeconds(renewedSeconds)

      // שמירת הנעילות המעודכנות ב-state של הנתיב, גם לרענון העמוד
      navigate(`/events/${eventId}/checkout`, {
        replace: true,
        state: {
          ...state,
          reservations: result.reservations,
        },
      })

      // סגירת החלון
      expiredDialogRef.current?.close()
    } catch (err) {
      setRenewError(err.message || 'לא ניתן לנעול מחדש את המושבים')
    } finally {
      setIsRenewing(false)
    }
  }

  // חזרה למפת הישיבה עם המושבים שנבחרו
  const handleBackToSeating = () => {
    navigate(`/events/${eventId}/seating`, {
      replace: true,
      state: { event, selectedSeats },
    })
  }

  // יצירת ההזמנה והתשלום בשרת והפניה לעמוד Grow
  const handlePaymentClick = async () => {
    if (purchaseInProgressRef.current) return

    if (getRemainingSeconds(deadline) === 0 || isExpired) {
      setRemainingSeconds(0)
      return
    }

    purchaseInProgressRef.current = true
    setIsPurchasing(true)
    setPurchaseError('')

    try {
      const seatIds = selectedSeats.map((seat) => seat.seatId)

      const result = await apiRequest('/payments', {
        method: 'POST',
        token,
        body: { eventId, seatIds },
      })

      if (!result.paymentId || !result.orderId || !result.paymentUrl) {
        throw new Error('לא התקבלו פרטי התשלום מהשרת')
      }

      // שמירת המזהים להמשך התהליך לאחר החזרה מ-Grow
      try {
        sessionStorage.setItem(
          'pendingPurchase',
          JSON.stringify({
            eventId,
            paymentId: result.paymentId,
            orderId: result.orderId,
          }),
        )
      } catch (storageError) {
        console.warn('Could not store pending purchase:', storageError)
      }

      window.location.assign(result.paymentUrl)
    } catch (err) {
      setPurchaseError(err.message || 'שגיאה ביצירת ההזמנה')
      purchaseInProgressRef.current = false
      setIsPurchasing(false)
    }
  }

  // בדיקת הנתונים
  if (!event || !selectedSeats.length || !reservations.length) {
    return (
      <section className="checkout-page">
        <h2>חסרים נתונים להשלמת ההזמנה</h2>

        <Link to={`/events/${eventId}`}>חזרה לפרטי האירוע</Link>
      </section>
    )
  }

  // פרטי האירוע
  const eventDate = formatEventDate(event.eventDate)

  const eventTime = [event.startTime, event.endTime].filter(Boolean).join(' - ')

  // חישוב המחיר הכולל
  const allPricesKnown = selectedSeats.every((seat) => hasPrice(seat.price))

  const totalPrice = allPricesKnown
    ? selectedSeats.reduce((sum, seat) => sum + Number(seat.price), 0)
    : null

  // קיבוץ הכרטיסים לפי אזור ומחיר
  const groups = new Map()

  selectedSeats.forEach((seat) => {
    const label = seat.tierLabel || seat.zoneName

    const unitPrice = hasPrice(seat.price) ? Number(seat.price) : null

    const key = JSON.stringify([label, unitPrice])

    const group = groups.get(key) || {
      label,
      unitPrice,
      quantity: 0,
    }

    group.quantity += 1
    groups.set(key, group)
  })

  return (
    <section className="checkout-page" dir="rtl">
      {/* חלון הודעה כאשר הזמן מסתיים */}
      {isExpired && (
        <dialog
          ref={expiredDialogRef}
          className="checkout-expired-modal"
          aria-labelledby="checkout-expired-title"
          onCancel={(e) => e.preventDefault()}
        >
          <span className="checkout-expired-icon">
            <Clock />
          </span>

          <h2 id="checkout-expired-title">זמן ההזמנה הסתיים</h2>

          <p>כדי להמשיך בתהליך הרכישה, יש לבדוק מחדש את זמינות המושבים ולשמור אותם עבורך.</p>

          {renewError && (
            <p className="checkout-renew-error" role="alert">
              {renewError}
            </p>
          )}

          <button
            type="button"
            className="checkout-button checkout-button-primary"
            onClick={handleRenewHold}
            disabled={isRenewing || isPurchasing}
            aria-busy={isRenewing}
            autoFocus
          >
            {isRenewing ? (
              <>
                <LoadingSpinner inline />
                בודק את זמינות המושבים...
              </>
            ) : (
              'המשך הזמנה ונעילת המושבים מחדש'
            )}
          </button>

          <button
            type="button"
            className="checkout-button checkout-button-secondary"
            onClick={handleBackToSeating}
            disabled={isRenewing || isPurchasing}
          >
            חזרה לבחירת מושבים
          </button>
        </dialog>
      )}

      {/* באנר הטיימר */}
      <section className="checkout-lock-banner">
        <div className="checkout-lock-info">
          <span className="checkout-timer-icon">
            <Timer />
          </span>

          <div>
            <h2>המושבים שבחרת שמורים עבורך זמנית</h2>

            <p>המושבים נעולים למשך 10 דקות — יש להשלים את התשלום לפני סיום הטיימר.</p>
          </div>
        </div>

        <div className="checkout-countdown">
          <span>זמן שנותר:</span>

          <bdi className="checkout-countdown-value">{countdown}</bdi>
        </div>
      </section>

      <div className="checkout-layout">
        <div className="checkout-details-column">
          {/* פרטי האירוע */}
          <article className="checkout-card checkout-event-card">
            <div className="checkout-event-image">
              <img src={event.image || checkoutEventImage} alt={event.title} />
            </div>

            <div className="checkout-event-content">
              <header className="checkout-event-header">
                <span>סיכום הזמנה לאירוע</span>
                <h1>{event.title}</h1>
              </header>

              <div className="checkout-event-meta">
                {eventDate && (
                  <span className="checkout-meta-chip">
                    <CalendarDays />
                    <bdi>{eventDate}</bdi>
                  </span>
                )}

                {eventTime && (
                  <span className="checkout-meta-chip">
                    <Clock />
                    <bdi>{eventTime}</bdi>
                  </span>
                )}
              </div>
            </div>
          </article>

          {/* המושבים שנבחרו */}
          <article className="checkout-card checkout-seats-card">
            <header className="checkout-card-heading">
              <div className="checkout-heading-group">
                <Armchair />
                <h2>מושבים שנבחרו</h2>
              </div>

              <span className="checkout-count-badge">{selectedSeats.length} מושבים</span>
            </header>

            <ul className="checkout-seats-list">
              {selectedSeats.map((seat) => (
                <SeatRow key={seat.seatId || seat.key} seat={seat} />
              ))}
            </ul>
          </article>
        </div>

        {/* סיכום התשלום */}
        <aside className="checkout-payment-column">
          <article className="checkout-card checkout-payment-card">
            <header className="checkout-card-heading">
              <h2>סיכום תשלום</h2>
              <Receipt />
            </header>

            <div className="checkout-payment-details">
              <div className="checkout-ticket-quantity">
                <span>כמות כרטיסים שנבחרו</span>

                <strong>{selectedSeats.length} כרטיסים</strong>
              </div>

              <div className="checkout-price-breakdown">
                {[...groups.entries()].map(([key, group]) => (
                  <div className="checkout-breakdown-row" key={key}>
                    <span>
                      {group.quantity} × כרטיס {group.label}
                      {' ('}
                      <Price value={group.unitPrice} />
                      {')'}
                    </span>

                    <Price
                      value={group.unitPrice === null ? null : group.quantity * group.unitPrice}
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="checkout-total">
              <span>סה״כ לתשלום</span>
              <Price value={totalPrice} className="checkout-total-value" />
            </div>

            {purchaseError && (
              <p className="checkout-empty" role="alert">
                {purchaseError}
              </p>
            )}

            <div className="checkout-actions">
              <button
                type="button"
                className="checkout-button checkout-button-primary"
                onClick={handlePaymentClick}
                disabled={isExpired || isPurchasing || isRenewing}
                aria-busy={isPurchasing}
              >
                {isPurchasing ? (
                  <>
                    <LoadingSpinner inline />
                    מעביר לתשלום...
                  </>
                ) : (
                  <>
                    <Lock />
                    מעבר לתשלום
                  </>
                )}
              </button>

              <button
                type="button"
                className="checkout-button checkout-button-secondary"
                onClick={handleBackToSeating}
                disabled={isPurchasing || isRenewing}
              >
                <ArrowRight />
                חזרה לבחירת מושבים
              </button>
            </div>
          </article>
        </aside>
      </div>
    </section>
  )
}
