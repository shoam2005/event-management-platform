import './PublicationRequests.css'

const formatDate = (value) =>
  value ? new Date(value).toLocaleDateString('he-IL') : '—'

// כל פרטי האירוע לבדיקת המנהל לפני החלטה: תמונה, תאריך, שעות, מפיק,
// תיאור, סדר יום ותמחור. משותף לבקשות פרסום ולבקשות ביטול
export default function EventFullDetails({ event }) {
  const organizer = event.organizerId

  return (
    <>
      {event.image && (
        <img className="pub-image" src={event.image} alt={`תמונת הכנס ${event.title}`} />
      )}

      <dl className="pub-facts">
        <div>
          <dt>תאריך</dt>
          <dd>{formatDate(event.eventDate)}</dd>
        </div>
        <div>
          <dt>שעות</dt>
          <dd>{event.startTime} - {event.endTime}</dd>
        </div>
        <div>
          <dt>מפיק</dt>
          <dd>
            {organizer ? (
              <>
                {organizer.firstName} {organizer.lastName}
                <span className="pub-muted">{organizer.email}</span>
                <span className="pub-muted" dir="ltr">{organizer.phone}</span>
              </>
            ) : '—'}
          </dd>
        </div>
      </dl>

      <h4>תיאור</h4>
      <p className="pub-description">{event.description}</p>

      <h4>סדר יום</h4>
      {event.agenda?.length ? (
        <ol className="pub-agenda">
          {event.agenda.map((item, index) => (
            <li key={item._id || index}>
              <strong>{item.title}</strong>
              {item.description && <span>{item.description}</span>}
            </li>
          ))}
        </ol>
      ) : (
        <p className="pub-muted">לא הוגדר סדר יום</p>
      )}

      <h4>תמחור</h4>
      <div className="admin-table-wrapper">
        <table className="admin-table pub-pricing">
          <thead>
            <tr>
              <th>אזור</th>
              <th>קיבולת</th>
              <th>מחיר</th>
            </tr>
          </thead>
          <tbody>
            {(event.pricingTiers || []).map((tier, index) => (
              <tr key={tier._id || index}>
                <td>{tier.areaId?.name || 'אזור לא ידוע'}</td>
                <td>{tier.areaId?.capacity ?? '—'}</td>
                <td>₪{tier.price}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
