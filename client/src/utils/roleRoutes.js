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
