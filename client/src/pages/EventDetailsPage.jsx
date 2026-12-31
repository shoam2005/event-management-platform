import { useParams, Link } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { ArrowRight, ArrowLeft } from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'
import { fetchEventById } from '../services/api.js'
import SalesNotice from '../components/events/SalesNotice.jsx'
import { getSalesNotice } from '../utils/eventStatus.js'
import LoadingSpinner from '../common/LoadingSpinner.jsx'
import './EventDetailsPage.css'

export default function EventDetailsPage() {
  const { id } = useParams()
  const { token, isAuthLoading, logout } = useAuth()

  const [event, setEvent] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // שליפת פרטי האירוע
  useEffect(() => {
    if (isAuthLoading || !token) return

    let active = true

    const fetchEvent = async () => {
      setLoading(true)
      setError('')
      setEvent(null)

      try {
        const data = await fetchEventById(id, token)

        if (active) {
          setEvent(data.event)
        }
      } catch (err) {
        if (!active) return

        if (err.status === 401) {
          logout()
          return
        }

        if (err.status === 404) {
          setError('האירוע לא נמצא.')
        } else {
          setError('אירעה שגיאה בטעינת האירוע.')
        }
      } finally {
        if (active) {
          setLoading(false)
        }
      }
    }

    fetchEvent()

    return () => {
      active = false
    }
  }, [id, token, isAuthLoading, logout])

  if (loading) {
    return <LoadingSpinner message="טוען פרטי אירוע..." />
  }

  if (error) {
    return <p className="details-message">{error}</p>
  }

  if (!event) {
    return <p className="details-message">האירוע לא נמצא.</p>
  }

  const salesNotice = getSalesNotice(event.salesStatus, event.publicationStatus)

  return (
    <div className="event-details-page" dir="rtl">
      {/* כפתור חזרה - למעלה בצד ימין */}
      <div className="details-top-actions">
        <Link className="back-link" to="/events">
          <ArrowRight size={18} aria-hidden="true" />
          חזרה
        </Link>
      </div>

      {/* כרטיסיית האירוע */}
      <div className="details-card">
        {/* תמונת האירוע */}
        <div className="details-image">
          {event.image ? (
            <img src={event.image} alt={event.title} />
          ) : (
            <div className="details-image-placeholder">תמונת האירוע</div>
          )}
        </div>

        <div className="details-content">
          <p className="details-eyebrow">פרטי האירוע</p>

          <h1 className="event-details-title">{event.title}</h1>

          <p className="event-details-description">{event.description}</p>

          {/* תאריך ושעות האירוע */}
          <div className="details-meta-grid">
            <div className="details-meta-item">
              <span>תאריך האירוע</span>

              <strong>{new Date(event.eventDate).toLocaleDateString('he-IL')}</strong>
            </div>

            <div className="details-meta-item">
              <span>שעות האירוע</span>

              <strong>
                <bdi>
                  {event.startTime} - {event.endTime}
                </bdi>
              </strong>
            </div>
          </div>

          {/* סדר היום */}
          {event.agenda && event.agenda.length > 0 && (
            <section className="agenda-section">
              <h2>סדר היום</h2>

              <div className="agenda-list">
                {event.agenda.map((item, index) => (
                  <div className="agenda-item" key={item._id || index}>
                    <h3>
                      {index + 1}. {item.title}
                    </h3>

                    {item.description && <p>{item.description}</p>}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* כפתור בחירת מושבים - למטה במרכז */}
          <div className="details-actions">
            {salesNotice ? (
              <SalesNotice
                salesStatus={event.salesStatus}
                publicationStatus={event.publicationStatus}
              />
            ) : (
              <Link className="seating-link" to={`/events/${event._id}/seating`} state={{ event }}>
                לבחירת מושבים
                <ArrowLeft className="seating-link-arrow" size={20} aria-hidden="true" />
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
