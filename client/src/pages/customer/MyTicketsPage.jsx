import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import { apiRequest } from '../../services/api.js'
import './MyTicketsPage.css'
import LoadingSpinner from '../../common/LoadingSpinner.jsx'

function MyTicketsPage() {
  const { token } = useAuth()

  const [orders, setOrders] = useState([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const fetchMyTickets = async () => {
      try {
        if (!token) {
          setError('יש להתחבר כדי לצפות בכרטיסים שלך')
          return
        }

        const data = await apiRequest('/tickets/my-tickets', { token })
        setOrders(data)
      } catch (error) {
        console.error('Error fetching my tickets:', error)
        setError(error.message || 'לא הצלחנו לטעון את הכרטיסים')
      } finally {
        setLoading(false)
      }
    }

    fetchMyTickets()
  }, [token])

  const filteredOrders = useMemo(() => {
    const query = search.trim().toLowerCase()

    if (!query) return orders

    return orders.filter((order) => order.title.toLowerCase().includes(query))
  }, [search, orders])

  const totalTickets = filteredOrders.reduce((total, order) => total + order.ticketsCount, 0)

  const formatDate = (date) => {
    return new Date(date).toLocaleDateString('he-IL')
  }

  return (
    <main className="my-tickets-page" dir="rtl">
      <section className="my-tickets-intro">
        <div className="my-tickets-heading">
          <div className="my-tickets-title-row">
            <h1>הכרטיסים שלי</h1>
            <span className="orders-badge">{orders.length}</span>
          </div>

          <p>כל האירועים שרכשת אליהם כרטיסים במקום אחד. לחצו על אירוע לצפייה בכרטיסים המלאים.</p>
        </div>

        <div className="tickets-search-area">
          <label htmlFor="ticket-search">חיפוש אירוע</label>

          <div className="tickets-search-input">
            <span aria-hidden="true">⌕</span>

            <input
              id="ticket-search"
              type="text"
              placeholder="חיפוש לפי שם האירוע"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>

          <button type="button" className="show-all-button" onClick={() => setSearch('')}>
            הצג הכל
          </button>
        </div>
      </section>

      <section className="booked-events-section">
        <div className="booked-events-heading">
          <h2>האירועים שלי</h2>

          <span>
            מציג {filteredOrders.length} אירועים • {totalTickets} כרטיסים
          </span>
        </div>

        {loading ? (
          <LoadingSpinner message="טוען את הכרטיסים שלך..." />
        ) : error ? (
          <div className="tickets-message error-message">{error}</div>
        ) : filteredOrders.length > 0 ? (
          <div className="booked-events-grid">
            {filteredOrders.map((order) => (
              <article className="booked-event-card" key={order.eventId}>
                {/* תמונת האירוע וכותרת */}
                <div className="booked-event-cover">
                  {order.image ? (
                    <img
                      className="booked-event-image"
                      src={order.image}
                      alt={order.title}
                      loading="lazy"
                    />
                  ) : (
                    <div className="booked-event-placeholder">
                      <span aria-hidden="true">♧</span>
                    </div>
                  )}

                  <div className="booked-event-overlay" />

                  <h3 className="booked-event-title">{order.title}</h3>
                </div>

                {/* פרטי האירוע */}
                <div className="booked-event-details">
                  <div className="booked-event-meta">
                    <span>
                      <span className="meta-icon" aria-hidden="true">
                        ▦
                      </span>
                      {formatDate(order.eventDate)}
                    </span>

                    <span>
                      <span className="meta-icon" aria-hidden="true">
                        ♧
                      </span>
                      {order.ticketsCount} {order.ticketsCount === 1 ? 'כרטיס' : 'כרטיסים'}
                    </span>
                  </div>

                  {/* מעבר לכרטיסים */}
                  <footer className="booked-event-footer">
                    <Link to={`/my-tickets/${order.eventId}`} className="view-tickets-link">
                      צפייה בכרטיסים
                      <span aria-hidden="true">←</span>
                    </Link>
                  </footer>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="empty-orders-state">
            <span className="empty-orders-icon" aria-hidden="true">
              ♧
            </span>

            <h3>{orders.length === 0 ? 'עדיין אין לך כרטיסים' : 'לא נמצאו אירועים תואמים'}</h3>

            <p>
              {orders.length === 0
                ? 'כאן יופיעו האירועים שרכשת אליהם כרטיסים.'
                : 'נסו לחפש לפי שם אירוע אחר או לאפס את החיפוש.'}
            </p>

            {search && (
              <button type="button" onClick={() => setSearch('')}>
                איפוס החיפוש
              </button>
            )}
          </div>
        )}
      </section>
    </main>
  )
}

export default MyTicketsPage
