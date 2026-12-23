
import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'

export default function ProtectedRoute({ allowedRoles }) {
  // קבלת פרטי המשתמש ומצב ההתחברות
  const { user, isAuthenticated, isAuthLoading } = useAuth()

  // המתנה לסיום בדיקת ההתחברות מול השרת
  if (isAuthLoading) {
    return <p>טוען...</p>
  }

  // משתמש שאינו מחובר מועבר לעמוד ההתחברות
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />
  }

  // בדיקת הרשאה לפי תפקיד המשתמש
  if (allowedRoles && !allowedRoles.includes(user?.role)) {
    return <Navigate to="/events" replace />
  }

  return <Outlet />
}
