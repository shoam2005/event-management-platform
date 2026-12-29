import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import { useAdminRequest } from '../../hooks/useAdminRequest.js'
import SeatingMap, { buildSeatKey } from '../../components/seatingMap/SeatingMap.jsx'
import './AdminDashboardPage.css'
import './AdminHallPage.css'

// ניהול האולם – תצוגת קריאה בלבד של מבנה האולם השמור ב-MongoDB.
// כל הנתונים והחישובים מגיעים מהשרת (GET /api/admin/halls). אין כאן עריכה

const SEAT_TYPE_LABELS = {
  regular: 'רגיל',
  vip: 'VIP',
  accessible: 'נגיש',
  other: 'סוג לא מוכר',
}

const seatTypeLabel = (type) => SEAT_TYPE_LABELS[type] || type

// נוסח ההתראות לפי הקוד שהשרת מחזיר
function warningText(warning) {
  switch (warning.code) {
    case 'capacity-mismatch':
      return `הקיבולת המוגדרת לאולם (${warning.capacity}) שונה ממספר המושבים בפועל לפי מבנה האולם (${warning.totalSeats}).`
    case 'zone-without-area':
      // התמחור במפת הישיבה מתבסס כרגע על אות האזור (A–E), ולכן שם שונה
      // אינו חוסם מחיר – אבל המפיק רואה בטופס שם וקיבולת שאינם תואמים לאולם
      return `לאזור "${warning.zone}" אין Area באותו שם. המחיר במפת הישיבה מותאם כרגע לפי אות האזור, אבל המפיקים רואים בטופס האירוע שם וקיבולת שאינם תואמים למבנה האולם.`
    case 'area-capacity-mismatch':
      return `הקיבולת של ה-Area "${warning.zone}" (${warning.areaCapacity}) שונה ממספר המושבים באזור (${warning.seatCount}).`
    case 'zone-not-on-map':
      return `שם האזור "${warning.zone}" אינו בתבנית "Zone A" עד "Zone E", ולכן הוא לא יוצג במפת הישיבה.`
    case 'area-without-zone':
      return `ה-Area "${warning.area}" (קיבולת ${warning.capacity}) אינו תואם לאף אזור באולם.`
    case 'duplicate-area-name':
      return `קיימים כמה Areas בשם "${warning.area}". ההשוואה נעשתה מול הראשון בלבד.`
    default:
      return 'נמצאה אי-התאמה בנתוני האולם.'
  }
}

function Warnings({ warnings }) {
  if (!warnings.length) {
    return null
  }

  return (
    <div className="hall-warnings" role="alert">
      <strong>נמצאו אי-התאמות בנתונים ({warnings.length})</strong>
      <ul>
        {warnings.map((warning, index) => (
          <li key={`${warning.code}-${index}`}>{warningText(warning)}</li>
        ))}
      </ul>
      <span className="hall-warnings-note">הנתונים לא תוקנו אוטומטית.</span>
    </div>
  )
}

// מבנה האולם במפת הישיבה של הצוות, במצב adminView: כותרת "מפת האולם",
// בלי מחירים ובלי מצב מכירה, ולחיצה על מושב לא עושה דבר. המושבים
// מסומנים כ"פנויים" רק כדי שיוצגו בצבעי האזור – אין כאן נתוני מכירה
function HallLayout({ zones }) {
  const areas = useMemo(
    () =>
      zones.map((zone) => ({
        name: zone.name,
        rows: zone.rows.map((row) => ({
          rowNumber: row.rowNumber,
          seats: row.seats.map((seat) => ({
            seatNumber: seat.seatNumber,
            seatType: seat.seatType,
            isAccessible: seat.seatType === 'accessible',
          })),
        })),
      })),
    [zones]
  )

  const seatMetaByKey = useMemo(() => {
    const map = {}

    for (const zone of areas) {
      for (const row of zone.rows) {
        for (const seat of row.seats) {
          const key = buildSeatKey(zone.name, row.rowNumber, seat.seatNumber)
          map[key] = {
            seatId: key,
            status: 'available',
            isAccessible: seat.isAccessible,
          }
        }
      }
    }

    return map
  }, [areas])

  return (
    <div className="hall-layout">
      <p className="hall-layout-note">
        תצוגת מבנה בלבד: הצבעים מציינים אזורים ומושבים נגישים, ואינם מצב מכירה של אירוע.
        המחירים נקבעים לכל אירוע בנפרד.
      </p>
      <SeatingMap areas={areas} seatMetaByKey={seatMetaByKey} adminView />
    </div>
  )
}

