// לוגיקה משותפת למצבי אירוע – מקור אחד ללוח המפיק וללוח המנהל

export const PUBLICATION_LABELS = {
  draft: 'טיוטה',
  pending: 'ממתין לאישור',
  published: 'פורסם',
}

// אירוע ישן ללא השדה publicationStatus נחשב מפורסם (בדיוק כמו בשרת)
export const getPublicationStatus = (event) =>
  event?.publicationStatus || 'published'

export const isCancelled = (event) => event?.status === 'cancelled'

// אירוע שהסתיים: hasEnded מחושב בשרת לפי שעון ישראל (אין עדכון אוטומטי
// של status במסד), או אירוע שסומן completed
export const hasEnded = (event) =>
  Boolean(event?.hasEnded) || event?.status === 'completed'

// מפיק יכול למחוק טיוטה שלא בוטלה (גם אם מועדה עבר)
export const canOrganizerDelete = (event) =>
  getPublicationStatus(event) === 'draft' && !isCancelled(event)

// מפיק יכול לערוך ולשלוח לאישור רק טיוטה שלא בוטלה ושמועדה לא עבר
export const canOrganizerEdit = (event) =>
  canOrganizerDelete(event) && !hasEnded(event)

// תגית אחת לתצוגה: "בוטל" גובר על "הסתיים", ושניהם על מצב הפרסום
export function getDisplayStatus(event) {
  if (isCancelled(event)) {
    return { key: 'cancelled', label: 'בוטל' }
  }

  if (hasEnded(event)) {
    return { key: 'ended', label: 'הסתיים' }
  }

  const status = getPublicationStatus(event)
  return { key: status, label: PUBLICATION_LABELS[status] || status }
}

// ---------- ביטול, מחיקה ומצב מכירה ----------

// אורך מותר לכל סיבה (זהה לבדיקה בשרת)
export const REASON_MIN_LENGTH = 3
export const REASON_MAX_LENGTH = 500

// מצב המכירה מחושב בשרת (שעון ישראל) ומגיע בשדה salesStatus
export const SALES_LABELS = {
  open: 'פתוח למכירה',
  paused: 'המכירה מושהית',
  cancelled: 'בוטל',
  closed: 'סגור למכירה',
}

// הודעה ללקוח כשהאירוע אינו פתוח למכירה – משותפת לפרטי האירוע ולמפת הישיבה
const SALES_NOTICES = {
  paused: {
    title: 'מכירת הכרטיסים מושהית זמנית',
    text: 'לא ניתן לבחור מושבים לאירוע זה כרגע. נסו שוב מאוחר יותר.',
  },
  cancelled: {
    title: 'האירוע בוטל',
    text: 'לא ניתן לרכוש כרטיסים לאירוע זה.',
  },
  closed: {
    title: 'המכירה לאירוע זה הסתיימה',
    text: 'לא ניתן לרכוש כרטיסים לאירוע זה.',
  },
  // טיוטה או ממתין לאישור (נראה רק למפיק שלו ולמנהל)
  unpublished: {
    title: 'האירוע עדיין לא פורסם',
    text: 'זוהי תצוגה מקדימה. לא ניתן לבחור מושבים או לרכוש כרטיסים לפני הפרסום.',
  },
}

// ההודעה המתאימה לפי salesStatus ומצב הפרסום שמגיעים מהשרת.
// אירוע פתוח למכירה (או ללא salesStatus) – null
export function getSalesNotice(salesStatus, publicationStatus) {
  if (!salesStatus || salesStatus === 'open') {
    return null
  }

  if (
    salesStatus === 'closed' &&
    (publicationStatus === 'draft' || publicationStatus === 'pending')
  ) {
    return { kind: 'unpublished', ...SALES_NOTICES.unpublished }
  }

  const kind = SALES_NOTICES[salesStatus] ? salesStatus : 'closed'
  return { kind, ...SALES_NOTICES[kind] }
}

export const hasPendingDeletionRequest = (event) =>
  event?.deletionRequest?.status === 'pending'

