import { useMemo, useState } from 'react';
import styles from './SeatingMap.module.css';

export const buildSeatKey = (zoneName, rowNumber, seatNumber) =>
  `${String(zoneName).trim()}__${Number(rowNumber)}__${Number(seatNumber)}`;

// הגדרות עיצוב בלבד — לא נתוני מושבים
const ZONE_CONFIG = {
  A: { title: 'מרכז קדמי', color: '#a78bfa' },
  B: { title: 'מרכז האולם', color: '#60a5fa' },
  C: { title: 'אגף שמאל', color: '#2cb5a4' },
  D: { title: 'אגף ימין', color: '#2cb5a4' },
  E: { title: 'יציע אחורי', color: '#94a3b8' },
};

function resolveAreaCode(area) {
  const name = String(area.name || area.zoneName || '');
  return name.match(/\bZONE\s*([A-E])\b/i)?.[1]?.toUpperCase();
}

function formatPrice(price) {
  return price == null ? 'טרם נקבע מחיר' : `₪${price}`;
}

export default function SeatingMap({
  areas = [],
  occupiedSeats = [],
  heldSeats = [],
  selectedSeats = [],
  seatMetaByKey = {},

  priceByZone = new Map(),
  onToggleSeat,
  isLoading = false,
  error = null,
  // תצוגת מנהל (מבנה האולם בלבד): כותרת "מפת האולם", בלי מחירים ובלי
  // מצב מכירה, ולחיצה על מושב לא עושה דבר. ברירת המחדל – מפת הלקוח הרגילה
  adminView = false,
}) {
  const [zoom, setZoom] = useState(1);

  const toSeatSet = (seats) =>
    new Set(
      seats.map((seat) =>
        buildSeatKey(
          seat.zoneName,
          seat.rowNumber,
          seat.seatNumber
        )
      )
    );

  const occupiedSet = useMemo(
    () => toSeatSet(occupiedSeats),
    [occupiedSeats]
  );

  const heldSet = useMemo(
    () => toSeatSet(heldSeats),
    [heldSeats]
  );

  const selectedSet = useMemo(
    () => toSeatSet(selectedSeats),
    [selectedSeats]
  );

  const totalSeats = areas.reduce(
    (total, area) =>
      total + area.rows.reduce(
        (sum, row) => sum + row.seats.length,
        0
      ),
    0
  );

  if (isLoading) {
    return <p>טוען מפת ישיבה...</p>;
  }

  if (error) {
    return <p role="alert">שגיאה: {error}</p>;
  }

  if (!areas.length) {
    return <p>אין נתוני מושבים להצגה.</p>;
  }

  function renderSeat(area, row, seat) {
    const zoneName = area.name || area.zoneName;

    const key = buildSeatKey(
      zoneName,
      row.rowNumber,
      seat.seatNumber
    );

    const meta = seatMetaByKey[key];
    // זיהוי אות האזור (A-E)
    const code = resolveAreaCode(area);

    // שליפת המחיר לפי אות האזור
    const price = priceByZone.get(code); const isSelected = selectedSet.has(key);


    const isOccupied =
      occupiedSet.has(key) || meta?.status === 'occupied';

    const isHeld =
      !isSelected &&
      (heldSet.has(key) || meta?.status === 'held');

    const isAccessible = Boolean(
      meta?.isAccessible ?? seat.isAccessible
    );

    const isBlocked =
      !meta?.seatId ||
      (!isSelected && (
        isOccupied ||
        isHeld ||
        meta.status !== 'available'
      ));
    let state = 'available';
    let status = 'פנוי';

    if (isOccupied) {
      state = 'occupied';
      status = 'תפוס';
    } else if (isHeld) {
      state = 'held';
      status = 'שמור זמנית';
    } else if (isSelected) {
      state = 'selected';
      status = 'נבחר';
    } else if (!meta?.seatId || meta.status !== 'available') {
      state = 'unavailable';
      status = 'לא זמין לרכישה';
    } else if (isAccessible) {
      state = 'accessible';
      status = 'נגיש';
    }

    const description = [
      zoneName,
      `שורה ${row.rowNumber}`,
      `מושב ${seat.seatNumber}`,
      adminView ? '' : formatPrice(price),
      adminView ? '' : status,
      isAccessible ? 'מושב נגיש' : '',
    ].filter(Boolean).join(' | ');

    return (
      <button
        key={key}
        type="button"
        className={`${styles.seat} ${styles[state]}`}
        disabled={isBlocked}
        aria-label={description}
        aria-pressed={isSelected}

        title={description}
        onClick={() =>
          !adminView && onToggleSeat?.({
            seatId: meta.seatId,
            zoneName,
            rowNumber: row.rowNumber,
            seatNumber: seat.seatNumber,
            isAccessible,
            holdId: meta.holdId || null,
            holdExpiresAt: meta.holdExpiresAt || null,
          })
        }
      >
        {isAccessible ? '♿' : seat.seatNumber}
      </button>
    );
  }

  function renderZone(area) {
    const code = resolveAreaCode(area);
    const config = ZONE_CONFIG[code];

    if (!config) return null;

    const zoneName = area.name || area.zoneName;
    const price = priceByZone.get(code);
    const count = area.rows.reduce(
      (sum, row) => sum + row.seats.length,
      0
    );

    return (
      <section
        key={zoneName}
        className={`${styles.zone} ${styles[`zone${code}`]}`}
        style={{ '--zone-color': config.color }}
      >
        <header className={styles.zoneHeader}>
          <h3>{code} — {config.title}</h3>
          {!adminView && (
            <span className={styles.zonePrice}>
              {formatPrice(price)}
            </span>
          )}
          <small>{count} מושבים</small>
        </header>

        <div className={styles.rows}>
          {area.rows.map((row) => (
            <div
              className={styles.seatRow}
              key={row.rowNumber}
            >
              <span className={styles.rowNumber}>
                {row.rowNumber}
              </span>

              <div className={styles.rowSeats}>
                {row.seats.map((seat) =>
                  renderSeat(area, row, seat)
                )}
              </div>

              <span className={styles.rowNumber}>
                {row.rowNumber}
              </span>
            </div>
          ))}
        </div>
      </section>
    );
  }

  return (
    <div className={styles.hallShell} dir="rtl">
      <header className={styles.header}>
        <span className={styles.eyebrow}>
          SEATING PLAN
        </span>

        <h2>{adminView ? 'מפת האולם' : 'בחירת מקומות ישיבה'}</h2>

        <p>
          {totalSeats} מושבים · {areas.length} אזורי ישיבה
        </p>
      </header>

      <div className={styles.toolbar}>
        <div className={styles.legend}>
          <span>
            <i className={styles.availableDot} />
            פנוי לפי אזור
          </span>

          <span>
            <i className={styles.selectedDot} />
            נבחר
          </span>

          <span>
            <i className={styles.occupiedDot} />
            תפוס
          </span>

          <span>
            <i className={styles.heldDot} />
            שמור זמנית
          </span>

          <span>
            <i className={styles.accessibleDot} />
            נגיש
          </span>
        </div>

        <div className={styles.zoomControls} dir="ltr">
          <button
            type="button"
            aria-label="הקטנת המפה"
            onClick={() =>
              setZoom((z) => Math.max(0.75, z - 0.1))
            }
          >
            −
          </button>

          <span>{Math.round(zoom * 100)}%</span>

          <button
            type="button"
            aria-label="הגדלת המפה"
            onClick={() =>
              setZoom((z) => Math.min(1.5, z + 0.1))
            }
          >
            +
          </button>
        </div>
      </div>

      <div className={styles.viewport}>
        <div
          className={styles.hallLayout}
          style={{ zoom }}
          dir="ltr"
        >
          <div className={styles.stage}>
            <strong>STAGE</strong>
            <span>במה</span>
          </div>

          {areas.map(renderZone)}

          <div className={styles.entrance}>
            MAIN ENTRANCE
            <span>כניסה ראשית</span>
          </div>
        </div>
      </div>

      <p className={styles.hint}>
        העבירו את הסמן מעל מושב לצפייה בפרטיו ובמחירו
      </p>
    </div>
  );
}