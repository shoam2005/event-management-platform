import { Routes, Route, Link, Navigate } from 'react-router-dom'
import { useAuth } from './context/AuthContext.jsx'
import LoginPage from './pages/LoginPage.jsx'
import RegisterPage from './pages/RegisterPage.jsx'
import EventSeatingPage from './pages/EventSeatingPage.jsx'
import EventCatalogPage from './pages/EventCatalogPage.jsx'
import EventDetailsPage from './pages/EventDetailsPage.jsx'
import HallManagementPage from './pages/admin/HallManagementPage.jsx'
import OrganizerDashboardPage from './pages/OrganizerDashboardPage.jsx'
import CreateEventPage from './pages/CreateEventPage.jsx'
import ProtectedRoute from './components/auth/ProtectedRoute.jsx'
import MyTicketsPage from './pages/customer/MyTicketsPage.jsx'
import EventTicket from './pages/customer/EventTicket.jsx'
import CheckoutPage from './pages/customer/CheckoutPage.jsx'
import PaymentResultPage from './pages/customer/PaymentResultPage.jsx'
import './App.css'

export default function App() {
  const { user, isAuthenticated, logout } = useAuth()

  return (
    <div dir="rtl">

      <nav className="app-nav">

        {/* קבוצת הניווט בצד ימין */}
        <div className="app-nav-links">

          <Link to="/events">קטלוג אירועים</Link>

          {isAuthenticated && (
            <>
              <Link to="/my-tickets">הכרטיסים שלי</Link>

              {user?.role === 'admin' && (
                <Link to="/admin/halls">ניהול אולמות</Link>
              )}

              {user?.role === 'organizer' && (
                <Link to="/organizer">לוח הבקרה שלי</Link>
              )}
            </>
          )}

        </div>

        {/* פרטי המשתמש בצד שמאל */}
        <div className="app-nav-account">

          {isAuthenticated ? (
            <>
              <span>שלום, {user?.firstName}</span>

              <button
                type="button"
                className="logout-button"
                onClick={logout}
              >
                התנתקות
              </button>
            </>
          ) : (
            <>
              <Link to="/login">התחברות</Link>
              <Link to="/register">הרשמה</Link>
            </>
          )}

        </div>
      </nav>

      <main className="app-main">
        <Routes>

          <Route
            path="/"
            element={<Navigate to="/events" replace />}
          />

          <Route
            path="/events/:eventId/seating"
            element={<EventSeatingPage />}
          />

          <Route
            path="/seating"
            element={<Navigate to="/events" replace />}
          />

          <Route path="/login" element={<LoginPage />} />

          <Route path="/register" element={<RegisterPage />} />

          {/* נתיבים למשתמשים מחוברים */}
          <Route element={<ProtectedRoute />}>

            <Route
              path="/my-tickets"
              element={<MyTicketsPage />}
            />

            <Route
              path="/my-tickets/:id"
              element={<EventTicket />}
            />

            <Route
              path="/events/:eventId/checkout"
              element={<CheckoutPage />}
            />

            <Route
              path="/payment/success"
              element={<PaymentResultPage key="success" />}
            />

            <Route
              path="/payment/cancel"
              element={<PaymentResultPage key="cancel" cancelled />}
            />

          </Route>

          {/* נתיבי מנהל */}
          <Route
            element={<ProtectedRoute allowedRoles={['admin']} />}
          >
            <Route
              path="/admin/halls"
              element={<HallManagementPage />}
            />
          </Route>

          {/* נתיבי מארגן */}
          <Route
            element={<ProtectedRoute allowedRoles={['admin', 'organizer']} />}
          >

            <Route
              path="/organizer"
              element={<OrganizerDashboardPage />}
            />

            <Route
              path="/organizer/create-event"
              element={<CreateEventPage />}
            />

          </Route>

          <Route
            path="/events"
            element={<EventCatalogPage />}
          />

          <Route
            path="/events/:id"
            element={<EventDetailsPage />}
          />

          <Route
            path="*"
            element={<h2>404 - העמוד לא נמצא</h2>}
          />

        </Routes>
      </main>
    </div>
  )
}