function HallSection({ hall, seatTypes }) {
  // עמודות לפי סוגי המושבים שבמודל, ובנוסף "סוג לא מוכר" אם נמצא כזה
  const typeColumns = hall.seatTypes.other ? [...seatTypes, 'other'] : seatTypes

  const cards = [
    { label: 'שם האולם', value: hall.name, isText: true },
    { label: 'מספר אזורים', value: hall.zoneCount },
    { label: 'סך המושבים בפועל', value: hall.totalSeats },
    { label: 'קיבולת מוגדרת', value: hall.capacity },
    { label: 'מספר שורות', value: hall.rowCount },
    ...typeColumns.map((type) => ({
      label: `מושבים מסוג ${seatTypeLabel(type)}`,
      value: hall.seatTypes[type] || 0,
    })),
  ]

  return (
    <section className="admin-section" aria-labelledby={`hall-${hall._id}`}>
      <h2 id={`hall-${hall._id}`}>{hall.name}</h2>

      <div className="admin-stats-grid">
        {cards.map((card) => (
          <div className="admin-stat-card" key={card.label}>
            <span className={card.isText ? 'admin-stat-value hall-stat-text' : 'admin-stat-value'}>
              {card.value}
            </span>
            <span className="admin-stat-label">{card.label}</span>
          </div>
        ))}
      </div>

      <Warnings warnings={hall.warnings} />

      <h3 className="hall-subtitle">אזורי האולם</h3>
      <div className="admin-table-wrapper">
        <table className="admin-table">
          <thead>
            <tr>
              <th scope="col">אזור</th>
              <th scope="col">שורות</th>
              <th scope="col">מושבים בפועל</th>
              <th scope="col">קיבולת ב-Area</th>
              {typeColumns.map((type) => (
                <th scope="col" key={type}>{seatTypeLabel(type)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {hall.zones.map((zone) => {
              const capacityMismatch = zone.area && zone.area.capacity !== zone.seatCount

              return (
                <tr key={zone.name}>
                  <td className="admin-cell-strong">{zone.name}</td>
                  <td>{zone.rowCount}</td>
                  <td>{zone.seatCount}</td>
                  <td className={!zone.area || capacityMismatch ? 'hall-cell-warning' : undefined}>
                    {zone.area ? zone.area.capacity : 'אין Area תואם'}
                  </td>
                  {typeColumns.map((type) => (
                    <td key={type}>{zone.seatTypes[type] || 0}</td>
                  ))}
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">סה&quot;כ</th>
              <td>{hall.rowCount}</td>
              <td>{hall.totalSeats}</td>
              <td>—</td>
              {typeColumns.map((type) => (
                <td key={type}>{hall.seatTypes[type] || 0}</td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>

      <h3 className="hall-subtitle">מבנה האולם</h3>
      <HallLayout zones={hall.zones} />
    </section>
  )
}

export default function AdminHallPage() {
  const { token } = useAuth()
  const overview = useAdminRequest('/admin/halls', token)
  const data = overview.data
  const halls = data?.halls || []
  const areas = data?.areas || []

  return (
    <div className="admin-dashboard">
      <header className="admin-header">
        <h1>ניהול האולם</h1>
        <p>תצוגת קריאה בלבד של מבנה האולם השמור במערכת: אזורים, שורות, מושבים וקיבולת.</p>
        <Link className="hall-back-link" to="/admin">→ חזרה ללוח הבקרה</Link>
      </header>

      {overview.loading && <p className="admin-message">טוען את נתוני האולם...</p>}

      {!overview.loading && overview.error && (
        <div className="admin-message admin-message-error">
          <span>{overview.error}</span>
          <button type="button" className="admin-retry-button" onClick={overview.reload}>
            נסה שוב
          </button>
        </div>
      )}

      {!overview.loading && !overview.error && data && (
        <>
          {halls.length === 0 && (
            <p className="admin-message">לא נמצא אולם במערכת.</p>
          )}

          {halls.map((hall) => (
            <HallSection key={hall._id} hall={hall} seatTypes={data.seatTypes} />
          ))}

          <section className="admin-section">
            <h2>Areas (אזורי תמחור)</h2>
            <p className="hall-section-note">
              Areas משמשים לקביעת מחיר לכל אזור באירוע, ומותאמים לאזורי האולם לפי השם.
            </p>

            <Warnings warnings={data.warnings} />

            {areas.length === 0 ? (
              <p className="admin-message">לא הוגדרו Areas במערכת.</p>
            ) : (
              <div className="admin-table-wrapper">
                <table className="admin-table hall-areas-table">
                  <thead>
                    <tr>
                      <th scope="col">שם</th>
                      <th scope="col">קיבולת מוגדרת</th>
                      <th scope="col">תואם לאזור באולם</th>
                    </tr>
                  </thead>
                  <tbody>
                    {areas.map((area) => (
                      <tr key={area._id}>
                        <td className="admin-cell-strong">{area.name}</td>
                        <td>{area.capacity}</td>
                        <td className={area.matchesZone ? undefined : 'hall-cell-warning'}>
                          {area.matchesZone ? 'כן' : 'לא'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  )
}
