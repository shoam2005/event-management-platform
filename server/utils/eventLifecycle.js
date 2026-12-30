import mongoose from 'mongoose'
import Event, { PUBLISHED_FILTER } from '../models/Event.js'
import Seat from '../models/Seat.js'
// קריאה בלבד: בודקים אם קיימות הזמנות או כרטיסים, בלי לשנות את המודלים
import Order from '../models/Order.js'
import Ticket from '../models/Ticket.js'

// אורך מותר לכל סיבה (דחייה, בקשת מחיקה, ביטול)
export const REASON_MIN_LENGTH = 3
export const REASON_MAX_LENGTH = 500

const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/

// קריאת סיבה מגוף הבקשה ובדיקת האורך. מחזירה { reason } או { error }
export function parseReason(body) {
  const reason = typeof body?.reason === 'string' ? body.reason.trim() : ''

  if (reason.length < REASON_MIN_LENGTH || reason.length > REASON_MAX_LENGTH) {
    return {
      error: `Reason must be ${REASON_MIN_LENGTH}-${REASON_MAX_LENGTH} characters long`,
    }
  }

  return { reason }
}

// כל חישובי התאריך והשעה נעשים לפי שעון ישראל, בלי תלות באזור הזמן
// של השרת (שעון קיץ/חורף מחושב אוטומטית)
export const EVENT_TIME_ZONE = 'Asia/Jerusalem'

const zoneFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: EVENT_TIME_ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})

// השעה בישראל ברגע מסוים, כחלקים מספריים
function getZoneParts(date) {
  const parts = Object.fromEntries(
    zoneFormatter.formatToParts(date).map((part) => [part.type, part.value])
  )

  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  }
}

// ההפרש (במילישניות) בין שעון ישראל ל-UTC ברגע מסוים
function getZoneOffset(timestamp) {
  const p = getZoneParts(new Date(timestamp))
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
  return asUtc - Math.floor(timestamp / 1000) * 1000
}

// המרת תאריך (YYYY-MM-DD) ושעה (HH:MM) בשעון ישראל לרגע מדויק
export function zonedDateTime(ymd, hhmm) {
  const [year, month, day] = ymd.split('-').map(Number)
  const [hour, minute] = hhmm.split(':').map(Number)
  const wallClock = Date.UTC(year, month - 1, day, hour, minute)

  // שני סבבים: הסבב השני מתקן את ההפרש סביב מעבר לשעון קיץ/חורף
  let timestamp = wallClock - getZoneOffset(wallClock)
  timestamp = wallClock - getZoneOffset(timestamp)

  return new Date(timestamp)
}

