import express from 'express'
import {
  getStats,
  getAllEvents,
  getEventDetails,
  approveEvent,
  rejectEvent,
  approveDeletion,
  rejectDeletion,
  cancelEvent,
  getUsers,
  getHalls,
} from '../controllers/adminController.js'
import { verifyToken } from '../middleware/authMiddleware.js'
import { checkRole } from '../middleware/roleMiddleware.js'

const router = express.Router()

// הגנה על כל נתיבי המנהל ברמת ה-Router:
// כל נתיב שיתווסף לקובץ הזה בעתיד יהיה מוגן אוטומטית
router.use(verifyToken, checkRole('admin'))

// סטטיסטיקות כלליות
router.get('/stats', getStats)

// כל האירועים של כל המפיקים (אפשר לסנן: ?publicationStatus=pending)
router.get('/events', getAllEvents)

// פרטי אירוע בכל מצב – לבדיקת בקשת פרסום
router.get('/events/:id', getEventDetails)

// אישור או דחייה של בקשת פרסום (בדחייה: body { "reason": "..." })
router.patch('/events/:id/approve', approveEvent)
router.patch('/events/:id/reject', rejectEvent)

// טיפול בבקשת מחיקה/ביטול של מפיק (בדחייה: body { "reason": "..." })
router.patch('/events/:id/deletion/approve', approveDeletion)
router.patch('/events/:id/deletion/reject', rejectDeletion)

// ביטול ישיר של אירוע על ידי המנהל: body { "reason": "..." }
router.patch('/events/:id/cancel', cancelEvent)

// מבנה האולמות וה-Areas, עם התראות על אי-התאמה (קריאה בלבד)
router.get('/halls', getHalls)

// משתמשים (אפשר לסנן: ?role=customer / organizer / admin)
router.get('/users', getUsers)

export default router
