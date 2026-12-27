import { Routes, Route, Link, Navigate } from 'react-router-dom'
import { useAuth } from './context/AuthContext.jsx'
import LoginPage from './pages/LoginPage.jsx'
import RegisterPage from './pages/RegisterPage.jsx'
import EventSeatingPage from './pages/EventSeatingPage.jsx'
import EventCatalogPage from './pages/EventCatalogPage.jsx'
import EventDetailsPage from './pages/EventDetailsPage.jsx'
import HallManagementPage from './pages/admin/HallManagementPage.jsx'
import OrganizerDashboardPage from './pages/OrganizerDashboardPage.jsx';
import CreateEventPage from './pages/CreateEventPage.jsx'
import ProtectedRoute from './components/auth/ProtectedRoute.jsx'
import MyTicketsPage from './pages/customer/MyTicketsPage.jsx'
import "./App.css"
import EventTicket from './pages/customer/EventTicket.jsx'

export default function App() {

  const { user, isAuthenticated, logout } = useAuth()

  return (
    <div dir="rtl">
      <nav
        style={{
          display: 'flex',
          gap: '16px',
          padding: '14px 24px',
          borderBottom: '1px solid #e5e7eb',
        }}
      >
        {!isAuthenticated ? (
          <>
            <Link to="/login">התחברות</Link>
            <Link to="/register">הרשמה</Link>
          </>
        ) : (
          <>
            <span>
              שלום, {user?.firstName}
            </span>

            <Link to="/my-tickets">הכרטיסים שלי</Link>

            {user?.role === 'admin' && (
              <Link to="/admin/halls">ניהול אולמות</Link>
            )}

            {user?.role === 'organizer' && (
              <Link to="/organizer">לוח הבקרה שלי</Link>
            )}

            <button className="logout-button" onClick={logout}>
              התנתקות
            </button>
          </>
        )}
        <Link to="/seating">מפת ישיבה</Link>
        <Link to="/events">קטלוג אירועים</Link>
      </nav>

      <main style={{ padding: '24px' }}>
        <Routes>
          <Route path="/" element={<Navigate to="/seating" replace />} />
          <Route path="/events/:eventId/seating" element={<EventSeatingPage />} />
          <Route path="/seating" element={<EventSeatingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route element={<ProtectedRoute />}>
            <Route path="/my-tickets" element={<MyTicketsPage />} />
            <Route path="/my-tickets/:id" element={<EventTicket />} />
          </Route>
          <Route element={<ProtectedRoute allowedRoles={['admin']} />}>
            <Route path="/admin/halls" element={<HallManagementPage />} />
          </Route>
          <Route element={<ProtectedRoute allowedRoles={['admin', 'organizer']} />}>
            <Route
              path="/organizer"
              element={<OrganizerDashboardPage />}
            />

            <Route
              path="/organizer/create-event"
              element={<CreateEventPage />}
            />
          </Route>
          <Route path="/events" element={<EventCatalogPage />} />
          <Route path="/events/:id" element={<EventDetailsPage />} />
          <Route path="*" element={<h2>404 - העמוד לא נמצא</h2>} />
        </Routes>
      </main>
    </div>
  )
}