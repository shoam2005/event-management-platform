import { useEffect, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { CalendarDays, Clock, Download } from 'lucide-react'

import { useAuth } from '../../context/AuthContext.jsx'
import { apiRequest } from '../../services/api.js'
import LoadingSpinner from '../../common/LoadingSpinner.jsx'

import './EventTicket.css'

const TICKET_IMAGE = '/images/noble-hall-ticket.png'

function formatDate(date) {
  if (!date) return ''

  return new Date(date).toLocaleDateString('he-IL')
}

function formatTime(time) {
  if (!time) return ''

  return time
}

function EventTicket() {
  const { id } = useParams()
  const [searchParams] = useSearchParams()
  const printTicketId = searchParams.get('printTicketId')
  const { token, user } = useAuth()

  const [event, setEvent] = useState(null)
  const [tickets, setTickets] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // ניהול מצב ההורדה של כל כרטיס בנפרד
  const [downloadingTickets, setDownloadingTickets] = useState(() => new Set())

  // מניעת הורדה כפולה של אותו כרטיס
  const downloadsInProgress = useRef(new Set())

  async function handleDownloadTicket(ticketId) {
    if (downloadsInProgress.current.has(ticketId)) return

    downloadsInProgress.current.add(ticketId)

    setDownloadingTickets((prev) => {
      const next = new Set(prev)
      next.add(ticketId)
      return next
    })

    try {
      // כתובת השרת
      const RAW_BASE = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '')

      const API_BASE = RAW_BASE
        ? RAW_BASE.endsWith('/api')
          ? RAW_BASE
          : `${RAW_BASE}/api`
        : '/api'

      // בקשה להורדת ה-PDF
      const response = await fetch(`${API_BASE}/tickets/${ticketId}/pdf`, {
        headers: {
          Authorization: `Bearer ${token}`,
          'X-Client-Origin': window.location.origin,
        },
      })

      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw new Error(data.message || 'שגיאה בהורדת הכרטיס')
      }

      // קבלת הקובץ מהשרת
      const blob = await response.blob()

      // יצירת כתובת זמנית לקובץ
      const downloadUrl = window.URL.createObjectURL(blob)

      // יצירת קישור להורדה
      const link = document.createElement('a')
      link.href = downloadUrl
      link.download = `ticket-${ticketId}.pdf`

      document.body.appendChild(link)
      link.click()
      link.remove()

      // שחרור הכתובת הזמנית
      window.setTimeout(() => {
        window.URL.revokeObjectURL(downloadUrl)
      }, 1000)
    } catch (error) {
      console.error('Error downloading ticket:', error)
      alert(error.message || 'אירעה שגיאה בהורדת הכרטיס')
    } finally {
      // סיום מצב הטעינה
      downloadsInProgress.current.delete(ticketId)

      setDownloadingTickets((prev) => {
        const next = new Set(prev)
        next.delete(ticketId)
        return next
      })
    }
  }

  useEffect(() => {
    async function fetchTickets() {
      try {
        setLoading(true)
        setError('')

        const data = await apiRequest(`/tickets/my-tickets/${id}`, {
          token,
        })

        setEvent(data.event)
        setTickets(data.tickets)
      } catch (error) {
        setError(error.message || 'אירעה שגיאה בטעינת הכרטיסים')
      } finally {
        setLoading(false)
      }
    }

    fetchTickets()
  }, [id, token])

  if (loading) {
    return (
      <div className="event-tickets-page" dir="rtl">
        <LoadingSpinner message="טוען את פרטי האירוע והכרטיסים..." />
      </div>
    )
  }

  if (error) {
    return <div className="tickets-error">{error}</div>
  }

  if (!event) {
    return <div className="tickets-error">לא נמצאו פרטי אירוע</div>
  }

  const attendeeName = user?.fullName || `${user?.firstName || ''} ${user?.lastName || ''}`.trim()

  return (
    <main className={`event-tickets-page ${printTicketId ? 'ticket-print-mode' : ''}`} dir="rtl">
      {/* פרטי האירוע */}
      <section className="event-info">
        {/* תמונת האירוע */}
        {event.image && <img className="event-info-image" src={event.image} alt={event.title} />}

        <div className="event-info-content">
          <h1>{event.title}</h1>

          {/* תיאור האירוע */}
          {event.description && <p className="event-info-description">{event.description}</p>}

          {/* תאריך ושעות */}
          <div className="event-info-details">
            <div className="event-info-item">
              <CalendarDays aria-hidden="true" size={22} />

              <div>
                <span>תאריך האירוע</span>
                <strong>{formatDate(event.eventDate)}</strong>
              </div>
            </div>

            <div className="event-info-item">
              <Clock aria-hidden="true" size={22} />

              <div>
                <span>שעת התחלה</span>
                <strong>{formatTime(event.startTime)}</strong>
              </div>
            </div>

            <div className="event-info-item">
              <Clock aria-hidden="true" size={22} />

              <div>
                <span>שעת סיום</span>
                <strong>{formatTime(event.endTime)}</strong>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* כרטיסי הכניסה */}
      <section className="tickets-section">
        <div className="tickets-section-header">
          <h2>כרטיסי הכניסה שלי</h2>

          <span>
            {tickets.length} {tickets.length === 1 ? 'כרטיס' : 'כרטיסים'}
          </span>
        </div>

        <div className="tickets-list">
          {tickets
            .filter((ticket) => !printTicketId || ticket._id === printTicketId)
            .map((ticket) => {
              const isUsed = ticket.status === 'used'
              const seat = ticket.seatId

              const isDownloading = downloadingTickets.has(ticket._id)

              const qrCodeIsImage =
                typeof ticket.qrCode === 'string' &&
                (ticket.qrCode.startsWith('data:image/') ||
                  ticket.qrCode.startsWith('http://') ||
                  ticket.qrCode.startsWith('https://'))

              return (
                <div className="ticket-item" key={ticket._id}>
                  <article className={`event-ticket ${isUsed ? 'event-ticket-used' : ''}`}>
                    <img
                      className="ticket-background"
                      src={TICKET_IMAGE}
                      alt="כרטיס כניסה Noble Hall"
                    />

                    {/* שם בעל הכרטיס */}
                    <div className="ticket-field ticket-name">
                      <span className="ticket-field-value">{attendeeName || ' '}</span>
                    </div>

                    {/* שם האירוע */}
                    <div className="ticket-field ticket-event">
                      <span className="ticket-field-value">{event.title}</span>
                    </div>

                    {/* תאריך האירוע */}
                    <div className="ticket-field ticket-date">
                      <span className="ticket-field-value">
                        {formatDate(event.eventDate) || ' '}
                      </span>
                    </div>

                    {/* אזור */}
                    <div className="ticket-field ticket-zone">
                      <span className="ticket-field-value">{seat?.zoneName || ' '}</span>
                    </div>

                    {/* שורה */}
                    <div className="ticket-field ticket-row">
                      <span className="ticket-field-label">שורה:</span>

                      <span className="ticket-field-value">{seat?.row ?? ' '}</span>
                    </div>

                    {/* מספר מושב */}
                    <div className="ticket-field ticket-seat">
                      <span className="ticket-field-label">מושב:</span>

                      <span className="ticket-field-value">{seat?.seatNumber ?? ' '}</span>
                    </div>

                    {/* קוד QR */}
                    <div className="ticket-qr">
                      {qrCodeIsImage ? (
                        <img src={ticket.qrCode} alt="קוד QR לכרטיס" />
                      ) : (
                        <span className="ticket-qr-placeholder">QR</span>
                      )}
                    </div>

                    {/* מספר הכרטיס */}
                    <div className="ticket-number">
                      <strong>{ticket.ticketCode}</strong>
                    </div>

                    {/* כרטיס שמומש */}
                    {isUsed && <div className="ticket-used-label">הכרטיס מומש</div>}
                  </article>

                  {/* כפתור הורדה מרחף */}
                  {!printTicketId && (
                    <button
                      className="ticket-download-button"
                      type="button"
                      onClick={() => handleDownloadTicket(ticket._id)}
                      disabled={isDownloading}
                      aria-busy={isDownloading}
                      aria-label={isDownloading ? 'מכין כרטיס להורדה' : 'הורדת כרטיס PDF'}
                      title={isDownloading ? 'מכין כרטיס להורדה...' : 'הורדת כרטיס PDF'}
                    >
                      {isDownloading ? (
                        <LoadingSpinner inline />
                      ) : (
                        <Download size={21} aria-hidden="true" />
                      )}
                    </button>
                  )}
                </div>
              )
            })}
        </div>
      </section>
    </main>
  )
}

export default EventTicket
