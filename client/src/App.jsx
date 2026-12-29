import { Routes, Route } from 'react-router-dom'

import LoginPage from './pages/LoginPage.jsx'
import RegisterPage from './pages/RegisterPage.jsx'
import EventSeatingPage from './pages/EventSeatingPage.jsx'
import EventCatalogPage from './pages/EventCatalogPage.jsx'
import EventDetailsPage from './pages/EventDetailsPage.jsx'
import HallManagementPage from './pages/admin/HallManagementPage.jsx'
import AdminDashboardPage from './pages/admin/AdminDashboardPage.jsx'
import OrganizerDashboardPage from './pages/OrganizerDashboardPage.jsx'
import CreateEventPage from './pages/CreateEventPage.jsx'
import MyTicketsPage from './pages/customer/MyTicketsPage.jsx'
import EventTicket from './pages/customer/EventTicket.jsx'
import CheckoutPage from './pages/customer/CheckoutPage.jsx'
import PaymentResultPage from './pages/customer/PaymentResultPage.jsx'

import ProtectedRoute from './components/auth/ProtectedRoute.jsx'
import Navbar from './components/layout/Navbar.jsx'
import Footer from './components/layout/Footer.jsx'
import HomePage from './pages/HomePage.jsx'

import './App.css'

export default function App() {
  return (
    <div className="app-layout" dir="rtl">
      <Navbar />

      <main className="app-main">
        <Routes>
          {/* עמודים ציבוריים */}
          <Route path="/" element={<HomePage />} />
          <Route path="/events" element={<EventCatalogPage />} />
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

          {/* עמודים למשתמשים מחוברים */}
          <Route element={<ProtectedRoute />}>
            <Route path="/events/:id" element={<EventDetailsPage />} />

            <Route path="/events/:eventId/seating" element={<EventSeatingPage />} />

            <Route path="/seating" element={<EventSeatingPage />} />

            <Route path="/my-tickets" element={<MyTicketsPage />} />

            <Route path="/my-tickets/:id" element={<EventTicket />} />

            {/* סיכום הזמנה */}
            <Route path="/events/:eventId/checkout" element={<CheckoutPage />} />

            {/* הצלחת תשלום */}
            <Route path="/payment/success" element={<PaymentResultPage key="success" />} />

            {/* ביטול תשלום */}
            <Route path="/payment/cancel" element={<PaymentResultPage key="cancel" cancelled />} />
          </Route>

          {/* עמודים למנהל המערכת */}
          <Route
            element={
              <ProtectedRoute allowedRoles={['admin']} />
            }
          >
            <Route
              path="/admin"
              element={<AdminDashboardPage />}
            />

            <Route
              path="/admin/halls"
              element={<HallManagementPage />}
            />
          </Route>

          {/* לוח המפיק, יצירה ועריכה – מפיק בלבד. למנהל יש לוח בקרה משלו
              (מנהל שמנסה להיכנס מועבר ל-/admin). אותו רכיב ליצירה ולעריכה;
              key נפרד מאפס את הטופס במעבר בין יצירה לעריכה */}
          <Route element={<ProtectedRoute allowedRoles={['organizer']} />}>
            <Route
              path="/organizer"
              element={<OrganizerDashboardPage />}
            />
            <Route
              path="/organizer/create-event"
              element={<CreateEventPage key="create" />}
            />
            <Route
              path="/organizer/events/:id/edit"
              element={<CreateEventPage key="edit" />}
            />
          </Route>

          {/* עמוד לא קיים */}
          <Route path="*" element={<h2>404 - העמוד לא נמצא</h2>} />
        </Routes>
      </main>

      <Footer />
    </div>
  )
}
