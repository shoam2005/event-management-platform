import { useState } from 'react'
import { apiRequest } from '../../services/api.js'
import {
  PUBLICATION_LABELS,
  getEventErrorMessage,
  getPublicationStatus,
} from '../../utils/eventStatus.js'
import ReasonForm from '../../components/events/ReasonForm.jsx'
import EventFullDetails from './EventFullDetails.jsx'
import './PublicationRequests.css'

const formatDate = (value) =>
  value ? new Date(value).toLocaleDateString('he-IL') : '—'

// מה יקרה אם המנהל יאשר את הבקשה – לפי מצב הפרסום (כמו בשרת)
function getApprovalOutcome(event) {
  if (getPublicationStatus(event) === 'pending') {
    return {
      buttonLabel: 'אישור ומחיקה',
      explanation:
        'הכנס עדיין לא פורסם, ולכן הוא יימחק לצמיתות יחד עם המושבים שלו. ' +
        'אם נמצאו לו הזמנות או כרטיסים, הוא יבוטל במקום להימחק.',
    }
  }

  return {
    buttonLabel: 'אישור וביטול הכנס',
    explanation:
      'הכנס פורסם, ולכן הוא לא יימחק אלא יסומן כמבוטל: הוא יוסר מהקטלוג ' +
      'והמכירה תיחסם. הזמנות וכרטיסים קיימים נשמרים, ואין החזר כספי אוטומטי.',
  }
}

// ניהול בקשות ביטול ומחיקה של מפיקים: צפייה בפרטים, ואז אישור או דחייה עם תגובה.
// requests = תוצאת הטעינה מלוח המנהל. onActionDone = טעינה מחדש של כל הנתונים בלוח
export default function DeletionRequests({ requests, token, onActionDone }) {
  const [expandedId, setExpandedId] = useState(null)
  const [rejectingId, setRejectingId] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [itemErrors, setItemErrors] = useState({})
  const [successMessage, setSuccessMessage] = useState('')

  const list = requests.data?.events || []

  const toggleDetails = (id) => {
    setExpandedId((current) => (current === id ? null : id))
    setRejectingId(null)
  }

  const runAction = async (event, action, body) => {
    setBusyId(event._id)
    setItemErrors((prev) => ({ ...prev, [event._id]: '' }))
    setSuccessMessage('')

    try {
      const data = await apiRequest(`/admin/events/${event._id}/deletion/${action}`, {
        method: 'PATCH',
        token,
        body,
      })

      if (action === 'reject') {
        setSuccessMessage(
          `בקשת הביטול של "${event.title}" נדחתה. התגובה תוצג למפיק, והמכירה מתחדשת אם הכנס פתוח למכירה`
        )
      } else if (data.action === 'deleted') {
        setSuccessMessage(`הכנס "${event.title}" נמחק`)
      } else {
        setSuccessMessage(`הכנס "${event.title}" בוטל והוסר מהקטלוג`)
      }

      setExpandedId(null)
      setRejectingId(null)
      onActionDone()
    } catch (err) {
      setItemErrors((prev) => ({
        ...prev,
        [event._id]: getEventErrorMessage(err, 'הפעולה נכשלה. נסו שוב'),
      }))

      if (err.status === 409 || err.status === 404) {
        onActionDone()
      }
    } finally {
      setBusyId(null)
    }
  }

  const handleApprove = (event) => {
    const outcome = getApprovalOutcome(event)
    const confirmed = window.confirm(
      `לאשר את בקשת הביטול של "${event.title}"?\n\n${outcome.explanation}\n\nלא ניתן לבטל את הפעולה.`
    )

    if (confirmed) {
      runAction(event, 'approve')
    }
  }

  return (
    <div className="pub-requests">
      {successMessage && (
        <p className="pub-success" role="status">{successMessage}</p>
      )}

      {requests.loading && <p className="admin-message">טוען...</p>}

      {!requests.loading && requests.error && (
        <div className="admin-message admin-message-error">
          <span>{requests.error}</span>
          <button type="button" className="admin-retry-button" onClick={requests.reload}>
            נסה שוב
          </button>
        </div>
      )}

      {!requests.loading && !requests.error && list.length === 0 && (
        <p className="admin-message">אין בקשות ביטול ממתינות</p>
      )}

      {!requests.loading && !requests.error && list.map((event) => {
        const organizer = event.organizerId
        const publication = getPublicationStatus(event)
        const isExpanded = expandedId === event._id
        const isBusy = busyId === event._id
        const outcome = getApprovalOutcome(event)

        return (
          <article className="pub-card" key={event._id}>
            <div className="pub-card-header">
              <div>
                <h3>
                  {event.title}{' '}
                  <span className={`admin-badge admin-badge-${publication}`}>
                    {PUBLICATION_LABELS[publication] || publication}
                  </span>
                </h3>
                <p className="pub-meta">
                  {organizer ? `${organizer.firstName} ${organizer.lastName}` : 'מפיק לא ידוע'}
                  {' · '}הבקשה נשלחה: {formatDate(event.deletionRequest?.requestedAt)}
                  {' · '}מועד הכנס: {formatDate(event.eventDate)}
                </p>
              </div>

              <button
                type="button"
                className="pub-secondary-button"
                aria-expanded={isExpanded}
                onClick={() => toggleDetails(event._id)}
              >
                {isExpanded ? 'הסתרת פרטים' : 'צפייה בפרטים'}
              </button>
            </div>

            <div className="pub-note">
              <strong>סיבת הבקשה של המפיק:</strong>
              {event.deletionRequest?.reason}
            </div>

            {publication === 'published' && (
              <p className="pub-warning" role="note">
                מכירת הכרטיסים ושריון המושבים לכנס זה מושהים עד להחלטה.
              </p>
            )}

            {isExpanded && (
              <div className="pub-details">
                <EventFullDetails event={event} />

                <p className="pub-warning" role="note">
                  <strong>אם הבקשה תאושר: </strong>
                  {outcome.explanation}
                </p>

                {itemErrors[event._id] && (
                  <p className="pub-error" role="alert">{itemErrors[event._id]}</p>
                )}

                {rejectingId === event._id ? (
                  <ReasonForm
                    id={`deletion-reject-${event._id}`}
                    label="תגובה למפיק (סיבת הדחייה)"
                    placeholder="לדוגמה: כבר נמכרו כרטיסים, יש לתאם מועד חלופי"
                    submitLabel="דחיית הבקשה"
                    busy={isBusy}
                    onSubmit={(reason) => runAction(event, 'reject', { reason })}
                    onCancel={() => setRejectingId(null)}
                  />
                ) : (
                  <div className="pub-actions">
                    <button
                      type="button"
                      className="pub-reject-button"
                      disabled={isBusy}
                      onClick={() => handleApprove(event)}
                    >
                      {isBusy ? 'מבצע...' : outcome.buttonLabel}
                    </button>
                    <button
                      type="button"
                      className="pub-secondary-button"
                      disabled={isBusy}
                      onClick={() => setRejectingId(event._id)}
                    >
                      דחיית הבקשה
                    </button>
                  </div>
                )}
              </div>
            )}
          </article>
        )
      })}
    </div>
  )
}
