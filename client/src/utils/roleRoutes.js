// עמוד הבית של כל תפקיד – מקור אחד לכל ההפניות לפי תפקיד באפליקציה
const HOME_PATH_BY_ROLE = {
  customer: '/events',
  organizer: '/organizer',
  admin: '/admin',
}

// ברירת מחדל: תפקיד לא מוכר או חסר מועבר לקטלוג הציבורי
const DEFAULT_HOME_PATH = '/events'

export function getHomePathByRole(role) {
  return HOME_PATH_BY_ROLE[role] || DEFAULT_HOME_PATH
}

// לוח הבקרה של כל תפקיד (לקישורי הניווט). ללקוח אין לוח בקרה
const DASHBOARD_PATH_BY_ROLE = {
  organizer: '/organizer',
  admin: '/admin',
}

export function getDashboardPathByRole(role) {
  return DASHBOARD_PATH_BY_ROLE[role] || null
}

// אזורים שמוגבלים לתפקיד אחד – תואם ל-allowedRoles של ProtectedRoute ב-App.jsx
const ROLE_ONLY_AREAS = [
  { prefix: '/admin', roles: ['admin'] },
  { prefix: '/organizer', roles: ['organizer'] },
]

// עמודי כניסה והרשמה הם ציבוריים, ואין טעם לחזור אליהם אחרי התחברות
const AUTH_PAGES = ['/login', '/register', '/organizer/login', '/organizer/register']

const isInArea = (pathname, prefix) =>
  pathname === prefix || pathname.startsWith(`${prefix}/`)

// האם משתמש בתפקיד הזה רשאי להיכנס לנתיב (לצורך חזרה אחרי התחברות)
export function canRoleAccessPath(pathname, role) {
  if (AUTH_PAGES.includes(pathname)) {
    return false
  }

  const area = ROLE_ONLY_AREAS.find((rule) => isInArea(pathname, rule.prefix))
  return !area || area.roles.includes(role)
}

// רק נתיב פנימי באתר (לא כתובת חיצונית) נחשב יעד חוקי
function isInternalPath(pathname) {
  return (
    typeof pathname === 'string' &&
    pathname.startsWith('/') &&
    !pathname.startsWith('//') &&
    !pathname.includes('\\')
  )
}

// לאן לעבור אחרי התחברות: לעמוד שהמשתמש ניסה להגיע אליו (from),
// אם הוא פנימי ומותר לתפקיד שלו; אחרת – לעמוד הבית של התפקיד
export function getPostLoginTarget(from, role) {
  const pathname = from?.pathname

  if (isInternalPath(pathname) && canRoleAccessPath(pathname, role)) {
    return {
      pathname,
      search: from.search || '',
      hash: from.hash || '',
    }
  }

  return getHomePathByRole(role)
}
