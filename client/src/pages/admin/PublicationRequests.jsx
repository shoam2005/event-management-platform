import { useState } from 'react'
import { apiRequest } from '../../services/api.js'
import {
  getEventErrorMessage,
  hasPendingDeletionRequest,
} from '../../utils/eventStatus.js'
import ReasonForm from '../../components/events/ReasonForm.jsx'
import EventFullDetails from './EventFullDetails.jsx'
import './PublicationRequests.css'

const formatDate = (value) =>
  value ? new Date(value).toLocaleDateString('he-IL') : '—'

// ניהול בקשות פרסום: צפייה בכל פרטי האירוע, ואז אישור או דחייה עם סיבה.
// requests = תוצאת הטעינה מלוח המנהל. onActionDone = טעינה מחדש של כל הנתונים בלוח
export default function PublicationRequests({ requests, token, onActionDone }) {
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

  // ביצוע פעולה (אישור/דחייה) ורענון כל הנתונים בלוח בסיומה
  const runAction = async (event, action, body) => {
    setBusyId(event._id)
    setItemErrors((prev) => ({ ...prev, [event._id]: '' }))
    setSuccessMessage('')

    try {
      await apiRequest(`/admin/events/${event._id}/${action}`, {
        method: 'PATCH',
        token,
        body,
      })

      setSuccessMessage(
        action === 'approve'
          ? `הכנס "${event.title}" אושר ופורסם בקטלוג`
          : `בקשת הפרסום של "${event.title}" נדחתה והוחזרה למפיק`
      )
      setExpandedId(null)
      setRejectingId(null)
      onActionDone()
    } catch (err) {
      setItemErrors((prev) => ({
        ...prev,
        [event._id]: getEventErrorMessage(err, 'הפעולה נכשלה. נסו שוב'),
      }))

      // מצב האירוע השתנה בשרת – מרעננים כדי להציג את המצב העדכני
      if (err.status === 409 || err.status === 404) {
        onActionDone()
      }
    } finally {
      setBusyId(null)
    }
  }

  const handleApprove = (event) => {
    const confirmed = window.confirm(
      `לאשר ולפרסם את "${event.title}"?\n\nלאחר הפרסום הכנס יופיע בקטלוג ללקוחות ולא ניתן יהיה לערוך אותו.`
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
        <p className="admin-message">אין בקשות פרסום ממתינות</p>
      )}

      {!requests.loading && !requests.error && list.map((event) => {
        const organizer = event.organizerId
        const isExpanded = expandedId === event._id
        const isBusy = busyId === event._id
        // כשיש בקשת ביטול פתוחה – השרת חוסם אישור ודחייה של הפרסום
        const blockedByDeletion = hasPendingDeletionRequest(event)

        return (
          <article className="pub-card" key={event._id}>
            <div className="pub-card-header">
              <div>
                <h3>{event.title}</h3>
                <p className="pub-meta">
                  {organizer ? `${organizer.firstName} ${organizer.lastName}` : 'מפיק לא ידוע'}
                  {' · '}נשלח לאישור: {formatDate(event.submittedAt)}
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

            {blockedByDeletion && (
              <p className="pub-warning" role="note">
                המפיק ביקש לבטל את הכנס. יש לטפל קודם בבקשת הביטול בחלק
                &quot;בקשות ביטול ומחיקה&quot;, ורק אחר כך אפשר יהיה לאשר או לדחות את הפרסום.
              </p>
            )}

            {/* כל פרטי האירוע – כפתורי האישור והדחייה מופיעים רק אחרי הצפייה */}
            {isExpanded && (
              <div className="pub-details">
                <EventFullDetails event={event} />

                {itemErrors[event._id] && (
                  <p className="pub-error" role="alert">{itemErrors[event._id]}</p>
                )}

                {!blockedByDeletion && rejectingId === event._id && (
                  <ReasonForm
                    id={`reason-${event._id}`}
                    label="סיבת הדחייה (תוצג למפיק)"
                    placeholder="לדוגמה: חסר סדר יום מפורט"
                    submitLabel="שליחת דחייה"
                    busy={isBusy}
                    onSubmit={(reason) => runAction(event, 'reject', { reason })}
                    onCancel={() => setRejectingId(null)}
                  />
                )}

                {!blockedByDeletion && rejectingId !== event._id && (
                  <div className="pub-actions">
                    <button
                      type="button"
                      className="pub-approve-button"
                      disabled={isBusy}
                      onClick={() => handleApprove(event)}
                    >
                      {isBusy ? 'מאשר...' : 'אישור ופרסום'}
                    </button>
                    <button
                      type="button"
                      className="pub-secondary-button"
                      disabled={isBusy}
                      onClick={() => setRejectingId(event._id)}
                    >
                      דחייה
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
