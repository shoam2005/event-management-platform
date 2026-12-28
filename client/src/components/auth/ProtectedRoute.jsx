
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import { getHomePathByRole } from '../../utils/roleRoutes.js'

export default function ProtectedRoute({ allowedRoles }) {
  const { user, isAuthenticated, isAuthLoading } = useAuth()
  const location = useLocation()

  // המתנה לסיום בדיקת ההתחברות
  if (isAuthLoading) {
    return <p>טוען...</p>
  }

  // הפניה להתחברות תוך שמירת כתובת היעד
  if (!isAuthenticated) {
    return (
      <Navigate
        to="/login"
        state={{ from: location }}
        replace
      />
    )
  }

  // בדיקת הרשאה לפי תפקיד המשתמש.
  // משתמש ללא הרשאה מועבר לעמוד הבית של התפקיד שלו
  if (allowedRoles && !allowedRoles.includes(user?.role)) {
    return <Navigate to={getHomePathByRole(user?.role)} replace />
  }

  return <Outlet />
}
