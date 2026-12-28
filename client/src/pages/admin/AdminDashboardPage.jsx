import { Fragment, useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import { apiRequest } from '../../services/api.js'
import {
  PUBLICATION_LABELS,
  SALES_LABELS,
  canAdminCancel,
  getEventErrorMessage,
  getPublicationStatus,
  hasEnded,
  hasPendingDeletionRequest,
} from '../../utils/eventStatus.js'
import ReasonForm from '../../components/events/ReasonForm.jsx'
import PublicationRequests from './PublicationRequests.jsx'
import DeletionRequests from './DeletionRequests.jsx'
import './AdminDashboardPage.css'

// תרגום ערכי השרת לעברית
const STATUS_LABELS = {
  upcoming: 'קרוב',
  ongoing: 'מתקיים',
  completed: 'הסתיים',
  cancelled: 'בוטל',
}
const formatDate = (value) =>
  value ? new Date(value).toLocaleDateString('he-IL') : '—'

// Hook לטעינת נתונים מנתיב מנהל, עם מצב טעינה, שגיאה וטעינה מחדש.
// הדגל active מונע עדכון מצב מתשובה שהגיעה אחרי שהרכיב כבר לא מוצג
function useAdminRequest(path, token) {
  const [state, setState] = useState({ data: null, loading: true, error: '' })
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true

    apiRequest(path, { token })
      .then((data) => {
        if (active) {
          setState({ data, loading: false, error: '' })
        }
      })
      .catch(() => {
        if (active) {
          setState({ data: null, loading: false, error: 'שגיאה בטעינת הנתונים' })
        }
      })

    return () => {
      active = false
    }
  }, [path, token, reloadKey])

  const reload = useCallback(() => {
    setState((prev) => ({ ...prev, loading: true, error: '' }))
    setReloadKey((key) => key + 1)
  }, [])

  return { ...state, reload }
}

// תצוגה אחידה למצבי טעינה, שגיאה ורשימה ריקה. מחזירה null כשיש נתונים להצגה
function SectionStatus({ loading, error, isEmpty, emptyText, onRetry }) {
  if (loading) {
    return <p className="admin-message">טוען...</p>
  }

  if (error) {
    return (
      <div className="admin-message admin-message-error">
        <span>{error}</span>
        <button type="button" className="admin-retry-button" onClick={onRetry}>
          נסה שוב
        </button>
      </div>
    )
  }

  if (isEmpty) {
    return <p className="admin-message">{emptyText}</p>
  }

  return null
}

