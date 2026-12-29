import mongoose from 'mongoose'
import Event, { PUBLISHED_FILTER } from '../models/Event.js'
import User from '../models/User.js'
import Hall from '../models/Hall.js'
import Area from '../models/Area.js'
import { buildHallsOverview } from '../utils/hallOverview.js'
import {
  parseReason,
  hasEventEnded,
  hasEventStarted,
  getZoneTodayAsEventDate,
  getPublicationStatus,
  deleteEventWithSeats,
  withLifecycleInfo,
  REASON_MIN_LENGTH,
  REASON_MAX_LENGTH,
} from '../utils/eventLifecycle.js'
import {
  getScheduleConflicts,
  publishIfHallAvailable,
} from '../utils/hallSchedule.js'

// הודעה כשאישור נחסם בגלל אירוע שפורסם באותו אולם בשעות חופפות
const HALL_CONFLICT_MESSAGE =
  'The hall is already booked at overlapping times by a published event'

// תפקידים שמותר לסנן לפיהם ברשימת המשתמשים
const ALLOWED_ROLES = ['customer', 'organizer', 'admin']

// מצבי פרסום שמותר לסנן לפיהם ברשימת האירועים
const PUBLICATION_STATUSES = ['draft', 'pending', 'published']

// השדות היחידים שמוחזרים על משתמש – רשימה מפורשת, כך שסיסמה
// או כל שדה שיתווסף בעתיד למודל לא ייחשפו בטעות
const SAFE_USER_FIELDS = 'firstName lastName email phone role createdAt'

// השדות הבטוחים של המפיק שמצורפים לאירוע
const SAFE_ORGANIZER_FIELDS = 'firstName lastName email phone'

// תנאי לבקשת פרסום שהמנהל יכול לטפל בה: ממתינה, לא מבוטלת,
// ואין עליה בקשת מחיקה פתוחה (את בקשת המחיקה מטפלים קודם)
const pendingRequestFilter = (id) => ({
  _id: id,
  publicationStatus: 'pending',
  status: { $ne: 'cancelled' },
  'deletionRequest.status': { $ne: 'pending' },
})

// בקשות פרסום פתוחות (לרשימה ולמונה): ממתינות ולא מבוטלות
const OPEN_PUBLICATION_FILTER = {
  publicationStatus: 'pending',
  status: { $ne: 'cancelled' },
}

// בקשות מחיקה/ביטול פתוחות
const OPEN_DELETION_FILTER = { 'deletionRequest.status': 'pending' }

// כשעדכון אטומי של מנהל לא מצא בקשה מתאימה – בירור הסיבה
async function explainAdminFailure(id, action) {
  const event = await Event.findById(id).select(
    'publicationStatus status eventDate startTime deletionRequest'
  )

  if (!event) {
    return { code: 404, message: 'Event not found' }
  }

  if (event.status === 'cancelled') {
    return { code: 409, message: 'Event is cancelled' }
  }

  const publicationStatus = event.publicationStatus || 'published'

  if (publicationStatus !== 'pending') {
    return {
      code: 409,
      message: `Event is not pending approval. Current status: ${publicationStatus}`,
    }
  }

  if (event.deletionRequest?.status === 'pending') {
    return {
      code: 409,
      message: 'Event has a pending deletion request. Handle it first',
    }
  }

  if (action === 'approve' && hasEventStarted(event)) {
    return { code: 409, message: 'Event date has already passed' }
  }

  return { code: 409, message: 'Event state has changed. Please reload' }
}

// סטטיסטיקות כלליות ללוח הבקרה של המנהל – נתונים אמיתיים בלבד
export const getStats = async (req, res, next) => {
  try {
    // כל הספירות רצות במקביל
    const [
      totalEvents,
      publishedEvents,
      draftEvents,
      pendingEvents,
      cancelledEvents,
      pendingDeletionEvents,
      customers,
      organizers,
    ] = await Promise.all([
      Event.countDocuments(),
      Event.countDocuments(PUBLISHED_FILTER),
      Event.countDocuments({ publicationStatus: 'draft' }),
      Event.countDocuments(OPEN_PUBLICATION_FILTER),
      Event.countDocuments({ status: 'cancelled' }),
      Event.countDocuments(OPEN_DELETION_FILTER),
      User.countDocuments({ role: 'customer' }),
      User.countDocuments({ role: 'organizer' }),
    ])

    return res.status(200).json({
      events: {
        total: totalEvents,
        published: publishedEvents,
        draft: draftEvents,
        pending: pendingEvents,
        cancelled: cancelledEvents,
        pendingDeletion: pendingDeletionEvents,
      },
      users: {
        customers,
        organizers,
      },
    })
  } catch (error) {
    return next(error)
  }
}