// התאריך של היום בישראל (YYYY-MM-DD)
export function getZoneToday(now = new Date()) {
  const p = getZoneParts(now)
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`
}

// eventDate נשמר כחצות UTC של היום שנבחר בטופס. הפונקציה מחזירה
// את תחילת היום של היום בישראל באותו פורמט – לתנאים בתוך שאילתות
export const getZoneTodayAsEventDate = (now = new Date()) =>
  new Date(`${getZoneToday(now)}T00:00:00.000Z`)

// תאריך האירוע + שעה (HH:MM) כמועד אחד בשעון ישראל
function combineDateAndTime(eventDate, time, fallbackTime) {
  const day = new Date(eventDate)

  if (Number.isNaN(day.getTime())) {
    return null
  }

  const ymd = day.toISOString().slice(0, 10)
  const hhmm = TIME_REGEX.test(time || '') ? time : fallbackTime

  return zonedDateTime(ymd, hhmm)
}

export const getEventStart = (event) =>
  combineDateAndTime(event.eventDate, event.startTime, '00:00')

export const getEventEnd = (event) =>
  combineDateAndTime(event.eventDate, event.endTime, '23:59')

// אירוע הסתיים: סומן completed, או ששעת הסיום שלו עברה
export function hasEventEnded(event, now = new Date()) {
  if (event.status === 'completed') {
    return true
  }

  const end = getEventEnd(event)
  return Boolean(end) && end <= now
}

export const getPublicationStatus = (event) =>
  event.publicationStatus || 'published'

// שעת ההתחלה של האירוע עוד לא הגיעה (שליחה לאישור, אישור ומכירה)
export function hasEventStarted(event, now = new Date()) {
  const start = getEventStart(event)
  return !start || start <= now
}

export const hasPendingDeletionRequest = (event) =>
  event?.deletionRequest?.status === 'pending'

// מצב המכירה של אירוע:
// open = פתוח למכירה, paused = מושהה בגלל בקשת ביטול פתוחה,
// cancelled = בוטל, closed = לא פורסם, הסתיים או שכבר התחיל
export function getSalesStatus(event, now = new Date()) {
  if (!event) {
    return 'closed'
  }

  if (event.status === 'cancelled') {
    return 'cancelled'
  }

  if (
    getPublicationStatus(event) !== 'published' ||
    event.status !== 'upcoming' ||
    hasEventStarted(event, now)
  ) {
    return 'closed'
  }

  // בקשת ביטול פתוחה משהה מכירה ושריונים חדשים. אם המנהל דוחה
  // את הבקשה, המכירה מתחדשת (כל עוד שאר התנאים מתקיימים)
  if (hasPendingDeletionRequest(event)) {
    return 'paused'
  }

  return 'open'
}

// אירוע פתוח למכירה ולשריון מושבים: פורסם (או אירוע ישן), במצב upcoming,
// שעת ההתחלה לא הגיעה ואין בקשת ביטול פתוחה.
// מיועד גם לשימוש עתידי בתהליך התשלום (checkout)
export const isEventOpenForSales = (event, now = new Date()) =>
  getSalesStatus(event, now) === 'open'

// השדות שנדרשים לחישוב מצב המכירה
export const SALES_FIELDS =
  'publicationStatus status eventDate startTime deletionRequest'

// אירוע לתצוגה למפיק ולמנהל: כל השדות, ובנוסף מצב המכירה והאם הסתיים
// (מחושבים בשרת לפי שעון ישראל, כדי שהממשק לא יחשב זמנים בעצמו)
export function withLifecycleInfo(event, now = new Date()) {
  const plain = typeof event.toObject === 'function' ? event.toObject() : { ...event }

  return {
    ...plain,
    salesStatus: getSalesStatus(plain, now),
    hasEnded: hasEventEnded(plain, now),
  }
}

// אירוע לתצוגה ציבורית: בלי שדות פנימיים (בקשות, סיבות דחייה וביטול),
// ועם מצב המכירה בלבד
export function toPublicEvent(event, now = new Date()) {
  const plain = typeof event.toObject === 'function' ? event.toObject() : { ...event }
  const salesStatus = getSalesStatus(plain, now)

  delete plain.deletionRequest
  delete plain.rejectionReason
  delete plain.submittedAt
  delete plain.cancellationReason

  return { ...plain, salesStatus }
}

// נעילת האירוע למכירה בתוך טרנזקציה של שריון או רכישה.
// קריאה רגילה של האירוע בתוך טרנזקציה לא מספיקה: ב-MongoDB טרנזקציה
// שרק קוראת מסמך לא מתנגשת בעדכון מקביל שלו, ולכן ביטול שמתבצע אחרי
// הקריאה ולפני ה-commit לא ייחסם. כאן מבצעים *כתיבה* מותנית למסמך
// האירוע (הגדלת מונה), ולכן:
// - ביטול/בקשת ביטול שמגיעים אחרי הנעילה ממתינים לסיום הטרנזקציה
// - ביטול שהתבצע לפני הנעילה גורם ל-WriteConflict, הטרנזקציה מתחילה
//   מחדש (withTransaction), והתנאים כבר לא מתקיימים
// חייב לרוץ כפעולת הכתיבה הראשונה בטרנזקציה. מחזיר את האירוע, או null
// כשהאירוע אינו פתוח למכירה – ואז יש לבטל את הטרנזקציה (לזרוק שגיאה)
export async function lockEventForSales(eventId, session, now = new Date()) {
  const event = await Event.findOneAndUpdate(
    {
      _id: eventId,
      ...PUBLISHED_FILTER,
      status: 'upcoming',
      'deletionRequest.status': { $ne: 'pending' },
      eventDate: { $gte: getZoneTodayAsEventDate(now) },
    },
    { $inc: { salesLockVersion: 1 } },
    { session, returnDocument: 'after', timestamps: false }
  )
    .select(`${SALES_FIELDS} salesLockVersion`)
    // lean: מסמך Mongoose רגיל ממלא באירוע ישן ללא publicationStatus את
    // ברירת המחדל "draft", ואז אירוע ישן שפורסם היה נחשב סגור למכירה
    .lean()

  // בדיקה מדויקת של שעת ההתחלה (שעון ישראל). אם האירוע כבר התחיל,
  // המונה שהוגדל יבוטל יחד עם הטרנזקציה
  if (!event || !isEventOpenForSales(event, now)) {
    return null
  }

  return event
}

// נעילת האירוע למכירה בתוך הטרנזקציה, עם שגיאה מוכנה לתשובה כשהאירוע
// אינו פתוח: 404 לאירוע שלא קיים, 409 עם salesStatus בכל מצב אחר
// (טיוטה, ממתין לאישור, מושהה, בוטל, הסתיים או שכבר התחיל).
// השגיאה נזרקת בתוך withTransaction ולכן הטרנזקציה כולה מבוטלת.
// status ו-statusCode שניהם מוגדרים, כי נתיבי השריון והרכישה של הצוות
// משתמשים כל אחד בשם אחר
export async function lockEventForSalesOrThrow(eventId, session, now = new Date()) {
  const event = await lockEventForSales(eventId, session, now)

  if (event) {
    return event
  }

  // קריאה בתוך אותה טרנזקציה, רק כדי לבחור הודעת שגיאה מתאימה
  const current = await Event.findById(eventId)
    .select(SALES_FIELDS)
    .session(session)
    .lean()

  const salesStatus = current ? getSalesStatus(current, now) : null
  const error = new Error(
    !current
      ? 'Event not found'
      : salesStatus === 'paused'
        ? 'Sales are paused while a cancellation request is pending'
        : 'Event is not open for sales'
  )

  error.status = current ? 409 : 404
  error.statusCode = error.status

  if (salesStatus) {
    error.salesStatus = salesStatus
  }

  throw error
}

// תנאי מונגו לאירוע שהמשתמש המחובר רשאי לצפות בו:
// מנהל – כל אירוע; מפיק – אירוע שפורסם או אירוע שלו; לקוח – אירוע שפורסם.
// הבדיקה נעשית בשאילתה ולא על המסמך שנטען: Mongoose ממלא באירוע ישן
// ללא השדה את ברירת המחדל "draft", ובדיקה בזיכרון הייתה מסתירה אותו.
// מקור אחד לפרטי האירוע ולשני נתיבי זמינות המושבים
export function buildViewableEventFilter(id, user) {
  if (user?.role === 'admin') {
    return { _id: id }
  }

  const allowed = [...PUBLISHED_FILTER.$or]

  if (user?.role === 'organizer') {
    allowed.push({ organizerId: user.userId })
  }

  return { _id: id, $or: allowed }
}

// תנאי מונגו לאירוע שממתין לאישור או פורסם (כולל אירוע ישן ללא השדה)
export const PUBLISHED_OR_PENDING_FILTER = {
  $or: [
    { publicationStatus: { $in: ['pending', 'published'] } },
    { publicationStatus: { $exists: false } },
  ],
}

// האם לאירוע יש הזמנות או כרטיסים (קריאה בלבד).
// השאילתות רצות בזו אחר זו ולא במקביל (Promise.all): בתוך טרנזקציה
// אסור להריץ כמה פעולות במקביל על אותו session. שתי פעולות ראשונות
// מקבילות מנסות שתיהן לפתוח את הטרנזקציה, ו-MongoDB דוחה את השנייה
// בשגיאה 117 (ConflictingOperationInProgress)
export async function hasPurchaseRecords(eventId, session) {
  const order = await Order.exists({ eventId }).session(session || null)

  if (order) {
    return true
  }

  const ticket = await Ticket.exists({ eventId }).session(session || null)
  return Boolean(ticket)
}

// שגיאה פנימית לביטול טרנזקציה עם סיבה ידועה
class LifecycleConflict extends Error {
  constructor(reason) {
    super(reason)
    this.lifecycleReason = reason
  }
}

// מחיקה פיזית של אירוע ושל המושבים שלו בטרנזקציה אחת.
// filter = התנאים המלאים שהאירוע חייב לעמוד בהם ברגע המחיקה.
// מחזירה 'deleted', 'has-purchases' (יש הזמנות/כרטיסים – לא נמחק)
// או 'not-matched' (האירוע כבר לא עומד בתנאים).
// נעילות מושבים (SeatReservation) לא נמחקות: הן שייכות לתהליך הרכישה
// ופגות מעצמן לפי אינדקס ה-TTL (ראו docs/INTEGRATION_NOTES.md)
export async function deleteEventWithSeats(filter) {
  try {
    await mongoose.connection.transaction(async (session) => {
      if (await hasPurchaseRecords(filter._id, session)) {
        throw new LifecycleConflict('has-purchases')
      }

      const deleted = await Event.findOneAndDelete(filter, { session })

      if (!deleted) {
        throw new LifecycleConflict('not-matched')
      }

      await Seat.deleteMany({ eventId: filter._id }, { session })
    })
  } catch (error) {
    if (error.lifecycleReason) {
      return error.lifecycleReason
    }

    throw error
  }

  return 'deleted'
}
