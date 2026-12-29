import mongoose from 'mongoose'
import Event from '../models/Event.js'
import { getSalesStatus, SALES_FIELDS } from '../utils/eventLifecycle.js'

// חוסם שריון מושבים (ובעתיד גם רכישה) לאירוע שאינו פתוח למכירה:
// טיוטה, ממתין לאישור, מבוטל, הסתיים, שכבר התחיל, או שיש לו בקשת
// ביטול פתוחה (מכירה מושהית).
// רץ לפני הנתיבים של תהליך הרכישה, בלי לשנות את הקוד שלהם.
// מזהה חסר או לא תקין ממשיך הלאה, והבקר הקיים מחזיר עליו 400 כרגיל
export async function requireEventOpenForSales(req, res, next) {
  try {
    const eventId = req.body?.eventId

    if (typeof eventId !== 'string' || !mongoose.Types.ObjectId.isValid(eventId)) {
      return next()
    }

    // lean: בלי ברירת המחדל "draft" שממולאת באירוע ישן ללא publicationStatus
    const event = await Event.findById(eventId).select(SALES_FIELDS).lean()

    if (!event) {
      return res.status(404).json({ message: 'Event not found' })
    }

    const salesStatus = getSalesStatus(event)

    if (salesStatus === 'paused') {
      return res.status(409).json({
        message: 'Sales are paused while a cancellation request is pending',
        salesStatus,
      })
    }

    if (salesStatus !== 'open') {
      return res
        .status(409)
        .json({ message: 'Event is not open for sales', salesStatus })
    }

    return next()
  } catch (error) {
    return next(error)
  }
}