// שליפת כל האירועים של כל המפיקים, כולל פרטי המפיק.
// סינון אופציונלי: ?publicationStatus=pending (בקשות פרסום פתוחות)
// או ?deletionRequest=pending (בקשות מחיקה פתוחות)
export const getAllEvents = async (req, res, next) => {
  try {
    const { publicationStatus, deletionRequest } = req.query
    let filter = {}

    if (deletionRequest !== undefined) {
      if (deletionRequest !== 'pending') {
        return res.status(400).json({
          message: 'Invalid deletionRequest. Allowed values: pending',
        })
      }

      filter = OPEN_DELETION_FILTER
    }

    if (publicationStatus !== undefined && deletionRequest === undefined) {
      if (
        typeof publicationStatus !== 'string' ||
        !PUBLICATION_STATUSES.includes(publicationStatus)
      ) {
        return res.status(400).json({
          message: `Invalid publicationStatus. Allowed values: ${PUBLICATION_STATUSES.join(', ')}`,
        })
      }

      // "published" כולל גם אירועים ישנים ללא השדה.
      // "pending" מחזיר רק בקשות פתוחות (בלי אירועים שבוטלו)
      if (publicationStatus === 'published') {
        filter = PUBLISHED_FILTER
      } else if (publicationStatus === 'pending') {
        filter = OPEN_PUBLICATION_FILTER
      } else {
        filter = { publicationStatus }
      }
    }

    const events = await Event.find(filter)
      .sort({ eventDate: -1 })
      // מצרפים מהמפיק רק שדות בטוחים, בלי סיסמה
      .populate('organizerId', SAFE_ORGANIZER_FIELDS)
      .populate('pricingTiers.areaId', 'name capacity')

    const now = new Date()
    const list = events.map((event) => withLifecycleInfo(event, now))

    // בבקשות פרסום פתוחות – מצרפים לכל בקשה את בדיקת האולם, כדי שהמנהל
    // יראה מיד אירועים אחרים באותו אולם ובאותו תאריך
    if (filter === OPEN_PUBLICATION_FILTER) {
      const schedules = await Promise.all(
        events.map((event) => getScheduleConflicts(event))
      )

      list.forEach((item, index) => {
        item.scheduleConflicts = schedules[index]
      })
    }

    return res.status(200).json({
      count: list.length,
      events: list,
    })
  } catch (error) {
    return next(error)
  }
}

// פרטים מלאים של אירוע בכל מצב – לבדיקת בקשת פרסום
export const getEventDetails = async (req, res, next) => {
  try {
    const { id } = req.params

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid event ID' })
    }

    const event = await Event.findById(id)
      .populate('organizerId', SAFE_ORGANIZER_FIELDS)
      .populate('pricingTiers.areaId', 'name capacity')

    if (!event) {
      return res.status(404).json({ message: 'Event not found' })
    }

    return res.status(200).json({ event })
  } catch (error) {
    return next(error)
  }
}

// אישור בקשת פרסום: pending -> published, בעדכון אטומי אחד.
// התנאים: הבקשה ממתינה, האירוע לא מבוטל ותאריכו עוד לא עבר
export const approveEvent = async (req, res, next) => {
  try {
    const { id } = req.params

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid event ID' })
    }

    const now = new Date()

    // בדיקה מדויקת של שעת ההתחלה בשעון ישראל לפני האישור
    const current = await Event.findOne(pendingRequestFilter(id)).select(
      'eventDate startTime'
    )

    if (current && hasEventStarted(current, now)) {
      return res.status(409).json({ message: 'Event date has already passed' })
    }

    // האישור ובדיקת האולם מתבצעים יחד בטרנזקציה אחת, כך שאי אפשר לעקוף
    // את הבדיקה דרך ה-API ואי אפשר לאשר במקביל שני אירועים חופפים
    const outcome = await publishIfHallAvailable(
      {
        ...pendingRequestFilter(id),
        eventDate: { $gte: getZoneTodayAsEventDate(now) },
      },
      { $set: { publicationStatus: 'published', rejectionReason: '' } }
    )

    if (outcome.result === 'hall-conflict') {
      return res.status(409).json({
        message: HALL_CONFLICT_MESSAGE,
        scheduleConflicts: outcome.schedule,
      })
    }

    if (outcome.result !== 'published') {
      const failure = await explainAdminFailure(id, 'approve')
      return res.status(failure.code).json({ message: failure.message })
    }

    return res.status(200).json({
      message: 'Event approved and published',
      event: outcome.event,
      // אירועים נוספים באולם באותו תאריך שלא חסמו את האישור (התראה בלבד)
      scheduleConflicts: outcome.schedule,
    })
  } catch (error) {
    return next(error)
  }
}