export default function AdminDashboardPage() {
  const { token } = useAuth()

  const stats = useAdminRequest('/admin/stats', token)
  const events = useAdminRequest('/admin/events', token)
  // מציגים רק מפיקים רשומים, דרך הנתיב הקיים עם סינון לפי תפקיד
  const organizers = useAdminRequest('/admin/users?role=organizer', token)
  const requests = useAdminRequest('/admin/events?publicationStatus=pending', token)
  const deletionRequests = useAdminRequest('/admin/events?deletionRequest=pending', token)

  // ביטול ישיר מטבלת האירועים
  const [cancellingId, setCancellingId] = useState(null)
  const [cancelBusy, setCancelBusy] = useState(false)
  const [cancelError, setCancelError] = useState('')
  const [tableMessage, setTableMessage] = useState('')

  // אחרי כל פעולה – טעינה מחדש של כל מה שמושפע, בלי רענון ידני
  const reloadStats = stats.reload
  const reloadEvents = events.reload
  const reloadRequests = requests.reload
  const reloadDeletionRequests = deletionRequests.reload
  const refreshAfterAction = useCallback(() => {
    reloadRequests()
    reloadDeletionRequests()
    reloadStats()
    reloadEvents()
  }, [reloadRequests, reloadDeletionRequests, reloadStats, reloadEvents])

  const openCancelForm = (eventId) => {
    setCancellingId(eventId)
    setCancelError('')
    setTableMessage('')
  }

  // ביטול ישיר של אירוע עם סיבה, אחרי אישור נוסף
  const handleCancelEvent = async (event, reason) => {
    const confirmed = window.confirm(
      `לבטל את "${event.title}"?\n\nהכנס יוסר מהקטלוג והמכירה תיחסם. ההזמנות והכרטיסים הקיימים נשמרים, ואין החזר כספי אוטומטי. לא ניתן לבטל את הפעולה.`
    )

    if (!confirmed) {
      return
    }

    setCancelBusy(true)
    setCancelError('')

    try {
      await apiRequest(`/admin/events/${event._id}/cancel`, {
        method: 'PATCH',
        token,
        body: { reason },
      })

      setCancellingId(null)
      setTableMessage(`הכנס "${event.title}" בוטל`)
      refreshAfterAction()
    } catch (err) {
      setCancelError(getEventErrorMessage(err, 'ביטול הכנס נכשל. נסו שוב'))

      if (err.status === 409 || err.status === 404) {
        refreshAfterAction()
      }
    } finally {
      setCancelBusy(false)
    }
  }

  // כרטיסי הסטטיסטיקה – רק נתונים אמיתיים מהשרת
  const statCards = stats.data
    ? [
        { label: 'סך האירועים', value: stats.data.events.total },
        { label: 'אירועים שפורסמו', value: stats.data.events.published },
        { label: 'טיוטות', value: stats.data.events.draft },
        { label: 'בקשות פרסום ממתינות', value: stats.data.events.pending },
        { label: 'בקשות ביטול ממתינות', value: stats.data.events.pendingDeletion ?? 0 },
        { label: 'אירועים שבוטלו', value: stats.data.events.cancelled },
        { label: 'לקוחות', value: stats.data.users.customers },
        { label: 'מפיקים', value: stats.data.users.organizers },
      ]
    : []

  const eventList = events.data?.events || []
  const organizerList = organizers.data?.users || []

  return (
    <div className="admin-dashboard" dir="rtl">
      <header className="admin-header">
        <h1>לוח הבקרה של המנהל</h1>
        <p>תמונת מצב של האירועים והמפיקים במערכת</p>
      </header>

      {/* סטטיסטיקות */}
      <section className="admin-section">
        <SectionStatus
          loading={stats.loading}
          error={stats.error}
          onRetry={stats.reload}
        />
        {!stats.loading && !stats.error && (
          <div className="admin-stats-grid">
            {statCards.map((card) => (
              <div className="admin-stat-card" key={card.label}>
                <span className="admin-stat-value">{card.value}</span>
                <span className="admin-stat-label">{card.label}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* בקשות פרסום ממתינות */}
      <section className="admin-section">
        <h2>בקשות פרסום</h2>
        <PublicationRequests
          requests={requests}
          token={token}
          onActionDone={refreshAfterAction}
        />
      </section>

      {/* בקשות ביטול ומחיקה של מפיקים */}
      <section className="admin-section">
        <h2>בקשות ביטול ומחיקה</h2>
        <DeletionRequests
          requests={deletionRequests}
          token={token}
          onActionDone={refreshAfterAction}
        />
      </section>

      {/* קישור ללוח הבקרה של המפיק */}
      <Link to="/organizer" className="admin-link-card">
        <strong>מעבר ללוח הבקרה של המפיק ←</strong>
        <span>
          בלוח המפיק מוצגים רק אירועים שהמשתמש המחובר יצר. האירועים של כל
          המפיקים מוצגים בטבלה שלמטה.
        </span>
      </Link>

      {/* כל האירועים */}
      <section className="admin-section">
        <h2>כל האירועים</h2>
        <SectionStatus
          loading={events.loading}
          error={events.error}
          isEmpty={eventList.length === 0}
          emptyText="אין עדיין אירועים במערכת"
          onRetry={events.reload}
        />
        {tableMessage && (
          <p className="admin-table-message" role="status">{tableMessage}</p>
        )}
        {!events.loading && !events.error && eventList.length > 0 && (
          <div className="admin-table-wrapper">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>שם האירוע</th>
                  <th>תאריך ושעות</th>
                  <th>מפיק</th>
                  <th>פרסום</th>
                  <th>סטטוס</th>
                  <th>מכירה</th>
                  <th>פעולות</th>
                </tr>
              </thead>
              <tbody>
                {eventList.map((event) => {
                  // אירוע ישן ללא השדה נחשב מפורסם, כמו בקטלוג
                  const publication = getPublicationStatus(event)
                  const organizer = event.organizerId
                  const isCancelling = cancellingId === event._id

                  return (
                    <Fragment key={event._id}>
                    <tr>
                      <td className="admin-cell-strong">{event.title}</td>
                      <td>
                        {formatDate(event.eventDate)}
                        <div className="admin-cell-muted">
                          {event.startTime} - {event.endTime}
                        </div>
                      </td>
                      <td>
                        {organizer ? (
                          <>
                            {organizer.firstName} {organizer.lastName}
                            <div className="admin-cell-muted">{organizer.email}</div>
                          </>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>
                        <span className={`admin-badge admin-badge-${publication}`}>
                          {PUBLICATION_LABELS[publication] || publication}
                        </span>
                      </td>
                      <td>
                        {/* "הסתיים" מחושב מהזמן (hasEnded), גם כשה-status במסד עדיין upcoming */}
                        {hasEnded(event) && event.status !== 'cancelled' ? (
                          <span className="admin-badge admin-badge-ended">הסתיים</span>
                        ) : (
                          <span className={`admin-badge admin-badge-${event.status}`}>
                            {STATUS_LABELS[event.status] || event.status}
                          </span>
                        )}
                        {hasPendingDeletionRequest(event) && (
                          <div className="admin-cell-muted">יש בקשת ביטול פתוחה</div>
                        )}
                      </td>
                      <td>
                        <span className={`admin-badge admin-badge-sales-${event.salesStatus}`}>
                          {SALES_LABELS[event.salesStatus] || '—'}
                        </span>
                      </td>
                      <td>
                        {canAdminCancel(event) ? (
                          <button
                            type="button"
                            className="admin-cancel-button"
                            disabled={isCancelling}
                            onClick={() => openCancelForm(event._id)}
                          >
                            ביטול אירוע
                          </button>
                        ) : (
                          <span className="admin-cell-muted">—</span>
                        )}
                      </td>
                    </tr>

                    {/* טופס ביטול ישיר – נפתח בשורה נפרדת מתחת לאירוע */}
                    {isCancelling && (
                      <tr className="admin-cancel-row">
                        <td colSpan={7}>
                          <ReasonForm
                            id={`cancel-${event._id}`}
                            label={`סיבת הביטול של "${event.title}" (תוצג למפיק)`}
                            hint="הכנס יוסר מהקטלוג והמכירה תיחסם. הזמנות וכרטיסים קיימים נשמרים, ואין החזר כספי אוטומטי."
                            placeholder="לדוגמה: האולם אינו זמין במועד הכנס"
                            submitLabel="ביטול הכנס"
                            busyLabel="מבטל..."
                            busy={cancelBusy}
                            onSubmit={(reason) => handleCancelEvent(event, reason)}
                            onCancel={() => setCancellingId(null)}
                          />
                          {cancelError && (
                            <p className="admin-cancel-error" role="alert">{cancelError}</p>
                          )}
                        </td>
                      </tr>
                    )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* מפיקים רשומים */}
      <section className="admin-section">
        <h2>מפיקים רשומים</h2>
        <SectionStatus
          loading={organizers.loading}
          error={organizers.error}
          isEmpty={organizerList.length === 0}
          emptyText="אין עדיין מפיקים רשומים"
          onRetry={organizers.reload}
        />
        {!organizers.loading && !organizers.error && organizerList.length > 0 && (
          <div className="admin-table-wrapper">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>שם</th>
                  <th>אימייל</th>
                  <th>טלפון</th>
                  <th>הצטרפות</th>
                </tr>
              </thead>
              <tbody>
                {organizerList.map((organizer) => (
                  <tr key={organizer._id}>
                    <td className="admin-cell-strong">
                      {organizer.firstName} {organizer.lastName}
                    </td>
                    <td>{organizer.email}</td>
                    <td dir="ltr" className="admin-cell-phone">{organizer.phone}</td>
                    <td>{formatDate(organizer.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
