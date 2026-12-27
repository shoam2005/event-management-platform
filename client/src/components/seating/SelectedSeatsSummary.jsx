import styles from './SelectedSeatsSummary.module.css';

export default function SelectedSeatsSummary({
  selectedSeats = [],
  onRemoveSeat,
  onProceedToCheckout,
}) {
  if (!selectedSeats.length) return null;

  const hasAllPrices = selectedSeats.every(
    (seat) => seat.price != null
  );

  const totalAmount = selectedSeats.reduce(
    (sum, seat) => sum + (seat.price ?? 0),
    0
  );

  return (
    <aside
      className={styles.summary}
      aria-label="סיכום בחירת מושבים"
      dir="rtl"
    >
      <header className={styles.header}>
        <h3>המושבים שלי</h3>

        <span className={styles.count}>
          {selectedSeats.length} מושבים
        </span>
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

            {seat.price != null && (
              <strong>₪{seat.price}</strong>
            )}

            <button
              type="button"
              className={styles.removeButton}
              aria-label={`הסרת מושב ${seat.seatNumber}`}
              onClick={() => onRemoveSeat(seat.seatId)}
            >
              ×
            </button>

          </li>
        ))}
      </ul>

      {hasAllPrices && (
        <div className={styles.total}>
          <span>סה״כ</span>
          <strong>₪{totalAmount}</strong>
        </div>
      )}

      <button
        type="button"
        className={styles.checkoutButton}
        onClick={onProceedToCheckout}
      >
        סיכום הזמנה ←
      </button>

      <p className={styles.note}>
        המושבים עדיין לא נשמרו עבורך.
        השמירה תתבצע בשלב סיכום ההזמנה.
      </p>
    </aside>
  );
}