// דחיית בקשת פרסום עם סיבה: pending -> draft, כדי שהמפיק יתקן ויגיש מחדש
export const rejectEvent = async (req, res, next) => {
  try {
    const { id } = req.params
    const reason =
      typeof req.body?.reason === 'string' ? req.body.reason.trim() : ''

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid event ID' })
    }

    if (
      reason.length < REASON_MIN_LENGTH ||
      reason.length > REASON_MAX_LENGTH
    ) {
      return res.status(400).json({
        message: `Rejection reason must be ${REASON_MIN_LENGTH}-${REASON_MAX_LENGTH} characters long`,
      })
    }

    const event = await Event.findOneAndUpdate(
      pendingRequestFilter(id),
      { $set: { publicationStatus: 'draft', rejectionReason: reason } },
      { returnDocument: 'after', runValidators: true }
    )

    if (!event) {
      const failure = await explainAdminFailure(id, 'reject')
      return res.status(failure.code).json({ message: failure.message })
    }

    return res.status(200).json({
      message: 'Event publication request rejected',
      event,
    })
  } catch (error) {
    return next(error)
  }
}

// מבנה האולמות וה-Areas ללוח המנהל (קריאה בלבד), כולל התראות על
// אי-התאמה בין הקיבולת למושבים בפועל ובין אזורי האולם ל-Areas.
// הנתונים לא מתוקנים אוטומטית
export const getHalls = async (req, res, next) => {
  try {
    const [halls, areas] = await Promise.all([
      Hall.find().sort({ name: 1 }).lean(),
      Area.find().sort({ name: 1 }).lean(),
    ])

    return res.status(200).json(buildHallsOverview(halls, areas))
  } catch (error) {
    return next(error)
  }
}

// שליפת משתמשים, עם אפשרות לסינון לפי תפקיד: /api/admin/users?role=organizer
export const getUsers = async (req, res, next) => {
  try {
    const { role } = req.query
    const filter = {}

    if (role !== undefined) {
      // בדיקה שהתפקיד תקין, כדי שלא יישלחו ערכים לא צפויים לשאילתה
      if (typeof role !== 'string' || !ALLOWED_ROLES.includes(role)) {
        return res.status(400).json({
          message: `Invalid role. Allowed values: ${ALLOWED_ROLES.join(', ')}`,
        })
      }

      filter.role = role
    }

    const users = await User.find(filter)
      .select(SAFE_USER_FIELDS)
      .sort({ createdAt: -1 })

    return res.status(200).json({
      count: users.length,
      users,
    })
  } catch (error) {
    return next(error)
  }
}

// ---------- ביטול ומחיקה של אירועים ----------

// השדות שנבדקים לפני פעולת ביטול/מחיקה
const LIFECYCLE_FIELDS =
  'publicationStatus status eventDate endTime deletionRequest'

// כשטיפול בבקשת מחיקה לא הצליח – בירור הסיבה
async function explainDeletionFailure(id) {
  const event = await Event.findById(id).select(LIFECYCLE_FIELDS)

  if (!event) {
    return { code: 404, message: 'Event not found' }
  }

  if (event.status === 'cancelled') {
    return { code: 409, message: 'Event is cancelled' }
  }

  if (event.deletionRequest?.status !== 'pending') {
    return { code: 409, message: 'No pending deletion request for this event' }
  }

  return { code: 409, message: 'Event state has changed. Please reload' }
}

// ביטול אטומי של אירוע: מתבצע רק אם האירוע עדיין לא בוטל ולא הסתיים.
// extraFilter / extraSet מאפשרים לשלב את סגירת בקשת המחיקה באותו עדכון
function cancelEventAtomically(id, reason, now, extraFilter = {}, extraSet = {}) {
  return Event.findOneAndUpdate(
    {
      _id: id,
      status: { $nin: ['cancelled', 'completed'] },
      ...extraFilter,
    },
    {
      $set: {
        status: 'cancelled',
        cancellationReason: reason,
        cancelledAt: now,
        ...extraSet,
      },
    },
    { returnDocument: 'after', runValidators: true }
  )
}

