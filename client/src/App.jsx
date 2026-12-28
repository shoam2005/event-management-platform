import { Routes, Route, Link, Navigate } from 'react-router-dom'
import { useAuth } from './context/AuthContext.jsx'
import LoginPage from './pages/LoginPage.jsx'
import RegisterPage from './pages/RegisterPage.jsx'
import EventSeatingPage from './pages/EventSeatingPage.jsx'
import EventCatalogPage from './pages/EventCatalogPage.jsx'
import EventDetailsPage from './pages/EventDetailsPage.jsx'
import HallManagementPage from './pages/admin/HallManagementPage.jsx'
import AdminDashboardPage from './pages/admin/AdminDashboardPage.jsx'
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
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: '16px',
          padding: '14px 24px',
          borderBottom: '1px solid #e5e7eb',
        }}
      >
        {!isAuthenticated ? (
          <>
            <Link to="/login">התחברות</Link>
            <Link to="/register">הרשמה</Link>
            <Link to="/organizer/login">כניסת מפיק</Link>
          </>
        ) : (
          <>
            <span>
              שלום, {user?.firstName}
            </span>

            <Link to="/my-tickets">הכרטיסים שלי</Link>

            {user?.role === 'admin' && (
              <Link to="/admin">לוח בקרה מנהל</Link>
            )}

            {user?.role === 'organizer' && (
              <Link to="/organizer">לוח הבקרה שלי</Link>
            )}
          </>
        )}
        <Link to="/seating">מפת ישיבה</Link>
        <Link to="/events">קטלוג אירועים</Link>

        {isAuthenticated && (
          <button className="logout-button" onClick={logout}>
            התנתקות
          </button>
        )}
      </nav>

      <main style={{ padding: '24px' }}>
        <Routes>
          <Route path="/" element={<Navigate to="/seating" replace />} />
          <Route path="/events/:eventId/seating" element={<EventSeatingPage />} />
          <Route path="/seating" element={<EventSeatingPage />} />
          <Route path="/login" element={<LoginPage key="customer" />} />
          <Route path="/register" element={<RegisterPage key="customer" />} />
          {/* כניסה והרשמה למפיקים – אותם רכיבים, עם variant.
              key נפרד מאפס את הטופס במעבר בין הכניסה הרגילה לכניסת מפיק */}
          <Route
            path="/organizer/login"
            element={<LoginPage key="organizer" variant="organizer" />}
          />
          <Route
            path="/organizer/register"
            element={<RegisterPage key="organizer" variant="organizer" />}
          />
          <Route element={<ProtectedRoute />}>
            <Route path="/my-tickets" element={<MyTicketsPage />} />
            <Route path="/my-tickets/:id" element={<EventTicket />} />
          </Route>
          <Route element={<ProtectedRoute allowedRoles={['admin']} />}>
            <Route path="/admin" element={<AdminDashboardPage />} />
            <Route path="/admin/halls" element={<HallManagementPage />} />
          </Route>
          {/* לוח המפיק – פתוח גם למנהל (צפייה בלבד) */}
          <Route element={<ProtectedRoute allowedRoles={['admin', 'organizer']} />}>
            <Route
              path="/organizer"
              element={<OrganizerDashboardPage />}
            />
          </Route>
          {/* יצירה ועריכה – מפיק בלבד. אותו רכיב לשני המצבים;
              key נפרד מאפס את הטופס במעבר בין יצירה לעריכה */}
          <Route element={<ProtectedRoute allowedRoles={['organizer']} />}>
            <Route
              path="/organizer/create-event"
              element={<CreateEventPage key="create" />}
            />
            <Route
              path="/organizer/events/:id/edit"
              element={<CreateEventPage key="edit" />}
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