import { Routes, Route, Link, Navigate } from 'react-router-dom'
import EventSeatingPage from './pages/EventSeatingPage.jsx'
import EventCatalogPage from './pages/EventCatalogPage.jsx'
import EventDetailsPage from './pages/EventDetailsPage.jsx'
import HallManagementPage from './pages/admin/HallManagementPage.jsx'

export default function App() {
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
        <Link to="/seating">מפת ישיבה</Link>
        <Link to="/admin/halls">ניהול אולמות</Link>
        <Link to="/events">קטלוג אירועים</Link>
      </nav>

      <main style={{ padding: '24px' }}>
        <Routes>
          <Route path="/" element={<Navigate to="/seating" replace />} />
          <Route path="/events/:eventId/seating" element={<EventSeatingPage />} />
          <Route path="/seating" element={<EventSeatingPage />} />
          <Route path="/admin/halls" element={<HallManagementPage />} />
          <Route path="/events" element={<EventCatalogPage />} />
          <Route path="/events/:id" element={<EventDetailsPage />} />
          <Route path="*" element={<h2>404 - העמוד לא נמצא</h2>} />
        </Routes>
      </main>
    </div>
  )
}