// אישור בקשת מחיקה/ביטול של מפיק:
// - אירוע שממתין לאישור (מעולם לא פורסם): מחיקה פיזית שלו ושל המושבים,
//   ואם יש לו הזמנות או כרטיסים – ביטול במקום מחיקה
// - אירוע שפורסם (כולל ישן): תמיד ביטול (status = cancelled), בלי מחיקה
export const approveDeletion = async (req, res, next) => {
  try {
    const { id } = req.params

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid event ID' })
    }

    const event = await Event.findOne({
      _id: id,
      status: { $ne: 'cancelled' },
      ...OPEN_DELETION_FILTER,
    }).select(LIFECYCLE_FIELDS)

    if (!event) {
      const failure = await explainDeletionFailure(id)
      return res.status(failure.code).json({ message: failure.message })
    }

    if (getPublicationStatus(event) === 'pending') {
      // כל התנאים נבדקים שוב בתוך טרנזקציית המחיקה
      const result = await deleteEventWithSeats({
        _id: id,
        publicationStatus: 'pending',
        status: { $ne: 'cancelled' },
        ...OPEN_DELETION_FILTER,
      })

      if (result === 'deleted') {
        return res.status(200).json({
          message: 'Event deleted',
          action: 'deleted',
          eventId: id,
        })
      }

      if (result === 'not-matched') {
        const failure = await explainDeletionFailure(id)
        return res.status(failure.code).json({ message: failure.message })
      }

      // has-purchases: ממשיכים לביטול במקום מחיקה
    }

    if (hasEventEnded(event)) {
      return res.status(409).json({ message: 'Event has already ended' })
    }

    const now = new Date()

    const cancelled = await cancelEventAtomically(
      id,
      event.deletionRequest.reason,
      now,
      OPEN_DELETION_FILTER,
      {
        'deletionRequest.status': 'approved',
        'deletionRequest.respondedAt': now,
      }
    )

    if (!cancelled) {
      const failure = await explainDeletionFailure(id)
      return res.status(failure.code).json({ message: failure.message })
    }

    return res.status(200).json({
      message: 'Event cancelled',
      action: 'cancelled',
      event: cancelled,
    })
  } catch (error) {
    return next(error)
  }
}

// דחיית בקשת מחיקה עם תגובה. האירוע נשאר במצבו, והמפיק יכול לשלוח בקשה חדשה
export const rejectDeletion = async (req, res, next) => {
  try {
    const { id } = req.params

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid event ID' })
    }

    const { reason, error } = parseReason(req.body)

    if (error) {
      return res.status(400).json({ message: error })
    }

    const event = await Event.findOneAndUpdate(
      { _id: id, status: { $ne: 'cancelled' }, ...OPEN_DELETION_FILTER },
      {
        $set: {
          'deletionRequest.status': 'rejected',
          'deletionRequest.adminResponse': reason,
          'deletionRequest.respondedAt': new Date(),
        },
      },
      { returnDocument: 'after', runValidators: true }
    )

    if (!event) {
      const failure = await explainDeletionFailure(id)
      return res.status(failure.code).json({ message: failure.message })
    }

    return res.status(200).json({
      message: 'Deletion request rejected',
      event,
    })
  } catch (error) {
    return next(error)
  }
}

// ביטול ישיר של אירוע על ידי המנהל, עם סיבה, בכל מצב פרסום.
// לא ניתן לבטל אירוע שכבר בוטל או שהסתיים. אין מחיקה ואין החזרים כספיים.
// אם הייתה בקשת מחיקה פתוחה – היא נסגרת כמאושרת
export const cancelEvent = async (req, res, next) => {
  try {
    const { id } = req.params

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid event ID' })
    }

    const { reason, error } = parseReason(req.body)

    if (error) {
      return res.status(400).json({ message: error })
    }

    const current = await Event.findById(id).select(LIFECYCLE_FIELDS)

    if (!current) {
      return res.status(404).json({ message: 'Event not found' })
    }

    if (current.status === 'cancelled') {
      return res.status(409).json({ message: 'Event is cancelled' })
    }

    if (hasEventEnded(current)) {
      return res.status(409).json({ message: 'Event has already ended' })
    }

    const now = new Date()
    const hadPendingRequest = current.deletionRequest?.status === 'pending'

    // העדכון מותנה גם במצב בקשת המחיקה כפי שנקרא, כך שאם היא השתנתה
    // בינתיים (אושרה/נדחתה במקביל) – הביטול לא יתבצע ונחזיר 409
    const event = await cancelEventAtomically(
      id,
      reason,
      now,
      hadPendingRequest
        ? OPEN_DELETION_FILTER
        : { 'deletionRequest.status': { $ne: 'pending' } },
      hadPendingRequest
        ? {
            'deletionRequest.status': 'approved',
            'deletionRequest.adminResponse': reason,
            'deletionRequest.respondedAt': now,
          }
        : {}
    )

    if (!event) {
      return res
        .status(409)
        .json({ message: 'Event state has changed. Please reload' })
    }

    return res.status(200).json({
      message: 'Event cancelled',
      event,
    })
  } catch (error) {
    return next(error)
  }
}
