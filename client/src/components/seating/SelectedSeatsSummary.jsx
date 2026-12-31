import LoadingSpinner from '../../common/LoadingSpinner.jsx'
import styles from './SelectedSeatsSummary.module.css'

export default function SelectedSeatsSummary({
  selectedSeats = [],
  onRemoveSeat,
  onProceedToCheckout,
  isProceeding = false,
}) {
  if (!selectedSeats.length) return null

  const hasAllPrices = selectedSeats.every((seat) => Number.isFinite(seat.price) && seat.price >= 0)

  const totalAmount = hasAllPrices ? selectedSeats.reduce((sum, seat) => sum + seat.price, 0) : null

  return (
    <aside className={styles.summary} aria-label="סיכום בחירת מושבים" dir="rtl">
      <header className={styles.header}>
        <h3>המושבים שלי</h3>

        <span className={styles.count}>{selectedSeats.length} מושבים</span>
      </header>

      <ul className={styles.seatList}>
        {selectedSeats.map((seat) => (
          <li key={seat.seatId} className={styles.seatItem}>
            <div className={styles.seatDetails}>
              <strong>{seat.zoneName}</strong>

              <span>
                שורה {seat.rowNumber} · מושב {seat.seatNumber}
              </span>
            </div>

            {seat.price != null && <strong>₪{seat.price}</strong>}

            <button
              type="button"
              className={styles.removeButton}
              aria-label={`הסרת מושב ${seat.seatNumber}`}
              onClick={() => onRemoveSeat(seat.seatId)}
              disabled={isProceeding}
            >
              ×
            </button>
          </li>
        ))}
      </ul>

      <div className={styles.total} aria-live="polite">
        <span>סה"כ לתשלום:</span>

        <strong>
          {hasAllPrices
            ? totalAmount.toLocaleString('he-IL', {
                style: 'currency',
                currency: 'ILS',
              })
            : 'מחיר לא זמין'}
        </strong>
      </div>

      {/* מעבר לסיכום ההזמנה */}
      <button
        type="button"
        className={styles.checkoutButton}
        onClick={onProceedToCheckout}
        disabled={!hasAllPrices || isProceeding}
        aria-busy={isProceeding}
      >
        {isProceeding ? (
          <>
            <LoadingSpinner inline />
            שומר מושבים...
          </>
        ) : (
          'סיכום הזמנה ←'
        )}
      </button>

      <p className={styles.note}>המושבים עדיין לא נשמרו עבורך. השמירה תתבצע בשלב סיכום ההזמנה.</p>
    </aside>
  )
}
