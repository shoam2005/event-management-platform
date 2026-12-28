
import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import { getHomePathByRole } from '../../utils/roleRoutes.js'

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

  // בדיקת הרשאה לפי תפקיד המשתמש.
  // משתמש ללא הרשאה מועבר לעמוד הבית של התפקיד שלו
  if (allowedRoles && !allowedRoles.includes(user?.role)) {
    return <Navigate to={getHomePathByRole(user?.role)} replace />
  }

  return <Outlet />
}
