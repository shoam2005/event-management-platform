import mongoose from 'mongoose'
import Event from '../models/Event.js'
import { getPublicationStatus, hasPendingDeletionRequest } from './eventLifecycle.js'

// בדיקת התנגשויות באולם: אירועים אחרים באותו אולם ובאותו תאריך.
// כללים:
// - אירוע מבוטל לא נחשב (לא נשלף בכלל)
// - טיוטה לא נחשבת: היא לא תופסת את האולם ולא מוצגת
// - אירוע שפורסם (כולל אירוע ישן ללא השדה, וכולל אירוע שהמכירה שלו
//   מושהית בגלל בקשת ביטול) תופס את האולם. חפיפה בשעות איתו חוסמת אישור
// - בקשת פרסום אחרת שממתינה, או אירוע שפורסם בלי חפיפה בשעות – התראה בלבד

const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/
const DAY_MS = 24 * 60 * 60 * 1000

// השדות שנדרשים לבדיקה ולהצגה למנהל
const SCHEDULE_FIELDS =
  '_id title startTime endTime publicationStatus status deletionRequest'

// מצבי פרסום שנבדקים: ממתין, פורסם, או אירוע ישן ללא השדה
const SCHEDULED_PUBLICATION_FILTER = {
  $or: [
    { publicationStatus: { $in: ['pending', 'published'] } },
    { publicationStatus: { $exists: false } },
  ],
}

// eventDate נשמר כחצות UTC של היום שנבחר. הטווח הוא כל אותו יום (UTC),
// באותה הגדרה של "תאריך האירוע" שבה משתמשים חישובי השעות ב-eventLifecycle
function getEventDayRange(eventDate) {
  const day = new Date(eventDate)
  const start = new Date(`${day.toISOString().slice(0, 10)}T00:00:00.000Z`)
  return { $gte: start, $lt: new Date(start.getTime() + DAY_MS) }
}

// שעה לא תקינה (אירוע ישן) מוחלפת בתחילת/סוף היום – כלומר נחשבת כחופפת
const normalizeTime = (time, fallback) =>
  TIME_REGEX.test(time || '') ? time : fallback

// חפיפה בשעות באותו יום. שעות בפורמט HH:MM ניתנות להשוואה כמחרוזות.
// אירוע שמסתיים בדיוק כשהשני מתחיל – לא נחשב חפיפה
export function timesOverlap(a, b) {
  const aStart = normalizeTime(a.startTime, '00:00')
  const aEnd = normalizeTime(a.endTime, '23:59')
  const bStart = normalizeTime(b.startTime, '00:00')
  const bEnd = normalizeTime(b.endTime, '23:59')

  return aStart < bEnd && bStart < aEnd
}

// שליפת האירועים האחרים באותו אולם ובאותו תאריך (בלי מבוטלים ובלי טיוטות)
export function findSameDayHallEvents(event, session = null) {
  return Event.find({
    _id: { $ne: event._id },
    hallId: event.hallId,
    eventDate: getEventDayRange(event.eventDate),
    status: { $ne: 'cancelled' },
    ...SCHEDULED_PUBLICATION_FILTER,
  })
    .select(SCHEDULE_FIELDS)
    .sort({ startTime: 1 })
    .session(session)
    .lean()
}

// סיווג האירועים שנמצאו מול האירוע הנבדק.
// blocking = אירוע שפורסם וחופף בשעות – אסור לאשר את הפרסום
export function classifyScheduleConflicts(event, others) {
  const conflicts = others.map((other) => {
    const publicationStatus = getPublicationStatus(other)
    const overlaps = timesOverlap(event, other)

    return {
      _id: other._id,
      title: other.title,
      startTime: other.startTime,
      endTime: other.endTime,
      publicationStatus,
      salesPaused:
        publicationStatus === 'published' && hasPendingDeletionRequest(other),
      overlaps,
      blocking: publicationStatus === 'published' && overlaps,
    }
  })

  return {
    conflicts,
    hasBlockingConflict: conflicts.some((conflict) => conflict.blocking),
  }
}

// בדיקת ההתנגשויות של אירוע אחד (לתצוגה בלוח המנהל)
export async function getScheduleConflicts(event, session = null) {
  const others = await findSameDayHallEvents(event, session)
  return classifyScheduleConflicts(event, others)
}

// שגיאה פנימית לביטול הטרנזקציה עם סיבה ידועה
class ScheduleAbort extends Error {
  constructor(reason, schedule = null) {
    super(reason)
    this.scheduleReason = reason
    this.schedule = schedule
  }
}

// אישור פרסום עם בדיקת האולם, בטרנזקציה אחת:
// 1. עדכון מותנה של האירוע ל-published (filter = כל תנאי האישור)
// 2. שליפת האירועים האחרים באולם באותו תאריך, וחסימה אם יש חפיפה עם אירוע שפורסם
// 3. "נגיעה" (הגדלת מונה) בכל האירועים האלה
//
// למה צריך את שלב 3: שני אישורים מקבילים של אירועים חופפים E ו-F –
// כל טרנזקציה רואה את השני עדיין כ-pending, ובלי כתיבה משותפת שתיהן היו
// מצליחות (write skew). כאן כל אחת כותבת גם למסמך של השנייה, ולכן MongoDB
// מזהה התנגשות (WriteConflict): אחת מהן מתחילה מחדש, רואה שהשנייה כבר
// פורסמה – ונחסמת.
// מחזירה { result: 'published', event, schedule }, { result: 'not-matched' }
// או { result: 'hall-conflict', schedule }
export async function publishIfHallAvailable(filter, update) {
  let outcome = null

  try {
    await mongoose.connection.transaction(async (session) => {
      outcome = null

      const event = await Event.findOneAndUpdate(filter, update, {
        session,
        returnDocument: 'after',
      })

      if (!event) {
        throw new ScheduleAbort('not-matched')
      }

      const others = await findSameDayHallEvents(event, session)
      const schedule = classifyScheduleConflicts(event, others)

      if (schedule.hasBlockingConflict) {
        throw new ScheduleAbort('hall-conflict', schedule)
      }

      if (others.length > 0) {
        await Event.updateMany(
          { _id: { $in: others.map((other) => other._id) } },
          { $inc: { scheduleLockVersion: 1 } },
          { session, timestamps: false }
        )
      }

      outcome = { result: 'published', event, schedule }
    })
  } catch (error) {
    if (error.scheduleReason) {
      return { result: error.scheduleReason, schedule: error.schedule }
    }

    throw error
  }

  return outcome
}