// מפיק יכול לבקש ביטול לכנס שממתין לאישור או שפורסם, שלא בוטל,
// שלא הסתיים ושאין לו בקשה פתוחה (השרת אוכף את אותם תנאים)
export function canRequestCancellation(event) {
  const publication = getPublicationStatus(event)

  return (
    (publication === 'pending' || publication === 'published') &&
    !isCancelled(event) &&
    !hasEnded(event) &&
    !hasPendingDeletionRequest(event)
  )
}

// מנהל יכול לבטל ישירות כל אירוע שלא בוטל ושלא הסתיים
export const canAdminCancel = (event) => !isCancelled(event) && !hasEnded(event)

// תרגום הודעות השרת לעברית
const SERVER_MESSAGES = {
  'Event must have at least one pricing tier': 'יש להזין מחיר לאזור אחד לפחות',
  'Each pricing tier must have a valid areaId and a positive price':
    'כל מחיר חייב להיות מספר חיובי',
  'An area can only appear once in pricing tiers': 'כל אזור יכול להופיע פעם אחת בלבד בתמחור',
  'One or more areas do not exist': 'אחד האזורים לא קיים במערכת',
  'title must be a non-empty string': 'יש להזין שם לכנס',
  'description must be a non-empty string': 'יש להזין תיאור לכנס',
  'image must be a string': 'קישור התמונה אינו תקין',
  'eventDate is not a valid date': 'תאריך הכנס אינו תקין',
  'eventDate must be in the future': 'תאריך הכנס חייב להיות עתידי',
  'startTime must be in HH:MM format': 'יש להזין שעת התחלה תקינה',
  'endTime must be in HH:MM format': 'יש להזין שעת סיום תקינה',
  'endTime must be after startTime': 'שעת הסיום חייבת להיות אחרי שעת ההתחלה',
  'agenda must be an array': 'סדר היום אינו תקין',
  'Each agenda item must have a title': 'לכל מפגש בסדר היום חייב להיות שם',
  'No editable fields were provided': 'לא נשלחו שינויים',
  'Event date has already passed': 'תאריך האירוע כבר עבר',
  'Event is cancelled': 'האירוע בוטל',
  'Event not found': 'האירוע לא נמצא',
  'Reason must be 3-500 characters long': 'הסיבה צריכה להכיל 3 עד 500 תווים',
  'Event has already ended': 'האירוע כבר הסתיים ולא ניתן לבטל אותו',
  'A deletion request is already pending': 'כבר נשלחה בקשת ביטול שממתינה לטיפול המנהל',
  'Draft events can be deleted directly without a request':
    'טיוטה אפשר למחוק ישירות, בלי בקשה',
  'Event has orders or tickets and cannot be deleted':
    'לא ניתן למחוק כנס שיש לו הזמנות או כרטיסים',
  'Event has a pending deletion request. Handle it first':
    'למפיק יש בקשת ביטול פתוחה לכנס זה. יש לטפל בה קודם',
  'No pending deletion request for this event': 'אין לכנס בקשת ביטול פתוחה',
  'Sales are paused while a cancellation request is pending':
    'מכירת הכרטיסים מושהית עד להחלטה על בקשת הביטול',
  'Event is not open for sales': 'האירוע אינו פתוח למכירה',
  'The hall is already booked at overlapping times by a published event':
    'האולם כבר תפוס בשעות חופפות על ידי אירוע שפורסם. לא ניתן לאשר את הפרסום',
  'title is required': 'יש להזין שם לכנס',
  'description is required': 'יש להזין תיאור לכנס',
  'eventDate is required': 'יש לבחור תאריך לכנס',
  'startTime is required': 'יש להזין שעת התחלה',
  'endTime is required': 'יש להזין שעת סיום',
}

// הודעת שגיאה ברורה לפעולה על אירוע, לפי ההודעה או קוד התשובה מהשרת
export function getEventErrorMessage(err, fallback) {
  if (err?.message && SERVER_MESSAGES[err.message]) {
    return SERVER_MESSAGES[err.message]
  }

  if (err?.status === 409) {
    return 'מצב האירוע השתנה בינתיים. הנתונים עודכנו'
  }

  if (err?.status === 403) {
    return 'אין לך הרשאה לבצע פעולה זו'
  }

  if (err?.status === 404) {
    return 'האירוע לא נמצא'
  }

  return fallback
}
